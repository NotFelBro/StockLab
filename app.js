/* StockLab v1.5 - cenário fictício para continuidade de projeto. */
(() => {
  'use strict';
  const shared = document.documentElement.dataset.shared === 'true';
  let account;
  let revision = 0;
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

  try {
    const snapshot = localStorage.getItem(KEY);
    if (snapshot !== null) {
      const saved = JSON.parse(snapshot);
      if (!Array.isArray(saved?.products) || !Array.isArray(saved?.movements)) {
        throw new Error('Dados locais inválidos.');
      }
      data = saved;
    }
    savedSnapshot = snapshot;
  } catch {
    notifyOnLoad = true;
  }

  async function persist(nextData, reportError = notify, action) {
    if (shared) {
      try {
        applySharedState(await api('stock', {revision, data: nextData, action}));
        return true;
      } catch (error) {
        reportError(error.message);
        return false;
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

        const snapshot = JSON.stringify(nextData);
        localStorage.setItem(KEY, snapshot);
        savedSnapshot = snapshot;
        data = nextData;
        return true;
      });
    } catch {
      reportError('Não foi possível salvar os dados neste navegador. Tente novamente.');
      return false;
    }
  }
  async function api(path, body) {
    let response;
    try {
      response = await fetch(`/api/${path}`, body === undefined ? {} : {
        method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)
      });
    } catch {
      throw new Error('Não foi possível conectar ao servidor StockLab.');
    }
    const result = await response.json();
    if (!response.ok) {
      const error = new Error(result.error);
      error.status = response.status;
      throw error;
    }
    return result;
  }

  function applySharedState(result) {
    data = result.data;
    revision = result.revision;
  }

  function showLogin(message = '') {
    account = null;
    data = null;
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
          revision: result.revision, data: initialData(), action: 'initialize'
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

  async function refreshShared() {
    if (!account || document.querySelector('dialog[open]')) return;
    const previousAccount = account;
    try {
      const result = await api('stock');
      if (account !== previousAccount) return;
      if (result.revision > revision && !document.querySelector('dialog[open]')) {
        applySharedState(result);
        render();
      }
    } catch (error) {
      if (error.status === 401 && account === previousAccount) showLogin(error.message);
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
  function tab(name){ currentTab=name; for(const b of document.querySelectorAll('.nav-link')) b.classList.toggle('active',b.dataset.tab===name); for(const s of document.querySelectorAll('.tab-content')) s.classList.toggle('hidden',s.id!==`tab-${name}`); const titles={inicio:['Visão geral','Visão geral do estoque','Acompanhe os produtos, o saldo disponível e as últimas movimentações.'],produtos:['Produtos','Catálogo de produtos','Cadastre e mantenha as informações dos itens comercializados.'],movimentacoes:['Movimentações','Entradas e saídas','Consulte o histórico de movimentações e registre novas operações.'],backups:['Backups','Cópias de segurança','Revise as cópias de segurança do estoque.'],sobre:['Sobre o sistema','Conheça o StockLab','Informações para a equipe responsável pela evolução desta solução.']}; const [crumb,title,desc]=titles[name]; $('crumb').textContent=crumb;$('page-title').textContent=title;$('page-description').textContent=desc;render(); if (name === 'backups') loadBackups(); }
  const minimumOf = product => product.minimum ?? 5;
  const needsRestock = product => product.stock < minimumOf(product);
  const mayManage = () => !shared || account?.role === 'gestor';
  const status = p => p.stock===0 ? ['Sem estoque','zero'] : needsRestock(p) ? ['Estoque baixo','low'] : ['Disponível','good'];
  function movementDetails(movement) {
    if (movement.type === 'ajuste') {
      return {label: 'Ajuste', icon: '↔', sign: movement.quantity > 0 ? '+' : '', style: 'low'};
    }
    if (movement.type === 'saida') {
      return {label: 'Saída', icon: '↗', sign: '-', style: 'low'};
    }
    return {label: 'Entrada', icon: '↙', sign: '+', style: 'good'};
  }

  function appendMovement(product, type, quantity, note, responsible = account?.name) {
    const movement = {
      id: Math.max(0, ...data.movements.map(item => item.id)) + 1,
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

    return data.products.filter(product =>
      (!category || product.category === category) && (!replenish || needsRestock(product)) &&
      (normalizeSearch(product.name).includes(query) || normalizeSearch(product.sku).includes(query))
    );
  }

  function renderProducts(){let products=filtered(); $('table-summary').textContent=`Exibindo ${products.length} de ${data.products.length} produto(s)`;$('product-table').innerHTML=products.length?products.map(p=>{const[s,c]=status(p);return `<tr><td><strong>${escape(p.name)}</strong><small>${escape(p.sku)}</small></td><td>${escape(p.category)}</td><td>${money(p.price)}</td><td>${number(p.stock)}</td><td>${number(minimumOf(p))}</td><td><span class="state-badge ${c}">${s}</span></td><td>${mayManage() ? `<div class="table-actions"><button type="button" data-edit="${p.id}">Editar</button><button type="button" class="danger" data-remove="${p.id}">Excluir</button></div>` : '—'}</td></tr>`}).join(''):'<tr><td colspan="7" style="text-align:center;padding:35px">Nenhum produto encontrado.</td></tr>'; }
  function renderMovements() {
    const movements = filteredMovements();
    $('movement-table').innerHTML = movements.length ? movements.map(movement => {
      const {label, style} = movementDetails(movement);
      const date = new Date(movement.date).toLocaleString('pt-BR');
      const quantity = movement.type === 'ajuste' && movement.quantity > 0
        ? `+${number(movement.quantity)}`
        : number(movement.quantity);

      return `<tr>
        <td>${date}</td>
        <td><strong>${escape(movement.product)}</strong></td>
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
    const needsReason = Boolean(product && stock !== '' && Number(stock) !== product.stock);

    $('adjustment-reason-field').hidden = !needsReason;
    $('input-adjustment-reason').disabled = !needsReason;
    $('input-adjustment-reason').required = needsReason;
  }

  function openProduct(id) {
    $('product-form').reset();
    $('product-error').textContent = '';
    const product = data.products.find(item => item.id === id);
    $('product-dialog-title').textContent = product ? 'Editar produto' : 'Novo produto';
    $('product-id').value = product?.id ?? '';
    $('input-name').value = product?.name ?? '';
    $('input-sku').value = product?.sku ?? '';
    $('input-category').value = product?.category ?? 'Informática';
    $('input-price').value = product?.price ?? '';
    $('input-stock').value = product?.stock ?? '';
    $('input-minimum').value = product ? minimumOf(product) : 5;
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

    let movements = data.movements;
    if (original && stock !== original.stock) {
      const reason = $('input-adjustment-reason').value.trim();
      if (!reason) {
        reportError('Informe o motivo do ajuste de estoque.');
        $('input-adjustment-reason').focus();
        return;
      }
      movements = appendMovement(original, 'ajuste', stock - original.stock, reason);
    }

    const fields = {name, sku, category, price, stock, minimum};
    const products = id
      ? data.products.map(product => product.id === id ? {...product, ...fields} : product)
      : [...data.products, {id: Math.max(0, ...data.products.map(product => product.id)) + 1, ...fields}];

    if (!await persist({...data, products, movements}, reportError, 'product')) return;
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
    confirmedAction = action;
    dialog.showModal();
  }

  function requestProductRemoval(id) {
    const product = data.products.find(item => item.id === id);
    if (!product) return;

    openConfirmation({
      kind: 'delete',
      title: 'Excluir produto?',
      message: `Tem certeza de que deseja excluir "${product.name}" (SKU ${product.sku})?`,
      label: 'Confirmar exclusão',
      action: async reportError => {
        reportError('Exclusão indisponível até a definição da política de exclusão de produtos.');
        return false;
      }
    });
  }

  async function restoreDemoData(reportError) {
    if (!await persist(initialData(), reportError)) return false;

    $('search-input').value = '';
    $('category-filter').value = '';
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
    return data.products.map(product =>
      `<option value="${product.id}">${escape(product.name)} · ${escape(product.sku)}</option>`
    ).join('');
  }

  function openMovement() {
    if (!data.products.length) {
      notify('Cadastre um produto antes de movimentar.');
      return;
    }
    $('movement-form').reset();
    $('movement-error').textContent = '';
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
    if (!product || !['entrada', 'saida'].includes(type)) {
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

    const products = data.products.map(item => item.id === id ? {...item, stock} : item);
    const movements = appendMovement(product, type, quantity, note);
    if (!await persist({...data, products, movements}, reportError, 'movement')) return;
    render();
    $('movement-dialog').close();
    notify('Movimentação registrada com sucesso.');
  }
  function localDay(value) {
    const date = new Date(value);
    const pad = part => String(part).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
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
        (!product || String(movement.productId) === product) && (!type || movement.type === type);
    }).reverse();
  }

  function renderHistoryOptions() {
    const select = $('history-product');
    const selected = select.value;
    const products = new Map();
    for (const movement of data.movements) {
      if (movement.productId) products.set(movement.productId, movement.product);
    }
    for (const product of data.products) products.set(product.id, `${product.name} · ${product.sku}`);
    select.innerHTML = '<option value="">Todos</option>' +
      [...products].map(([id, name]) => `<option value="${escape(id)}">${escape(name)}</option>`).join('');
    select.value = products.has(Number(selected)) ? selected : '';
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
    return data.products.find(product => product.id === Number($('inventory-product').value));
  }

  function showInventoryDifference() {
    const product = inventoryProduct();
    if (!product) return;
    const count = $('inventory-count').value;
    const difference = Number(count) - product.stock;
    $('inventory-comparison').textContent = `Saldo no sistema: ${number(product.stock)}.` +
      (count !== '' ? ` Diferença: ${difference > 0 ? '+' : ''}${number(difference)}.` : '');
  }

  function openInventory() {
    if (!data.products.length) {
      notify('Cadastre um produto antes de conferir o inventário.');
      return;
    }
    $('inventory-form').reset();
    $('inventory-error').textContent = '';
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
    const record = {
      productId: product.id, product: product.name, previous: product.stock, counted: count,
      reason, responsible, date: new Date().toISOString()
    };
    const products = data.products.map(item => item === product ? {...item, stock: count} : item);
    const movements = difference === 0
      ? data.movements
      : appendMovement(product, 'ajuste', difference, reason, responsible);
    const candidate = {...data, products, movements, inventories: [...(data.inventories ?? []), record]};
    openConfirmation({
      kind: 'restore',
      title: 'Confirmar contagem de inventário?',
      message: `${product.name} · saldo atual: ${number(product.stock)}, contagem: ${number(count)}, diferença: ${difference > 0 ? '+' : ''}${number(difference)}. Motivo: ${reason}. Responsável: ${responsible}.`,
      label: 'Salvar contagem',
      action: async reportError => {
        if (!await persist(candidate, reportError, 'inventory')) return false;
        $('inventory-dialog').close();
        render();
        notify('Contagem registrada.');
        return true;
      }
    });
  }

  let reviewedBackup;

  function clearBackupReview() {
    reviewedBackup = null;
    $('backup-review').classList.add('hidden');
  }

  async function loadBackups() {
    try {
      const backups = await api('backups');
      const select = $('backup-list');
      clearBackupReview();
      select.innerHTML = backups.map(backup =>
        `<option value="${backup.id}">${backupDate(backup.created)}</option>`
      ).join('');
      $('backup-last').textContent = backups.length
        ? `Último backup: ${backupDate(backups[0].created)}` : 'Nenhum backup disponível.';
      $('backup-preview').disabled = backups.length === 0;
      $('backup-error').textContent = '';
    } catch (error) {
      $('backup-error').textContent = error.message;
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
    $('backup-error').textContent = '';
    try {
      const backup = await api(`backups/${selected}`);
      if ($('backup-list').value !== selected) return;
      renderBackupPreview(backup);
    } catch (error) {
      $('backup-error').textContent = error.message;
    }
  }

  function renderBackupPreview(backup) {
    reviewedBackup = backup;
    const {products, movements, inventories = []} = backup.data;
    $('backup-summary').textContent = `Cópia de ${backupDate(backup.created)} com ${products.length} produto(s), ${movements.length} movimentação(ões) e ${inventories.length} contagem(ns).`;
    $('backup-products').innerHTML = products.map(product =>
      `<li>${escape(product.name)} · ${escape(product.sku)} · ${number(product.stock)} unidade(s)</li>`
    ).join('');
    $('backup-movements').innerHTML = movements.map(movement =>
      `<li>${escape(movement.product)} · ${movementDetails(movement).label} · ${number(movement.quantity)} · ${new Date(movement.date).toLocaleString('pt-BR')}</li>`
    ).join('');
    $('backup-review').classList.remove('hidden');
  }

  async function previewUploadedBackup() {
    const input = $('backup-file');
    const file = input.files[0];
    if (!file) return;
    clearBackupReview();
    $('backup-error').textContent = '';
    try {
      if (file.size > 7 * 1024 * 1024) throw new Error('O arquivo de backup é muito grande.');
      let archive;
      try {
        archive = JSON.parse(await file.text());
      } catch {
        throw new Error('O arquivo selecionado não contém um backup JSON válido.');
      }
      renderBackupPreview(await api('recovery/preview', {backup: archive}));
    } catch (error) {
      $('backup-error').textContent = error.message;
    } finally {
      input.value = '';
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
    const header = ['Código', 'Nome', 'Categoria', 'Preço', 'Estoque', 'Estoque mínimo'];
    const rows = filtered().map(p => [p.sku, p.name, p.category, p.price, p.stock, minimumOf(p)]);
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
  $('product-table').addEventListener('click',e=>{const edit=e.target.closest('[data-edit]'),remove=e.target.closest('[data-remove]');if(edit)openProduct(Number(edit.dataset.edit));if(remove)requestProductRemoval(Number(remove.dataset.remove));});
  $('input-stock').addEventListener('input', updateAdjustmentReason);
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
      message: 'As alterações feitas neste navegador serão perdidas.',
      label: 'Restaurar dados',
      action: restoreDemoData
    });
  });
  $('confirmation-form').addEventListener('submit', submitConfirmation);
  $('confirmation-dialog').addEventListener('cancel', event => {
    if ($('confirmation-submit').disabled) event.preventDefault();
  });
  $('replenishment-filter').addEventListener('change', renderProducts);
  for (const id of ['history-start', 'history-end', 'history-product', 'history-type']) {
    $(id).addEventListener('change', renderMovements);
  }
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
    setInterval(refreshShared, 5000);
  } else {
    render();
    if (notifyOnLoad) notify('Não foi possível carregar os dados locais.');
  }
})();
