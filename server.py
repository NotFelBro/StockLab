"""Servidor do StockLab em rede local, com armazenamento SQLite."""
import argparse
import getpass
import hashlib
import hmac
import ipaddress
import json
import os
import secrets
import sqlite3
import ssl
import time
from contextlib import closing
from datetime import datetime, timezone
from http import HTTPStatus
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import NamedTemporaryFile
from threading import Event, Lock, Thread
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parent
ASSETS = {
    '/': ('index.html', 'text/html'),
    '/app.js': ('app.js', 'text/javascript'),
    '/styles.css': ('styles.css', 'text/css'),
}
SESSION_SECONDS = 8 * 60 * 60
BACKUP_SECONDS = 24 * 60 * 60
LOGIN_WINDOW = 60
LOGIN_LIMIT = 5
MAX_NUMBER = 2**53 - 1
MAX_RECOVERY_REQUEST = 32 * 1024 * 1024
MAX_ARCHIVE_BYTES = MAX_RECOVERY_REQUEST - 1024


class ApiError(Exception):
    def __init__(self, status, message):
        self.status = status
        self.message = message


def require(condition, message='Dados de estoque inválidos.', status=400):
    if not condition:
        raise ApiError(status, message)


def integer(value, minimum=0):
    return type(value) is int and minimum <= value <= MAX_NUMBER


def label(value, size):
    return isinstance(value, str) and 0 < len(value.strip()) <= size


def valid_date(value):
    try:
        datetime.fromisoformat(value)
        return True
    except (TypeError, ValueError):
        return False


def validate(data):
    require(isinstance(data, dict))
    ids = set()
    products = data.get('products')
    movements = data.get('movements')
    inventories = data.get('inventories', [])
    require(all(isinstance(items, list) for items in (products, movements, inventories)))
    for product in products:
        require(isinstance(product, dict))
        identifier = product.get('id')
        price = product.get('price')
        require(integer(identifier, 1) and identifier not in ids)
        ids.add(identifier)
        require(label(product.get('name'), 70) and label(product.get('sku'), 20))
        require(label(product.get('category'), 60))
        require(type(price) in (int, float) and 0 <= price <= MAX_NUMBER / 100)
        require(integer(product.get('stock')) and integer(product.get('minimum', 5)))
        require(type(product.get('active', True)) is bool)
    movement_ids = set()
    for movement in movements:
        require(isinstance(movement, dict))
        identifier = movement.get('id')
        require(integer(identifier, 1) and identifier not in movement_ids)
        movement_ids.add(identifier)
        kind = movement.get('type')
        quantity = movement.get('quantity')
        require(kind in ('entrada', 'saida', 'ajuste'))
        require(integer(quantity, -MAX_NUMBER if kind == 'ajuste' else 1) and quantity != 0)
        require(label(movement.get('product'), 70) and valid_date(movement.get('date')))
        require('productId' not in movement or integer(movement['productId'], 1))
        require(label(movement.get('note'), 80) if kind == 'ajuste' else
                isinstance(movement.get('note', ''), str) and len(movement.get('note', '')) <= 80)
    for inventory in inventories:
        require(isinstance(inventory, dict))
        require(integer(inventory.get('productId'), 1) and label(inventory.get('product'), 70))
        require(integer(inventory.get('previous')) and integer(inventory.get('counted')))
        require(label(inventory.get('reason'), 80) and valid_date(inventory.get('date')))
        require(label(inventory.get('responsible'), 80))


def timestamp():
    return datetime.now(timezone.utc).isoformat()


def database(path):
    conn = sqlite3.connect(path, timeout=10)
    conn.row_factory = sqlite3.Row
    return conn


