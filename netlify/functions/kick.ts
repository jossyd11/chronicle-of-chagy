import type { Config } from '@netlify/functions';
import { handle } from '../lib/handlers';
import { blobKV } from '../lib/store';

/**
 * Kick Streamer Mode for YAWA ZONE GENESIS (see netlify/lib/handlers.ts for the routes).
 * Settings (Netlify → Site configuration → Environment variables):
 *   KICK_CLIENT_ID, KICK_CLIENT_SECRET   from the Kick app (kick.com/settings/developer)
 *   KICK_REDIRECT_URI                    optional; default <site>/kick/callback
 *   NETLIFY_BLOBS_TOKEN                  only if the runtime does not provide Blobs by itself
 */

const env = (k: string): string | undefined => {
  const g = globalThis as unknown as { Netlify?: { env?: { get(k: string): string | undefined } }; process?: { env?: Record<string, string | undefined> } };
  return g.Netlify?.env?.get(k) ?? g.process?.env?.[k];
};

export default async (req: Request): Promise<Response> => {
  const site = (env('URL') ?? new URL(req.url).origin).replace(/\/+$/, '');
  const clientId = env('KICK_CLIENT_ID');
  const clientSecret = env('KICK_CLIENT_SECRET');
  const app = clientId && clientSecret ? { clientId, clientSecret, redirectUri: env('KICK_REDIRECT_URI') ?? `${site}/kick/callback` } : null;
  let kv;
  try {
    kv = blobKV(env);
  } catch (err) {
    console.error('[kick] storage unavailable', err);
    return new Response(JSON.stringify({ ok: false, error: 'storage unavailable' }), { status: 503, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  }
  return handle(req, { kv, fetch, now: Date.now, app, site });
};

export const config: Config = {
  path: ['/api/kick/*', '/kick/callback', '/api/leaderboard', '/api/diag/*'],
};
