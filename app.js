/* StockLab v1.5 - cenário fictício para continuidade de projeto. */
(() => {
  'use strict';
  const shared = document.documentElement.dataset.shared === 'true';
  let account;
  let revision = 0;
  let lastSync;
  let sharedWritePending = false;
  let draftRefreshPending = false;
  const backupLimit = 32 * 1024 * 1024 - 1024;
  const historyPageSize = 25;
  let historyPage = 1;
  const KEY = 'stocklab.demo.v14';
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

  function applySharedState(result) {
    data = result.data;
    revision = result.revision;
    lastSync = new Date();
    showConnection('Conectado');
  }

  function showLogin(message = '') {
    account = null;
    data = null;
    lastSync = null;
    for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
    $('workspace').classList.add('hidden');
    $('login-screen').classList.remove('hidden');
    $('login-error').textContent = message;
    $('login-name').focus();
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

    account = result.user;
    applySharedState(result);
    const manager = account.role === 'gestor';
    $('account-label').textContent = `${account.name} · ${manager ? 'Gestor' : 'Operador'}`;
    $('logout-btn').classList.remove('hidden');
    $('reset-btn').classList.add('hidden');
    $('export-local-stock').classList.add('hidden');
    $('deletion-policy').classList.toggle('hidden', !manager);
    $('connection-status').classList.remove('hidden');
    $('add-btn').classList.toggle('hidden', !manager);
    $('inventory-btn').classList.toggle('hidden', !manager);
    $('backup-tab').classList.toggle('hidden', !manager);
    $('environment-label').textContent = 'Estoque compartilhado';
    $('environment-detail').textContent = 'Dados no servidor StockLab';
    $('storage-label').textContent = 'Banco central do StockLab';
    $('login-screen').classList.add('hidden');
    $('workspace').classList.remove('hidden');
    tab('inicio');
  }

  async function refreshShared(allowDraft = false) {
    if (!account || sharedWritePending || (draftRefreshPending && !allowDraft)) return false;
    const previousAccount = account;
    const openDialog = [...document.querySelectorAll('dialog[open]')].at(-1);
    const statusOnly = openDialog && !allowDraft ? '&check=1' : '';
    try {
      const result = await api(`stock?revision=${revision}${statusOnly}`);
      if (account !== previousAccount || result.revision < revision) return false;
      if (result.revision === revision) {
        showConnection('Conectado');
      } else if (result.data && (allowDraft || !document.querySelector('dialog[open]'))) {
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

  async function signIn(event) {
    event.preventDefault();
    const button = event.submitter;
    if (button) button.disabled = true;
    try {
      await api('login', {
        name: $('login-name').value.trim(), password: $('login-password').value
      });
      await loadShared();
    } catch (error) {
      showLogin(error.message);
    } finally {
      $('login-password').value = '';
      if (button) button.disabled = false;
    }
  }

  async function signOut() {
    try {
      await api('logout', {});
      showLogin();
    } catch (error) {
      if (error.status === 401) showLogin();
      else notify(error.message);
    }
  }

  let currentTab='inicio';
  let notificationTimer;
  function notify(message) { const el=$('toast'); el.textContent=message; el.classList.add('visible'); clearTimeout(notificationTimer); notificationTimer=setTimeout(()=>el.classList.remove('visible'),3500); }
  function tab(name){ currentTab=name; for(const b of document.querySelectorAll('.nav-link')) b.classList.toggle('active',b.dataset.tab===name); for(const s of document.querySelectorAll('.tab-content')) s.classList.toggle('hidden',s.id!==`tab-${name}`); const titles={inicio:['Visão geral','Visão geral do estoque','Acompanhe os produtos, o saldo registrado e as últimas movimentações.'],produtos:['Produtos','Catálogo de produtos','Cadastre e mantenha as informações dos itens comercializados.'],movimentacoes:['Movimentações','Entradas e saídas','Consulte o histórico de movimentações e registre novas operações.'],backups:['Backups','Cópias de segurança','Revise as cópias de segurança do estoque.'],sobre:['Sobre o sistema','Conheça o StockLab','Informações para a equipe responsável pela evolução desta solução.']}; const [crumb,title,desc]=titles[name]; $('crumb').textContent=crumb;$('page-title').textContent=title;$('page-description').textContent=desc;render(); if (name === 'backups') loadBackups(); }
  const minimumOf = product => product.minimum ?? 5;
  const isActive = product => product.active !== false;
  const needsRestock = product => isActive(product) && product.stock < minimumOf(product);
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
    $('metric-alerts').textContent=number(data.products.filter(needsRestock).length);
    const low=data.products.filter(needsRestock).sort((a,b)=>a.stock-b.stock);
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

  function renderProducts(){let products=filtered(); $('table-summary').textContent=`Exibindo ${products.length} de ${data.products.length} produto(s)`;$('product-table').innerHTML=products.length?products.map(p=>{const[s,c]=status(p);return `<tr><td><strong>${escape(p.name)}</strong><small>${escape(p.sku)}</small></td><td>${escape(p.category)}</td><td>${money(p.price)}</td><td>${number(p.stock)}</td><td>${number(minimumOf(p))}</td><td><span class="state-badge ${c}">${s}</span></td><td>${mayManage() ? `<div class="table-actions"><button type="button" data-edit="${p.id}">Editar</button></div>` : '—'}</td></tr>`}).join(''):'<tr><td colspan="7" style="text-align:center;padding:35px">Nenhum produto encontrado.</td></tr>'; }
  function renderMovements() {
    const movements = filteredMovements();
    const pages = Math.max(1, Math.ceil(movements.length / historyPageSize));
    historyPage = Math.min(historyPage, pages);
    const offset = (historyPage - 1) * historyPageSize;
    $('history-pagination').classList.toggle('hidden', pages < 2);
    $('history-page-status').textContent = `Página ${historyPage} de ${pages} · ${movements.length} movimentações`;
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

    if (!await persist(candidate, reportError, {action: 'product', productId: id || null, fields, note: reason})) return;
    render();
    $('product-dialog').close();
    notify(id ? 'Produto atualizado.' : 'Produto cadastrado.');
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
      if (await confirmedAction(reportError)) $('confirmation-dialog').close();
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

  function openMovement() {
    if (!data.products.some(isActive)) {
      notify('É necessário ter um produto ativo para movimentar.');
      return;
    }
    $('movement-form').reset();
    $('movement-error').textContent = '';
    $('movement-dialog').querySelector('.refresh-draft').classList.add('hidden');
    $('move-product').innerHTML = productOptions();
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
    if (!await persist(candidate, reportError, {action: 'movement', productId: id, type, quantity, note})) return;
    historyPage = 1;
    render();
    $('movement-dialog').close();
    notify('Movimentação registrada com sucesso.');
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
        notify('Contagem registrada.');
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
      notify('Backup criado.');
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
      if (request === backupReviewRequest) renderBackupPreview(backup);
    } catch (error) {
      if (request === backupReviewRequest) $('backup-error').textContent = error.message;
    }
  }

  function renderBackupPreview(backup) {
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
      if (request === backupReviewRequest) renderBackupPreview(backup);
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
          notify('Backup restaurado.');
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
    notify('Exportação concluída.');
  }

  function exportCsv() {
    const header = ['Código', 'Nome', 'Categoria', 'Preço', 'Estoque', 'Estoque mínimo', 'Estado'];
    const rows = filtered().map(p => [p.sku, p.name, p.category, p.price, p.stock, minimumOf(p), isActive(p) ? 'Ativo' : 'Inativo']);
    downloadCsv('stocklab-produtos.csv', [header, ...rows]);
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

  document.querySelectorAll('.nav-link').forEach(b=>b.addEventListener('click',()=>tab(b.dataset.tab)));
  document.querySelectorAll('[data-open-tab]').forEach(b=>b.addEventListener('click',()=>tab(b.dataset.openTab)));
  document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>$(b.dataset.close).close()));
  $('add-btn').addEventListener('click',()=>openProduct());$('product-form').addEventListener('submit',saveProduct);
  $('product-table').addEventListener('click', event => {
    const edit = event.target.closest('[data-edit]');
    if (edit) openProduct(Number(edit.dataset.edit));
  });
  $('input-stock').addEventListener('input', updateAdjustmentReason);
  $('input-state').addEventListener('change', updateAdjustmentReason);
  $('search-input').addEventListener('input',renderProducts);$('category-filter').addEventListener('change',renderProducts);
  $('move-btn').addEventListener('click',openMovement);$('movement-form').addEventListener('submit',saveMovement);
  $('export-btn').addEventListener('click',exportCsv);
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
  $('history-prev').addEventListener('click', () => { historyPage -= 1; renderMovements(); });
  $('history-next').addEventListener('click', () => { historyPage += 1; renderMovements(); });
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
  $('login-form').addEventListener('submit', signIn);
  $('logout-btn').addEventListener('click', signOut);
  if (shared) {
    $('workspace').classList.add('hidden');
    loadShared().catch(error => showLogin(error.status === 401 ? '' : error.message));
    setInterval(() => refreshShared(), 5000);
    window.addEventListener('offline', () => showConnection('Sem conexão'));
    window.addEventListener('online', () => refreshShared());
  } else {
    render();
    $('local-recovery').classList.toggle('hidden', corruptSnapshot === null);
    if (notifyOnLoad) notify('Não foi possível carregar os dados locais.');
  }
})();
