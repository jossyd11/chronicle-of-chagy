import type { Config } from '@netlify/functions';
import { handlePlayer } from '../lib/player/ledger';
import type { RelicChain, RelicConfig } from '../lib/player/relics';
import { base58Encode } from '../lib/player/wallet';

/**
 * The Metaplex client is loaded only when a Relic call needs it, from a file pre-bundled at build
 * time (npm run build:relic-chain). Its dependencies (web3.js, rpc-websockets) cannot be loaded by
 * the functions runtime as plain modules, and a failure there must never take the ledger down.
 */
function lazyChain(rpc: string, secret: Uint8Array): RelicChain {
  let loaded: Promise<RelicChain> | null = null;
  const get = (): Promise<RelicChain> => (loaded ??= import('../lib/player/relicChain.gen.mjs').then((m) => m.umiRelicChain(rpc, secret)));
  return {
    // a Solana secret key is the seed and then the public key
    authority: base58Encode(secret.slice(32)),
    balanceSol: async () => (await get()).balanceSol(),
    createCollection: async (a) => (await get()).createCollection(a),
    mint: async (a) => (await get()).mint(a),
  };
}
import { blobKV } from '../lib/store';

/**
 * The server ledger for the economy (P8 E2; routes in netlify/lib/player/ledger.ts).
 * Settings (Netlify → Site configuration → Environment variables):
 *   LEDGER_DISABLED=true   switches every route but /status off (the game falls back to its local economy)
 *   RELICS_NETWORK=devnet|mainnet   on-chain Relics (default devnet); SOLANA_RPC_URL overrides the RPC
 *   RELICS_AUTHORITY_SECRET        the mint authority's 64-byte secret key (JSON array); required on mainnet
 *   RELICS_DAILY_CAP                mints per day for the whole site (default 200)
 *   RELICS_DISABLED=true            switches Relics off
 * AdMob: in the rewarded ad unit, turn on server-side verification with the callback
 *   https://<site>/api/player/ssv
 */

const env = (k: string): string | undefined => {
  const g = globalThis as unknown as { Netlify?: { env?: { get(k: string): string | undefined } }; process?: { env?: Record<string, string | undefined> } };
  return g.Netlify?.env?.get(k) ?? g.process?.env?.[k];
};

/** The owner's key for /api/relics/admin/setup (the same as the diagnostics reader key); only its hash is here. */
const ADMIN_KEY_SHA256 = '372c1d965dc1f062c1248c2c7fc4a8c094a6d532428719e3fa1a47421c3298a8';

function parseSecret(v: string | undefined): Uint8Array | null {
  if (!v) return null;
  try {
    const arr = JSON.parse(v) as number[];
    return Array.isArray(arr) && arr.length === 64 ? Uint8Array.from(arr) : null;
  } catch {
    return null;
  }
}

function relicConfig(site: string): RelicConfig | null {
  if (env('RELICS_DISABLED') === 'true') return null;
  const network = env('RELICS_NETWORK') === 'mainnet' ? 'mainnet' : 'devnet';
  const rpc = env('SOLANA_RPC_URL') ?? (network === 'mainnet' ? 'https://api.mainnet-beta.solana.com' : 'https://api.devnet.solana.com');
  return {
    network,
    envSecret: parseSecret(env('RELICS_AUTHORITY_SECRET')),
    chain: (secret) => lazyChain(rpc, secret),
    adminKeyHash: ADMIN_KEY_SHA256,
    sealKey: env('KICK_CLIENT_SECRET') ?? null,
    dailyCap: Math.max(0, Number(env('RELICS_DAILY_CAP') ?? 200) || 0),
    site,
  };
}

export default async (req: Request): Promise<Response> => {
  let kv;
  try {
    kv = blobKV(env, 'player-ledger');
  } catch (err) {
    console.error('[player] storage unavailable', err);
    return new Response(JSON.stringify({ ok: false, error: 'storage unavailable' }), { status: 503, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  }
  const site = (env('URL') ?? new URL(req.url).origin).replace(/\/+$/, '');
  return handlePlayer(req, { kv, fetch, now: Date.now, enabled: env('LEDGER_DISABLED') !== 'true', relics: relicConfig(site) });
};

export const config: Config = { path: ['/api/player/*', '/api/relics/*'] };
