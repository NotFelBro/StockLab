'use strict';

const http = require('node:http');
const {createHash, randomBytes, randomUUID, scrypt, timingSafeEqual} = require('node:crypto');
const {mkdirSync, readFileSync, renameSync, rmSync, writeFileSync} = require('node:fs');
const {homedir, networkInterfaces} = require('node:os');
const {dirname, join, resolve} = require('node:path');
const {isDeepStrictEqual, promisify} = require('node:util');
const {validStock} = require('../shared/stock-data.js');

const network = process.argv.includes('--rede');
const host = network ? '0.0.0.0' : '127.0.0.1';
const port = Number(process.env.STOCKLAB_PORT ?? 8000);
const stockFile = resolve(process.env.STOCKLAB_STOCK_FILE ??
  join(homedir(), '.stocklab', 'estoque-compartilhado.json'));
const accountsFile = resolve(process.env.STOCKLAB_ACCOUNTS_FILE ?? stockFile + '.accounts');
const hashPassword = promisify(scrypt);
const sessionSeconds = 8 * 60 * 60;
const presenceTimeout = 20000;
const sessions = new Map();
const loginAttempts = new Map();
const sizeLimit = 32 * 1024 * 1024;
const addresses = Object.values(networkInterfaces()).flat()
  .filter(address => address.family === 'IPv4' && !address.internal)
  .map(address => address.address);
const acceptedHosts = new Set(['127.0.0.1', 'localhost', ...(network ? addresses : [])]);
const projectRoot = resolve(__dirname, '../..');
const assets = new Map();
for (const [file, mime, oldUrl] of [
  ['src/client/app.js', 'text/javascript; charset=utf-8', '/app.js'],
  ['src/client/auth.js', 'text/javascript; charset=utf-8', '/auth.js'],
  ['src/client/styles.css', 'text/css; charset=utf-8', '/styles.css'],
  ['src/shared/stock-data.js', 'text/javascript; charset=utf-8', '/stock-data.js'],
  ['assets/wallpaper/painel-logistico.webp', 'image/webp'],
  ['assets/wallpaper/painel-logistico-claro.webp', 'image/webp'],
]) {
  const asset = {path: join(projectRoot, file), mime};
  assets.set('/' + file, asset);
  if (oldUrl) assets.set(oldUrl, asset);
}
const index = readFileSync(join(projectRoot, 'index.html'), 'utf8')
  .replace('<html lang="pt-BR">', '<html lang="pt-BR" data-stock-mode="shared">');
const authPage = readFileSync(join(projectRoot, 'src/client/auth.html'), 'utf8');

function loadAccountStore() {
  try {
    const stored = JSON.parse(readFileSync(accountsFile, 'utf8'));
    return Array.isArray(stored) ? {users: new Map(stored), audit: []}
      : {users: new Map(stored.users), audit: stored.audit ?? []};
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return {users: new Map(), audit: []};
  }
}

function sessionToken(request) {
  return /(?:^|; *)stocklab_session=([a-f0-9]{64})(?:;|$)/.exec(request.headers.cookie ?? '')?.[1];
}

function sessionUser(request) {
  const token = sessionToken(request);
  const session = sessions.get(token);
  const account = accounts.get(session?.username);
  if (session?.expiry > Date.now() && account && account.active !== false) {
    return publicUser(session.username, account);
  }
  if (token) sessions.delete(token);
  return null;
}

function redirect(response, path) {
  response.writeHead(303, {Location: path, 'Cache-Control': 'no-store'});
  response.end();
}