def initialize(conn):
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS users (
            name TEXT PRIMARY KEY, role TEXT NOT NULL, salt BLOB NOT NULL, password BLOB NOT NULL
        );
        CREATE TABLE IF NOT EXISTS sessions (
            token TEXT PRIMARY KEY, name TEXT NOT NULL, expires INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS stock (
            id INTEGER PRIMARY KEY CHECK (id = 1), revision INTEGER NOT NULL, payload TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS backups (
            id INTEGER PRIMARY KEY, created INTEGER NOT NULL,
            payload TEXT NOT NULL, checksum TEXT NOT NULL
        );
    """)


def password_digest(password, salt):
    return hashlib.scrypt(password.encode(), salt=salt, n=2**15, r=8, p=1, maxmem=64 * 1024**2)


def token_digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def current_revision(conn):
    row = conn.execute('SELECT revision FROM stock WHERE id = 1').fetchone()
    return row['revision'] if row else 0


def current(conn):
    row = conn.execute('SELECT revision, payload FROM stock WHERE id = 1').fetchone()
    return {'revision': row['revision'], 'data': json.loads(row['payload'])} if row else {
        'revision': 0, 'data': None
    }


def encode(data):
    return json.dumps(data, ensure_ascii=False, allow_nan=False)


def backup_archive(raw, created):
    archive = {'format': 'stocklab-backup-v1', 'created': created,
               'payload': raw, 'checksum': token_digest(raw)}
    size = len(json.dumps(archive, ensure_ascii=False, separators=(',', ':')).encode('utf-8'))
    require(size <= MAX_ARCHIVE_BYTES, 'Os dados excedem o tamanho recuperável de um backup.', 413)
    return archive


def stock_payload(data):
    raw = json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(',', ':'))
    backup_archive(raw, int(time.time()))
    return raw


def make_backup(conn):
    row = conn.execute('SELECT payload FROM stock WHERE id = 1').fetchone()
    require(row is not None, 'Ainda não há dados para copiar.', 409)
    raw = row['payload']
    validate(json.loads(raw))
    archive = backup_archive(raw, int(time.time()))
    cursor = conn.execute('INSERT INTO backups(created, payload, checksum) VALUES (?, ?, ?)',
                          (archive['created'], raw, archive['checksum']))
    return cursor.lastrowid


def export_automatic_backup(conn, directory):
    latest = max((file.stat().st_mtime for file in directory.glob('stocklab-auto-*.json')),
                 default=0)
    if time.time() - latest < BACKUP_SECONDS:
        return
    row = conn.execute('SELECT payload FROM stock WHERE id = 1').fetchone()
    if row is None:
        return
    raw = row['payload']
    validate(json.loads(raw))
    created = int(time.time())
    archive = backup_archive(raw, created)
    with NamedTemporaryFile(mode='w', encoding='utf-8', dir=directory,
                            prefix='.stocklab-', delete=False) as output:
        temporary = Path(output.name)
        try:
            json.dump(archive, output, ensure_ascii=False, separators=(',', ':'))
            output.flush()
            os.fsync(output.fileno())
            output.close()
            temporary.replace(directory / f'stocklab-auto-{created}.json')
        finally:
            temporary.unlink(missing_ok=True)


def backup_loop(path, directory, stop):
    while not stop.is_set():
        try:
            with closing(database(path)) as conn:
                export_automatic_backup(conn, directory)
                with conn:
                    conn.execute('BEGIN IMMEDIATE')
                    last = conn.execute('SELECT MAX(created) FROM backups').fetchone()[0] or 0
                    if current_revision(conn) and time.time() - last >= BACKUP_SECONDS:
                        make_backup(conn)
        except (OSError, sqlite3.Error, ApiError, ValueError) as error:
            print(f'Falha no backup automático: {error}', flush=True)
        stop.wait(60)


def next_id(items):
    return max((item['id'] for item in items), default=0) + 1


def apply_change(user, previous, operation):
    require(isinstance(operation, dict))
    action = operation.get('action')
    if action == 'initialize':
        require(previous is None, 'O estoque já foi inicializado.', 409)
        require(user['role'] == 'gestor', 'Um gestor deve inicializar o estoque.', 403)
        candidate = operation.get('data')
        validate(candidate)
        return candidate

    require(previous is not None, 'O estoque ainda precisa ser inicializado.', 409)
    require(action in ('product', 'movement', 'inventory'))
    if action != 'movement':
        require(user['role'] == 'gestor', 'Esta ação requer perfil de gestor.', 403)

    products = previous['products']
    movements = previous['movements']
    counts = previous.get('inventories', [])
    identifier = operation.get('productId')
    require(integer(identifier, 1) or (action == 'product' and identifier is None))
    original = next((p for p in products if p['id'] == identifier), None)
    require(identifier is None or original is not None, 'Este produto não está mais no catálogo.', 409)
    if action != 'product':
        require(original.get('active', True), 'Este produto está inativo.')
    date = timestamp()
    responsible = user['name']
    reason = operation.get('note')
    movement_type = 'ajuste'
    quantity = 0

    if action == 'product':
        fields = operation.get('fields')
        required_fields = {'name', 'sku', 'category', 'price', 'stock', 'minimum'}
        require(isinstance(fields, dict) and required_fields <= fields.keys() <= required_fields | {'active'})
        require(integer(fields['stock']))
        require(label(fields['sku'], 20))
        sku = fields['sku'].strip().lower()
        if not original or original['sku'].strip().lower() != sku:
            require(all(item['sku'].strip().lower() != sku for item in products),
                    'Este SKU já está em uso. Informe outro código.')
        product = {**(original or {}), **fields, 'id': identifier or next_id(products)}
        active = product.get('active', True)
        require(type(active) is bool)
        require(original is not None or active, 'Novos produtos precisam começar ativos.')
        if original:
            quantity = product['stock'] - original['stock']
            require(active or not quantity, 'Selecione Ativo para ajustar o estoque.')
    elif action == 'movement':
        movement_type = operation.get('type')
        quantity = operation.get('quantity')
        require(movement_type in ('entrada', 'saida') and integer(quantity, 1))
        stock = original['stock'] + (quantity if movement_type == 'entrada' else -quantity)
        require(stock >= 0, 'A quantidade solicitada supera o estoque disponível.')
        product = dict(original, stock=stock)
    else:
        stock = operation.get('count')
        require(integer(stock) and label(reason, 80))
        product = dict(original, stock=stock)
        quantity = stock - original['stock']
        counts = [*counts, {'productId': identifier, 'product': original['name'],
                           'previous': original['stock'], 'counted': stock, 'reason': reason,
                           'date': date, 'responsible': responsible}]

    if quantity:
        movements = [*movements, {'id': next_id(movements), 'productId': identifier,
                                  'product': original['name'], 'type': movement_type,
                                  'quantity': quantity, 'note': reason, 'date': date,
                                  'responsible': responsible}]
    products = ([product if item is original else item for item in products]
                if original else [*products, product])
    candidate = dict(previous, products=products, movements=movements, inventories=counts)
    validate(candidate)
    return candidate


class Handler(BaseHTTPRequestHandler):
    def limit_login(self):
        now = time.monotonic()
        address = self.client_address[0]
        with self.server.login_lock:
            attempts = self.server.login_attempts
            if now >= self.server.login_cleanup:
                for expired in [key for key, (until, _) in attempts.items() if until <= now]:
                    del attempts[expired]
                self.server.login_cleanup = now + LOGIN_WINDOW
            until, count = attempts.get(address, (0, 0))
            if until <= now:
                until, count = now + LOGIN_WINDOW, 0
            require(count < LOGIN_LIMIT, 'Muitas tentativas de login. Aguarde um minuto e tente novamente.', 429)
            attempts[address] = (until, count + 1)

    def send_body(self, status, body, media, cookie=None):
        self.send_response(status)
        self.send_header('Content-Type', f'{media}; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        if cookie:
            self.send_header('Set-Cookie', cookie)
        self.end_headers()
        self.wfile.write(body)

    def reply(self, data, status=200, cookie=None):
        self.send_body(status, encode(data).encode(), 'application/json', cookie)

    def payload(self, maximum=8 * 1024 * 1024):
        require(self.headers.get_content_type() == 'application/json', 'Envie JSON.', 415)
        size = int(self.headers.get('Content-Length', '0'))
        require(0 < size <= maximum, 'Tamanho de requisição inválido.', 413)
        body = json.loads(self.rfile.read(size))
        require(isinstance(body, dict))
        return body

    def session_token(self):
        cookies = SimpleCookie(self.headers.get('Cookie', ''))
        return cookies['stocklab'].value if 'stocklab' in cookies else ''

    def user(self, conn):
        user = conn.execute('''
            SELECT users.name, users.role FROM sessions JOIN users USING(name)
            WHERE token = ? AND expires > ?
        ''', (token_digest(self.session_token()), int(time.time()))).fetchone()
        require(user is not None, 'Entre para acessar o estoque compartilhado.', 401)
        return dict(user)

    def do_GET(self):
        self.handle_request('GET')

    def do_POST(self):
        self.handle_request('POST')

    def handle_request(self, method):
        request = urlsplit(self.path)
        path = request.path
        try:
            if method == 'GET' and path in ASSETS:
                name, media = ASSETS[path]
                body = (ROOT / name).read_bytes()
                if path == '/':
                    body = body.replace(b'<html lang="pt-BR">', b'<html lang="pt-BR" data-shared="true">')
                self.send_body(200, body, media)
                return
            require(path.startswith('/api/'), 'Página não encontrada.', 404)
            if method == 'POST':
                origin = self.headers.get('Origin')
                require(not origin or origin == f'{self.server.scheme}://{self.headers.get("Host")}',
                        'Origem da requisição inválida.', 403)
            with closing(database(self.server.db_path)) as conn:
                result, cookie = self.route(conn, method, path, parse_qs(request.query))
            self.reply(result, cookie=cookie)
        except ApiError as error:
            self.reply({'error': error.message}, error.status)
        except (ValueError, OverflowError):
            self.reply({'error': 'Requisição inválida.'}, 400)
        except sqlite3.Error:
            self.reply({'error': 'Banco indisponível. Tente novamente.'}, 503)

    def route(self, conn, method, path, query):
        if method == 'POST' and path == '/api/login':
            self.limit_login()
            body = self.payload()
            name = body.get('name')
            password = body.get('password')
            require(label(name, 80) and label(password, 256), 'Usuário ou senha inválidos.', 401)
            row = conn.execute('SELECT * FROM users WHERE name = ?', (name,)).fetchone()
            salt = row['salt'] if row else bytes(16)
            digest = password_digest(password, salt)
            require(row is not None and hmac.compare_digest(digest, row['password']),
                    'Usuário ou senha inválidos.', 401)
            token = secrets.token_urlsafe(32)
            expires = int(time.time()) + SESSION_SECONDS
            with conn:
                conn.execute('DELETE FROM sessions WHERE expires <= ? OR token = ?',
                             (int(time.time()), token_digest(self.session_token())))
                conn.execute('INSERT INTO sessions VALUES (?, ?, ?)', (token_digest(token), name, expires))
            secure = '; Secure' if self.server.scheme == 'https' else ''
            return {'name': name, 'role': row['role']}, (
                f'stocklab={token}; HttpOnly; SameSite=Strict; Path=/; Max-Age={SESSION_SECONDS}{secure}'
            )
        user = self.user(conn)
        if method == 'GET' and path == '/api/stock':
            revision = current_revision(conn)
            if query.get('revision') == [str(revision)]:
                return {'revision': revision, 'unchanged': True}, None
            if query.get('check') == ['1']:
                return {'revision': revision}, None
            return dict(current(conn), user=user), None
        if method == 'POST' and path == '/api/logout':
            with conn:
                conn.execute('DELETE FROM sessions WHERE token = ?', (token_digest(self.session_token()),))
            secure = '; Secure' if self.server.scheme == 'https' else ''
            return {}, 'stocklab=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' + secure
        if method == 'POST' and path == '/api/stock':
            body = self.payload()
            with conn:
                conn.execute('BEGIN IMMEDIATE')
                base = current(conn)
                require(base['revision'] == body.get('revision'),
                        'O estoque mudou. Atualize os dados e revise a operação.', 409)
                candidate = apply_change(user, base['data'], body.get('operation'))
                revision = base['revision'] + 1
                conn.execute('INSERT OR REPLACE INTO stock VALUES (1, ?, ?)', (revision, stock_payload(candidate)))
            return {'data': candidate, 'revision': revision}, None
        require(user['role'] == 'gestor', 'Esta ação requer perfil de gestor.', 403)
        if method == 'GET' and path == '/api/backups':
            rows = conn.execute('SELECT id, created FROM backups ORDER BY created DESC, id DESC')
            return [dict(row) for row in rows], None
        if method == 'POST' and path == '/api/backups':
            with conn:
                return {'id': make_backup(conn)}, None
        if method == 'POST' and path == '/api/recovery/preview':
            backup = self.unpack_backup(self.payload(MAX_RECOVERY_REQUEST).get('backup'))
            return dict(backup, revision=current(conn)['revision']), None
        if method == 'POST' and path == '/api/recovery':
            body = self.payload(MAX_RECOVERY_REQUEST)
            backup = self.unpack_backup(body.get('backup'))
            return self.restore_backup(conn, backup, body.get('revision')), None
        if path.startswith('/api/backups/'):
            identifier = int(path.rsplit('/', 1)[1])
            if method == 'POST':
                body = self.payload()
                backup = self.read_backup(conn, identifier)
                return self.restore_backup(conn, backup, body.get('revision')), None
            return dict(self.read_backup(conn, identifier), revision=current(conn)['revision']), None
        raise ApiError(HTTPStatus.NOT_FOUND, 'Rota não encontrada.')

    @staticmethod
    def restore_backup(conn, backup, expected_revision):
        with conn:
            conn.execute('BEGIN IMMEDIATE')
            base = current(conn)
            require(base['revision'] == expected_revision,
                    'O estoque mudou. Revise os dados novamente.', 409)
            if base['data'] is not None:
                make_backup(conn)
            revision = base['revision'] + 1
            conn.execute('INSERT OR REPLACE INTO stock VALUES (1, ?, ?)',
                         (revision, stock_payload(backup['data'])))
        return {'data': backup['data'], 'revision': revision}

    @staticmethod
    def unpack_backup(archive):
        require(isinstance(archive, dict) and archive.get('format') == 'stocklab-backup-v1',
                'Formato de backup inválido.')
        raw = archive.get('payload')
        checksum = archive.get('checksum')
        require(integer(archive.get('created')) and archive['created'] <= 253402300799 and isinstance(raw, str) and
                isinstance(checksum, str) and len(checksum) == 64 and checksum.isascii() and
                hmac.compare_digest(checksum, token_digest(raw)),
                'O backup falhou na verificação de integridade.', 409)
        backup_archive(raw, archive['created'])
        data = json.loads(raw)
        validate(data)
        return {'created': archive['created'], 'data': data, 'archive': archive}

    @classmethod
    def read_backup(cls, conn, identifier):
        row = conn.execute('SELECT * FROM backups WHERE id = ?', (identifier,)).fetchone()
        require(row is not None, 'Backup não encontrado.', 404)
        archive = {'format': 'stocklab-backup-v1', 'created': row['created'],
                   'payload': row['payload'], 'checksum': row['checksum']}
        return dict(cls.unpack_backup(archive), id=row['id'])


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--db', default=str(Path.home() / '.stocklab' / 'stocklab.sqlite3'))
    commands = parser.add_subparsers(dest='command', required=True)
    account = commands.add_parser('usuario')
    account.add_argument('name')
    account.add_argument('role', choices=('gestor', 'operador'))
    serve = commands.add_parser('servir')
    serve.add_argument('--host', default='127.0.0.1')
    serve.add_argument('--port', default=8000, type=int)
    serve.add_argument('--cert')
    serve.add_argument('--key')
    serve.add_argument('--backup-dir', type=Path)
    args = parser.parse_args()
    if args.command == 'servir':
        if bool(args.cert) != bool(args.key):
            serve.error('Informe --cert e --key juntos.')
        try:
            local_host = ipaddress.ip_address(args.host).is_loopback
        except ValueError:
            local_host = args.host == 'localhost'
        if not local_host and not args.cert:
            serve.error('Para servir na rede, informe --cert e --key para usar HTTPS.')
    os.umask(0o077)
    path = Path(args.db).expanduser()
    path.parent.mkdir(parents=True, exist_ok=True)
    with closing(database(path)) as conn:
        initialize(conn)
        if args.command == 'usuario':
            password = getpass.getpass('Senha (mínimo de 12 caracteres): ')
            if not label(args.name, 80) or not 12 <= len(password) <= 256 or not password.strip():
                parser.error('Usuário ou senha inválidos.')
            if password != getpass.getpass('Confirme a senha: '):
                parser.error('As senhas são diferentes.')
            salt = secrets.token_bytes(16)
            with conn:
                conn.execute('INSERT OR REPLACE INTO users VALUES (?, ?, ?, ?)',
                             (args.name, args.role, salt, password_digest(password, salt)))
                conn.execute('DELETE FROM sessions WHERE name = ?', (args.name,))
            return
    backup_dir = args.backup_dir or path.with_name(f'{path.name}.backups')
    backup_dir = backup_dir.expanduser()
    backup_dir.mkdir(parents=True, exist_ok=True)
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    server.db_path = path
    server.scheme = 'http'
    server.login_lock = Lock()
    server.login_attempts = {}
    server.login_cleanup = 0
    if args.cert:
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.load_cert_chain(args.cert, args.key)
        server.socket = context.wrap_socket(server.socket, server_side=True)
        server.scheme = 'https'
    stop = Event()
    worker = Thread(target=backup_loop, args=(path, backup_dir, stop), daemon=True)
    worker.start()
    print(f'StockLab em {server.scheme}://{args.host}:{args.port}', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        stop.set()
        server.server_close()


if __name__ == '__main__':
    main()
