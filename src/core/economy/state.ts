import { CARD_BY_ID } from './cards';
import { BY_ID, SLOTS, defaults, type Slot } from './catalog';
import { ECONOMY } from './config';

/** One line of the ledger. Money only moves by adding lines; the balance is what the lines add up to. */
export interface LedgerEntry {
  /** Idempotency key: the same key never pays twice. */
  k: string;
  t: 'earn' | 'spend';
  c: 'shards' | 'xp';
  n: number;
  why: string;
  at: number;
}

export interface DayCounters {
  key: string;
  /** Completions per reward rule today, for the repeat decay. */
  missions: Record<string, number>;
  /** Non-ad shards earned today (the daily cap). */
  shards: number;
  /** Rewarded-ad payouts today (doubles and chests). */
  ads: number;
  chest: boolean;
  dailyPaid: boolean;
}

/** Progress on the season track (P8 E4). */
export interface SeasonState {
  /** The season this progress belongs to (0: before season 1). */
  id: number;
  xp: number;
  /** The highest tier already rewarded. */
  paid: number;
}

export interface EconomyState {
  v: number;
  shards: number;
  /** Legion XP: only ever grows. */
  xp: number;
  lifetimeShards: number;
  owned: string[];
  equipped: Record<Slot, string>;
  stats: { runs: number; kills: number; contracts: number; dailies: number; rescues: number };
  day: DayCounters;
  /** The highest rank the player has been shown, so a rank-up is announced once. */
  seenRank: number;
  ledger: LedgerEntry[];
  keys: string[];
  season: SeasonState;
  /**
   * Card ids for which the player holds a real graded slab (docs/CARDS_ROUTE.md, "Slab registry and
   * outreach"). Server-attested only: nothing here is ever taken from a client import or a local
   * save (`sync.ts` strips it, same as `owned` items with source kind `earn`/`season`), because a
   * slab is a real physical object the server has not yet verified any path to claim. It stays
   * empty for every player until that claim route ships; the field exists now so the reward table
   * in `slabRewards.ts`/`catalog.ts` has somewhere real to read from the moment it does.
   */
  slabCardIds: string[];
}

export function dayKey(ms: number): string {
  return new Date(Number.isFinite(ms) ? ms : 0).toISOString().slice(0, 10);
}

export function freshDay(key: string): DayCounters {
  return { key, missions: {}, shards: 0, ads: 0, chest: false, dailyPaid: false };
}

export function newEconomy(now = 0): EconomyState {
  const eq = defaults();
  return {
    v: ECONOMY.version, shards: 0, xp: 0, lifetimeShards: 0, owned: Object.values(eq), equipped: eq,
    stats: { runs: 0, kills: 0, contracts: 0, dailies: 0, rescues: 0 }, day: freshDay(dayKey(now)), seenRank: 1, ledger: [], keys: [],
    season: { id: 0, xp: 0, paid: 0 },
    slabCardIds: [],
  };
}

/** Roll the per-day counters over when the date changes. */
export function rollDay(s: EconomyState, now: number): EconomyState {
  const key = dayKey(now);
  return s.day.key === key ? s : { ...s, day: freshDay(key) };
}

export function hasKey(s: EconomyState, key: string): boolean {
  return s.keys.includes(key);
}

/**
 * Add one line to the ledger. Returns the state unchanged if the key was already used (idempotent)
 * or if a spend would take the balance below zero. Earning never lowers anything.
 */
export function post(s: EconomyState, e: LedgerEntry): EconomyState {
  const n = Math.floor(e.n);
  if (!(n > 0) || hasKey(s, e.k)) return s;
  if (e.t === 'spend' && (e.c !== 'shards' || s.shards < n)) return s;
  const next: EconomyState = { ...s, ledger: [...s.ledger, { ...e, n }].slice(-ECONOMY.ledgerKeep), keys: [...s.keys, e.k].slice(-ECONOMY.keysKeep) };
  if (e.c === 'shards') {
    next.shards = e.t === 'earn' ? s.shards + n : s.shards - n;
    if (e.t === 'earn') next.lifetimeShards = s.lifetimeShards + n;
  } else if (e.t === 'earn') next.xp = s.xp + n;
  return next;
}

/** Serialise for storage. */
export function serializeEconomy(s: EconomyState): string {
  return JSON.stringify(s);
}

const num = (v: unknown, min = 0): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.floor(v)) : min);

/** Read stored state defensively: anything malformed falls back to the start state, unknown items are dropped, negatives are clamped. */
export function parseEconomy(raw: string | null | undefined, now = 0): EconomyState {
  if (!raw) return newEconomy(now);
  try {
    const j = JSON.parse(raw) as Partial<EconomyState> & Record<string, unknown>;
    if (!j || typeof j !== 'object' || j.v !== ECONOMY.version) return newEconomy(now);
    const base = newEconomy(now);
    const owned = Array.isArray(j.owned) ? [...new Set(j.owned.filter((id): id is string => typeof id === 'string' && BY_ID.has(id)))] : [];
    for (const id of base.owned) if (!owned.includes(id)) owned.push(id);
    const equipped = { ...base.equipped };
    const eqIn = (j.equipped ?? {}) as Record<string, unknown>;
    for (const slot of SLOTS) {
      const id = eqIn[slot];
      if (typeof id === 'string' && owned.includes(id) && BY_ID.get(id)?.slot === slot) equipped[slot] = id;
    }
    const st = (j.stats ?? {}) as Record<string, unknown>;
    const d = (j.day ?? {}) as Record<string, unknown>;
    const missions: Record<string, number> = {};
    if (d.missions && typeof d.missions === 'object') for (const [k, v] of Object.entries(d.missions as Record<string, unknown>)) missions[k] = num(v);
    const xp = num(j.xp);
    return {
      v: ECONOMY.version, shards: num(j.shards), xp, lifetimeShards: Math.max(num(j.lifetimeShards), num(j.shards)),
      owned, equipped,
      stats: { runs: num(st.runs), kills: num(st.kills), contracts: num(st.contracts), dailies: num(st.dailies), rescues: num(st.rescues) },
      day: { key: typeof d.key === 'string' ? d.key : base.day.key, missions, shards: num(d.shards), ads: num(d.ads), chest: d.chest === true, dailyPaid: d.dailyPaid === true },
      seenRank: Math.max(1, num(j.seenRank, 1)),
      ledger: Array.isArray(j.ledger) ? (j.ledger as LedgerEntry[]).filter((e) => e && typeof e.k === 'string' && typeof e.n === 'number').slice(-ECONOMY.ledgerKeep) : [],
      keys: Array.isArray(j.keys) ? (j.keys as unknown[]).filter((k): k is string => typeof k === 'string').slice(-ECONOMY.keysKeep) : [],
      // saves from before seasons have none: they start at the beginning of the track
      season: { id: num((j.season as Record<string, unknown> | undefined)?.id), xp: num((j.season as Record<string, unknown> | undefined)?.xp), paid: num((j.season as Record<string, unknown> | undefined)?.paid) },
      // server-attested only (see the field's comment above): a local save can carry it between
      // devices, but it is never trusted as the source of truth; the server ledger is (sync.ts strips it on import)
      slabCardIds: Array.isArray(j.slabCardIds) ? [...new Set(j.slabCardIds.filter((id): id is string => typeof id === 'string' && CARD_BY_ID.has(id)))] : [],
    };
  } catch {
    return newEconomy(now);
  }
}