function loadStock() {
  let raw;
  try {
    raw = readFileSync(stockFile, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return {revision: 0, data: {products: [], movements: [], inventories: []}};
  }
  const snapshot = JSON.parse(raw);
  if (!Number.isSafeInteger(snapshot.revision) || snapshot.revision < 0 || !validStock(snapshot.data)) {
    throw new Error('O arquivo do estoque compartilhado está inválido.');
  }
  return snapshot;
}

function saveJson(file, data) {
  mkdirSync(dirname(file), {recursive: true, mode: 0o700});
  const temporary = file + '.' + randomUUID() + '.tmp';
  try {
    writeFileSync(temporary, JSON.stringify(data), {mode: 0o600, flag: 'wx', flush: true});
    renameSync(temporary, file);
  } finally {
    rmSync(temporary, {force: true});
  }
}

function send(response, status, body, type = 'application/json; charset=utf-8') {
  response.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' https:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  });
  response.end(type.startsWith('application/json') ? JSON.stringify(body) : body);
}

async function readJson(request, limit = sizeLimit) {
  if (request.headers['content-type']?.split(';')[0] !== 'application/json') {
    throw Object.assign(new Error('Envie o conteúdo em JSON.'), {status: 415});
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size <= limit) chunks.push(chunk);
  }
  if (size > limit) throw Object.assign(new Error('O arquivo é muito grande.'), {status: 413});
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('O JSON enviado é inválido.'), {status: 400});
  }
}

const accountStore = loadAccountStore();
let accounts = accountStore.users;
let accountAudit = accountStore.audit;

function publicUser(username, account) {
  return {username, role: account.role ?? 'operador', active: account.active !== false,
    displayName: account.displayName ?? username, avatarId: account.avatarId ?? null};
}

function validGmail(email) {
  return email.length <= 254 && /^[a-z0-9]+(?:\.[a-z0-9]+)*(?:\+[a-z0-9._-]+)?@gmail\.com$/.test(email);
}

function accountForGmail(gmail) {
  for (const [username, account] of accounts) {
    if (account.loginEmail === gmail) return username;
  }
  return null;
}

const normalizeLoginName = name => name.trim().normalize('NFC').toLowerCase();

function nameOwners(identifier, store = accounts) {
  return [...store].filter(([username, account]) =>
    username === identifier || normalizeLoginName(account.displayName ?? '') === identifier
  ).map(([username]) => username);
}

function resolveLogin(identifier) {
  if (validGmail(identifier)) return accountForGmail(identifier);
  if (accounts.has(identifier)) return identifier;
  const owners = nameOwners(identifier);
  return owners.length === 1 ? owners[0] : null;
}

function auditEvent(actor, action, target, detail) {
  return {id: randomUUID(), date: new Date().toISOString(), actor, action, target, detail};
}

function saveAccounts(updated, event) {
  const audit = event ? [...accountAudit, event] : accountAudit;
  saveJson(accountsFile, {users: [...updated], audit});
  accounts = updated;
  accountAudit = audit;
}

async function provisionAccounts() {
  const definitions = JSON.parse(readFileSync(0, 'utf8'));
  const updated = new Map(accounts);
  for (const {username, password, role} of definitions) {
    if (!/^[a-z0-9._-]{3,60}$/.test(username) || !['gestor', 'operador'].includes(role) ||
        typeof password !== 'string' || password.length === 0 || password.length > 128) {
      throw new Error('Usuário, senha ou perfil inválido.');
    }
    if (!updated.has(username) && nameOwners(username, updated).length) {
      throw new Error('Esse nome de usuário já está em uso.');
    }
    const salt = randomBytes(16).toString('hex');
    const hash = await hashPassword(password, salt, 64);
    updated.set(username, {...updated.get(username), salt, hash: hash.toString('hex'), role, active: true});
  }
  saveAccounts(updated);
  console.log('Contas provisionadas.');
}

