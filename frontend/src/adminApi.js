const ADMIN_API_BASE = import.meta.env.VITE_ADMIN_API_BASE || '/api';
const ADMIN_TOKEN_KEY = 'ustatap_admin_token';

export function getAdminToken() {
  return localStorage.getItem(ADMIN_TOKEN_KEY);
}

export function setAdminToken(token) {
  if (token) {
    localStorage.setItem(ADMIN_TOKEN_KEY, token);
  } else {
    localStorage.removeItem(ADMIN_TOKEN_KEY);
  }
}

export function clearAdminToken() {
  localStorage.removeItem(ADMIN_TOKEN_KEY);
}

export async function adminApiRequest(endpoint, options = {}) {
  const token = getAdminToken();
  const headers = { ...(options.headers || {}) };

  if (token && !options.skipAuth) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(`${ADMIN_API_BASE}${endpoint}`, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const err = new Error(data.message || 'Sorğu zamanı xəta baş verdi.');
    err.status = response.status;
    err.code = data.code || null;
    throw err;
  }

  return data;
}