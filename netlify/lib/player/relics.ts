import { RELICS, RELIC_BY_ID, RELIC_COLLECTION } from '../../../src/core/economy/relics';
import { seal, sha256Hex, unseal } from '../crypto';
import type { KV } from '../store';
import type { PlayerRecord } from './ledger';

/**
 * Relics on chain (Metaplex Core). The server's authority key creates the collection and mints
 * each Relic straight to the player's linked wallet and pays for it: the player never approves a
 * transaction. Eligibility is read from the server ledger, one of each per wallet, a daily cap
 * for the whole site protects the authority's balance.
 *
 *   GET  /api/relics/status        network, collection, whether minting is ready (public)
 *   GET  /api/player/relics        the Relics, what this player earned and what was minted
 *   POST /api/player/relics/mint   mint one earned Relic to the linked wallet
 *   POST /api/relics/admin/setup   owner only: store the devnet authority, create the collection
 *
 * Mainnet: the authority comes only from the RELICS_AUTHORITY_SECRET environment variable; a key
 * stored through the admin route is accepted on devnet only.
 */

export interface RelicChain {
  authority: string;
  balanceSol(): Promise<number>;
  createCollection(a: { name: string; uri: string }): Promise<string>;
  mint(a: { collection: string; owner: string; name: string; uri: string }): Promise<{ asset: string; signature: string }>;
}

export interface RelicConfig {
  network: 'devnet' | 'mainnet';
  /** The authority from the environment (64-byte secret key), required on mainnet. */
  envSecret: Uint8Array | null;
  chain: (secret: Uint8Array) => RelicChain;
  /** sha256 of the owner's key for the admin route. */
  adminKeyHash: string;
  /** Seals a devnet authority stored through the admin route. */
  sealKey: string | null;
  dailyCap: number;
  site: string;
}

const MIN_BALANCE_SOL = 0.01;
const LOCK_MS = 60_000;

const json = (status: number, body: unknown, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });

async function authority(kv: KV, c: RelicConfig): Promise<Uint8Array | null> {
  if (c.envSecret) return c.envSecret;
  if (c.network !== 'devnet' || !c.sealKey) return null;
  const stored = await kv.get<{ sealed: string }>('rl-auth');
  const raw = stored ? await unseal(stored.sealed, c.sealKey) : null;
  return raw ? Uint8Array.from(JSON.parse(raw) as number[]) : null;
}

async function chainOf(kv: KV, c: RelicConfig): Promise<RelicChain | null> {
  const s = await authority(kv, c);
  return s ? c.chain(s) : null;
}

const metaUri = (site: string, id: string): string => `${site}/relics/meta/${id}.json`;

/** Public status of minting. */
export async function relicStatus(kv: KV, c: RelicConfig | null): Promise<Response> {
  if (!c) return json(200, { network: null, ready: false, collection: null });
  const col = await kv.get<{ address: string }>('rl-col');
  const ch = await chainOf(kv, c).catch(() => null);
  const balance = ch ? await ch.balanceSol().catch(() => null) : null;
  return json(200, { network: c.network, collection: col?.address ?? null, authority: ch?.authority ?? null, balanceSol: balance, ready: !!(ch && col && balance !== null && balance >= MIN_BALANCE_SOL) }, { 'Cache-Control': 'public, max-age=20' });
}

/** The player's Relics: earned, minted (with asset and transaction), or not yet. */
export async function playerRelics(kv: KV, c: RelicConfig | null, rec: PlayerRecord): Promise<Response> {
  const wallet = rec.wallet?.address ?? null;
  const minted = new Map<string, { asset: string; signature: string; at: number }>();
  if (wallet) for (const k of await kv.list(`rm/${wallet}/`)) {
    const v = await kv.get<{ asset: string; signature: string; at: number }>(k);
    if (v) minted.set(k.split('/').pop()!, v);
  }
  return json(200, {
    network: c?.network ?? null,
    wallet,
    relics: RELICS.map((r) => ({ id: r.id, name: r.name, how: r.how, earned: r.earned(rec.s), minted: minted.get(r.id) ?? null })),
  });
}