async function authenticate(request, response, registering) {
  const now = Date.now();
  for (const [address, attempt] of loginAttempts) {
    if (attempt.expires <= now) loginAttempts.delete(address);
  }
  for (const [token, session] of sessions) {
    if (session.expiry <= now) sessions.delete(token);
  }
  const address = request.socket.remoteAddress;
  const rate = loginAttempts.get(address) ?? {count: 0, expires: now + 60000};
  if (rate.count >= 8) return send(response, 429, {error: 'Muitas tentativas. Aguarde um minuto.'});
  rate.count++;
  loginAttempts.set(address, rate);

  const input = await readJson(request, 8192);
  const identifier = typeof input?.username === 'string' ? normalizeLoginName(input.username) : '';
  const password = input?.password;
  const validIdentifier = registering ? /^[a-z0-9._-]{3,60}$/.test(identifier)
    : validGmail(identifier) || (identifier.length > 0 && identifier.length <= 80 && !identifier.includes('@'));
  if (!validIdentifier || typeof password !== 'string' ||
      password.length === 0 || password.length > 128) {
    return send(response, 400, {error: registering ? 'Informe um usuário válido e preencha a senha.'
      : 'Informe um usuário ou Gmail válido e preencha a senha.'});
  }
  const username = registering ? identifier : resolveLogin(identifier);
  const gmail = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : '';
  if (registering && !validGmail(gmail)) return send(response, 400, {error: 'Informe um Gmail fictício válido.'});
  const account = accounts.get(username);
  const salt = !registering && account ? account.salt : randomBytes(16).toString('hex');
  const hash = await hashPassword(password, salt, 64);
  if (registering) {
    if (nameOwners(username).length) return send(response, 409, {error: 'Esse nome de usuário já está em uso.'});
    if (accountForGmail(gmail)) return send(response, 409, {error: 'Esse Gmail já está em uso.'});
    const updated = new Map(accounts);
    updated.set(username, {salt, hash: hash.toString('hex'), role: 'operador', active: false,
      pending: true, email: gmail, loginEmail: gmail});
    saveAccounts(updated, auditEvent(username, 'Cadastro solicitado', username, 'Aguardando aprovação do gestor'));
    return send(response, 201, {pending: true});
  } else if (!account || !timingSafeEqual(hash, Buffer.from(account.hash, 'hex'))) {
    return send(response, 401, {error: 'Usuário, Gmail ou senha inválidos.'});
  }
  const currentAccount = accounts.get(username);
  if (currentAccount?.hash !== account.hash || resolveLogin(identifier) !== username) {
    return send(response, 401, {error: 'Usuário, Gmail ou senha inválidos.'});
  }
  if (currentAccount.active === false) return send(response, 403, {error: 'Conta sem acesso. Solicite a liberação ao gestor.'});
  sessions.delete(sessionToken(request));
  const token = randomBytes(32).toString('hex');
  sessions.set(token, {username, expiry: Date.now() + sessionSeconds * 1000, tabs: new Map()});
  response.setHeader('Set-Cookie', `stocklab_session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${sessionSeconds}`);
  return send(response, 200, {ok: true});
}

let snapshot = loadStock();

function stockResponse(response, user) {
  return send(response, 200, {revision: snapshot.revision, data: snapshot.data, user});
}

function saveSnapshot(data, replace, events = []) {
  const next = {revision: snapshot.revision + 1, data, audit: [...(snapshot.audit ?? []), ...events]};
  const previous = replace ? snapshot.data : snapshot.previous;
  if (previous) next.previous = previous;
  saveJson(stockFile, next);
  snapshot = next;
}

