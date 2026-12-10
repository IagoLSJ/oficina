const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api';
let refreshInFlight: Promise<boolean> | undefined;

export interface Session {
  accessToken: string;
  refreshToken: string;
  user: { id: string; name: string; email: string; role: string };
  tenantSlug: string;
  businessType: 'WORKSHOP' | 'STORE' | 'HYBRID';
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await send(path, init);
  if (response.status === 401 && path !== '/auth/refresh' && localStorage.getItem('refreshToken')) {
    refreshInFlight ??= refreshSession().finally(() => {
      refreshInFlight = undefined;
    });
    if (await refreshInFlight) return api<T>(path, init);
    clearSession();
    window.dispatchEvent(new Event('session-expired'));
  }
  const payload = (await response.json().catch(() => ({}))) as { message?: string | string[] };
  if (!response.ok) {
    const message = Array.isArray(payload.message) ? payload.message.join(' ') : payload.message;
    throw new Error(message || 'Não foi possível concluir. Tente novamente.');
  }
  return payload as T;
}

async function send(path: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
  const token = localStorage.getItem('accessToken');
  if (token) headers.set('authorization', `Bearer ${token}`);
  return fetch(`${API_URL}${path}`, { ...init, headers });
}

async function refreshSession(): Promise<boolean> {
  const refreshToken = localStorage.getItem('refreshToken');
  if (!refreshToken) return false;
  try {
    const response = await fetch(`${API_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (!response.ok) return false;
    saveSession((await response.json()) as Session);
    return true;
  } catch {
    return false;
  }
}

function clearSession(): void {
  localStorage.removeItem('accessToken');
  localStorage.removeItem('refreshToken');
  localStorage.removeItem('tenantSlug');
  localStorage.removeItem('businessType');
  localStorage.removeItem('userName');
  localStorage.removeItem('userRole');
}

export function saveSession(session: Session): void {
  localStorage.setItem('accessToken', session.accessToken);
  localStorage.setItem('refreshToken', session.refreshToken);
  localStorage.setItem('tenantSlug', session.tenantSlug);
  localStorage.setItem('businessType', session.businessType);
  localStorage.setItem('userName', session.user.name);
  localStorage.setItem('userRole', session.user.role);
}
