import type { Config } from '@netlify/functions';
import { analyticsRoute } from '../lib/analytics/analytics';
import { blobKV } from '../lib/store';

/**
 * Anonymous, opt-in usage counts (netlify/lib/analytics/analytics.ts, docs/ANALYTICS.md).
 * Setting (Netlify → Site configuration → Environment variables):
 *   ANALYTICS_REPORT_KEY   a long random secret; it opens GET /api/a/report for the owner. Without it the report is off.
 */

const env = (k: string): string | undefined => {
  const g = globalThis as unknown as { Netlify?: { env?: { get(k: string): string | undefined } }; process?: { env?: Record<string, string | undefined> } };
  return g.Netlify?.env?.get(k) ?? g.process?.env?.[k];
};

export default async (req: Request): Promise<Response> => {
  let kv;
  try {
    kv = blobKV(env, 'analytics');
  } catch (err) {
    console.error('[analytics] storage unavailable', err instanceof Error ? err.message : 'error');
    return new Response(JSON.stringify({ ok: false, error: 'storage unavailable' }), { status: 503, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  }
  const site = (env('URL') ?? new URL(req.url).origin).replace(/\/+$/, '');
  return analyticsRoute(req, { kv, now: Date.now, site, reportKey: env('ANALYTICS_REPORT_KEY') });
};

export const config: Config = { path: ['/api/a/e', '/api/a/forget', '/api/a/report'] };