function registerMovement(input, user) {
  const {productId, type, quantity, note} = input ?? {};
  const product = snapshot.data.products.find(item => item.id === productId);
  if (!product || product.active === false || !['entrada', 'saida'].includes(type) ||
      !Number.isSafeInteger(quantity) || quantity < 1 || typeof note !== 'string' || note.length > 80) {
    throw Object.assign(new Error('Movimentação inválida.'), {status: 400});
  }
  const stock = product.stock + (type === 'saida' ? -quantity : quantity);
  if (!Number.isSafeInteger(stock) || stock < 0) {
    throw Object.assign(new Error('A quantidade solicitada não é compatível com o saldo disponível.'), {status: 400});
  }
  const id = snapshot.data.movements.reduce((max, movement) => Math.max(max, movement.id), 0) + 1;
  if (!Number.isSafeInteger(id)) throw Object.assign(new Error('Limite de movimentações atingido.'), {status: 400});
  const movement = {id, productId, product: product.name, type, quantity, note,
    date: new Date().toISOString(), responsible: user.username};
  saveSnapshot({
    ...snapshot.data,
    products: snapshot.data.products.map(item => item === product ? {...item, stock} : item),
    movements: [...snapshot.data.movements, movement],
  }, false, [auditEvent(user.username, 'Movimentação de estoque', product.name,
    `${type === 'saida' ? 'Saída' : 'Entrada'} de ${quantity} unidade(s)`)]);
}

function stockAudit(data, user, replace) {
  if (replace) return [auditEvent(user.username, 'Restauração de backup', 'Estoque', 'Substituição do estoque pela cópia revisada')];
  const previous = new Map(snapshot.data.products.map(product => [product.id, product]));
  const events = [];
  for (const product of data.products) {
    const old = previous.get(product.id);
    previous.delete(product.id);
    if (isDeepStrictEqual(old, product)) continue;
    const changes = [];
    if (old && old.price !== product.price) changes.push(`Preço: ${old.price} → ${product.price}`);
    if (old && (old.active !== false) !== (product.active !== false)) {
      changes.push(product.active === false ? 'Produto inativado' : 'Produto reativado');
    }
    events.push(auditEvent(user.username, old ? 'Edição de produto' : 'Cadastro de produto', product.name,
      changes.join(' · ') || (old ? 'Dados do produto atualizados' : 'Produto adicionado ao catálogo')));
  }
  for (const product of previous.values()) {
    events.push(auditEvent(user.username, 'Alteração de catálogo', product.name, 'Cadastro removido do conjunto enviado'));
  }
  if (!isDeepStrictEqual(data.inventories ?? [], snapshot.data.inventories ?? [])) {
    events.push(auditEvent(user.username, 'Inventário', 'Estoque', 'Contagem de inventário atualizada'));
  }
  return events;
}

function requireAccount(request, manager = false) {
  const user = sessionUser(request);
  if (!user) throw Object.assign(new Error('Entre para acessar o estoque compartilhado.'), {status: 401});
  if (manager && user.role !== 'gestor') {
    throw Object.assign(new Error('Operação reservada ao gestor.'), {status: 403});
  }
  return user;
}

function profile(user) {
  const account = accounts.get(user.username);
  return {...user, email: account.loginEmail ?? account.email ?? ''};
}

