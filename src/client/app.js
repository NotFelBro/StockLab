/* StockLab v1.5 - cenário fictício para continuidade de projeto. */
(() => {
  'use strict';
  const themeKey = 'stocklab.theme';
  const themeSelectors = document.querySelectorAll('[data-theme-select]');
  let theme = 'system';
  try {
    const savedTheme = localStorage.getItem(themeKey);
    if (['light', 'dark'].includes(savedTheme)) theme = savedTheme;
  } catch {
    // The selector still works when browser storage is unavailable.
  }

  function applyTheme() {
    document.documentElement.dataset.theme = theme;
    for (const selector of themeSelectors) selector.value = theme;
  }

  applyTheme();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let themeTransition;
  for (const selector of themeSelectors) {
    selector.addEventListener('change', () => {
      theme = selector.value;
      themeTransition?.skipTransition();
      if (document.startViewTransition && !reducedMotion.matches) {
        themeTransition = document.startViewTransition(applyTheme);
        const currentTransition = themeTransition;
        // A rapid second change may cancel the visual transition.
        currentTransition.ready.catch(() => {});
        currentTransition.finished.then(() => {
          if (themeTransition === currentTransition) themeTransition = undefined;
        });
      } else {
        applyTheme();
      }
      try {
        localStorage.setItem(themeKey, theme);
      } catch {
        // The preference remains active for the current page.
      }
    });
  }

  const backupLimit = 32 * 1024 * 1024 - 1024;
  const historyPageSize = 25;
  let historyPage = 1;
  const KEY = 'stocklab.demo.v14';
  const onStockServer = document.documentElement.dataset.stockMode === 'shared';
  const shared = onStockServer && !new URLSearchParams(location.search).has('local');
  const catalogViewKey = 'stocklab.catalogView';
  let detailProductId;
  const initialData = () => ({
    products: [
      {id:1,name:'Notebook Slim 14',sku:'INF-101',category:'Informática',price:2899.90,stock:7},
      {id:2,name:'Mouse sem fio Pro',sku:'ACE-202',category:'Acessórios',price:89.90,stock:3},
      {id:3,name:'Teclado compacto',sku:'ACE-203',category:'Acessórios',price:159.90,stock:12},
      {id:4,name:'Caderno executivo A5',sku:'ESC-104',category:'Escritório',price:27.50,stock:4},
      {id:5,name:'Monitor LED 24',sku:'INF-105',category:'Informática',price:829.00,stock:2},
      {id:6,name:'Caneta gel azul',sku:'ESC-106',category:'Escritório',price:7.90,stock:28},
      {id:7,name:'Hub USB-C',sku:'ACE-207',category:'Acessórios',price:119.00,stock:5},
      {id:8,name:'Webcam Full HD',sku:'INF-108',category:'Informática',price:249.00,stock:0}
    ],
    movements:[
      {id:1,product:'Mouse sem fio Pro',type:'saida',quantity:2,note:'Venda balcão',date:'2026-11-18T10:05:00'},
      {id:2,product:'Caneta gel azul',type:'entrada',quantity:12,note:'Reposição',date:'2026-11-18T11:20:00'},
      {id:3,product:'Monitor LED 24',type:'saida',quantity:1,note:'Pedido 387',date:'2026-11-19T14:40:00'}
    ]
  });
  const $ = id => document.getElementById(id);
  const money = n => Number(n).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
  const number = n => Number(n).toLocaleString('pt-BR');
  const productMeasurements = {
    weightKg: ['Peso', 'kg'],
    lengthCm: ['Comprimento', 'cm'],
    widthCm: ['Largura', 'cm'],
    heightCm: ['Altura', 'cm'],
  };
  const escape = value => String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  let data = shared ? {products: [], movements: [], inventories: []} : initialData();
  let savedSnapshot;
  let notifyOnLoad = false;
  let corruptSnapshot = null;

  try {
    savedSnapshot = shared ? null : localStorage.getItem(KEY);
    if (savedSnapshot !== null) {
      corruptSnapshot = savedSnapshot;
      const saved = JSON.parse(savedSnapshot);
      if (!Array.isArray(saved?.products) || !saved.products.every(product =>
        Number.isSafeInteger(product?.id) && typeof product.name === 'string' &&
        typeof product.sku === 'string' && typeof product.category === 'string' &&
        Number.isFinite(product.price) && Number.isSafeInteger(product.stock) &&
        (product.active === undefined || typeof product.active === 'boolean')) ||
        !Array.isArray(saved.movements) || !saved.movements.every(movement => Number.isSafeInteger(movement?.id)) ||
        (saved.inventories !== undefined && (!Array.isArray(saved.inventories) ||
          !saved.inventories.every(entry => entry && typeof entry === 'object')))) {
        throw new Error('Dados locais inválidos.');
      }
      data = saved;
      corruptSnapshot = null;
    }
  } catch {
    notifyOnLoad = true;
  }

  let sharedRevision = null;
  let sharedUser = null;
  const canManageStock = () => !shared || sharedUser?.role === 'gestor';
  const canManageAccounts = () => shared && sharedUser?.role === 'gestor';
  let sharedWritePending = false;
  let sharedReadPending = false;
  let sharedWriteVersion = 0;

  async function stockRequest(endpoint, body) {
    const options = {signal: AbortSignal.timeout(10000)};
    if (body !== undefined) {
      options.method = 'POST';
      options.headers = {'Content-Type': 'application/json'};
      options.body = JSON.stringify(body);
    }
    const response = await fetch(`/api/${endpoint}`, options);
    const result = await response.json();
    if (!response.ok) throw Object.assign(new Error(result.error || 'O servidor recusou a solicitação.'), {status: response.status});
    return result;
  }

  function showSharedStatus(message) {
    const status = $('shared-status');
    if (status.textContent !== message) status.textContent = message;
  }

  async function refreshSharedStock() {
    if (sharedReadPending || sharedWritePending || document.querySelector('dialog[open]')) return;
    sharedReadPending = true;
    const version = sharedWriteVersion;
    try {
      const snapshot = await stockRequest('stock');
      if (version !== sharedWriteVersion || document.querySelector('dialog[open]')) return;
      if (snapshot.revision !== sharedRevision || snapshot.user.role !== sharedUser?.role ||
          snapshot.user.avatarId !== sharedUser?.avatarId || snapshot.user.displayName !== sharedUser?.displayName) {
        sharedRevision = snapshot.revision;
        sharedUser = snapshot.user;
        data = snapshot.data;
        if (['usuarios', 'auditoria'].includes(currentTab) && !canManageAccounts()) tab('inicio');
        else render();
      }
      showSharedStatus(sharedRevision === 0 && canManageStock()
        ? 'Estoque compartilhado vazio. Para aproveitar seu estoque local, importe um backup em Backups.'
        : 'Estoque compartilhado sincronizado.');
    } catch (error) {
      if (error.status === 401 && !document.querySelector('dialog[open]')) location.replace('/login');
      else showSharedStatus('Sem conexão com o servidor. Os dados exibidos podem estar desatualizados.');
    } finally {
      sharedReadPending = false;
    }
  }

  async function persistShared(nextData, reportError, action, movement) {
    if (sharedRevision === null || sharedWritePending) {
      reportError('Aguarde a conexão com o estoque compartilhado antes de salvar.');
      return false;
    }
    sharedWritePending = true;
    sharedWriteVersion++;
    try {
      const snapshot = movement
        ? await stockRequest('movement', {revision: sharedRevision, ...movement})
        : await stockRequest('stock', {revision: sharedRevision,
          data: typeof nextData === 'function' ? nextData() : nextData, replace: action === 'import-local'});
      sharedRevision = snapshot.revision;
      data = snapshot.data;
      showSharedStatus('Estoque compartilhado sincronizado.');
      return true;
    } catch (error) {
      reportError(error instanceof TypeError || error.name === 'TimeoutError'
        ? 'Não foi possível confirmar a gravação. Confira o saldo e o histórico antes de repetir.'
        : error.message);
      return false;
    } finally {
      sharedWritePending = false;
    }
  }

  async function persist(nextData, reportError = notify, action) {
    if (shared) return persistShared(nextData, reportError, action);
    const expectedSnapshot = savedSnapshot;
    try {
      return await navigator.locks.request(KEY, () => {
        if (expectedSnapshot === undefined) {
          reportError('Não foi possível carregar os dados locais. Recarregue a página antes de salvar.');
          return false;
        }
        if (localStorage.getItem(KEY) !== expectedSnapshot) {
          reportError('O estoque mudou em outra aba. Confira seus dados e recarregue a página antes de refazer a operação.');
          return false;
        }
        if (corruptSnapshot !== null) {
          if (!['recover-local', 'import-local'].includes(action)) {
            reportError('Os dados locais estão inválidos. Use Restaurar dados para iniciar a recuperação.');
            return false;
          }
          localStorage.setItem(`${KEY}.recovery`, corruptSnapshot);
        }

        const candidate = typeof nextData === 'function' ? nextData() : nextData;
        const snapshot = JSON.stringify(candidate);
        if (action === 'import-local' && expectedSnapshot !== null && corruptSnapshot === null) {
          localStorage.setItem(`${KEY}.before-import`, expectedSnapshot);
        }
        localStorage.setItem(KEY, snapshot);
        savedSnapshot = snapshot;
        corruptSnapshot = null;
        data = candidate;
        return true;
      });
    } catch {
      reportError('Não foi possível salvar os dados neste navegador. Tente novamente.');
      return false;
    }
  }
  let currentTab='inicio';
  let notificationTimer;
  function notify(message, state = 'info') {
    const toast = $('toast');
    toast.dataset.state = state;
    toast.classList.add('visible');
    toast.textContent = message;
    clearTimeout(notificationTimer);
    notificationTimer = setTimeout(() => {
      toast.classList.remove('visible');
      toast.textContent = '';
    }, 3500);
  }

  async function saveWithFeedback(form, message, save) {
    const button = form.querySelector('button[type="submit"]');
    if (button.disabled) return false;
    const label = button.textContent;
    button.disabled = true;
    button.textContent = message;
    try {
      return await save();
    } finally {
      button.textContent = label;
      button.disabled = false;
    }
  }
  function tab(name) {
    if (name === 'backups' && !canManageStock()) return;
    if (['usuarios', 'auditoria'].includes(name) && !canManageAccounts()) return;
    currentTab = name;
    for (const button of document.querySelectorAll('.nav-link')) {
      const active = button.dataset.tab === name;
      button.classList.toggle('active', active);
      if (active) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }
    for (const section of document.querySelectorAll('.tab-content')) {
      section.classList.toggle('hidden', section.id !== `tab-${name}`);
    }

    const titles = {
      inicio: ['Visão geral', 'Visão geral do estoque', 'Acompanhe os produtos, o saldo registrado e as últimas movimentações.'],
      produtos: ['Produtos', 'Catálogo de produtos', 'Cadastre e mantenha as informações dos itens comercializados.'],
      movimentacoes: ['Movimentações', 'Entradas e saídas', 'Consulte o histórico de movimentações e registre novas operações.'],
      reposicao: ['Reposição', 'Relatório de reposição', 'Confira quanto falta para cada produto atingir o estoque mínimo.'],
      backups: ['Backups', 'Cópias de segurança', 'Revise as cópias de segurança do estoque.'],
      usuarios: ['Usuários', 'Gerenciamento de usuários', 'Consulte os perfis e controle o acesso ao estoque.'],
      auditoria: ['Auditoria', 'Histórico administrativo', 'Acompanhe as alterações de contas e do estoque compartilhado.'],
      sobre: ['Sobre o sistema', 'Conheça o StockLab', 'Informações para a equipe responsável pela evolução desta solução.'],
    };
    const [crumb, title, description] = titles[name];
    $('crumb').textContent = crumb;
    $('page-title').textContent = title;
    $('page-description').textContent = description;
    $('move-btn').classList.toggle('hidden', name !== 'movimentacoes');
    render();
    if (name === 'usuarios') loadUsers();
    if (name === 'auditoria') loadAudit();
  }

  let usersRequest = 0;
  const newPresenceTab = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),
    byte => byte.toString(16).padStart(2, '0')).join('');
  let presenceTab;
  let presencePending = false;

  function showOwnPresence(online) {
    const button = $('profile-open');
    const label = `Meu perfil · ${online ? 'Online' : 'Offline'}`;
    button.classList.toggle('is-online', online);
    button.title = label;
    button.setAttribute('aria-label', label);
  }

  async function refreshPresence() {
    if (!presenceTab || presencePending || !navigator.onLine) return;
    const tab = presenceTab;
    presencePending = true;
    try {
      const result = await stockRequest('presence', {
        tab, open: true, list: canManageAccounts() && currentTab === 'usuarios',
      });
      if (tab !== presenceTab || !navigator.onLine) return;
      showOwnPresence(result.online);
      if (result.users && canManageAccounts() && currentTab === 'usuarios') {
        const users = new Map(result.users.map(user => [user.username, user]));
        for (const identity of $('users-table').querySelectorAll('[data-listed-user]')) {
          const user = users.get(identity.dataset.listedUser);
          if (!user) continue;
          const avatar = identity.querySelector('.presence-avatar');
          const name = identity.querySelector('.user-display-name');
          const display = displayNameOf(user);
          if (name.textContent !== display) name.textContent = display;
          const markup = avatarMarkup(user);
          if (avatar.innerHTML !== markup) avatar.innerHTML = markup;
          avatar.classList.toggle('is-online', user.online);
          avatar.title = user.online ? 'Online' : 'Offline';
          avatar.setAttribute('aria-label', avatar.title);
        }
      }
    } catch {
      if (tab === presenceTab) showOwnPresence(false);
    } finally {
      presencePending = false;
      if (presenceTab && tab !== presenceTab) refreshPresence();
    }
  }

  const displayNameOf = user => user.displayName.trim() || user.username;

  function avatarMarkup(user) {
    const initials = displayNameOf(user).split(/\s+/).slice(0, 2)
      .map(word => [...word][0]).join('').toLocaleUpperCase('pt-BR');
    if (!user.avatarId) return escape(initials);
    const query = new URLSearchParams({user: user.username, v: user.avatarId});
    return `${escape(initials)}<img src="/api/avatar?${escape(query.toString())}" alt="">`;
  }

  function renderAccountAvatar(user) {
    const avatar = $('profile-trigger-avatar');
    const markup = avatarMarkup(user);
    if (avatar.innerHTML !== markup) avatar.innerHTML = markup;
  }

  async function loadUsers() {
    const button = $('users-refresh');
    if (!canManageAccounts()) return;
    const request = ++usersRequest;
    button.disabled = true;
    $('users-error').textContent = '';
    $('users-status').textContent = 'Carregando contas…';
    try {
      const users = await stockRequest('users');
      if (request !== usersRequest) return;
      $('users-table').innerHTML = users.map(user => {
        const name = escape(user.username);
        const display = displayNameOf(user);
        const manager = user.role === 'gestor';
        const state = user.active ? 'Ativo' : user.pending ? 'Aguardando aprovação' : 'Inativo';
        const action = user.active ? 'Inativar' : user.pending ? 'Confirmar acesso' : 'Reativar';
        return `<tr role="row">
          <td role="cell" class="user-name"><div class="user-identity" data-listed-user="${name}">
            <span class="profile-avatar presence-avatar ${user.online ? 'is-online' : ''}" role="img"
              data-presence-user="${name}" title="${user.online ? 'Online' : 'Offline'}"
              aria-label="${user.online ? 'Online' : 'Offline'}">${avatarMarkup(user)}</span>
            <div><strong class="user-display-name">${escape(display)}</strong>
              <small class="user-role">${manager ? 'Gestor' : 'Operador'}</small></div>
          </div></td>
          <td role="cell" class="user-state"><span class="state-badge ${user.active ? 'good' : user.pending ? 'low' : 'inactive'}">${state}</span></td>
          <td role="cell" class="user-controls ${manager ? 'user-controls-empty' : ''}">${manager ? '—' :
            `<button type="button" class="button ${user.pending ? 'primary' : 'ghost'}" data-user="${name}"
              data-active="${!user.active}" aria-label="${action}: ${name}">${action}</button>`}</td>
        </tr>`;
      }).join('');
      $('users-status').textContent = `${number(users.length)} conta(s)`;
    } catch (error) {
      if (request !== usersRequest) return;
      $('users-status').textContent = '';
      $('users-error').textContent = error.message;
    } finally {
      if (request === usersRequest) button.disabled = false;
    }
  }

  function confirmOperatorState(event) {
    const button = event.target.closest('[data-user]');
    if (!button || !canManageAccounts()) return;
    const username = button.dataset.user;
    const active = button.dataset.active === 'true';
    const label = button.textContent;
    openConfirmation({
      kind: 'user-state', title: `${label}?`, label,
      message: active ? `${username} poderá entrar no estoque como operador.`
        : `As sessões de ${username} serão encerradas e o acesso será bloqueado.`,
      action: async reportError => {
        try {
          await stockRequest('users/state', {username, active});
          await loadUsers();
          notify(active ? 'Acesso liberado para o operador.' : 'Conta inativada.', 'success');
          return true;
        } catch (error) {
          reportError(error.message);
          return false;
        }
      },
    });
  }

  let auditNext = null;

  async function loadAudit(before = null) {
    const refresh = $('audit-refresh');
    const more = $('audit-more');
    if (!canManageAccounts() || refresh.disabled) return;
    refresh.disabled = more.disabled = true;
    $('audit-error').textContent = '';
    $('audit-status').textContent = 'Carregando registros…';
    try {
      const {events, next} = await stockRequest(before ? `audit?before=${encodeURIComponent(before)}` : 'audit');
      const table = $('audit-table');
      if (!before) table.replaceChildren();
      table.insertAdjacentHTML('beforeend', events.map(entry => `<tr>${[
        new Date(entry.date).toLocaleString('pt-BR'), entry.actor, entry.action, entry.target, entry.detail,
      ].map(value => `<td>${escape(value)}</td>`).join('')}</tr>`).join(''));
      auditNext = next;
      if (!next && document.activeElement === more) {
        refresh.disabled = false;
        refresh.focus();
      }
      more.classList.toggle('hidden', !next);
      $('audit-status').textContent = table.rows.length ? `${number(table.rows.length)} registro(s) exibido(s)`
        : 'Nenhuma operação registrada.';
    } catch (error) {
      $('audit-status').textContent = '';
      $('audit-error').textContent = error.message;
    } finally {
      refresh.disabled = more.disabled = false;
    }
  }

  let profileRequest = 0;
  let photoChange;
  let photoRequest = 0;

  function renderProfilePhoto(user) {
    photoRequest += 1;
    photoChange = undefined;
    $('profile-photo').value = '';
    $('profile-current-photo').innerHTML = avatarMarkup(user);
    $('profile-current-photo').classList.remove('hidden');
    $('profile-photo-preview').classList.add('hidden');
    $('profile-remove-photo').classList.toggle('hidden', !user.avatarId);
  }

  async function previewProfilePhoto() {
    const input = $('profile-photo');
    const file = input.files[0];
    if (!file) return;
    const request = ++photoRequest;
    const error = $('profile-error');
    const save = $('profile-save');
    error.textContent = '';
    save.disabled = true;
    try {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
        throw new Error('Escolha uma imagem JPG, PNG ou WebP de até 5 MB.');
      }
      const bitmap = await createImageBitmap(file);
      try {
        if (request !== photoRequest || !$('profile-dialog').open) return;
        const canvas = $('profile-photo-preview');
        const context = canvas.getContext('2d');
        const side = Math.min(bitmap.width, bitmap.height);
        context.fillStyle = '#eae8fd';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2,
          side, side, 0, 0, canvas.width, canvas.height);
        photoChange = canvas.toDataURL('image/jpeg', .85).split(',')[1];
        $('profile-current-photo').classList.add('hidden');
        canvas.classList.remove('hidden');
        $('profile-remove-photo').classList.remove('hidden');
      } finally {
        bitmap.close();
      }
    } catch (failure) {
      if (request !== photoRequest) return;
      input.value = '';
      error.textContent = failure.message || 'Não foi possível abrir a imagem.';
    } finally {
      if (request === photoRequest) save.disabled = false;
    }
  }

  async function loadProfile(body) {
    const request = ++profileRequest;
    const dialog = $('profile-dialog');
    const fields = $('profile-fields');
    const save = $('profile-save');
    const status = $('profile-status');
    const error = $('profile-error');
    fields.disabled = save.disabled = true;
    error.textContent = '';
    status.textContent = body ? 'Salvando perfil…' : 'Carregando perfil…';
    let editable = Boolean(body);
    try {
      const user = await stockRequest('profile', body);
      if (request !== profileRequest || !dialog.open) return;
      $('profile-name').value = user.displayName;
      $('profile-email').value = user.email;
      $('profile-role').textContent = user.role === 'gestor' ? 'Gestor' : 'Operador';
      $('profile-role').classList.remove('hidden');
      $('profile-current-password').value = '';
      $('profile-new-password').value = '';
      renderProfilePhoto(user);
      sharedUser = {...sharedUser, displayName: user.displayName, avatarId: user.avatarId};
      renderAccountAvatar(sharedUser);
      if (body && currentTab === 'usuarios') loadUsers();
      status.textContent = body ? 'Perfil atualizado.' : '';
      editable = true;
    } catch (failure) {
      if (request !== profileRequest || !dialog.open) return;
      if (failure.status === 401) return location.replace('/login');
      status.textContent = '';
      error.textContent = failure.message;
    } finally {
      if (request === profileRequest && dialog.open) fields.disabled = save.disabled = !editable;
    }
  }
  const minimumOf = product => product.minimum ?? 5;
  const isActive = product => product.active !== false;
  const needsRestock = product => isActive(product) && product.stock < minimumOf(product);
  const restockProducts = () => data.products.filter(needsRestock).sort((a, b) => a.stock - b.stock);
  const quantityToRestock = product => minimumOf(product) - product.stock;
  const status = p => !isActive(p) ? ['Inativo', 'inactive'] : p.stock===0 ? ['Sem estoque','zero'] : needsRestock(p) ? ['Estoque baixo','low'] : ['Disponível','good'];
  function movementDetails(movement) {
    if (movement.type === 'ajuste') {
      return {label: 'Ajuste', icon: '↔', sign: movement.quantity > 0 ? '+' : '', style: 'low'};
    }
    if (movement.type === 'saida') {
      return {label: 'Saída', icon: '↗', sign: '-', style: 'low'};
    }
    return {label: 'Entrada', icon: '↙', sign: '+', style: 'good'};
  }

  const nextId = items => items.reduce((max, item) => Math.max(max, item.id), 0) + 1;

  function appendMovement(product, type, quantity, note, responsible) {
    const movement = {
      id: nextId(data.movements),
      productId: product.id,
      product: product.name,
      type,
      quantity,
      note,
      ...(responsible ? {responsible} : {}),
      date: new Date().toISOString()
    };
    return [...data.movements, movement];
  }

  function drawStockRing(context, center, radius, ratio, color) {
    const start = -Math.PI / 2;
    context.strokeStyle = '#8191ad36';
    context.beginPath();
    context.arc(center, center, radius, 0, 2 * Math.PI);
    context.stroke();
    if (!ratio) return;
    context.strokeStyle = color;
    context.beginPath();
    context.arc(center, center, radius, start, start + ratio * 2 * Math.PI);
    context.stroke();
  }

  function stockChartProductList(products, showUnits) {
    if (!products.length) return '<p class="form-hint">Nenhum produto neste grupo.</p>';
    return `<ul class="stock-chart-product-list">${products.map(product => `
      <li><span>${escape(product.name)} <small>${escape(product.sku)}</small></span>
        ${showUnits ? `<strong>${number(product.stock)} un.</strong>` : ''}
      </li>`).join('')}</ul>`;
  }

  function renderStockChart(products, units, alerts) {
    const active = data.products.filter(isActive);
    const activeUnits = active.reduce((sum, product) => sum + product.stock, 0);
    const chart = $('stock-chart');
    const context = chart.getContext('2d');
    const indicators = [
      ['products', products, active.length, products, 'ativos no catálogo', 205, '#8b72ec'],
      ['units', units, activeUnits, units, 'em produtos ativos', 158, '#36a8c5'],
      ['alerts', alerts, alerts, active.length, 'dos produtos ativos', 111, '#e8a53f'],
    ];
    context.clearRect(0, 0, chart.width, chart.height);
    context.lineWidth = 30;
    for (const [id, total, part, base, label, radius, color] of indicators) {
      const ratio = base ? part / base : 0;
      $(`chart-${id}`).textContent = number(total);
      $(`chart-${id}-ratio`).textContent = base
        ? `${ratio.toLocaleString('pt-BR', {style: 'percent', maximumFractionDigits: 1})} ${label}`
        : 'Sem dados para proporção';
      drawStockRing(context, 240, radius, ratio, color);
    }
    const breakdown = $('stock-chart-breakdown');
    const expanded = new Set([...breakdown.querySelectorAll('details[open]')].map(node => node.id));
    const inactive = data.products.filter(product => !isActive(product));
    const withAlerts = active.filter(needsRestock);
    const withoutAlerts = active.filter(product => !needsRestock(product));
    breakdown.innerHTML = [
      ['products', 'Produtos cadastrados', products, active.length, 'Ativos', 'Inativos', active, inactive],
      ['units', 'Unidades em estoque', units, activeUnits, 'Em produtos ativos', 'Em produtos inativos', active, inactive],
      ['alerts', 'Produtos com alerta', active.length, alerts, 'Ativos com alerta', 'Ativos sem alerta', withAlerts, withoutAlerts],
    ].map(([id, title, total, part, first, second, firstGroup, secondGroup]) => `
      <section class="stock-chart-detail stock-chart-${id}">
        <h3>${title}</h3>
        <div class="stock-chart-detail-plot">
          <canvas width="240" height="240" data-total="${total}" data-part="${part}" aria-hidden="true"></canvas>
          <strong>${number(id === 'alerts' ? part : total)}</strong>
        </div>
        <dl>
          <div><dt>${first}</dt><dd>${number(part)}</dd></div>
          <div><dt>${second}</dt><dd>${number(total - part)}</dd></div>
        </dl>
        <details id="stock-info-${id}" ${expanded.has(`stock-info-${id}`) ? 'open' : ''}>
          <summary class="button ghost compact" aria-label="Informação sobre ${title.toLowerCase()}">Informação</summary>
          <div class="stock-chart-info">
            <h4>${first}</h4>
            ${stockChartProductList(firstGroup, id !== 'products')}
            <h4>${second}</h4>
            ${stockChartProductList(secondGroup, id !== 'products')}
            <button type="button" class="button ghost compact" data-close-stock-info>Fechar</button>
          </div>
        </details>
      </section>`).join('');
    for (const plot of breakdown.querySelectorAll('canvas')) {
      const {total, part} = plot.dataset;
      const ratio = Number(total) ? part / total : 0;
      const detail = plot.getContext('2d');
      const color = getComputedStyle(plot).getPropertyValue('--stock-ring');
      detail.lineWidth = 25;
      drawStockRing(detail, 120, 98, ratio, color.trim());
    }
  }

  function render(){
    const manager = canManageStock();
    $('add-btn').classList.toggle('hidden', currentTab === 'movimentacoes' || !manager);
    for (const id of ['backup-tab', 'inventory-btn', 'export-local-stock']) {
      $(id).classList.toggle('hidden', !manager);
    }
    $('deletion-policy').classList.toggle('hidden', !manager);
    for (const id of ['users-tab', 'audit-tab']) $(id).classList.toggle('hidden', !canManageAccounts());
    $('profile-open').classList.toggle('hidden', !sharedUser);
    $('demo-avatar').classList.toggle('hidden', Boolean(sharedUser));
    if (sharedUser) renderAccountAvatar(sharedUser);
    if (sharedUser) $('account-label').textContent = sharedUser.role === 'gestor' ? '● Gestor' : '● Operador';
    const products = data.products.length;
    const units = data.products.reduce((sum, product) => sum + product.stock, 0);
    $('metric-products').textContent = number(products);
    $('metric-units').textContent = number(units);
    $('metric-value').textContent=money(data.products.reduce((cents, product) => cents + Math.round(product.price * 100) * product.stock, 0) / 100);
    const low = restockProducts();
    $('metric-alerts').textContent = number(low.length);
    renderStockChart(products, units, low.length);
    $('low-stock-list').innerHTML=low.length?low.map(p=>`<div class="item-row"><div><div class="item-name">${escape(p.name)}</div><div class="item-sub">${escape(p.sku)} · ${escape(p.category)}</div></div><span class="qty-tag">${number(p.stock)} unidade(s)</span></div>`).join(''):'<div class="empty">Nenhum produto em atenção neste momento.</div>';
    const latest=[...data.movements].reverse().slice(0,4);
    $('recent-movements').innerHTML = latest.length ? latest.map(movement => {
      const {label, icon, sign, style} = movementDetails(movement);
      const date = new Date(movement.date).toLocaleDateString('pt-BR');
      return `<div class="item-row">
        <div class="movement-meta">
          <span class="movement-type ${style === 'low' ? 'saida' : ''}">${icon}</span>
          <div><div class="item-name">${escape(movement.product)}</div><div class="item-sub">${label} · ${date}</div></div>
        </div>
        <strong>${sign}${number(movement.quantity)}</strong>
      </div>`;
    }).join('') : '<div class="empty">Ainda não há movimentações registradas.</div>';
    refreshCategoryOptions();
    renderProducts();
    renderRestockReport(low);
    renderHistoryOptions();
    renderMovements();
    renderInventories();
  }

  const normalizeSearch = text => text.trim().toLocaleLowerCase('pt-BR');
  const defaultCategories = [...$('input-category').options].map(option => option.value);

  function refreshCategoryOptions() {
    const categories = [...new Set([...defaultCategories, ...data.products.map(product => product.category).filter(Boolean)])];
    for (const id of ['input-category', 'category-filter', 'restock-category']) {
      const select = $(id);
      const selected = select.value;
      const all = select.options[0]?.value === '' ? select.options[0] : null;
      const values = all ? ['', ...categories] : categories;
      if (select.options.length === values.length &&
          values.every((value, index) => select.options[index].value === value)) continue;
      select.replaceChildren(...(all ? [all] : []), ...categories.map(category => new Option(category, category)));
      if (values.includes(selected)) select.value = selected;
    }
  }

  function filtered() {
    const query = normalizeSearch($('search-input').value);
    const category = $('category-filter').value;
    const replenish = $('replenishment-filter').checked;
    const state = $('product-state-filter').value;

    return data.products.filter(product =>
      (!category || product.category === category) && (!replenish || needsRestock(product)) &&
      (!state || isActive(product) === (state === 'active')) &&
      (normalizeSearch(product.name).includes(query) || normalizeSearch(product.sku).includes(query))
    );
  }

  function productBadge(product) {
    const [label, style] = status(product);
    return `<span class="state-badge ${style}">${label}</span>`;
  }

  function productFieldsMarkup(product) {
    return [
      ['Categoria', escape(product.category)],
      ['Valor unitário', money(product.price)],
      ['Em estoque', number(product.stock)],
      ['Mínimo', number(minimumOf(product))],
      ['Situação', productBadge(product)],
    ].map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('');
  }

  function productAction(product, action, label) {
    return `<button type="button" data-${action}="${product.id}" aria-label="${label}: ${escape(product.name)}">${label}</button>`;
  }

  function productActions(product) {
    return `<div class="table-actions">
      ${productAction(product, 'details', 'Ver detalhes')}
      ${canManageStock() ? productAction(product, 'edit', 'Editar') : ''}
    </div>`;
  }

  function productThumbnail(product) {
    const url = productImageUrl(product.imageUrl);
    return `<span class="product-thumbnail">
      ${url ? `<img src="${escape(url)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}
      <span>Sem imagem</span>
    </span>`;
  }

  function renderProducts() {
    const products = filtered();
    const cards = $('catalog-view').value === 'cards';
    const container = cards ? $('catalog-cards') : $('product-table');
    const focused = document.activeElement;
    const focusedAction = container.contains(focused) && focused.matches('[data-details], [data-edit]')
      ? (focused.dataset.details ? ['details', focused.dataset.details] : ['edit', focused.dataset.edit])
      : null;
    $('catalog-table').classList.toggle('hidden', cards);
    $('catalog-cards').classList.toggle('hidden', !cards);
    const summary = `Exibindo ${products.length} de ${data.products.length} produto(s)`;
    if ($('table-summary').textContent !== summary) $('table-summary').textContent = summary;
    const empty = 'Nenhum produto encontrado.';
    if (cards) {
      container.innerHTML = products.length ? products.map(product => `
        <article class="product-card">
          <header class="product-identity">${productThumbnail(product)}
            <div><h3>${escape(product.name)}</h3><p class="item-sub">${escape(product.sku)}</p></div>
          </header>
          <dl class="product-fields">${productFieldsMarkup(product)}</dl>
          ${productActions(product)}
        </article>`).join('') : `<p class="empty">${empty}</p>`;
    } else {
      container.innerHTML = products.length ? products.map(product => `
        <tr>
          <td><div class="product-identity">${productThumbnail(product)}
            <div><strong>${escape(product.name)}</strong><small>${escape(product.sku)}</small></div>
          </div></td>
          <td>${escape(product.category)}</td><td>${money(product.price)}</td><td>${number(product.stock)}</td>
          <td>${number(minimumOf(product))}</td><td>${productBadge(product)}</td>
          <td>${productActions(product)}</td>
        </tr>`).join('') : `<tr><td colspan="7">${empty}</td></tr>`;
    }
    if (focusedAction) {
      const [action, id] = focusedAction;
      (container.querySelector(`[data-${action}="${id}"]`) ?? $('catalog-view')).focus({preventScroll: true});
    }
    if ($('product-details-dialog').open) renderProductDetails();
  }

  function detailMovementList(movements) {
    return `<ul class="product-detail-movements">${movements.slice().reverse().map(movement => {
      const {label, sign} = movementDetails(movement);
      const date = new Date(movement.date).toLocaleString('pt-BR');
      return `<li><strong>${label} · ${sign}${number(movement.quantity)}</strong>
        <span>${date}${movement.responsible ? ` · ${escape(movement.responsible)}` : ''}</span>
        ${movement.note ? `<span>${escape(movement.note)}</span>` : ''}</li>`;
    }).join('')}</ul>`;
  }

  function renderProductDetails() {
    const product = data.products.find(item => item.id === detailProductId);
    if (!product) {
      $('product-details-dialog').close();
      return false;
    }
    $('product-details-title').textContent = product.name;
    $('product-details-sku').textContent = product.sku;
    const image = $('product-details-image');
    image.hidden = !product.imageUrl;
    image.querySelector('img').alt = `Imagem de ${product.name}`;
    showProductImage(image, product.imageUrl);
    const measurements = Object.entries(productMeasurements).map(([field, [label, unit]]) => {
      const value = product[field];
      const formatted = Number.isFinite(value)
        ? `${value.toLocaleString('pt-BR', {maximumSignificantDigits: 21})} ${unit}`
        : 'Não informado';
      return `<div><dt>${label}</dt><dd>${formatted}</dd></div>`;
    }).join('');
    $('product-details-fields').innerHTML = productFieldsMarkup(product) + measurements;
    $('product-details-edit').classList.toggle('hidden', !canManageStock());
    const move = $('product-details-move');
    if (!isActive(product) && document.activeElement === move) {
      $('product-details-dialog').querySelector('[autofocus]').focus();
    }
    move.classList.toggle('hidden', !isActive(product));
    const linked = data.movements.filter(movement => movement.productId === product.id);
    const legacy = data.movements.filter(movement => !movement.productId && movement.product === product.name);
    $('product-details-movements').innerHTML = linked.length
      ? detailMovementList(linked) : '<p class="form-hint">Nenhuma movimentação vinculada.</p>';
    $('product-details-legacy').classList.toggle('hidden', !legacy.length);
    $('product-details-legacy-movements').innerHTML = legacy.length ? detailMovementList(legacy) : '';
    return true;
  }

  function filteredRestock(products) {
    const category = $('restock-category').value;
    return products.filter(product => !category || product.category === category);
  }

  function renderRestockReport(products) {
    const visible = filteredRestock(products);
    $('restock-table').innerHTML = visible.length ? visible.map(product => `
      <tr>
        <td><strong>${escape(product.name)}</strong><small>${escape(product.sku)}</small></td>
        <td>${escape(product.category)}</td>
        <td>${number(product.stock)}</td>
        <td>${number(minimumOf(product))}</td>
        <td><span class="qty-tag">${number(quantityToRestock(product))}</span></td>
      </tr>`).join('') : '<tr><td colspan="5">Nenhum produto precisa de reposição neste filtro.</td></tr>';
    const summary = `Exibindo ${number(visible.length)} de ${number(products.length)} produto(s) para reposição`;
    if ($('restock-summary').textContent !== summary) $('restock-summary').textContent = summary;
    $('restock-export').disabled = visible.length === 0;
  }

  function renderMovements() {
    const movements = filteredMovements();
    const pages = Math.max(1, Math.ceil(movements.length / historyPageSize));
    historyPage = Math.min(historyPage, pages);
    const offset = (historyPage - 1) * historyPageSize;
    $('history-page-actions').classList.toggle('hidden', pages < 2);
    const pageStatus = $('history-page-status');
    const summary = pages > 1
      ? `Página ${historyPage} de ${pages} · ${movements.length} movimentações`
      : `${movements.length} movimentação(ões)`;
    if (pageStatus.textContent !== summary) pageStatus.textContent = summary;
    $('history-prev').disabled = historyPage === 1;
    $('history-next').disabled = historyPage === pages;
    const visible = movements.slice(offset, offset + historyPageSize);
    $('movement-table').innerHTML = visible.length ? visible.map(movement => {
      const {label, style} = movementDetails(movement);
      const date = new Date(movement.date).toLocaleString('pt-BR');
      const quantity = movement.type === 'ajuste' && movement.quantity > 0
        ? `+${number(movement.quantity)}`
        : number(movement.quantity);

      return `<tr>
        <td>${date}</td>
        <td><strong>${escape(movement.product)}</strong>${movement.productId ? '' : '<small>Sem vínculo com o cadastro</small>'}</td>
        <td><span class="state-badge ${style}">${label}</span></td>
        <td>${quantity}</td>
        <td>${escape(movement.note || '—')}</td>
        <td>${escape(movement.responsible || '—')}</td>
      </tr>`;
    }).join('') : '<tr><td colspan="6">Nenhuma movimentação encontrada.</td></tr>';
  }

  function updateAdjustmentReason() {
    const id = Number($('product-id').value);
    const product = data.products.find(item => item.id === id);
    const stock = $('input-stock').value;
    const needsReason = Boolean(product && $('input-state').value === 'active' && stock !== '' && Number(stock) !== product.stock);

    $('adjustment-reason-field').hidden = !needsReason;
    $('input-adjustment-reason').disabled = !needsReason;
    $('input-adjustment-reason').required = needsReason;
  }

  const productFields = product => ({
    name: product?.name ?? '', sku: product?.sku ?? '', category: product?.category || defaultCategories[0],
    price: product?.price ?? '', stock: product?.stock ?? '', minimum: product ? minimumOf(product) : 5,
    state: product && !isActive(product) ? 'inactive' : 'active',
    imageUrl: product?.imageUrl ?? '',
    ...Object.fromEntries(Object.keys(productMeasurements).map(field => [field, product?.[field] ?? ''])),
  });

  function productImageUrl(value) {
    if (typeof value !== 'string' || value.length > 2048 ||
        !/^https:\/\/[^/@\\?#\s]+(?:[/?#]|$)/i.test(value) || /[\s\\]/u.test(value)) return '';
    try {
      const url = new URL(value);
      return url.hostname && url.port !== '0' ? url.href : '';
    } catch {
      return '';
    }
  }

  function showProductImage(container, value) {
    const image = container.querySelector('img');
    const status = container.querySelector('[role="status"]');
    const url = productImageUrl(value);
    if (url && image.getAttribute('src') === url) return;
    image.hidden = true;
    if (!url) {
      image.removeAttribute('src');
      status.hidden = false;
      status.textContent = value ? 'Informe um link HTTPS válido.' : 'Nenhuma imagem selecionada.';
      return;
    }
    status.hidden = false;
    status.textContent = 'Carregando imagem…';
    image.onload = () => {
      if (image.getAttribute('src') !== url) return;
      image.hidden = false;
      status.hidden = true;
      status.textContent = '';
    };
    image.onerror = () => {
      if (image.getAttribute('src') !== url) return;
      status.textContent = 'Não foi possível carregar a imagem. Confira se o link abre a imagem diretamente.';
    };
    image.src = url;
  }

  let productImagePreviewTimer;

  function updateProductImagePreview(event) {
    const input = $('input-imageUrl');
    const value = input.value.trim();
    input.setCustomValidity(value && !productImageUrl(value) ? 'Informe um link HTTPS válido para a imagem.' : '');
    clearTimeout(productImagePreviewTimer);
    const renderPreview = () => showProductImage($('product-image-preview'), value);
    if (event?.type === 'input') productImagePreviewTimer = setTimeout(renderPreview, 350);
    else renderPreview();
  }

  function openProduct(id) {
    $('product-form').reset();
    $('product-error').textContent = '';
    const product = data.products.find(item => item.id === id);
    $('product-dialog-title').textContent = product ? 'Editar produto' : 'Novo produto';
    $('product-id').value = product?.id ?? '';
    $('product-state-field').hidden = !product;
    for (const [field, value] of Object.entries(productFields(product))) $(`input-${field}`).value = value;
    updateProductImagePreview();
    updateAdjustmentReason();
    $('product-dialog').showModal();
  }

  async function saveProduct(event) {
    event.preventDefault();
    const reportError = message => { $('product-error').textContent = message; };
    reportError('');

    const id = Number($('product-id').value);
    const name = $('input-name').value.trim();
    const sku = $('input-sku').value.trim();
    const category = $('input-category').value;
    const price = Number($('input-price').value);
    const stock = Number($('input-stock').value);
    const minimum = Number($('input-minimum').value);
    const active = !id || $('input-state').value === 'active';
    const imageUrl = $('input-imageUrl').value.trim();
    const measurements = Object.fromEntries(Object.keys(productMeasurements).map(field => {
      const input = $(`input-${field}`);
      return [field, input.value === '' ? null : input.valueAsNumber];
    }));

    if (!name || !sku || !category || !Number.isFinite(price) || price < 0 || !Number.isSafeInteger(stock) || stock < 0 ||
        !Number.isSafeInteger(minimum) || minimum < 0) {
      reportError('Revise os campos do produto.');
      return;
    }
    if ((imageUrl && !productImageUrl(imageUrl)) || Object.values(measurements).some(value =>
      value !== null && !(value >= 0.001 && value <= 1000000))) {
      reportError('Revise o link da imagem e as medidas do produto.');
      return;
    }
    const original = data.products.find(product => product.id === id);
    if (id && !original) {
      reportError('Este produto não está mais no catálogo.');
      return;
    }
    const skuKey = normalizeSearch(sku);
    if (skuKey !== normalizeSearch(original?.sku ?? '') &&
        data.products.some(product => normalizeSearch(product.sku) === skuKey)) {
      reportError('Este SKU já está em uso. Informe outro código.');
      $('input-sku').focus();
      return;
    }

    const reason = $('input-adjustment-reason').value.trim();
    if (original && stock !== original.stock && !active) {
      reportError('Mantenha a quantidade atual ou selecione Ativo para ajustar o estoque.');
      return;
    }
    if (original && stock !== original.stock && !reason) {
      reportError('Informe o motivo do ajuste de estoque.');
      $('input-adjustment-reason').focus();
      return;
    }

    const fields = {name, sku, category, price, stock, minimum, active, imageUrl: imageUrl || null, ...measurements};
    const candidate = () => {
      const movements = original && stock !== original.stock
        ? appendMovement(original, 'ajuste', stock - original.stock, reason) : data.movements;
      const products = id
        ? data.products.map(product => product.id === id ? {...product, ...fields} : product)
        : [...data.products, {id: nextId(data.products), ...fields}];
      return {...data, products, movements};
    };

    if (!await saveWithFeedback(event.currentTarget, 'Salvando produto…',
      () => persist(candidate, reportError))) return;
    render();
    $('product-dialog').close();
    notify(id ? 'Produto atualizado.' : 'Produto cadastrado.', 'success');
  }

  let confirmedAction;

  function openConfirmation({title, message, label, kind, action}) {
    const dialog = $('confirmation-dialog');
    dialog.dataset.kind = kind;
    $('confirmation-title').textContent = title;
    $('confirmation-message').textContent = message;
    $('confirmation-submit').textContent = label;
    $('confirmation-error').textContent = '';
    confirmedAction = action;
    dialog.showModal();
  }

  async function restoreDemoData(reportError) {
    if (!await persist(initialData(), reportError, 'recover-local')) return false;

    $('local-recovery').classList.add('hidden');
    $('search-input').value = '';
    $('category-filter').value = '';
    $('product-state-filter').value = '';
    $('replenishment-filter').checked = false;
    render();
    notify('Dados da demonstração restaurados.');
    return true;
  }

  async function submitConfirmation(event) {
    event.preventDefault();
    const button = $('confirmation-submit');
    if (button.disabled) return;

    const reportError = message => { $('confirmation-error').textContent = message; };
    reportError('');
    button.disabled = true;
    $('confirmation-cancel').disabled = true;
    try {
      if (await confirmedAction(reportError)) {
        const dialog = $('confirmation-dialog');
        dialog.close();
        if (dialog.dataset.kind === 'inventory') $('inventory-btn').focus();
        if (dialog.dataset.kind === 'user-state') $('users-refresh').focus();
      }
    } finally {
      button.disabled = false;
      $('confirmation-cancel').disabled = false;
    }
  }

  function updateMovementBalance() {
    const id = Number($('move-product').value);
    const product = data.products.find(item => item.id === id);
    $('move-balance').textContent = product ? `Saldo disponível: ${number(product.stock)} unidade(s).` : '';
    $('move-quantity-error').textContent = '';
    $('move-quantity').removeAttribute('aria-invalid');
  }

  function productOptions() {
    return data.products.filter(isActive).map(product =>
      `<option value="${product.id}">${escape(product.name)} · ${escape(product.sku)}</option>`
    ).join('');
  }

  function openMovement(productId) {
    if (!data.products.some(isActive)) {
      notify('É necessário ter um produto ativo para movimentar.');
      return;
    }
    $('movement-form').reset();
    $('movement-error').textContent = '';
    $('move-product').innerHTML = productOptions();
    if (productId !== undefined) $('move-product').value = productId;
    updateMovementBalance();
    $('movement-dialog').showModal();
  }

  async function saveMovement(event) {
    event.preventDefault();
    updateMovementBalance();
    const reportError = message => { $('movement-error').textContent = message; };
    reportError('');

    const id = Number($('move-product').value);
    const type = $('move-type').value;
    const quantity = Number($('move-quantity').value);
    const note = $('move-note').value.trim();
    const product = data.products.find(item => item.id === id);
    if (!product || !isActive(product) || !['entrada', 'saida'].includes(type)) {
      reportError('Verifique os dados da movimentação.');
      return;
    }

    const stock = product.stock + (type === 'saida' ? -quantity : quantity);
    const quantityError = !Number.isSafeInteger(quantity) || quantity < 1 || !Number.isSafeInteger(stock)
      ? 'Informe uma quantidade inteira válida.'
      : stock < 0 ? 'A quantidade solicitada supera o estoque disponível.' : '';
    if (quantityError) {
      $('move-quantity-error').textContent = quantityError;
      $('move-quantity').setAttribute('aria-invalid', 'true');
      $('move-quantity').focus();
      return;
    }

    const candidate = () => ({
      ...data,
      products: data.products.map(item => item.id === id ? {...item, stock} : item),
      movements: appendMovement(product, type, quantity, note)
    });
    if (!await saveWithFeedback(event.currentTarget, 'Registrando movimentação…',
      () => shared ? persistShared(null, reportError, null, {productId: id, type, quantity, note})
        : persist(candidate, reportError))) return;
    historyPage = 1;
    render();
    $('movement-dialog').close();
    notify('Movimentação registrada com sucesso.', 'success');
  }
  function localDay(value) {
    const date = new Date(value);
    const pad = part => String(part).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  function historyProductKey(movement) {
    return movement.productId ? String(movement.productId) : `legacy:${movement.product}`;
  }

  function filteredMovements() {
    const start = $('history-start').value;
    const end = $('history-end').value;
    const product = $('history-product').value;
    const type = $('history-type').value;
    const invalidPeriod = Boolean(start && end && start > end);
    $('history-error').textContent = invalidPeriod ? 'A data final deve ser igual ou posterior à inicial.' : '';
    for (const id of ['history-start', 'history-end']) {
      if (invalidPeriod) $(id).setAttribute('aria-invalid', 'true');
      else $(id).removeAttribute('aria-invalid');
    }
    if (invalidPeriod) return [];

    return data.movements.filter(movement => {
      const date = localDay(movement.date);
      return (!start || date >= start) && (!end || date <= end) &&
        (!product || historyProductKey(movement) === product) && (!type || movement.type === type);
    }).reverse();
  }

  function renderHistoryOptions() {
    const select = $('history-product');
    const selected = select.value;
    const products = new Map();
    let hasLegacy = false;
    for (const movement of data.movements) {
      if (!movement.productId) hasLegacy = true;
      const label = movement.productId ? movement.product : `${movement.product} (histórico legado)`;
      products.set(historyProductKey(movement), label);
    }
    for (const product of data.products) products.set(String(product.id), `${product.name} · ${product.sku}`);
    select.innerHTML = '<option value="">Todos</option>' +
      [...products].map(([id, name]) => `<option value="${escape(id)}">${escape(name)}</option>`).join('');
    select.value = products.has(selected) ? selected : '';
    $('history-legacy-note').classList.toggle('hidden', !hasLegacy);
  }

  function renderInventories() {
    const inventories = data.inventories ?? [];
    $('inventory-history').innerHTML = [...inventories].reverse().map(count => `<tr>
      <td>${new Date(count.date).toLocaleString('pt-BR')}</td>
      <td>${escape(count.product)}</td>
      <td>${number(count.previous)}</td>
      <td>${number(count.counted)}</td>
      <td>${escape(count.reason)}</td>
      <td>${escape(count.responsible)}</td>
    </tr>`).join('') || '<tr><td colspan="6">Nenhuma contagem registrada.</td></tr>';
  }

  function inventoryProduct() {
    return data.products.find(product => product.id === Number($('inventory-product').value) && isActive(product));
  }

  function showInventoryDifference() {
    const product = inventoryProduct();
    if (!product) {
      $('inventory-comparison').textContent = '';
      return;
    }
    const count = $('inventory-count').value;
    const difference = Number(count) - product.stock;
    $('inventory-comparison').textContent = `Saldo no sistema: ${number(product.stock)}.` +
      (count !== '' ? ` Diferença: ${difference > 0 ? '+' : ''}${number(difference)}.` : '');
  }

  function openInventory() {
    if (!data.products.some(isActive)) {
      notify('É necessário ter um produto ativo para conferir o inventário.');
      return;
    }
    $('inventory-form').reset();
    $('inventory-error').textContent = '';
    $('inventory-product').innerHTML = productOptions();
    showInventoryDifference();
    $('inventory-dialog').showModal();
  }

  function reviewInventory(event) {
    event.preventDefault();
    const product = inventoryProduct();
    const count = Number($('inventory-count').value);
    const reason = $('inventory-reason').value.trim();
    const responsible = $('inventory-responsible').value.trim();
    if (!product || $('inventory-count').value === '' || !Number.isSafeInteger(count) || count < 0 ||
        !reason || !responsible) {
      $('inventory-error').textContent = 'Informe a contagem, o motivo e o responsável.';
      return;
    }

    const difference = count - product.stock;
    const candidate = () => ({
      ...data,
      products: data.products.map(item => item === product ? {...item, stock: count} : item),
      movements: difference === 0 ? data.movements : appendMovement(product, 'ajuste', difference, reason, responsible),
      inventories: [...(data.inventories ?? []), {
        productId: product.id, product: product.name, previous: product.stock, counted: count,
        reason, responsible, date: new Date().toISOString()
      }]
    });
    openConfirmation({
      kind: 'inventory',
      title: 'Confirmar contagem de inventário?',
      message: `${product.name} · saldo atual: ${number(product.stock)}, contagem: ${number(count)}, diferença: ${difference > 0 ? '+' : ''}${number(difference)}. Motivo: ${reason}. Responsável: ${responsible}.`,
      label: 'Salvar contagem',
      action: async reportError => {
        if (!await persist(candidate, reportError)) return false;
        $('inventory-dialog').close();
        render();
        notify('Contagem registrada.', 'success');
        return true;
      }
    });
  }

  let reviewedBackup;
  let backupReviewRequest = 0;

  function clearBackupReview() {
    backupReviewRequest += 1;
    reviewedBackup = null;
    $('backup-review').classList.add('hidden');
  }

  const backupDate = created => new Date(created * 1000).toLocaleString('pt-BR');

  function renderBackupPreview(backup, trigger) {
    reviewedBackup = backup;
    const {products, movements, inventories = []} = backup.data;
    $('backup-summary').textContent = `Cópia de ${backupDate(backup.created)} com ${products.length} produto(s), ${movements.length} movimentação(ões) e ${inventories.length} contagem(ns).` +
      (movements.length > historyPageSize ? ` A prévia mostra as ${historyPageSize} movimentações mais recentes.` : '');
    $('backup-products').innerHTML = products.map(product =>
      `<li>${escape(product.name)} · ${escape(product.sku)} · ${number(product.stock)} unidade(s) · ${isActive(product) ? 'Ativo' : 'Inativo'}</li>`
    ).join('');
    $('backup-movements').innerHTML = movements.slice(-historyPageSize).reverse().map(movement =>
      `<li>${escape(movement.product)} · ${movementDetails(movement).label} · ${number(movement.quantity)} · ${new Date(movement.date).toLocaleString('pt-BR')}</li>`
    ).join('');
    $('backup-review').classList.remove('hidden');
    if (document.activeElement === trigger && currentTab === 'backups') $('backup-review-heading').focus();
  }

  async function backupChecksum(payload) {
    if (shared && !crypto.subtle) return (await stockRequest('checksum', {payload})).checksum;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  }

  async function readLocalBackup(archive) {
    if (archive?.format !== 'stocklab-backup-v1' || typeof archive.payload !== 'string' ||
        !Number.isSafeInteger(archive.created) || archive.created < 0 ||
        await backupChecksum(archive.payload) !== archive.checksum) {
      throw new Error('A cópia é inválida ou foi alterada.');
    }
    const stock = JSON.parse(archive.payload);
    if (!validStock(stock)) {
      throw new Error('A cópia contém dados de estoque inválidos.');
    }
    return {created: archive.created, data: stock, archive};
  }

  async function previewUploadedBackup() {
    const input = $('backup-file');
    const file = input.files[0];
    if (!file) return;
    input.value = '';
    clearBackupReview();
    const request = backupReviewRequest;
    $('backup-error').textContent = '';
    try {
      if (file.size > backupLimit) throw new Error('O arquivo de backup é muito grande.');
      let archive;
      try {
        archive = JSON.parse(await file.text());
      } catch {
        throw new Error('O arquivo selecionado não contém um backup JSON válido.');
      }
      const backup = await readLocalBackup(archive);
      if (request === backupReviewRequest) renderBackupPreview(backup, input);
    } catch (error) {
      if (request === backupReviewRequest) $('backup-error').textContent = error.message;
    }
  }

  async function exportLocalStock() {
    if ((!shared && (corruptSnapshot !== null || savedSnapshot === undefined)) ||
        (shared && sharedRevision === null)) {
      notify('Recupere os dados locais antes de exportar o estoque.');
      return;
    }
    try {
      if (!shared && localStorage.getItem(KEY) !== savedSnapshot) {
        notify('O estoque mudou em outra aba. Recarregue a página antes de exportar.');
        return;
      }
      const payload = JSON.stringify(data);
      const checksum = await backupChecksum(payload);
      const archive = {format: 'stocklab-backup-v1', created: Math.floor(Date.now() / 1000), payload, checksum};
      const file = new Blob([JSON.stringify(archive)], {type: 'application/json'});
      if (file.size > backupLimit) throw new Error('O estoque excede o tamanho recuperável de um backup.');
      downloadFile(`stocklab-${shared ? 'compartilhado' : 'local'}-${archive.created}.json`, file);
    } catch (error) {
      notify(error.message || 'Não foi possível exportar o estoque local.');
    }
  }

  function downloadBackup() {
    if (!reviewedBackup) return;
    const archive = reviewedBackup.archive;
    downloadFile(`stocklab-backup-${archive.created}.json`,
      new Blob([JSON.stringify(archive)], {type: 'application/json'}));
  }

  function restoreBackup() {
    const backup = reviewedBackup;
    if (!backup) return;
    openConfirmation({
      kind: 'restore',
      title: 'Restaurar esta cópia?',
      message: `A cópia de ${backupDate(backup.created)} vai substituir ${shared ? 'o estoque compartilhado' : 'o estoque neste navegador'}. Se houver um estoque já salvo, ele será guardado antes da troca.`,
      label: 'Restaurar cópia',
      action: async reportError => {
        if (!await persist(backup.data, reportError, 'import-local')) return false;
        clearBackupReview();
        render();
        notify(shared ? 'Estoque compartilhado restaurado.' : 'Estoque restaurado neste navegador.', 'success');
        return true;
      }
    });
  }

  function downloadCsv(filename, rows) {
    const csv = rows.map(row => row.map(value => {
      const text = String(value ?? '');
      const safe = typeof value === 'string' && /^[\s]*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text;
      return '"' + safe.replace(/"/g, '""') + '"';
    }).join(';')).join('\r\n');
    downloadFile(filename, new Blob(['\ufeff' + csv], {type: 'text/csv;charset=utf-8'}));
  }

  function downloadFile(filename, blob) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 500);
    notify('Exportação concluída.', 'success');
  }

  function exportCsv() {
    const header = ['Código', 'Nome', 'Categoria', 'Preço', 'Estoque', 'Estoque mínimo', 'Estado'];
    const rows = filtered().map(p => [p.sku, p.name, p.category, p.price, p.stock, minimumOf(p), isActive(p) ? 'Ativo' : 'Inativo']);
    downloadCsv('stocklab-produtos.csv', [header, ...rows]);
  }

  function exportRestockReport() {
    const products = filteredRestock(restockProducts());
    if (!products.length) return;
    const header = ['SKU', 'Produto', 'Categoria', 'Saldo atual', 'Estoque mínimo', 'Quantidade a repor'];
    const rows = products.map(product => [
      product.sku, product.name, product.category, product.stock, minimumOf(product), quantityToRestock(product),
    ]);
    downloadCsv('stocklab-reposicao.csv', [header, ...rows]);
  }

  function exportMovements() {
    const movements = filteredMovements();
    if ($('history-error').textContent) return;
    const header = ['Data', 'ID do produto', 'Produto', 'Operação', 'Quantidade', 'Observação', 'Responsável'];
    const rows = movements.map(m => [
      new Date(m.date).toLocaleString('pt-BR'), m.productId, m.product,
      movementDetails(m).label, m.quantity, m.note, m.responsible
    ]);
    downloadCsv('stocklab-movimentacoes.csv', [header, ...rows]);
  }

  $('menu-toggle').addEventListener('click', event => {
    const toggle = event.currentTarget;
    toggle.setAttribute('aria-expanded', String(toggle.getAttribute('aria-expanded') !== 'true'));
  });

  document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>$(b.dataset.close).close()));
  for (const button of document.querySelectorAll('[data-tab], [data-open-tab]')) {
    button.addEventListener('click', () => {
      tab(button.dataset.tab ?? button.dataset.openTab);
      $('page-title').focus();
    });
  }
  $('stock-chart-more').addEventListener('click', () => $('stock-chart-dialog').showModal());
  $('stock-chart-breakdown').addEventListener('click', event => {
    const close = event.target.closest('[data-close-stock-info]');
    if (!close) return;
    const details = close.closest('details');
    details.open = false;
    details.querySelector('summary').focus();
  });
  $('add-btn').addEventListener('click',()=>openProduct());$('product-form').addEventListener('submit',saveProduct);
  const catalogView = $('catalog-view');
  try {
    if (localStorage.getItem(catalogViewKey) === 'cards') catalogView.value = 'cards';
  } catch {
    // A visualização continua disponível quando o navegador bloqueia o armazenamento.
  }
  catalogView.addEventListener('change', () => {
    try {
      localStorage.setItem(catalogViewKey, catalogView.value);
    } catch {
      // A preferência permanece disponível nesta página.
    }
    renderProducts();
  });

  const productDetailsDialog = $('product-details-dialog');
  $('tab-produtos').addEventListener('click', event => {
    const edit = event.target.closest('[data-edit]');
    if (edit) openProduct(Number(edit.dataset.edit));
    const details = event.target.closest('[data-details]');
    if (!details) return;
    detailProductId = Number(details.dataset.details);
    $('product-details-legacy').open = false;
    if (renderProductDetails()) productDetailsDialog.showModal();
  });
  productDetailsDialog.addEventListener('close', () => {
    if (productDetailsDialog.open || $('workspace').classList.contains('hidden') ||
        currentTab !== 'produtos' || document.querySelector('dialog[open]')) return;
    const container = catalogView.value === 'cards' ? $('catalog-cards') : $('product-table');
    (container.querySelector(`[data-details="${detailProductId}"]`) ?? catalogView).focus();
  });
  $('product-details-edit').addEventListener('click', () => openProduct(detailProductId));
  $('product-details-move').addEventListener('click', () => openMovement(detailProductId));
  $('input-stock').addEventListener('input', updateAdjustmentReason);
  document.addEventListener('load', event => {
    const image = event.target;
    if (!(image instanceof HTMLImageElement) || !image.parentElement?.classList.contains('product-thumbnail')) return;
    image.classList.add('loaded');
    image.nextElementSibling.hidden = true;
  }, true);
  $('input-imageUrl').addEventListener('input', updateProductImagePreview);
  $('input-imageUrl').addEventListener('change', updateProductImagePreview);
  $('input-state').addEventListener('change', updateAdjustmentReason);
  $('search-input').addEventListener('input',renderProducts);$('category-filter').addEventListener('change',renderProducts);
  $('move-btn').addEventListener('click', () => openMovement());$('movement-form').addEventListener('submit',saveMovement);
  $('export-btn').addEventListener('click',exportCsv);
  $('restock-category').addEventListener('change', () => renderRestockReport(restockProducts()));
  $('restock-export').addEventListener('click', exportRestockReport);
  $('move-product').addEventListener('change', updateMovementBalance);
  $('move-type').addEventListener('change', updateMovementBalance);
  $('move-quantity').addEventListener('input', updateMovementBalance);
  $('reset-btn').addEventListener('click', () => {
    openConfirmation({
      kind: 'restore',
      title: 'Restaurar os dados iniciais da demonstração?',
      message: corruptSnapshot === null
        ? 'As alterações feitas neste navegador serão perdidas.'
        : 'Os dados inválidos serão preservados em uma cópia local antes de reiniciar a demonstração.',
      label: 'Restaurar dados',
      action: restoreDemoData
    });
  });
  $('confirmation-form').addEventListener('submit', submitConfirmation);
  $('confirmation-dialog').addEventListener('cancel', event => {
    if ($('confirmation-submit').disabled) event.preventDefault();
  });
  $('replenishment-filter').addEventListener('change', renderProducts);
  $('product-state-filter').addEventListener('change', renderProducts);
  for (const id of ['history-start', 'history-end', 'history-product', 'history-type']) {
    $(id).addEventListener('change', () => {
      historyPage = 1;
      renderMovements();
    });
  }
  for (const [id, step, fallback] of [['history-prev', -1, 'history-next'], ['history-next', 1, 'history-prev']]) {
    const button = $(id);
    button.addEventListener('click', () => {
      const hadFocus = document.activeElement === button;
      historyPage += step;
      renderMovements();
      if (hadFocus && button.disabled) $(fallback).focus();
    });
  }
  $('export-local-stock').addEventListener('click', exportLocalStock);
  $('history-export').addEventListener('click', exportMovements);
  $('inventory-btn').addEventListener('click', openInventory);
  $('inventory-form').addEventListener('submit', reviewInventory);
  $('inventory-product').addEventListener('change', showInventoryDifference);
  $('inventory-count').addEventListener('input', showInventoryDifference);
  $('backup-create').addEventListener('click', exportLocalStock);
  $('backup-file').addEventListener('change', previewUploadedBackup);
  $('backup-download').addEventListener('click', downloadBackup);
  $('backup-restore').addEventListener('click', restoreBackup);
  const modeLink = $('stock-mode-link');
  if (onStockServer) modeLink.href = shared ? '/?local=1' : '/login';
  else modeLink.href = `http://${location.hostname || '127.0.0.1'}:8000/login`;
  if (shared) {
    presenceTab = newPresenceTab();
    refreshPresence();
    setInterval(refreshPresence, 5000);
    window.addEventListener('online', refreshPresence);
    window.addEventListener('offline', () => showOwnPresence(false));
    window.addEventListener('pagehide', () => {
      if (!presenceTab) return;
      const body = new Blob([JSON.stringify({tab: presenceTab, open: false})], {type: 'application/json'});
      presenceTab = null;
      navigator.sendBeacon('/api/presence', body);
    });
    window.addEventListener('pageshow', event => {
      if (!event.persisted) return;
      presenceTab = newPresenceTab();
      refreshPresence();
    });
    document.addEventListener('error', event => {
      if (event.target instanceof HTMLImageElement && event.target.closest('.profile-avatar')) {
        event.target.hidden = true;
      }
    }, true);
    $('users-refresh').addEventListener('click', loadUsers);
    $('users-table').addEventListener('click', confirmOperatorState);
    $('audit-refresh').addEventListener('click', () => loadAudit());
    $('audit-more').addEventListener('click', () => { if (auditNext) loadAudit(auditNext); });
    $('profile-open').addEventListener('click', () => {
      $('profile-form').reset();
      $('profile-role').classList.add('hidden');
      renderProfilePhoto(sharedUser);
      $('profile-dialog').showModal();
      loadProfile();
    });
    $('profile-dialog').addEventListener('close', () => { photoRequest += 1; });
    $('profile-photo').addEventListener('change', previewProfilePhoto);
    $('profile-remove-photo').addEventListener('click', () => {
      renderProfilePhoto({...sharedUser, avatarId: null});
      photoChange = null;
      $('profile-save').disabled = false;
    });
    $('profile-form').addEventListener('submit', event => {
      event.preventDefault();
      if ($('profile-save').disabled) return;
      const body = {displayName: $('profile-name').value, email: $('profile-email').value};
      if (photoChange !== undefined) body.avatar = photoChange;
      const currentPassword = $('profile-current-password').value;
      const newPassword = $('profile-new-password').value;
      if (currentPassword || newPassword) Object.assign(body, {currentPassword, newPassword});
      loadProfile(body);
    });
    modeLink.textContent = 'Modo local';
    const logout = $('stock-logout');
    logout.classList.remove('hidden');
    logout.addEventListener('click', async () => {
      logout.disabled = true;
      try {
        await stockRequest('logout', {});
        presenceTab = null;
        showOwnPresence(false);
        location.replace('/login');
      } catch {
        notify('Não foi possível sair. Tente novamente.', 'error');
        logout.disabled = false;
      }
    });
    $('environment-label').textContent = 'Ambiente compartilhado';
    $('environment-detail').textContent = 'Estoque sincronizado pelo servidor';
    $('account-label').textContent = '● Compartilhado';
    $('storage-label').textContent = 'Arquivo JSON no servidor';
    $('reset-btn').remove();
    $('shared-status').classList.remove('hidden');
    showSharedStatus('Conectando ao estoque compartilhado…');
    refreshSharedStock();
    setInterval(refreshSharedStock, 2000);
  }
  if (location.hash === '#reposicao') tab('reposicao');
  else render();
  $('local-recovery').classList.toggle('hidden', corruptSnapshot === null);
  if (notifyOnLoad) notify('Não foi possível carregar os dados locais.', 'error');
})();
