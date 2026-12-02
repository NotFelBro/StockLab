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

  const shared = document.documentElement.dataset.shared === 'true';
  let account;
  let revision = 0;
  let lastSync;
  let sharedWritePending = false;
  let usersRequest = 0;
  let auditRequest = 0;
  let nextAuditPage = null;
  let draftRefreshPending = false;
  const backupLimit = 32 * 1024 * 1024 - 1024;
  const historyPageSize = 25;
  let historyPage = 1;
  const KEY = 'stocklab.demo.v14';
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
  const escape = value => String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  let data = initialData();
  let savedSnapshot;
  let notifyOnLoad = false;
  let corruptSnapshot = null;

  try {
    savedSnapshot = localStorage.getItem(KEY);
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

  async function persist(nextData, reportError = notify, operation) {
    if (shared) {
      if (sharedWritePending || draftRefreshPending) return false;
      const dialog = [...document.querySelectorAll('dialog[open]')].at(-1);
      sharedWritePending = true;
      try {
        applySharedState(await api('stock', {revision, operation}));
        return true;
      } catch (error) {
        reportError(error.message);
        if (error.status === 409) {
          showConnection('Há dados mais recentes');
          dialog?.querySelector('.refresh-draft')?.classList.remove('hidden');
        }
        return false;
      } finally {
        sharedWritePending = false;
      }
    }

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
          if (operation?.action !== 'recover-local') {
            reportError('Os dados locais estão inválidos. Use Restaurar dados para iniciar a recuperação.');
            return false;
          }
          localStorage.setItem(`${KEY}.recovery`, corruptSnapshot);
        }

        const candidate = typeof nextData === 'function' ? nextData() : nextData;
        const snapshot = JSON.stringify(candidate);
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
  async function api(path, body) {
    let response;
    let result;
    try {
      const options = {signal: AbortSignal.timeout(path.startsWith('recovery') ? 60000 : 15000)};
      if (body !== undefined) {
        Object.assign(options, {
          method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)
        });
      }
      response = await fetch(`/api/${path}`, options);
      result = await response.json();
    } catch {
      showConnection('Sem conexão');
      throw new Error('Não foi possível conectar ao servidor StockLab.');
    }
    if (!response.ok) {
      if (response.status >= 500) showConnection('Servidor indisponível');
      const error = new Error(result.error);
      error.status = response.status;
      throw error;
    }
    return result;
  }

  function showConnection(status) {
    if (!shared) return;
    const last = lastSync ? lastSync.toLocaleString('pt-BR') : 'nenhuma';
    const message = `${status} · Última atualização: ${last}`;
    if ($('connection-status').textContent !== message) $('connection-status').textContent = message;
    $('connection-status').classList.toggle('form-error', status !== 'Conectado');
  }

  let checkingLoginConnection = false;

  function showLoginConnection(state, message) {
    const status = $('login-server-status');
    status.dataset.state = state;
    if (status.textContent !== message) status.textContent = message;
  }

  async function refreshLoginConnection() {
    if ($('login-screen').classList.contains('hidden') || checkingLoginConnection || !navigator.onLine) return;
    checkingLoginConnection = true;
    try {
      const response = await fetch('/api/health', {signal: AbortSignal.timeout(4000)});
      const online = response.ok && (await response.json()).status === 'online';
      if (online && navigator.onLine) showLoginConnection('online', 'Servidor online');
      else if (navigator.onLine) showLoginConnection('unavailable', 'Servidor indisponível');
    } catch {
      if (navigator.onLine) showLoginConnection('unavailable', 'Servidor indisponível');
    } finally {
      checkingLoginConnection = false;
    }
  }

  function applySharedState(result) {
    data = result.data;
    revision = result.revision;
    lastSync = new Date();
    showConnection('Conectado');
  }

  let pendingAccess = null;
  let accessChecking = false;
  let accessGeneration = 0;
  let initialAccessCheck;

  function clearPendingAccess() {
    accessGeneration += 1;
    pendingAccess = null;
    $('access-card').classList.add('hidden');
    $('login-screen').classList.remove('awaiting-access');
  }

  function showLogin(message = '') {
    clearPendingAccess();
    account = null;
    data = null;
    lastSync = null;
    for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
    usersRequest += 1;
    $('users-table').replaceChildren();
    auditRequest += 1;
    $('audit-table').replaceChildren();
    $('workspace').classList.add('hidden');
    $('login-screen').classList.remove('hidden');
    $('register-form').classList.add('hidden');
    $('login-form').classList.remove('hidden');
    refreshLoginConnection();
    setPasswordVisibility(false);
    $('login-status').textContent = '';
    $('login-error').textContent = message;
    if (location.pathname !== '/login') history.replaceState(null, '', '/login');
    const requestedSection = {'#usuarios': 'Usuários', '#auditoria': 'Auditoria'}[location.hash];
    if (requestedSection) {
      $('login-status').textContent = `Entre com uma conta de gestor para abrir ${requestedSection}.`;
    }
    $('login-name').focus();
  }

  function showRegistration() {
    $('login-form').classList.add('hidden');
    $('register-form').classList.remove('hidden');
    $('login-screen').classList.remove('hidden');
    refreshLoginConnection();
    $('register-name').focus();
  }

  async function registerOperator(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = event.submitter;
    if (button) button.disabled = true;
    $('register-error').textContent = '';
    try {
      const result = await api('register', {
        name: $('register-name').value.trim(), email: $('register-email').value.trim(),
        password: $('register-password').value
      });
      form.reset();
      $('login-name').value = result.name;
      showLogin();
      $('login-status').textContent = 'Conta criada. Entre com a senha que você cadastrou.';
      $('login-password').focus();
    } catch (error) {
      $('register-error').textContent = error.message;
    } finally {
      if (button) button.disabled = false;
    }
  }

  async function loadUsers() {
    if (!shared || !mayManage()) return;
    const request = ++usersRequest;
    $('users-error').textContent = '';
    $('users-status').textContent = 'Carregando contas…';
    try {
      const accounts = await api('users');
      if (request !== usersRequest || currentTab !== 'usuarios') return;
      $('users-table').innerHTML = accounts.map(user => {
        const name = escape(user.name);
        const operator = user.role === 'operador';
        const action = user.active ? 'Inativar' : 'Reativar';
        const statusStyle = !user.active ? 'inactive' : user.accessPending ? 'low' : 'good';
        return `<tr role="row">
          <td role="cell" class="user-name"><strong>${name}</strong></td>
          <td role="cell" class="user-role">${operator ? 'Operador' : 'Gestor'}</td>
          <td role="cell" class="user-state"><span class="state-badge ${statusStyle}">
            ${!user.active ? 'Inativo' : !user.accessPending ? 'Ativo' : user.requestCode ? 'Aguardando aprovação' : 'Aguardando solicitação'}
          </span></td>
          <td role="cell" class="user-controls ${operator ? '' : 'user-controls-empty'}">${operator ? `<div class="user-actions">
            ${user.active && user.requestCode ? `<div class="user-access-request">
              <span class="user-access-code">Código <code>${escape(user.requestCode)}</code></span>
              <button type="button" class="button primary" data-access-user="${name}" data-access-code="${escape(user.requestCode)}" aria-label="Confirmar acesso de ${name}">Confirmar acesso</button>
            </div>` : ''}
            <button type="button" class="button ghost" data-user="${name}" data-active="${user.active}" aria-label="${action}: ${name}">${action}</button>
          </div>` : '—'}</td>
        </tr>`;
      }).join('');
      $('users-status').textContent = `${number(accounts.length)} conta(s)`;
    } catch (error) {
      if (request !== usersRequest || currentTab !== 'usuarios') return;
      if (error.status === 401) {
        showLogin(error.message);
        return;
      }
      $('users-status').textContent = '';
      $('users-error').textContent = error.message;
    }
  }

  function confirmUserState(button) {
    const name = button.dataset.user;
    const active = button.dataset.active === 'false';
    const label = active ? 'Reativar conta' : 'Inativar conta';
    openConfirmation({
      kind: 'user-state',
      title: `${label}?`,
      message: active
        ? `${name} poderá entrar novamente com a própria senha.`
        : `${name} perderá o acesso. As sessões abertas serão encerradas.`,
      label,
      action: async reportError => {
        try {
          await api('users/state', {name, active});
          await loadUsers();
          notify(active ? 'Conta reativada.' : 'Conta inativada.');
          return true;
        } catch (error) {
          reportError(error.message);
          return false;
        }
      },
    });
  }

  function auditRow(event) {
    const {action, target, details} = event;
    const state = value => value ? 'Ativo' : 'Inativo';
    const description = {
      'product.price': ['Alterou preço', `Produto #${target}`],
      'product.state': ['Alterou estado do produto', `Produto #${target}`],
      'backup.create': ['Criou backup', `Backup #${target}`],
      'backup.restore': ['Restaurou backup', target === 'arquivo externo' ? 'Arquivo externo' : `Backup #${target}`],
      'account.invite': ['Emitiu convite', target],
      'account.management_requested': ['Solicitou acesso à gestão', target],
      'account.management_issued': ['Emitiu código de gestão', target],
      'account.management_granted': ['Ativou acesso à gestão', target],
      'account.access_requested': ['Solicitou acesso ao estoque', target],
      'account.access_approved': ['Aprovou acesso ao estoque', target],
      'account.register': ['Concluiu cadastro', target],
      'account.state': ['Alterou estado da conta', target],
      'account.provision': ['Provisionou conta no terminal', target],
    };
    const [label, item] = description[action] ?? [action, target];
    let change = '—';
    if (action === 'product.price') change = `${money(details.before)} → ${money(details.after)}`;
    if (action === 'product.state') change = `${state(details.before)} → ${state(details.after)}`;
    if (action === 'account.state') change = state(details.active);
    if (details.role) change = details.role === 'gestor' ? 'Gestor' : 'Operador';
    return `<tr>
      <td>${new Date(event.occurred_at).toLocaleString('pt-BR')}</td>
      <td>${escape(event.actor)}</td><td>${escape(label)}</td><td>${escape(item)}</td><td>${escape(change)}</td>
    </tr>`;
  }

  async function loadAudit(before = null) {
    if (!shared || !mayManage()) return;
    const request = ++auditRequest;
    const table = $('audit-table');
    const more = $('audit-more');
    $('audit-error').textContent = '';
    $('audit-status').textContent = 'Carregando registros…';
    if (!before) {
      nextAuditPage = null;
      table.replaceChildren();
      more.classList.add('hidden');
    }
    const focusedMore = document.activeElement === more;
    more.disabled = true;
    try {
      const result = await api(before ? `audit?before=${before}` : 'audit');
      if (request !== auditRequest || currentTab !== 'auditoria') return;
      table.insertAdjacentHTML('beforeend', result.events.map(auditRow).join(''));
      nextAuditPage = result.next;
      more.classList.toggle('hidden', !nextAuditPage);
      $('audit-status').textContent = table.rows.length ? `${number(table.rows.length)} registro(s) exibido(s)`
        : 'Nenhuma operação administrativa registrada.';
      if (focusedMore && !nextAuditPage) $('audit-refresh').focus();
    } catch (error) {
      if (request !== auditRequest || currentTab !== 'auditoria') return;
      if (error.status === 401) {
        showLogin(error.message);
        return;
      }
      $('audit-status').textContent = '';
      $('audit-error').textContent = error.message;
      if (focusedMore) more.focus();
    } finally {
      if (request === auditRequest) more.disabled = false;
    }
  }

  async function loadShared() {
    let result = await api('stock');
    if (!result.data) {
      if (result.user.role !== 'gestor') {
        showLogin('Peça a um gestor para entrar e inicializar o estoque.');
        return;
      }
      try {
        const initialized = await api('stock', {
          revision: result.revision, operation: {action: 'initialize', data: initialData()}
        });
        result = {...initialized, user: result.user};
      } catch (error) {
        if (error.status !== 409) throw error;
        result = await api('stock');
      }
    }

    clearPendingAccess();
    account = result.user;
    applySharedState(result);
    const manager = account.role === 'gestor';
    updateProfileLabel(account.name);
    $('demo-avatar').classList.add('hidden');
    $('profile-open').classList.remove('hidden');
    $('logout-btn').classList.remove('hidden');
    $('reset-btn').classList.add('hidden');
    $('export-local-stock').classList.add('hidden');
    $('deletion-policy').classList.toggle('hidden', !manager);
    $('connection-status').classList.remove('hidden');
    $('add-btn').classList.toggle('hidden', !manager);
    $('inventory-btn').classList.toggle('hidden', !manager);
    $('backup-tab').classList.toggle('hidden', !manager);
    $('users-tab').classList.toggle('hidden', !manager);
    $('audit-tab').classList.toggle('hidden', !manager);
    $('environment-label').textContent = 'Estoque compartilhado';
    $('environment-detail').textContent = 'Dados no servidor StockLab';
    $('storage-label').textContent = 'Banco central do StockLab';
    $('login-screen').classList.add('hidden');
    $('workspace').classList.remove('hidden');
    const managerTab = ['usuarios', 'auditoria'].find(name =>
      location.pathname === `/${name}` || location.hash === `#${name}`);
    if (manager && managerTab) tab(managerTab);
    else if (manager && location.pathname === '/backups') tab('backups');
    else {
      tab(location.hash === '#reposicao' ? 'reposicao' : 'inicio');
      if (managerTab) {
        notify(managerTab === 'usuarios' ? 'A seção Usuários está disponível para gestores.'
          : 'A seção Auditoria está disponível para gestores.');
      }
    }
  }

  async function refreshShared(allowDraft = false) {
    if (!account || sharedWritePending || (draftRefreshPending && !allowDraft)) return false;
    const previousAccount = account;
    const openDialog = [...document.querySelectorAll('dialog[open]:not(#product-details-dialog)')].at(-1);
    const statusOnly = openDialog && !allowDraft ? '&check=1' : '';
    try {
      const result = await api(`stock?revision=${revision}${statusOnly}`);
      if (account !== previousAccount || result.revision < revision) return false;
      if (result.revision === revision) {
        showConnection('Conectado');
      } else if (result.data && (allowDraft || !document.querySelector('dialog[open]:not(#product-details-dialog)'))) {
        applySharedState(result);
        render();
      } else {
        showConnection('Há dados mais recentes');
        if (openDialog?.open && (openDialog.id !== 'confirmation-dialog' || openDialog.dataset.kind === 'inventory')) {
          openDialog.querySelector('.refresh-draft')?.classList.remove('hidden');
        }
      }
      return true;
    } catch (error) {
      if (error.status === 401 && account === previousAccount) showLogin(error.message);
      if (allowDraft) throw error;
      return false;
    }
  }

  async function refreshDraft(event) {
    if (sharedWritePending || draftRefreshPending) return;
    const button = event.currentTarget;
    const dialog = button.closest('dialog');
    const error = dialog.querySelector('.form-error[role="alert"]:not(#move-quantity-error)');
    button.disabled = true;
    draftRefreshPending = true;
    try {
      if (!await refreshShared(true)) return;
      if (!dialog.open) return;
      button.classList.add('hidden');
      if (dialog.id === 'product-dialog') {
        const current = data.products.find(product => product.id === Number($('product-id').value));
        if (current && productDraftBase) fillUnchangedProductFields(current);
        updateAdjustmentReason();
      } else {
        const field = dialog.id === 'movement-dialog' ? 'move-product' : 'inventory-product';
        const selected = $(field).value;
        $(field).innerHTML = productOptions();
        $(field).value = selected;
        if (field === 'move-product') {
          updateMovementBalance();
        } else {
          if (dialog.id === 'confirmation-dialog') dialog.close();
          showInventoryDifference();
          $('inventory-error').textContent = selected && !$(field).value
            ? 'O produto selecionado ficou indisponível. Selecione um produto ativo.'
            : 'Dados atualizados. Revise o saldo antes de confirmar a contagem.';
          return;
        }
      }
      error.textContent = dialog.id === 'movement-dialog' && !$('move-product').value
        ? 'O produto selecionado ficou indisponível. Selecione um produto ativo.'
        : 'Dados atualizados. Revise os campos antes de salvar.';
    } catch (failure) {
      error.textContent = failure.message;
    } finally {
      button.disabled = false;
      draftRefreshPending = false;
    }
  }

  function updateProfileLabel(name) {
    $('account-avatar').textContent = [...name.trim()].slice(0, 2).join('').toUpperCase();
    $('account-label').textContent = `${name} · ${account.role === 'gestor' ? 'Gestor' : 'Operador'}`;
  }

  let profileRequest = 0;
  async function requestProfile(body) {
    const dialog = $('profile-dialog');
    const fields = $('profile-fields');
    const request = ++profileRequest;
    fields.disabled = true;
    $('profile-save').disabled = true;
    $('profile-error').textContent = '';
    $('profile-status').textContent = body ? 'Salvando perfil…' : 'Carregando perfil…';
    try {
      const profile = await api('profile', body);
      if (request !== profileRequest || !dialog.open) return;
      $('profile-name').value = profile.displayName;
      $('profile-email').value = profile.email;
      updateProfileLabel(profile.displayName || profile.name);
      $('profile-status').textContent = body ? 'Perfil atualizado.' : '';
      fields.disabled = false;
    } catch (error) {
      if (request !== profileRequest || !dialog.open) return;
      if (error.status === 401) showLogin(error.message);
      else {
        $('profile-status').textContent = '';
        $('profile-error').textContent = error.message;
        fields.disabled = !body;
      }
    } finally {
      if (request === profileRequest && dialog.open) $('profile-save').disabled = fields.disabled;
    }
  }

  function openProfile() {
    $('profile-form').reset();
    $('profile-account').textContent = account.name;
    $('profile-role').textContent = account.role === 'gestor' ? 'Gestor' : 'Operador';
    $('profile-dialog').showModal();
    requestProfile();
  }

  function saveProfile(event) {
    event.preventDefault();
    if ($('profile-fields').disabled) return;
    requestProfile({displayName: $('profile-name').value, email: $('profile-email').value});
  }

  function renderPendingAccess(access) {
    const firstRender = pendingAccess === null;
    pendingAccess = access.name;
    $('login-name').value = access.name;
    $('login-screen').classList.add('awaiting-access');
    $('login-form').classList.add('hidden');
    $('access-card').classList.remove('hidden');
    $('access-request').classList.toggle('hidden', access.requested);
    const message = access.requested
      ? 'Código solicitado. Assim que um gestor confirmar o acesso, o estoque abrirá automaticamente.'
      : 'Sua conta está cadastrada. Solicite o código para que um gestor libere seu acesso como operador.';
    if ($('access-status').textContent !== message) $('access-status').textContent = message;
    if (firstRender) $('access-title').focus();
  }

  async function checkAccess(request = false) {
    if (accessChecking) return;
    accessChecking = true;
    const generation = accessGeneration;
    const button = $('access-request');
    button.disabled = request;
    $('access-error').textContent = '';
    try {
      const access = await api(request ? 'access/request' : 'access', request ? {} : undefined);
      if (generation !== accessGeneration) return;
      if (access.approved) {
        await loadShared();
      } else {
        renderPendingAccess(access);
        if (request) $('access-title').focus();
      }
    } catch (error) {
      if (generation !== accessGeneration || (!pendingAccess && error.status === 401)) return;
      if (error.status === 401) showLogin(error.message);
      else if (pendingAccess) $('access-error').textContent = error.message;
      else showLogin(error.message);
    } finally {
      accessChecking = false;
      button.disabled = false;
    }
  }

  async function approveAccess(button) {
    button.disabled = true;
    $('users-error').textContent = '';
    try {
      await api('access/approve', {name: button.dataset.accessUser, code: button.dataset.accessCode});
      await loadUsers();
      notify('Acesso liberado para o operador.', 'success');
    } catch (error) {
      if (error.status === 401) showLogin(error.message);
      else $('users-error').textContent = error.message;
    } finally {
      button.disabled = false;
    }
  }

  function setPasswordVisibility(visible) {
    const button = document.querySelector('[data-password-toggle]');
    $('login-password').type = visible ? 'text' : 'password';
    button.textContent = visible ? 'Ocultar' : 'Mostrar';
    button.setAttribute('aria-label', `${button.textContent} senha`);
  }

  async function signIn(event) {
    event.preventDefault();
    const button = event.submitter;
    if (button) {
      button.disabled = true;
      button.textContent = 'Entrando…';
    }
    $('login-error').textContent = '';
    $('login-status').textContent = 'Autenticando…';
    try {
      await initialAccessCheck;
      if (pendingAccess || account) return;
      await api('login', {
        name: $('login-name').value.trim(), password: $('login-password').value
      });
      await checkAccess();
    } catch (error) {
      showLogin(error.message);
    } finally {
      $('login-password').value = '';
      setPasswordVisibility(false);
      $('login-status').textContent = '';
      if (button) {
      button.disabled = false;
        button.textContent = 'Entrar';
      }
    }
  }

  async function signOut() {
    try {
      await api('logout', {});
      showLogin();
    } catch (error) {
      if (error.status === 401) showLogin();
      else notify(error.message, 'error');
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
    currentTab = name;
    if (shared && account) {
      const path = ['backups', 'usuarios', 'auditoria'].includes(name) ? `/${name}` : '/estoque';
      const fragment = name === 'reposicao' ? '#reposicao' : '';
      if (location.pathname !== path || location.hash !== fragment) {
        history.replaceState(null, '', path + fragment);
      }
    }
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
      usuarios: ['Usuários', 'Gerenciamento de usuários', 'Convide operadores, consulte os perfis e controle o acesso.'],
      auditoria: ['Auditoria', 'Auditoria administrativa', 'Consulte quem realizou cada operação e quando.'],
      sobre: ['Sobre o sistema', 'Conheça o StockLab', 'Informações para a equipe responsável pela evolução desta solução.'],
    };
    const [crumb, title, description] = titles[name];
    $('crumb').textContent = crumb;
    $('page-title').textContent = title;
    $('page-description').textContent = description;
    $('move-btn').classList.toggle('hidden', name !== 'movimentacoes');
    $('add-btn').classList.toggle('hidden', name === 'movimentacoes' || !mayManage());
    render();
    if (name === 'backups') loadBackups();
    if (name === 'usuarios') loadUsers();
    if (name === 'auditoria') loadAudit();
  }
  const minimumOf = product => product.minimum ?? 5;
  const isActive = product => product.active !== false;
  const needsRestock = product => isActive(product) && product.stock < minimumOf(product);
  const restockProducts = () => data.products.filter(needsRestock).sort((a, b) => a.stock - b.stock);
  const quantityToRestock = product => minimumOf(product) - product.stock;
  const mayManage = () => !shared || account?.role === 'gestor';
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

  function appendMovement(product, type, quantity, note, responsible = account?.name) {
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

  function render(){
    $('metric-products').textContent=number(data.products.length);
    $('metric-units').textContent=number(data.products.reduce((sum,p)=>sum+p.stock,0));
    $('metric-value').textContent=money(data.products.reduce((cents, product) => cents + Math.round(product.price * 100) * product.stock, 0) / 100);
    const low = restockProducts();
    $('metric-alerts').textContent = number(low.length);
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
    renderProducts();
    renderRestockReport(low);
    renderHistoryOptions();
    renderMovements();
    renderInventories();
  }

  const normalizeSearch = text => text.trim().toLocaleLowerCase('pt-BR');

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
          <header><h3>${escape(product.name)}</h3><p class="item-sub">${escape(product.sku)}</p></header>
          <dl class="product-fields">${productFieldsMarkup(product)}</dl>
          <div class="table-actions">${productAction(product, 'details', 'Ver detalhes')}</div>
        </article>`).join('') : `<p class="empty">${empty}</p>`;
    } else {
      container.innerHTML = products.length ? products.map(product => `
        <tr>
          <td><strong>${escape(product.name)}</strong><small>${escape(product.sku)}</small></td>
          <td>${escape(product.category)}</td><td>${money(product.price)}</td><td>${number(product.stock)}</td>
          <td>${number(minimumOf(product))}</td><td>${productBadge(product)}</td>
          <td><div class="table-actions">
            ${productAction(product, 'details', 'Ver detalhes')}
            ${mayManage() ? productAction(product, 'edit', 'Editar') : ''}
          </div></td>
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
    $('product-details-fields').innerHTML = productFieldsMarkup(product);
    $('product-details-edit').classList.toggle('hidden', !mayManage());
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

  let productDraftBase;
  const productFields = product => ({
    name: product?.name ?? '', sku: product?.sku ?? '', category: product?.category ?? 'Informática',
    price: product?.price ?? '', stock: product?.stock ?? '', minimum: product ? minimumOf(product) : 5,
    state: product && !isActive(product) ? 'inactive' : 'active'
  });

  function fillUnchangedProductFields(product) {
    const latest = productFields(product);
    for (const [field, value] of Object.entries(latest)) {
      const input = $(`input-${field}`);
      if (input.value === String(productDraftBase[field])) input.value = value;
    }
    productDraftBase = latest;
  }

  function openProduct(id) {
    $('product-form').reset();
    $('product-error').textContent = '';
    const product = data.products.find(item => item.id === id);
    $('product-dialog-title').textContent = product ? 'Editar produto' : 'Novo produto';
    $('product-id').value = product?.id ?? '';
    $('product-state-field').hidden = !product;
    productDraftBase = productFields(product);
    for (const [field, value] of Object.entries(productDraftBase)) $(`input-${field}`).value = value;
    $('product-dialog').querySelector('.refresh-draft').classList.add('hidden');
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

    if (!name || !sku || !Number.isFinite(price) || price < 0 || !Number.isSafeInteger(stock) || stock < 0 ||
        !Number.isSafeInteger(minimum) || minimum < 0) {
      reportError('Revise os campos do produto.');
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

    const fields = {name, sku, category, price, stock, minimum, active};
    const candidate = () => {
      const movements = original && stock !== original.stock
        ? appendMovement(original, 'ajuste', stock - original.stock, reason) : data.movements;
      const products = id
        ? data.products.map(product => product.id === id ? {...product, ...fields} : product)
        : [...data.products, {id: nextId(data.products), ...fields}];
      return {...data, products, movements};
    };

    const operation = {action: 'product', productId: id || null, fields, note: reason};
    if (!await saveWithFeedback(event.currentTarget, 'Salvando produto…',
      () => persist(candidate, reportError, operation))) return;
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
    dialog.querySelector('.refresh-draft').classList.add('hidden');
    confirmedAction = action;
    dialog.showModal();
  }

  async function restoreDemoData(reportError) {
    if (!await persist(initialData(), reportError, {action: 'recover-local'})) return false;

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
    $('movement-dialog').querySelector('.refresh-draft').classList.add('hidden');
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
    const operation = {action: 'movement', productId: id, type, quantity, note};
    if (!await saveWithFeedback(event.currentTarget, 'Registrando movimentação…',
      () => persist(candidate, reportError, operation))) return;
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
    $('inventory-dialog').querySelector('.refresh-draft').classList.add('hidden');
    $('inventory-product').innerHTML = productOptions();
    $('inventory-responsible-field').classList.toggle('hidden', shared);
    $('inventory-responsible').required = !shared;
    showInventoryDifference();
    $('inventory-dialog').showModal();
  }

  function reviewInventory(event) {
    event.preventDefault();
    const product = inventoryProduct();
    const count = Number($('inventory-count').value);
    const reason = $('inventory-reason').value.trim();
    const responsible = account?.name ?? $('inventory-responsible').value.trim();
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
        if (!await persist(candidate, reportError, {action: 'inventory', productId: product.id, count, note: reason})) return false;
        $('inventory-dialog').close();
        render();
        notify('Contagem registrada.', 'success');
        return true;
      }
    });
  }

  let reviewedBackup;
  let backupReviewRequest = 0;
  let backupListRequest = 0;

  function clearBackupReview() {
    backupReviewRequest += 1;
    reviewedBackup = null;
    $('backup-review').classList.add('hidden');
  }

  async function loadBackups() {
    clearBackupReview();
    const request = backupReviewRequest;
    const listRequest = ++backupListRequest;
    $('backup-error').textContent = '';
    try {
      const backups = await api('backups');
      if (listRequest !== backupListRequest) return;
      const select = $('backup-list');
      select.innerHTML = backups.map(backup =>
        `<option value="${backup.id}">${backupDate(backup.created)}</option>`
      ).join('');
      $('backup-last').textContent = backups.length
        ? `Último backup: ${backupDate(backups[0].created)}` : 'Nenhum backup disponível.';
      $('backup-preview').disabled = backups.length === 0;
    } catch (error) {
      if (request === backupReviewRequest) $('backup-error').textContent = error.message;
    }
  }

  const backupDate = created => new Date(created * 1000).toLocaleString('pt-BR');

  async function createBackup() {
    try {
      await api('backups', {});
      await loadBackups();
      notify('Backup criado.', 'success');
    } catch (error) {
      $('backup-error').textContent = error.message;
    }
  }

  async function previewBackup() {
    const selected = $('backup-list').value;
    if (!selected) return;
    clearBackupReview();
    const request = backupReviewRequest;
    $('backup-error').textContent = '';
    try {
      const backup = await api(`backups/${selected}`);
      if (request === backupReviewRequest) renderBackupPreview(backup, $('backup-preview'));
    } catch (error) {
      if (request === backupReviewRequest) $('backup-error').textContent = error.message;
    }
  }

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
      const backup = await api('recovery/preview', {backup: archive});
      if (request === backupReviewRequest) renderBackupPreview(backup, input);
    } catch (error) {
      if (request === backupReviewRequest) $('backup-error').textContent = error.message;
    }
  }

  async function exportLocalStock() {
    if (corruptSnapshot !== null || savedSnapshot === undefined) {
      notify('Recupere os dados locais antes de exportar o estoque.');
      return;
    }
    try {
      if (localStorage.getItem(KEY) !== savedSnapshot) {
        notify('O estoque mudou em outra aba. Recarregue a página antes de exportar.');
        return;
      }
      const payload = JSON.stringify(data);
      const bytes = new TextEncoder().encode(payload);
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      const checksum = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
      const archive = {format: 'stocklab-backup-v1', created: Math.floor(Date.now() / 1000), payload, checksum};
      const file = new Blob([JSON.stringify(archive)], {type: 'application/json'});
      if (file.size > backupLimit) throw new Error('O estoque excede o tamanho recuperável de um backup.');
      downloadFile(`stocklab-local-${archive.created}.json`, file);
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
      message: `A cópia de ${backupDate(backup.created)} vai substituir o estoque compartilhado. Uma cópia do estado atual será criada antes da troca.`,
      label: 'Restaurar cópia',
      action: async reportError => {
        try {
          const result = backup.id
            ? await api(`backups/${backup.id}`, {revision: backup.revision})
            : await api('recovery', {revision: backup.revision, backup: backup.archive});
          applySharedState(result);
          render();
          await loadBackups();
          notify('Backup restaurado.', 'success');
          return true;
        } catch (error) {
          reportError(error.message);
          return false;
        }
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

  for (const button of document.querySelectorAll('[data-tab], [data-open-tab]')) {
    button.addEventListener('click', () => {
      tab(button.dataset.tab ?? button.dataset.openTab);
      $('page-title').focus();
    });
  }
  document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>$(b.dataset.close).close()));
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
    if (edit && mayManage()) openProduct(Number(edit.dataset.edit));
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
  $('product-details-edit').addEventListener('click', () => {
    if (mayManage()) openProduct(detailProductId);
  });
  document.querySelector('[data-password-toggle]').addEventListener('click', () => {
    setPasswordVisibility($('login-password').type === 'password');
  });

  $('product-details-move').addEventListener('click', () => openMovement(detailProductId));
  $('input-stock').addEventListener('input', updateAdjustmentReason);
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
  document.querySelectorAll('.refresh-draft').forEach(button => button.addEventListener('click', refreshDraft));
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
  $('backup-create').addEventListener('click', createBackup);
  $('backup-list').addEventListener('change', clearBackupReview);
  $('backup-preview').addEventListener('click', previewBackup);
  $('backup-file').addEventListener('change', previewUploadedBackup);
  $('backup-download').addEventListener('click', downloadBackup);
  $('backup-restore').addEventListener('click', restoreBackup);
  $('profile-open').addEventListener('click', openProfile);
  $('profile-form').addEventListener('submit', saveProfile);
  $('access-request').addEventListener('click', () => checkAccess(true));
  $('access-logout').addEventListener('click', signOut);
  $('login-form').addEventListener('submit', signIn);
  $('logout-btn').addEventListener('click', signOut);
  $('register-form').addEventListener('submit', registerOperator);
  $('users-refresh').addEventListener('click', loadUsers);
  $('audit-refresh').addEventListener('click', () => loadAudit());
  $('audit-more').addEventListener('click', () => {
    if (nextAuditPage) loadAudit(nextAuditPage);
  });
  $('users-table').addEventListener('click', event => {
    if (!shared || !mayManage()) return;
    const approve = event.target.closest('[data-access-user]');
    if (approve) {
      approveAccess(approve);
      return;
    }
    const button = event.target.closest('[data-user]');
    if (button) confirmUserState(button);
  });
  if (shared) {
    window.addEventListener('pageshow', event => {
      if (event.persisted) location.reload();
    });
    $('workspace').classList.add('hidden');
    if (location.pathname === '/cadastro') showRegistration();
    else if (location.pathname === '/login') {
      showLogin();
      initialAccessCheck = checkAccess();
    }
    else loadShared().catch(error => showLogin(error.status === 401 ? '' : error.message));
    setInterval(() => {
      refreshLoginConnection();
      if (pendingAccess) checkAccess();
      else refreshShared();
    }, 5000);
    const showOffline = () => {
      showConnection('Sem conexão');
      showLoginConnection('unavailable', 'Sem conexão');
    };
    if (!navigator.onLine) showOffline();
    window.addEventListener('offline', showOffline);
    window.addEventListener('online', () => {
      refreshLoginConnection();
      refreshShared();
    });
  } else {
    if (location.hash === '#reposicao') tab('reposicao');
    else render();
    $('local-recovery').classList.toggle('hidden', corruptSnapshot === null);
    if (notifyOnLoad) notify('Não foi possível carregar os dados locais.', 'error');
  }
})();
