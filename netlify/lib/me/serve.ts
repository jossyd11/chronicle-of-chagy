import { attribution, isSolanaAddress, normalizeActivities, normalizeHoldings, normalizeStats, shortAddress } from '../../../src/core/solana/me';
import { parseSolanaSwitch, SWITCH_OFF, type SolanaSwitch } from '../../../src/core/solana/solanaSwitch';
import { meGet, type MeDeps, type MeResult } from './client';
import { holdingsFromDas } from './das';

/**
 * The three read-only routes (W1): activities and stats for the Legion Wall, and holdings for a wallet.
 * No wallet is connected or verified here: `holdings` answers "what does this public address hold",
 * which anyone can already read on chain, and says so (`verified: false`). Nothing it returns may unlock
 * anything until W2 binds a wallet to a player with a signed message.
 */

export interface ServeEnv {
  /** `true` to run at all (SOL-R12, the server half of the kill switch). */
  enabled: boolean;
  /** The Magic Eden collection symbol shown on the Legion Wall, and the one that defines a Relic. */
  collection: string;
  relicCollection: string;
  /** Secondary holdings source (all server secrets; both optional). */
  rpcUrl?: string;
  relicMint?: string;
  site: string;
}

export interface ServeDeps {
  me: MeDeps;
  env: ServeEnv;
  /** The site's own `solana-switch.json`, fetched by the function; null means unreadable. */
  readSwitch: () => Promise<unknown>;
}

export const TTL = { activities: 30_000, stats: 60_000, holdings: 60_000 } as const;

const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'X-Content-Type-Options': 'nosniff' };

function json(status: number, body: unknown, cache = 'no-store'): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, 'Cache-Control': cache } });
}

let switchCache: { at: number; sw: SolanaSwitch } | null = null;
export function resetSwitchCache(): void {
  switchCache = null;
}

/** Fail closed: no env flag, no readable switch file, or a switch that says off, all mean off. Re-read at most every 30 s. */
async function currentSwitch(d: ServeDeps): Promise<SolanaSwitch> {
  if (!d.env.enabled) return SWITCH_OFF;
  const now = d.me.now();
  if (switchCache && now - switchCache.at < 30_000) return switchCache.sw;
  let sw = SWITCH_OFF;
  try {
    sw = parseSolanaSwitch(await d.readSwitch());
  } catch {
    sw = SWITCH_OFF;
  }
  switchCache = { at: now, sw };
  return sw;
}

function unavailable(r: Extract<MeResult, { ok: false }>): Response {
  return json(r.reason === 'budget' ? 429 : 502, { ok: false, error: r.reason === 'budget' ? 'busy' : 'unavailable' });
}

export async function serve(route: 'activities' | 'stats' | 'holdings', req: Request, d: ServeDeps): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...JSON_HEADERS, 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Max-Age': '86400' } });
  if (req.method !== 'GET') return json(405, { ok: false, error: 'method' });
  const sw = await currentSwitch(d);
  const feature = route === 'holdings' ? sw.holdings : sw.ticker;
  if (!sw.enabled || !feature) return json(404, { ok: false, error: 'off' });

  const attr = attribution(d.env.collection);
  const url = new URL(req.url);

  if (route === 'activities') {
    const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit')) || 12));
    // one upstream request serves every player: ask for a fixed, larger page and trim here
    const r = await meGet(d.me, `/collections/${encodeURIComponent(d.env.collection)}/activities`, { offset: 0, limit: 100 }, { key: `activities:${d.env.collection}`, ttlMs: TTL.activities, kind: 'shared' });
    if (!r.ok) return unavailable(r);
    return json(200, { ok: true, collection: d.env.collection, source: r.source, fetchedAt: r.fetchedAt, items: normalizeActivities(r.body, limit), attribution: attr }, 'public, max-age=15');
  }

  if (route === 'stats') {
    const r = await meGet(d.me, `/collections/${encodeURIComponent(d.env.collection)}/stats`, {}, { key: `stats:${d.env.collection}`, ttlMs: TTL.stats, kind: 'shared' });
    if (!r.ok) return unavailable(r);
    const stats = normalizeStats(r.body);
    if (!stats) return json(502, { ok: false, error: 'unavailable' });
    return json(200, { ok: true, collection: d.env.collection, source: r.source, fetchedAt: r.fetchedAt, stats, attribution: attr }, 'public, max-age=30');
  }

  // holdings
  const wallet = url.searchParams.get('wallet');
  if (!isSolanaAddress(wallet)) return json(400, { ok: false, error: 'wallet' });
  const symbol = d.env.relicCollection;
  const r = await meGet(d.me, `/wallets/${wallet}/tokens`, { offset: 0, limit: 100, listStatus: 'both', collection_symbol: symbol }, { key: `holdings:${symbol}:${wallet}`, ttlMs: TTL.holdings, kind: 'holdings' });
  let relics = r.ok ? normalizeHoldings(r.body, symbol) : null;
  let source: string = r.ok ? r.source : 'none';
  let fetchedAt = r.ok ? r.fetchedAt : d.me.now();
  if (!r.ok || r.source === 'stale') {
    // the primary failed: try the secondary source before giving up or serving old data
    if (d.env.rpcUrl && d.env.relicMint) {
      const alt = await holdingsFromDas(d.me.fetch, d.env.rpcUrl, wallet, d.env.relicMint);
      if (alt) { relics = alt; source = 'rpc'; fetchedAt = d.me.now(); }
    }
  }
  if (!relics) return unavailable(r.ok ? { ok: false, reason: 'upstream' } : r);
  // the wallet is echoed shortened and never logged; the answer is cached per wallet, so repeat asks cost nothing
  return json(200, { ok: true, verified: false, wallet: shortAddress(wallet), collection: symbol, source, fetchedAt, count: relics.length, relics, attribution: attribution(symbol) }, 'private, max-age=30');
}