async function updateProfile(request) {
  const input = await readJson(request, 160 * 1024);
  let user = requireAccount(request);
  const displayName = typeof input?.displayName === 'string' ? input.displayName.trim() : null;
  const email = typeof input?.email === 'string' ? input.email.trim() : null;
  if (!input || Object.keys(input).some(key => !['displayName', 'email', 'avatar', 'currentPassword', 'newPassword'].includes(key)) ||
      displayName === null || displayName.length > 80 ||
      email === null || email.length > 254 || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    throw Object.assign(new Error('Informe um nome de exibição e um e-mail válidos.'), {status: 400});
  }
  const changes = {displayName, email};
  if (input.avatar !== undefined) {
    const encoded = input.avatar;
    if (encoded === null) {
      Object.assign(changes, {avatar: null, avatarId: null});
    } else {
      const bytes = typeof encoded === 'string' && encoded.length <= 136536 &&
        /^[A-Za-z0-9+/]+={0,2}$/.test(encoded) ? Buffer.from(encoded, 'base64') : null;
      if (!bytes || bytes.length < 4 || bytes.length > 100 * 1024 ||
          bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255 ||
          bytes[bytes.length - 2] !== 255 || bytes[bytes.length - 1] !== 217) {
        throw Object.assign(new Error('Envie uma foto JPEG válida de até 100 KB.'), {status: 400});
      }
      Object.assign(changes, {avatar: bytes.toString('base64'),
        avatarId: createHash('sha256').update(bytes).digest('hex').slice(0, 16)});
    }
  }
  const changePassword = input.currentPassword !== undefined || input.newPassword !== undefined;
  if (changePassword) {
    const {currentPassword, newPassword} = input;
    if (typeof currentPassword !== 'string' || currentPassword.length < 1 || currentPassword.length > 128 ||
        typeof newPassword !== 'string' || newPassword.length < 1 || newPassword.length > 128) {
      throw Object.assign(new Error('Informe a senha atual e uma nova senha de até 128 caracteres.'), {status: 400});
    }
    const account = accounts.get(user.username);
    const currentHash = await hashPassword(currentPassword, account.salt, 64);
    if (!timingSafeEqual(currentHash, Buffer.from(account.hash, 'hex'))) {
      throw Object.assign(new Error('A senha atual está incorreta.'), {status: 400});
    }
    changes.salt = randomBytes(16).toString('hex');
    changes.hash = (await hashPassword(newPassword, changes.salt, 64)).toString('hex');
    user = requireAccount(request);
    if (accounts.get(user.username).hash !== account.hash) {
      throw Object.assign(new Error('A senha já foi alterada. Tente novamente.'), {status: 409});
    }
  }
  const updated = new Map(accounts);
  const account = updated.get(user.username);
  const loginName = normalizeLoginName(displayName);
  if (loginName && loginName !== normalizeLoginName(account.displayName ?? '')) {
    if (loginName.includes('@')) {
      throw Object.assign(new Error('Use um nome de exibição sem @.'), {status: 400});
    }
    if (nameOwners(loginName).some(username => username !== user.username)) {
      throw Object.assign(new Error('Esse nome já está em uso para entrar em outra conta.'), {status: 409});
    }
  }
  const gmail = email.toLowerCase();
  if (validGmail(gmail)) {
    const owner = accountForGmail(gmail);
    if (owner && owner !== user.username) {
      throw Object.assign(new Error('Esse Gmail já está em uso.'), {status: 409});
    }
    Object.assign(changes, {email: gmail, loginEmail: gmail});
  } else if (!email) {
    changes.loginEmail = null;
  } else if (email !== account.email || account.loginEmail) {
    throw Object.assign(new Error('Informe um Gmail fictício válido.'), {status: 400});
  }
  updated.set(user.username, {...account, ...changes});
  saveAccounts(updated);
  if (changePassword) {
    const currentToken = sessionToken(request);
    for (const [token, session] of sessions) {
      if (session.username === user.username && token !== currentToken) sessions.delete(token);
    }
  }
  return profile(publicUser(user.username, updated.get(user.username)));
}

function onlineUsers(now = Date.now()) {
  const online = new Set();
  for (const session of sessions.values()) {
    if (session.expiry > now && [...session.tabs.values()].some(expiry => expiry > now)) {
      online.add(session.username);
    }
  }
  return online;
}

async function updatePresence(request) {
  requireAccount(request);
  const input = await readJson(request, 1024);
  const user = requireAccount(request);
  const {tab, open, list} = input ?? {};
  if (typeof tab !== 'string' || !/^[a-f0-9]{32}$/.test(tab) || typeof open !== 'boolean') {
    throw Object.assign(new Error('Estado de presença inválido.'), {status: 400});
  }
  const {tabs} = sessions.get(sessionToken(request));
  const now = Date.now();
  for (const [id, expiry] of tabs) {
    if (expiry <= now) tabs.delete(id);
  }
  if (open) {
    tabs.delete(tab);
    if (tabs.size >= 32) tabs.delete(tabs.keys().next().value);
    tabs.set(tab, now + presenceTimeout);
  } else {
    tabs.delete(tab);
  }
  if (list !== true || user.role !== 'gestor') return {online: open};
  const online = onlineUsers(now);
  const users = [...accounts].map(([username, account]) => {
    const {displayName, avatarId} = publicUser(username, account);
    return {username, displayName, avatarId, online: online.has(username)};
  });
  return {online: open, users};
}

