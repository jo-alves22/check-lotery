export class UnauthorizedError extends Error {}

async function request(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const body = await res.json().catch(() => ({}));
  if (res.status === 401) throw new UnauthorizedError(body.error || 'Não autenticado');
  if (!res.ok) throw new Error(body.error || `Erro ${res.status}`);
  return body;
}

export const api = {
  me: () => request('/api/me'),
  login: (usuario, senha) => request('/api/login', { method: 'POST', body: JSON.stringify({ usuario, senha }) }),
  logout: () => request('/api/logout', { method: 'POST' }),
  jogos: () => request('/api/jogos'),
};
