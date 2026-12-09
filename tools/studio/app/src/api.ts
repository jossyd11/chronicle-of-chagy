/** Thin client for the studio API. No secrets here: keys stay on the server. */
const token = (): string => localStorage.getItem('studio.token') ?? '';

export async function api<T = any>(url: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const r = await fetch(url, {
    method: opts.method ?? (opts.body !== undefined ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json', ...(token() ? { authorization: `Bearer ${token()}` } : {}) },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string }).error ?? `${r.status} ${r.statusText}`);
  return j as T;
}

export const fileUrl = (absPath: string): string => {
  const i = absPath.indexOf('/data/');
  return i >= 0 ? `/files/${absPath.slice(i + 6)}` : absPath;
};
