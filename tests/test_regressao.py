"""Regressões da API compartilhada com dados descartáveis."""

import json
import secrets
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from http.client import HTTPResponse
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Barrier, Lock
from types import SimpleNamespace

from server import Handler, database, initialize, password_digest, record_audit


PRODUCT = {
    'id': 1, 'name': 'Produto de teste', 'sku': 'TEST-001',
    'category': 'Demonstração', 'price': 10.50, 'stock': 7, 'minimum': 2,
}
PASSWORD = 'senha-ficticia-123'


class InMemoryConnection:
    """Transporte em memória para requisições HTTP independentes."""

    def __init__(self, request):
        self.request = BytesIO(request)
        self.response = BytesIO()

    def makefile(self, mode, buffering):
        return self.request

    def sendall(self, data):
        self.response.write(data)


class RegressionHandler(Handler):
    def log_request(self, code='-', size='-'):
        pass


class AccountsMigration(unittest.TestCase):
    def test_conta_antiga_permanece_ativa_apos_migracao(self):
        with TemporaryDirectory() as directory, closing(database(Path(directory) / 'legacy.sqlite3')) as conn:
            with conn:
                conn.execute('''CREATE TABLE users (
                    name TEXT PRIMARY KEY, role TEXT NOT NULL, salt BLOB NOT NULL, password BLOB NOT NULL
                )''')
                conn.execute('INSERT INTO users VALUES (?, ?, ?, ?)', ('legado', 'gestor', b'sal', b'hash'))
            initialize(conn)
            initialize(conn)
            self.assertEqual(tuple(conn.execute('SELECT * FROM users').fetchone()),
                             ('legado', 'gestor', b'sal', b'hash', 1, None))


