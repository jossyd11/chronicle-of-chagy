import { blobKV } from '../store';
import { DEFAULT_ME_BASE, type MeDeps } from './client';
import type { ServeDeps, ServeEnv } from './serve';

/**
 * Wires the Magic Eden routes to the Netlify runtime. Settings (Netlify, Site configuration, Environment variables):
 *   ME_ENABLED           `true` to run at all (default off); the site's solana-switch.json must also say on
 *   ME_COLLECTION_SYMBOL the Magic Eden collection symbol the Legion Wall shows (required)
 *   ME_RELIC_SYMBOL      the collection that defines a Relic (default: the same one)
 *   ME_API_KEY           optional Bearer key from Magic Eden's request form; SERVER ONLY
 *   ME_API_BASE          default mainnet; use https://api-devnet.magiceden.dev/v2 for devnet
 *   SOLANA_RPC_URL       optional secondary source for holdings (a DAS-capable RPC); SERVER ONLY
 *   RELIC_COLLECTION_MINT  the Relic collection's mint address, used with SOLANA_RPC_URL
 * None of these ever reaches a client bundle (scripts/check-secrets.mjs fails the build if one does).
 */

const env = (k: string): string | undefined => {
  const g = globalThis as unknown as { Netlify?: { env?: { get(k: string): string | undefined } }; process?: { env?: Record<string, string | undefined> } };
  return g.Netlify?.env?.get(k) ?? g.process?.env?.[k];
};

export function runtimeDeps(req: Request): ServeDeps | null {
  const collection = env('ME_COLLECTION_SYMBOL');
  const site = (env('URL') ?? new URL(req.url).origin).replace(/\/+$/, '');
  const serveEnv: ServeEnv = {
    enabled: env('ME_ENABLED') === 'true' && !!collection,
    collection: collection ?? '',
    relicCollection: env('ME_RELIC_SYMBOL') ?? collection ?? '',
    rpcUrl: env('SOLANA_RPC_URL'),
    relicMint: env('RELIC_COLLECTION_MINT'),
    site,
  };
  let kv;
  try {
    kv = blobKV(env, 'solana-read');
  } catch (err) {
    console.error('[solana] storage unavailable', err instanceof Error ? err.message : 'unknown');
    return null;
  }
  const me: MeDeps = {
    kv,
    fetch,
    now: Date.now,
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    random: Math.random,
    cfg: { base: env('ME_API_BASE') ?? DEFAULT_ME_BASE, apiKey: env('ME_API_KEY'), timeoutMs: 8000, maxAttempts: 3 },
  };
  return {
    me,
    env: serveEnv,
    readSwitch: async () => {
      const r = await fetch(`${site}/solana-switch.json`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(4000) });
      return r.ok ? r.json() : null;
    },
  };
}

export const OFF = (): Response =>
  new Response(JSON.stringify({ ok: false, error: 'off' }), { status: 404, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