function listUsers() {
  const pending = new Set();
  const online = onlineUsers();
  for (const event of accountAudit) {
    if (event.action === 'Cadastro solicitado') pending.add(event.target);
    if (event.action === 'Operador ativado' || event.action === 'Operador inativado') pending.delete(event.target);
  }
  return [...accounts].map(([username, account]) => ({
    ...publicUser(username, account),
    online: online.has(username),
    pending: account.active === false && (account.pending ?? pending.has(username)),
  })).sort((a, b) => a.username.localeCompare(b.username, 'pt-BR'));
}

async function updateOperator(request) {
  requireAccount(request, true);
  const input = await readJson(request, 8192);
  const actor = requireAccount(request, true);
  const {username, active} = input ?? {};
  const account = accounts.get(username);
  if (!account || (account.role ?? 'operador') !== 'operador') {
    throw Object.assign(new Error('Conta de operador não encontrada.'), {status: 404});
  }
  if (typeof active !== 'boolean' || Object.keys(input).length !== 2) {
    throw Object.assign(new Error('Estado de conta inválido.'), {status: 400});
  }
  if ((account.active !== false) !== active) {
    const updated = new Map(accounts);
    updated.set(username, {...account, active, pending: false});
    saveAccounts(updated, auditEvent(actor.username, active ? 'Operador ativado' : 'Operador inativado',
      username, active ? 'Acesso concedido ao operador' : 'Acesso revogado e sessões encerradas'));
    if (!active) {
      for (const [token, session] of sessions) {
        if (session.username === username) sessions.delete(token);
      }
    }
  }
  return publicUser(username, accounts.get(username));
}

