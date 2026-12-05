export class ApiError extends Error {
  status: number;
  details?: Record<string, string[]>;
  constructor(status: number, message: string, details?: any) { super(message); this.status = status; this.details = details; }
}

const raw = (path: string, init: RequestInit) =>
  fetch('/api' + path, { credentials: 'include', headers: { 'Content-Type': 'application/json' }, ...init });

let refreshing: Promise<boolean> | null = null;
const NO_REFRESH = ['/auth/login', '/auth/refresh', '/auth/logout', '/auth/register'];

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const init: RequestInit = { method: opts.method || 'GET', body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined };
  let res = await raw(path, init);
  if (res.status === 401 && !NO_REFRESH.includes(path)) {
    refreshing ||= raw('/auth/refresh', { method: 'POST' }).then((r) => r.ok).finally(() => { refreshing = null; });
    if (await refreshing) res = await raw(path, init);
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new ApiError(res.status, data?.error || 'Request failed', data?.details);
  return data as T;
}

export const qs = (o: Record<string, any>) => {
  const p = new URLSearchParams();
  Object.entries(o).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') p.set(k, String(v)); });
  const s = p.toString();
  return s ? '?' + s : '';
};