class StockRegression(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory(prefix='stocklab-regressao-')
        self.addCleanup(directory.cleanup)
        path = Path(directory.name) / 'estoque.sqlite3'
        with closing(database(path)) as conn, conn:
            initialize(conn)
            for name, role in [('gestor-teste', 'gestor'), ('operador-teste', 'operador')]:
                salt = secrets.token_bytes(16)
                conn.execute('INSERT INTO users (name, role, salt, password) VALUES (?, ?, ?, ?)',
                             (name, role, salt, password_digest(PASSWORD, salt)))

        self.server = SimpleNamespace(
            db_path=path, scheme='http', login_lock=Lock(), login_attempts={}, login_cleanup=0,
        )
        self.manager = self.login('gestor-teste')
        self.initial = self.change(self.manager, 0, {
            'action': 'initialize',
            'data': {'products': [PRODUCT], 'movements': [], 'inventories': []},
        })

    def exchange(self, path, body=None, cookie=None, extra_headers=()):
        payload = b'' if body is None else json.dumps(body).encode()
        method = 'GET' if body is None else 'POST'
        headers = [f'{method} {path} HTTP/1.0', 'Host: localhost']
        headers.extend(extra_headers)
        if body is not None:
            headers.extend(['Content-Type: application/json', f'Content-Length: {len(payload)}'])
        if cookie:
            headers.append(f'Cookie: {cookie}')
        request = ('\r\n'.join(headers) + '\r\n\r\n').encode() + payload
        transport = InMemoryConnection(request)
        RegressionHandler(transport, ('127.0.0.1', 0), self.server)
        transport.response.seek(0)
        response_source = SimpleNamespace(makefile=lambda mode: transport.response)
        with closing(HTTPResponse(response_source)) as response:
            response.begin()
            return response.status, response.read(), response.headers

    def request(self, path, body=None, cookie=None):
        status, content, headers = self.exchange(path, body, cookie)
        return status, json.loads(content), headers.get('Set-Cookie')

    def checked_request(self, path, body=None, cookie=None, expected=200):
        status, data, _ = self.request(path, body, cookie)
        self.assertEqual(status, expected, data)
        return data

    def login(self, name):
        status, data, cookie = self.request('/api/login', {'name': name, 'password': PASSWORD})
        self.assertEqual(status, 200, data)
        self.assertIsNotNone(cookie)
        return cookie.split(';', 1)[0]

    def change(self, cookie, revision, operation, expected=200):
        return self.checked_request('/api/stock', {'revision': revision, 'operation': operation},
                                    cookie, expected)

    def test_profile_is_private_and_cannot_change_role(self):
        self.checked_request('/api/profile', expected=401)
        profile = self.checked_request('/api/profile', cookie=self.manager)
        self.assertEqual(profile['displayName'], '')
        self.assertEqual(profile['role'], 'gestor')
        fields = {'displayName': '  Maria  ', 'email': 'maria@example.test'}
        updated = self.checked_request('/api/profile', fields, cookie=self.manager)
        self.assertEqual(updated['displayName'], 'Maria')
        operator = self.login('operador-teste')
        separate = self.checked_request('/api/profile', cookie=operator)
        self.assertEqual(separate['role'], 'operador')
        self.assertEqual(separate['email'], '')
        self.checked_request('/api/profile', {**fields, 'name': 'gestor-teste'}, cookie=operator, expected=400)
        self.assertEqual(self.checked_request('/api/profile', cookie=self.manager), updated)
        self.checked_request('/api/profile', {**fields, 'role': 'operador'}, cookie=self.manager, expected=400)
        self.checked_request('/api/profile', {**fields, 'email': 'inválido'}, cookie=self.manager, expected=400)
        self.assertEqual(self.checked_request('/api/profile', cookie=self.manager), updated)

    def saved_stock(self):
        result = self.checked_request('/api/stock', cookie=self.manager)
        return {key: result[key] for key in ('revision', 'data')}

    @staticmethod
    def movement(quantity):
        return {'action': 'movement', 'productId': PRODUCT['id'],
                'type': 'saida', 'quantity': quantity, 'note': 'Venda de teste'}

    def test_baixa_de_estoque_e_historico(self):
        operator = self.login('operador-teste')
        revision = self.initial['revision']
        error = self.change(operator, revision, self.movement(8), expected=400)
        self.assertIn('estoque disponível', error['error'])
        self.assertEqual(self.saved_stock(), self.initial)

        saved = self.change(operator, revision, self.movement(2))
        self.assertEqual(self.saved_stock(), saved)
        self.assertEqual(saved['data']['products'][0]['stock'], 5)
        movement, = saved['data']['movements']
        self.assertEqual((movement['type'], movement['quantity'], movement['productId'],
                          movement['responsible']), ('saida', 2, PRODUCT['id'], 'operador-teste'))

    def test_edicao_de_preco_persiste_sem_movimentacao(self):
        fields = {key: value for key, value in PRODUCT.items() if key != 'id'}
        fields['price'] = 24.75
        saved = self.change(self.manager, self.initial['revision'], {
            'action': 'product', 'productId': PRODUCT['id'], 'fields': fields,
        })
        self.assertEqual(self.saved_stock(), saved)
        self.assertEqual(saved['data']['products'], [dict(PRODUCT, price=24.75)])
        self.assertEqual(saved['data']['movements'], [])

    def test_concorrencia_da_mesma_revisao(self):
        operator = self.login('operador-teste')
        revision = self.initial['revision']
        start = Barrier(2, timeout=5)

        def submit(cookie, quantity):
            start.wait()
            return self.request('/api/stock', {
                'revision': revision, 'operation': self.movement(quantity),
            }, cookie)

        with ThreadPoolExecutor(max_workers=2) as pool:
            first = pool.submit(submit, self.manager, 1)
            second = pool.submit(submit, operator, 2)
            first_response = first.result()
            responses = sorted((first_response, second.result()), key=lambda response: response[0])

        self.assertEqual([result[0] for result in responses], [200, 409], responses)
        saved = self.saved_stock()
        self.assertEqual(saved, responses[0][1])
        self.assertEqual(saved['revision'], revision + 1)
        movement, = saved['data']['movements']
        quantity = 1 if first_response[0] == 200 else 2
        self.assertEqual(movement['quantity'], quantity)
        self.assertEqual(saved['data']['products'][0]['stock'], PRODUCT['stock'] - quantity)

    def test_restauracao_de_backup_com_copia_de_seguranca(self):
        backup = self.checked_request('/api/backups', {}, self.manager)
        path = f"/api/backups/{backup['id']}"
        preview = self.checked_request(path, cookie=self.manager)
        self.assertEqual(preview['data'], self.initial['data'])

        changed = self.change(self.manager, preview['revision'], self.movement(3))
        self.checked_request(path, {'revision': preview['revision']}, self.manager, expected=409)
        self.assertEqual(self.saved_stock(), changed)

        restored = self.checked_request(path, {'revision': changed['revision']}, self.manager)
        self.assertEqual(restored['revision'], changed['revision'] + 1)
        self.assertEqual(restored['data'], self.initial['data'])
        self.assertEqual(self.saved_stock(), restored)

        backups = self.checked_request('/api/backups', cookie=self.manager)
        safety_backup, = [item for item in backups if item['id'] != backup['id']]
        safety_copy = self.checked_request(f"/api/backups/{safety_backup['id']}", cookie=self.manager)
        self.assertEqual(safety_copy['data'], changed['data'])

    def test_rotas_privadas_sessao_expirada_e_logout(self):
        def redirected(path, destination, cookie=None):
            status, _, headers = self.exchange(path, cookie=cookie)
            self.assertEqual((status, headers.get('Location')), (303, destination))

        redirected('/', '/login')
        self.assertEqual(self.checked_request('/api/health'), {'status': 'online'})
        redirected('/login/', '/login')
        redirected('/cadastro/', '/cadastro')
        redirected('/estoque', '/login')
        redirected('/backups', '/login')
        self.assertEqual(self.exchange('/login')[0], 200)
        self.assertEqual(self.exchange('/cadastro')[0], 200)
        self.checked_request('/api/login', {'name': 'gestor-teste', 'password': 'errada'}, expected=401)
        redirected('/login', '/estoque', self.manager)
        redirected('/cadastro', '/estoque', self.manager)
        self.assertEqual(self.exchange('/backups', cookie=self.manager)[0], 200)
        operator = self.login('operador-teste')
        redirected('/backups', '/estoque', operator)
        self.checked_request('/api/backups', cookie=operator, expected=403)
        self.checked_request('/api/logout', {}, operator)
        redirected('/estoque', '/login', operator)
        self.checked_request('/api/stock', cookie=operator, expected=401)
        with closing(database(self.server.db_path)) as conn, conn:
            conn.execute('UPDATE sessions SET expires = 0')
        redirected('/backups', '/login', self.manager)
        self.checked_request('/api/stock', cookie=self.manager, expected=401)

    def test_cadastro_aberto_e_login_por_nome_ou_gmail(self):
        name = 'nova-operadora'
        email = 'nova.operadora@gmail.com'
        fields = {'name': name, 'email': email.upper(), 'password': PASSWORD}
        self.checked_request('/api/register', {**fields, 'role': 'gestor'}, expected=400)
        self.checked_request('/api/register', fields)
        self.checked_request('/api/register', fields, expected=409)
        self.checked_request('/api/register', {**fields, 'name': 'outra-pessoa', 'email': email}, expected=409)
        self.checked_request('/api/invitations', {'name': name}, self.manager, expected=404)
        pending = self.login(name)
        self.checked_request('/api/access/request', {}, pending)
        requests = self.checked_request('/api/users', cookie=self.manager)
        code = next(user['requestCode'] for user in requests if user['name'] == name)
        self.checked_request('/api/access/approve', {'name': name, 'code': code}, self.manager)
        for identifier in (name, email.upper()):
            cookie = self.login(identifier)
            stock = self.checked_request('/api/stock', cookie=cookie)
            self.assertEqual(stock['user'], {'name': name, 'role': 'operador'})
            self.checked_request('/api/backups', cookie=cookie, expected=403)
        profile = self.checked_request('/api/profile', cookie=cookie)
        self.assertEqual(profile['email'], email)
        self.checked_request('/api/profile', {'displayName': name, 'email': 'contato@example.test'}, cookie)
        self.checked_request('/api/users/state', {'name': name, 'active': False}, self.manager)
        self.checked_request('/api/login', {'name': email, 'password': PASSWORD}, expected=401)

    def test_cadastro_exige_gmail_valido(self):
        fields = {'name': 'novo-operador', 'password': PASSWORD, 'email': 'operador@gmail.com'}
        for email in ('operador@example.com', 'operador@gmail.com.example', 'operador..teste@gmail.com'):
            with self.subTest(email=email):
                self.checked_request('/api/register', {**fields, 'email': email}, expected=400)
        self.checked_request('/api/register', {**fields, 'code': 'convite-antigo'}, expected=400)

    def test_politica_de_senha_no_cadastro_e_login(self):
        fields = {'name': 'invalida', 'email': 'senha.invalida@gmail.com'}
        for invalid in ('', 'x' * 11, 'x' * 1025):
            self.checked_request('/api/register', dict(fields, password=invalid), expected=400)
        for name, password in [('minima', 'x' * 12), ('longa', 'á' * 300)]:
            with self.subTest(name=name):
                fields = {'name': name, 'email': f'senha.{name}@gmail.com'}
                self.checked_request('/api/register', dict(fields, password=password))
                status, user, _ = self.request('/api/login', {'name': name, 'password': password})
                self.assertEqual(status, 200, user)
                self.assertEqual(user, {'name': name, 'role': 'operador'})

    def test_cabecalhos_e_origem_das_requisicoes(self):
        for scheme, transport_header in [('http', None), ('https', 'max-age=31536000')]:
            self.server.scheme = scheme
            for path in ('/', '/login', '/api/health', '/api/stock'):
                status, _, headers = self.exchange(path)
                self.assertIn(status, (200, 303, 401))
                self.assertEqual(headers['Cache-Control'], 'no-store')
                self.assertEqual(headers['X-Frame-Options'], 'DENY')
                self.assertEqual(headers['Referrer-Policy'], 'no-referrer')
                self.assertEqual(headers['X-Content-Type-Options'], 'nosniff')
                self.assertIn("frame-ancestors 'none'", headers['Content-Security-Policy'])
                self.assertEqual(headers['Strict-Transport-Security'], transport_header)

        self.server.scheme = 'http'
        for header in ('Origin: https://example.test', 'Sec-Fetch-Site: cross-site'):
            status, _, _ = self.exchange('/api/logout', {}, self.manager, (header,))
            self.assertEqual(status, 403)
        self.checked_request('/api/users', cookie=self.manager)

        self.server.scheme = 'https'
        status, _, headers = self.exchange('/api/login', {'name': 'gestor-teste', 'password': PASSWORD})
        self.assertEqual(status, 200)
        for flag in ('HttpOnly', 'SameSite=Strict', 'Secure'):
            self.assertIn(flag, headers['Set-Cookie'])

    def test_acesso_de_novo_operador_depende_de_aprovacao_do_gestor(self):
        name = 'operador-pendente'
        self.checked_request('/api/register', {'name': name, 'email': 'pendente.stocklab@gmail.com',
                                               'password': PASSWORD})
        operator = self.login(name)
        access = '/api/access'
        self.assertEqual(self.checked_request(access, cookie=operator),
                         {'name': name, 'approved': False, 'requested': False})
        self.assertEqual(self.exchange('/estoque', cookie=operator)[2].get('Location'), '/login')
        self.assertEqual(self.exchange('/cadastro', cookie=operator)[2].get('Location'), '/login')
        self.assertEqual(self.exchange('/login', cookie=operator)[0], 200)
        self.checked_request('/api/stock', cookie=operator, expected=403)
        self.checked_request('/api/profile', cookie=operator, expected=403)
        self.checked_request(f'{access}/request', {}, operator)
        self.checked_request(f'{access}/request', {}, operator)
        self.assertEqual(self.checked_request(access, cookie=operator),
                         {'name': name, 'approved': False, 'requested': True})
        account = next(user for user in self.checked_request('/api/users', cookie=self.manager)
                       if user['name'] == name)
        code = account['requestCode']
        self.assertRegex(code, r'^[A-F0-9]{8}$')
        self.checked_request(f'{access}/approve', {'name': name, 'code': code}, operator, expected=403)
        self.checked_request(f'{access}/approve', {'name': 'outro', 'code': code}, self.manager, expected=409)
        self.checked_request(f'{access}/approve', {'name': name, 'code': code}, self.manager)
        self.checked_request(f'{access}/approve', {'name': name, 'code': code}, self.manager, expected=409)
        self.assertEqual(self.checked_request(access, cookie=operator),
                         {'name': name, 'approved': True, 'requested': False})
        stock = self.checked_request('/api/stock', cookie=operator)
        self.assertEqual(stock['user']['role'], 'operador')
        self.checked_request('/api/backups', cookie=operator, expected=403)
        audit = self.checked_request('/api/audit', cookie=self.manager)
        self.assertEqual([event['action'] for event in audit['events'][:3]],
                         ['account.access_approved', 'account.access_requested', 'account.register'])
        self.assertNotIn(code, json.dumps(audit))

    def test_gestao_de_operadores_revoga_sessoes_e_preserva_a_conta(self):
        name = 'operador-teste'
        operator = self.login(name)
        another_session = self.login(name)
        self.assertEqual(self.exchange('/usuarios')[2].get('Location'), '/login')
        self.assertEqual(self.exchange('/usuarios', cookie=operator)[2].get('Location'), '/estoque')
        self.assertEqual(self.exchange('/usuarios', cookie=self.manager)[0], 200)
        self.checked_request('/api/users', cookie=operator, expected=403)
        inactive = {'name': name, 'active': False}
        self.checked_request('/api/users/state', inactive, operator, expected=403)
        self.checked_request('/api/users/state', {'name': 'gestor-teste', 'active': False},
                             self.manager, expected=403)
        self.assertEqual(self.checked_request('/api/users', cookie=self.manager), [
            {'name': 'gestor-teste', 'role': 'gestor', 'active': True},
            {'name': name, 'role': 'operador', 'active': True},
        ])
        self.checked_request('/api/users/state', inactive, self.manager)
        for cookie in (operator, another_session):
            self.checked_request('/api/stock', cookie=cookie, expected=401)
        self.checked_request('/api/login', {'name': name, 'password': PASSWORD}, expected=401)
        self.assertIn({'name': name, 'role': 'operador', 'active': False},
                      self.checked_request('/api/users', cookie=self.manager))
        self.checked_request('/api/users/state', dict(inactive, active=True), self.manager)
        self.checked_request('/api/stock', cookie=operator, expected=401)
        self.checked_request('/api/stock', cookie=self.login(name))

    def test_auditoria_registra_operacoes_confirmadas_e_preserva_historico(self):
        self.assertEqual(self.exchange('/auditoria')[2].get('Location'), '/login')
        self.assertEqual(self.exchange('/auditoria', cookie=self.manager)[0], 200)
        operator = self.login('operador-teste')
        self.checked_request('/api/audit', cookie=operator, expected=403)
        self.assertEqual(self.exchange('/auditoria', cookie=operator)[2].get('Location'), '/estoque')

        backup = self.checked_request('/api/backups', {}, self.manager)
        path = f"/api/backups/{backup['id']}"
        fields = {key: value for key, value in PRODUCT.items() if key != 'id'}
        operation = {'action': 'product', 'productId': PRODUCT['id'],
                     'fields': dict(fields, price=24.75, active=False)}
        saved = self.change(self.manager, self.initial['revision'], operation)
        unchanged = self.change(self.manager, saved['revision'], operation)
        self.change(self.manager, saved['revision'], operation, expected=409)
        self.checked_request(path, {'revision': saved['revision']}, self.manager, expected=409)
        self.checked_request(path, {'revision': unchanged['revision']}, self.manager)
        self.assertEqual(self.saved_stock()['data'], self.initial['data'])

        name = 'auditoria-operador'
        email = 'auditoria.operador@gmail.com'
        self.checked_request('/api/register', {'name': name, 'email': email, 'password': PASSWORD})
        state = {'name': name, 'active': False}
        self.checked_request('/api/users/state', state, self.manager)
        self.checked_request('/api/users/state', state, self.manager)

        audit = self.checked_request('/api/audit', cookie=self.manager)
        expected = [
            ('account.state', 'gestor-teste', name, {'active': False}),
            ('account.register', name, name, {'role': 'operador'}),
            ('backup.restore', 'gestor-teste', str(backup['id']), {}),
            ('product.state', 'gestor-teste', '1', {'before': True, 'after': False}),
            ('product.price', 'gestor-teste', '1', {'before': 10.50, 'after': 24.75}),
            ('backup.create', 'gestor-teste', str(backup['id']), {}),
        ]
        self.assertEqual([(event['action'], event['actor'], event['target'], event['details'])
                          for event in audit['events']], expected)
        self.assertTrue(all(event['occurred_at'].endswith('+00:00') for event in audit['events']))
        self.assertNotIn(PASSWORD, json.dumps(audit))
        self.assertNotIn(email, json.dumps(audit))

    def test_auditoria_pagina_sem_duplicar_registros(self):
        with closing(database(self.server.db_path)) as conn, conn:
            for item in range(26):
                record_audit(conn, 'gestor-teste', 'backup.create', item)
        result = self.checked_request('/api/audit', cookie=self.manager)
        self.assertEqual(len(result['events']), 25)
        self.assertEqual(result['events'][-1]['id'], result['next'])
        next_page = self.checked_request(f"/api/audit?before={result['next']}", cookie=self.manager)
        self.assertEqual([event['id'] for event in next_page['events']], [1])
        self.assertIsNone(next_page['next'])
