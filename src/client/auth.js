'use strict';

const registering = location.pathname === '/cadastro';
const form = document.getElementById('stock-auth-form');
const feedback = document.getElementById('stock-auth-error');
const authStatus = document.getElementById('stock-auth-status');
const submit = document.getElementById('stock-auth-submit');

try {
  const theme = localStorage.getItem('stocklab.theme');
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
} catch {
  // A página segue o tema do sistema quando as preferências não estão disponíveis.
}

if (registering) {
  document.getElementById('stock-auth-title').textContent = 'Criar conta';
  document.getElementById('stock-auth-identifier-label').textContent = 'Usuário';
  form.elements.username.maxLength = 60;
  form.elements.username.pattern = '[a-zA-Z0-9._\\-]{3,60}';
  document.getElementById('stock-auth-gmail-field').classList.remove('hidden');
  form.elements.email.disabled = false;
  form.elements.email.required = true;
  form.elements.password.autocomplete = 'new-password';
  submit.textContent = 'Criar conta';
  const switchLink = document.getElementById('stock-auth-switch');
  switchLink.href = '/login';
  switchLink.textContent = 'Voltar ao login';
}

const serverStatus = document.getElementById('login-server-status');
let statusRequest = 0;

async function refreshServerStatus() {
  const request = ++statusRequest;
  let state = 'unavailable';
  let message = 'Servidor indisponível';
  if (navigator.onLine) {
    try {
      const response = await fetch('/api/health', {signal: AbortSignal.timeout(4000)});
      if (response.ok && (await response.json()).ok === true) {
        state = 'online';
        message = 'Servidor online';
      }
    } catch {
      // O indicador mantém o estado indisponível se a consulta falhar.
    }
  } else {
    message = 'Sem conexão';
  }
  if (request !== statusRequest) return;
  serverStatus.dataset.state = state;
  if (serverStatus.textContent !== message) serverStatus.textContent = message;
}

refreshServerStatus();
setInterval(refreshServerStatus, 5000);
window.addEventListener('online', refreshServerStatus);
window.addEventListener('offline', refreshServerStatus);

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (submit.disabled) return;
  feedback.textContent = '';
  authStatus.textContent = '';
  submit.disabled = true;
  try {
    const response = await fetch(registering ? '/api/cadastro' : '/api/login', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(Object.fromEntries(new FormData(form))),
      signal: AbortSignal.timeout(10000),
    });
    const result = await response.json();
    if (!response.ok) {
      feedback.textContent = result.error;
      return;
    }
    if (result.pending) {
      form.reset();
      authStatus.textContent = 'Cadastro recebido. Aguarde um gestor confirmar o acesso em Usuários.';
    } else {
      location.replace('/estoque');
    }
  } catch {
    feedback.textContent = 'Não foi possível falar com o servidor. Tente novamente.';
  } finally {
    submit.disabled = false;
  }
});
