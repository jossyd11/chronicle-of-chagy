import { randomToken, sha256Hex } from './crypto';
import type { KV } from './store';

/**
 * Crash reports from the Android **test builds** (debug and staging; release builds never send
 * them). They hold technical data only: device model, Android and WebView versions, Android's exit
 * record and stack trace, and the start-up steps the app reached. No account, wallet or Kick data.
 *
 *   POST /api/diag/report   a test build uploads one report (≤ 96 KB, kept 3 days, 300 at most)
 *   GET  /api/diag/reports  the newest reports, for the developer (needs the reader key)
 */

/** SHA-256 of the developer's reader key; the key itself is never in the repository. */
const READER_KEY_SHA256 = '372c1d965dc1f062c1248c2c7fc4a8c094a6d532428719e3fa1a47421c3298a8';
const MAX_BYTES = 98_304;
const KEEP_MS = 3 * 86_400_000;
const MAX_REPORTS = 300;
const TEST_PACKAGES = /^app\.chronicleofchagy\.(staging|debug)$/;

export interface DiagReport {
  at: number;
  pkg: string;
  device: string;
  text: string;
}

const json = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

export async function diagRoute(req: Request, path: string, kv: KV, now: number): Promise<Response | null> {
  if (path === '/api/diag/report' && req.method === 'POST') {
    const raw = await req.text();
    if (raw.length > MAX_BYTES) return json(413, { error: 'too large' });
    let b: { pkg?: unknown; device?: unknown; text?: unknown };
    try {
      b = JSON.parse(raw);
    } catch {
      return json(400, { error: 'bad json' });
    }
    if (typeof b.pkg !== 'string' || !TEST_PACKAGES.test(b.pkg) || typeof b.text !== 'string' || !b.text) return json(400, { error: 'bad report' });
    const keys = await kv.list('diag/');
    const cutoff = `diag/${String(now - KEEP_MS).padStart(13, '0')}`;
    const old = keys.filter((k) => k < cutoff);
    const over = keys.length - old.length - MAX_REPORTS + 1;
    await Promise.all([...old, ...(over > 0 ? keys.filter((k) => k >= cutoff).slice(0, over) : [])].map((k) => kv.delete(k)));
    const r: DiagReport = { at: now, pkg: b.pkg, device: typeof b.device === 'string' ? b.device.slice(0, 120) : '', text: b.text.slice(0, MAX_BYTES) };
    await kv.set(`diag/${String(now).padStart(13, '0')}-${randomToken(6)}`, r);
    return json(200, { ok: true });
  }
  if (path === '/api/diag/reports' && req.method === 'GET') {
    const key = new URL(req.url).searchParams.get('key') ?? '';
    if (!key || (await sha256Hex(key)) !== READER_KEY_SHA256) return json(404, { error: 'not found' });
    const keys = (await kv.list('diag/')).slice(-20).reverse();
    const reports = (await Promise.all(keys.map((k) => kv.get<DiagReport>(k)))).filter(Boolean);
    return json(200, { reports });
  }
  return null;
}