/** Mint one Relic the player has earned to their linked wallet. */
export async function mintRelic(kv: KV, c: RelicConfig | null, rec: PlayerRecord, id: unknown, now: number): Promise<Response> {
  if (!c) return json(503, { error: 'Relics are not switched on yet.' });
  const r = typeof id === 'string' ? RELIC_BY_ID.get(id) : undefined;
  if (!r) return json(400, { error: 'unknown Relic' });
  const wallet = rec.wallet?.address;
  if (!wallet) return json(409, { error: 'Link a Solana wallet first (BOOK → YOUR PLAYER).' });
  if (!r.earned(rec.s)) return json(403, { error: `Not earned yet: ${r.how}` });
  const mintedKey = `rm/${wallet}/${r.id}`;
  if (await kv.get(mintedKey)) return json(409, { error: 'Already minted to this wallet.' });
  // and one of each per player, whatever wallet is linked
  const playerKey = `rp/${rec.pid}/${r.id}`;
  if (await kv.get(playerKey)) return json(409, { error: 'You already minted this Relic (to another wallet).' })
  const day = new Date(now).toISOString().slice(0, 10);
  const count = (await kv.get<{ n: number }>(`rl-day/${day}`))?.n ?? 0;
  if (count >= c.dailyCap) return json(429, { error: "Today's Relic mints are used up. Try again tomorrow." });
  const lock = `rl-lock/${wallet}/${r.id}`;
  const busy = await kv.get<{ at: number }>(lock);
  if (busy && now - busy.at < LOCK_MS) return json(409, { error: 'Already minting this Relic.' });
  await kv.set(lock, { at: now });
  try {
    const ch = await chainOf(kv, c);
    const col = await kv.get<{ address: string }>('rl-col');
    if (!ch || !col) return json(503, { error: 'Relics are not switched on yet.' });
    const res = await ch.mint({ collection: col.address, owner: wallet, name: r.name, uri: metaUri(c.site, r.id) });
    const out = { asset: res.asset, signature: res.signature, at: now, pid: rec.pid };
    await kv.set(mintedKey, out);
    await kv.set(playerKey, { wallet, asset: res.asset, at: now });
    await kv.set(`rl-day/${day}`, { n: count + 1 });
    return json(200, { asset: res.asset, signature: res.signature, network: c.network });
  } catch (err) {
    console.error('[relics] mint failed', err instanceof Error ? err.message : err);
    return json(502, { error: 'The mint did not go through. Try again in a minute.' });
  } finally {
    await kv.delete(lock);
  }
}

/** Owner only: store the devnet authority and create the collection. */
export async function relicSetup(req: Request, kv: KV, c: RelicConfig | null): Promise<Response> {
  const key = new URL(req.url).searchParams.get('key') ?? '';
  if (!c || !key || (await sha256Hex(key)) !== c.adminKeyHash) return json(404, { error: 'not found' });
  let b: Record<string, unknown> = {};
  try {
    const t = await req.text();
    b = t ? (JSON.parse(t) as Record<string, unknown>) : {};
  } catch {
    return json(400, { error: 'bad body' });
  }
  if (Array.isArray(b.secretKey)) {
    if (c.network !== 'devnet') return json(400, { error: 'on mainnet the authority comes from RELICS_AUTHORITY_SECRET only' });
    if (!c.sealKey) return json(503, { error: 'no seal key' });
    const arr = (b.secretKey as unknown[]).map(Number);
    if (arr.length !== 64 || arr.some((x) => !Number.isInteger(x) || x < 0 || x > 255)) return json(400, { error: 'bad key' });
    await kv.set('rl-auth', { sealed: await seal(JSON.stringify(arr), c.sealKey) });
  }
  const ch = await chainOf(kv, c);
  if (!ch) return json(503, { error: 'no authority' });
  let col = await kv.get<{ address: string }>('rl-col');
  const balance = await ch.balanceSol();
  if (!col && b.createCollection === true) {
    if (balance < MIN_BALANCE_SOL) return json(402, { error: 'fund the authority first', authority: ch.authority, balance });
    col = { address: await ch.createCollection({ name: RELIC_COLLECTION.name, uri: `${c.site}/relics/meta/collection.json` }) };
    await kv.set('rl-col', col);
  }
  return json(200, { network: c.network, authority: ch.authority, balance, collection: col?.address ?? null });
}
