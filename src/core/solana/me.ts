/**
 * The Magic Eden read layer, as pure data (W0/W1 of docs/SOLANA_INTEGRATION_SPEC.md). No network, no DOM.
 * The shapes below are the ones recorded from the live mainnet API on 2026-12-10 (docs/ME_API_NOTES.md);
 * every normaliser accepts anything and returns only what it can vouch for, so a field that changes or
 * goes missing drops one row instead of breaking the page.
 */

export const LAMPORTS_PER_SOL = 1_000_000_000;

/** What the game shows and links to wherever Magic Eden data or art appears (SOL-R7). */
export interface Attribution {
  name: 'Magic Eden';
  url: string;
  text: string;
}

export function attribution(symbol: string): Attribution {
  const slug = /^[a-z0-9_-]{1,64}$/i.test(symbol) ? symbol : '';
  return { name: 'Magic Eden', url: slug ? `https://magiceden.io/marketplace/${slug}` : 'https://magiceden.io', text: 'Data from Magic Eden' };
}

/** A base58 Solana address: 32 to 44 characters from the base58 alphabet (no 0, O, I or l). */
export function isSolanaAddress(s: unknown): s is string {
  return typeof s === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
}

/** `5Zdh…2FF`: enough to recognise, not enough to copy. Addresses are personal data (spec section 8). */
export function shortAddress(a: string): string {
  return a.length <= 9 ? a : `${a.slice(0, 4)}…${a.slice(-3)}`;
}

export function lamportsToSol(n: unknown): number | null {
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.round(n / LAMPORTS_PER_SOL * 1e4) / 1e4 : null;
}

/** The activity kinds the Legion Wall shows. `bid` and `poolUpdate` are most of the feed and are market-maker noise, so they are left out. */
export type ActivityKind = 'sale' | 'list' | 'delist';

const KIND: Readonly<Record<string, ActivityKind>> = { buyNow: 'sale', list: 'list', delist: 'delist' };

export interface Activity {
  kind: ActivityKind;
  /** Price in SOL (the API already gives activity prices in SOL, not lamports). */
  priceSol: number | null;
  /** Unix seconds. */
  at: number;
  /** Shortened buyer or seller, when the API gives one. */
  who: string | null;
  image: string | null;
  /** Transaction signature, the stable id. */
  id: string;
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v.length > 0 && v.length < 400 ? v : null;
}

/** An `https:` URL only: the feed shows art, and nothing else may ride in on an image field. */
function httpsUrl(v: unknown): string | null {
  const s = str(v);
  if (!s) return null;
  try {
    return new URL(s).protocol === 'https:' ? s : null;
  } catch {
    return null;
  }
}

export function normalizeActivity(raw: unknown): Activity | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const type = typeof r.type === 'string' ? r.type : '';
  const kind = KIND[type];
  const id = str(r.signature);
  const at = typeof r.blockTime === 'number' && Number.isFinite(r.blockTime) ? r.blockTime : null;
  if (!kind || !id || at === null) return null;
  const price = typeof r.price === 'number' && Number.isFinite(r.price) && r.price >= 0 ? Math.round(r.price * 1e4) / 1e4 : null;
  const who = str(kind === 'sale' ? r.buyer : r.seller);
  return { kind, priceSol: price, at, who: who && isSolanaAddress(who) ? shortAddress(who) : null, image: httpsUrl(r.image), id };
}

/** Newest first, de-duplicated by signature, at most `limit`. Non-arrays give an empty feed. */
export function normalizeActivities(raw: unknown, limit = 12): Activity[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: Activity[] = [];
  for (const e of raw) {
    const a = normalizeActivity(e);
    if (!a || seen.has(a.id)) continue;
    seen.add(a.id);
    out.push(a);
  }
  return out.sort((x, y) => y.at - x.at).slice(0, Math.max(0, limit));
}

export interface CollectionStats {
  /** Floor and 24 h average, in SOL (the API gives lamports here). Null when the collection has no listings. */
  floorSol: number | null;
  avg24hSol: number | null;
  volume7dSol: number | null;
  listed: number;
}

export function normalizeStats(raw: unknown): CollectionStats | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const listed = typeof r.listedCount === 'number' && Number.isFinite(r.listedCount) && r.listedCount >= 0 ? Math.floor(r.listedCount) : null;
  if (listed === null) return null;
  return { floorSol: lamportsToSol(r.floorPrice), avg24hSol: lamportsToSol(r.avgPrice24hr), volume7dSol: lamportsToSol(r.volume7d), listed };
}

/** Stats as the site's own API returns them (already in SOL): the client checks them again before showing anything. */
export function asCollectionStats(raw: unknown): CollectionStats | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
  const listed = num(r.listed);
  if (listed === null) return null;
  return { floorSol: num(r.floorSol), avg24hSol: num(r.avg24hSol), volume7dSol: num(r.volume7dSol), listed: Math.floor(listed) };
}

export interface HeldToken {
  mint: string;
  name: string;
  image: string | null;
}

/** Tokens a wallet holds in one collection. Rows from another collection (the API filter is trusted, not assumed) are dropped. */
export function normalizeHoldings(raw: unknown, symbol: string, limit = 50): HeldToken[] {
  if (!Array.isArray(raw)) return [];
  const out: HeldToken[] = [];
  for (const e of raw) {
    if (!e || typeof e !== 'object') continue;
    const r = e as Record<string, unknown>;
    const mint = str(r.mintAddress);
    if (!mint || !isSolanaAddress(mint) || r.collection !== symbol) continue;
    out.push({ mint, name: str(r.name) ?? 'Relic', image: httpsUrl(r.image) });
    if (out.length >= limit) break;
  }
  return out;
}
