import type { Config } from '@netlify/functions';
import { handlePlayer } from '../lib/player/ledger';
import { blobKV } from '../lib/store';

/**
 * The server ledger for the economy (P8 E2; routes in netlify/lib/player/ledger.ts).
 * Settings (Netlify → Site configuration → Environment variables):
 *   LEDGER_DISABLED=true   switches every route but /status off (the game falls back to its local economy)
 * AdMob: in the rewarded ad unit, turn on server-side verification with the callback
 *   https://<site>/api/player/ssv
 */

const env = (k: string): string | undefined => {
  const g = globalThis as unknown as { Netlify?: { env?: { get(k: string): string | undefined } }; process?: { env?: Record<string, string | undefined> } };
  return g.Netlify?.env?.get(k) ?? g.process?.env?.[k];
};

export default async (req: Request): Promise<Response> => {
  let kv;
  try {
    kv = blobKV(env, 'player-ledger');
  } catch (err) {
    console.error('[player] storage unavailable', err);
    return new Response(JSON.stringify({ ok: false, error: 'storage unavailable' }), { status: 503, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  }
  return handlePlayer(req, { kv, fetch, now: Date.now, enabled: env('LEDGER_DISABLED') !== 'true' });
};

export const config: Config = { path: '/api/player/*' };
