"""Servidor do StockLab em rede local, com armazenamento SQLite."""
import argparse
import getpass
import hashlib
import hmac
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
from threading import Event, Thread
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
ASSETS = {
    '/': ('index.html', 'text/html'),
    '/app.js': ('app.js', 'text/javascript'),
    '/styles.css': ('styles.css', 'text/css'),
}
SESSION_SECONDS = 8 * 60 * 60
BACKUP_SECONDS = 24 * 60 * 60
MAX_NUMBER = 2**53 - 1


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


def current(conn):
    row = conn.execute('SELECT revision, payload FROM stock WHERE id = 1').fetchone()
    return {'revision': row['revision'], 'data': json.loads(row['payload'])} if row else {
        'revision': 0, 'data': None
    }


def encode(data):
    return json.dumps(data, ensure_ascii=False, allow_nan=False)


def make_backup(conn):
    row = conn.execute('SELECT payload FROM stock WHERE id = 1').fetchone()
    require(row is not None, 'Ainda não há dados para copiar.', 409)
    raw = row['payload']
    validate(json.loads(raw))
    cursor = conn.execute('INSERT INTO backups(created, payload, checksum) VALUES (?, ?, ?)',
                          (int(time.time()), raw, token_digest(raw)))
    return cursor.lastrowid


def backup_loop(path, stop):
    while not stop.is_set():
        try:
            with closing(database(path)) as conn, conn:
                conn.execute('BEGIN IMMEDIATE')
                last = conn.execute('SELECT MAX(created) FROM backups').fetchone()[0] or 0
                if current(conn)['data'] is not None and time.time() - last >= BACKUP_SECONDS:
                    make_backup(conn)
        except (sqlite3.Error, ApiError, ValueError) as error:
            print(f'Falha no backup automático: {error}', flush=True)
        stop.wait(60)


def apply_change(user, previous, candidate, action):
    validate(candidate)
    if action == 'initialize':
        require(previous is None, 'O estoque já foi inicializado.', 409)
        require(user['role'] == 'gestor', 'Um gestor deve inicializar o estoque.', 403)
        return candidate

    require(previous is not None, 'O estoque ainda precisa ser inicializado.', 409)
    old_movements = previous['movements']
    old_counts = previous.get('inventories', [])
    movements = candidate['movements']
    counts = candidate.get('inventories', [])
    require(movements[:len(old_movements)] == old_movements and counts[:len(old_counts)] == old_counts,
            'O histórico existente precisa ser preservado.')
    added = movements[len(old_movements):]
    new_counts = counts[len(old_counts):]
    products = previous['products']

    if action == 'movement':
        require(len(added) == 1 and not new_counts)
        movement = added[0]
        require(movement['type'] in ('entrada', 'saida'))
        product = next((p for p in products if p['id'] == movement.get('productId')), None)
        require(product is not None and movement['product'] == product['name'])
        change = movement['quantity'] if movement['type'] == 'entrada' else -movement['quantity']
        expected = [dict(p, stock=p['stock'] + change) if p == product else p for p in products]
        require(candidate['products'] == expected, 'A movimentação precisa corresponder ao novo saldo.')
    else:
        require(user['role'] == 'gestor', 'Esta ação requer perfil de gestor.', 403)
        if action == 'inventory':
            require(len(new_counts) == 1)
            count = new_counts[0]
            product = next((p for p in products if p['id'] == count['productId']), None)
            require(product is not None and count['previous'] == product['stock'] and
                    count['product'] == product['name'])
            difference = count['counted'] - count['previous']
            expected = [dict(p, stock=count['counted']) if p == product else p for p in products]
            require(candidate['products'] == expected)
            require(len(added) == int(difference != 0))
            if added:
                require(added[0]['type'] == 'ajuste' and added[0].get('productId') == product['id'] and
                        added[0]['quantity'] == difference and added[0]['note'] == count['reason'])
        else:
            require(action == 'product' and not new_counts)
            old_by_id = {item['id']: item for item in products}
            new_by_id = {item['id']: item for item in candidate['products']}
            require(old_by_id.keys() <= new_by_id.keys(), 'A exclusão de produtos está bloqueada.')
            changed = [item for identifier, item in new_by_id.items() if old_by_id.get(identifier) != item]
            require(len(changed) <= 1)
            original = old_by_id.get(changed[0]['id']) if changed else None
            difference = changed[0]['stock'] - original['stock'] if original else 0
            require(len(added) == int(difference != 0))
            if added:
                require(added[0]['type'] == 'ajuste' and added[0].get('productId') == original['id'] and
                        added[0]['quantity'] == difference and added[0]['product'] == original['name'])

    for record in [*added, *new_counts]:
        record['date'] = timestamp()
        record['responsible'] = user['name']
    return candidate


class Handler(BaseHTTPRequestHandler):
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

    def payload(self):
        require(self.headers.get_content_type() == 'application/json', 'Envie JSON.', 415)
        size = int(self.headers.get('Content-Length', '0'))
        require(0 < size <= 8 * 1024 * 1024, 'Tamanho de requisição inválido.', 413)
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
        path = urlsplit(self.path).path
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
                result, cookie = self.route(conn, method, path)
            self.reply(result, cookie=cookie)
        except ApiError as error:
            self.reply({'error': error.message}, error.status)
        except (ValueError, OverflowError):
            self.reply({'error': 'Requisição inválida.'}, 400)
        except sqlite3.Error:
            self.reply({'error': 'Banco indisponível. Tente novamente.'}, 503)

    def route(self, conn, method, path):
        if method == 'POST' and path == '/api/login':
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
                        'O estoque mudou. Atualize a página antes de refazer a operação.', 409)
                candidate = apply_change(user, base['data'], body.get('data'), body.get('action'))
                revision = base['revision'] + 1
                conn.execute('INSERT OR REPLACE INTO stock VALUES (1, ?, ?)', (revision, encode(candidate)))
            return {'data': candidate, 'revision': revision}, None
        require(user['role'] == 'gestor', 'Esta ação requer perfil de gestor.', 403)
        if method == 'GET' and path == '/api/backups':
            rows = conn.execute('SELECT id, created FROM backups ORDER BY created DESC, id DESC')
            return [dict(row) for row in rows], None
        if method == 'POST' and path == '/api/backups':
            with conn:
                return {'id': make_backup(conn)}, None
        if method == 'POST' and path == '/api/recovery/preview':
            backup = self.unpack_backup(self.payload().get('backup'))
            return dict(backup, revision=current(conn)['revision']), None
        if method == 'POST' and path == '/api/recovery':
            body = self.payload()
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
                         (revision, encode(backup['data'])))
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
    args = parser.parse_args()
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
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    server.db_path = path
    server.scheme = 'http'
    if args.cert:
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.load_cert_chain(args.cert, args.key)
        server.socket = context.wrap_socket(server.socket, server_side=True)
        server.scheme = 'https'
    stop = Event()
    worker = Thread(target=backup_loop, args=(path, stop), daemon=True)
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