function listAudit(before) {
  const events = [...accountAudit, ...(snapshot.audit ?? [])].sort(
    (a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  const offset = before ? events.findIndex(event => event.id === before) + 1 : 0;
  if (before && !offset) throw Object.assign(new Error('Página de auditoria inválida.'), {status: 400});
  const page = events.slice(offset, offset + 25);
  return {events: page, next: offset + page.length < events.length ? page.at(-1).id : null};
}

const server = http.createServer(async (request, response) => {
  try {
    const origin = new URL('http://' + request.headers.host);
    if (!acceptedHosts.has(origin.hostname) || Number(origin.port || 80) !== port ||
        request.headers.origin && request.headers.origin !== origin.origin ||
        request.headers['sec-fetch-site'] === 'cross-site' && request.method === 'POST') {
      return send(response, 403, {error: 'Origem não permitida.'});
    }
    const url = new URL(request.url, origin);
    if (request.method === 'POST' && ['/api/login', '/api/cadastro'].includes(url.pathname)) {
      return await authenticate(request, response, url.pathname === '/api/cadastro');
    }
    if (request.method === 'POST' && url.pathname === '/api/logout') {
      sessions.delete(sessionToken(request));
      response.setHeader('Set-Cookie', 'stocklab_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0');
      return send(response, 200, {ok: true});
    }
    const user = sessionUser(request);
    if (request.method === 'POST' && url.pathname === '/api/presence') {
      return send(response, 200, await updatePresence(request));
    }
    if (request.method === 'GET' && url.pathname === '/api/avatar') {
      const viewer = requireAccount(request);
      const username = url.searchParams.get('user') ?? viewer.username;
      if (username !== viewer.username && viewer.role !== 'gestor') {
        return send(response, 403, {error: 'Foto de perfil indisponível.'});
      }
      const avatar = accounts.get(username)?.avatar;
      if (!avatar) return send(response, 404, {error: 'Foto de perfil indisponível.'});
      return send(response, 200, Buffer.from(avatar, 'base64'), 'image/jpeg');
    }
    if (request.method === 'GET' && url.pathname === '/api/profile') {
      return send(response, 200, profile(requireAccount(request)));
    }
    if (request.method === 'POST' && url.pathname === '/api/profile') {
      requireAccount(request);
      return send(response, 200, await updateProfile(request));
    }
    if (request.method === 'GET' && url.pathname === '/api/users') {
      requireAccount(request, true);
      return send(response, 200, listUsers());
    }
    if (request.method === 'POST' && url.pathname === '/api/users/state') {
      return send(response, 200, await updateOperator(request));
    }
    if (request.method === 'GET' && url.pathname === '/api/audit') {
      requireAccount(request, true);
      return send(response, 200, listAudit(url.searchParams.get('before')));
    }
    if (['/api/stock', '/api/checksum', '/api/movement'].includes(url.pathname) && !user) {
      return send(response, 401, {error: 'Entre para acessar o estoque compartilhado.'});
    }
    if (request.method === 'GET') {
      if (url.pathname === '/api/health') return send(response, 200, {ok: true});
      if (url.pathname === '/api/stock') {
        return stockResponse(response, user);
      }
      if (url.pathname === '/login' || url.pathname === '/cadastro') {
        if (user) return redirect(response, '/estoque');
        return send(response, 200, authPage, 'text/html; charset=utf-8');
      }
      if (url.pathname === '/' && url.searchParams.has('local')) {
        return send(response, 200, index, 'text/html; charset=utf-8');
      }
      if (url.pathname === '/') return redirect(response, '/login');
      if (url.pathname === '/estoque') {
        if (!user) return redirect(response, '/login');
        return send(response, 200, index, 'text/html; charset=utf-8');
      }
      const asset = assets.get(url.pathname);
      if (asset) return send(response, 200, readFileSync(asset.path), asset.mime);
    }
    if (request.method === 'POST' && ['/api/stock', '/api/movement'].includes(url.pathname)) {
      const movement = url.pathname === '/api/movement';
      if (!movement && user.role !== 'gestor') return send(response, 403, {error: 'Operação reservada ao gestor.'});
      const input = await readJson(request, movement ? 8192 : sizeLimit);
      const currentUser = requireAccount(request, !movement);
      if (input?.revision !== snapshot.revision) {
        return send(response, 409, {error: 'O estoque mudou em outro dispositivo. Feche o formulário, confira os dados e tente novamente.'});
      }
      // A comparação e a substituição ocorrem juntas, sem ceder ao event loop entre elas.
      if (movement) registerMovement(input, currentUser);
      else {
        if (!validStock(input.data)) return send(response, 400, {error: 'Dados de estoque inválidos.'});
        const replace = input.replace === true;
        saveSnapshot(input.data, replace, stockAudit(input.data, currentUser, replace));
      }
      return stockResponse(response, currentUser);
    }
    if (request.method === 'POST' && url.pathname === '/api/checksum') {
      if (user.role !== 'gestor') return send(response, 403, {error: 'Operação reservada ao gestor.'});
      const input = await readJson(request);
      if (typeof input?.payload !== 'string') return send(response, 400, {error: 'Cópia inválida.'});
      return send(response, 200, {checksum: createHash('sha256').update(input.payload).digest('hex')});
    }
    send(response, 404, {error: 'Endereço não encontrado.'});
  } catch (error) {
    if (!error.status) console.error(error.message);
    if (!response.headersSent) send(response, error.status ?? 500, {
      error: error.status ? error.message : 'Não foi possível acessar ou salvar o estoque compartilhado.',
    });
  }
});

if (process.argv.includes('--provisionar')) {
  provisionAccounts().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
} else server.listen(port, host, () => {
  console.log('StockLab compartilhado: http://127.0.0.1:' + port);
  for (const address of network ? addresses : []) console.log('Na rede: http://' + address + ':' + port);
});
