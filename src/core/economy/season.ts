import { CATALOG, type Cosmetic } from './catalog';
import { ECONOMY } from './config';
import { post, type EconomyState, type SeasonState } from './state';

/**
 * Seasons (P8 E4). Pure: the dates come from the config, the progress from the state.
 * A season's track fills with the Legion XP runs earn (rank and track grow together; rank never
 * resets, the track does). Reaching a tier pays its reward once: a season cosmetic or title where
 * the season defines one, otherwise a few shards. Shards and owned items never reset.
 */

export type { SeasonState };

export interface SeasonInfo {
  id: number;
  startMs: number;
  endMs: number;
  /** Whole days left, rounded up (0 before season 1 and after the end). */
  daysLeft: number;
}

export interface TierReward {
  tier: number;
  item?: Cosmetic;
  shards: number;
}

const DAY = 86_400_000;
const firstStartMs = (): number => Date.parse(`${ECONOMY.season.firstStart}T00:00:00Z`);

/** The season running at `now` (id 0 before season 1 starts). */
export function seasonAt(now: number): SeasonInfo {
  const first = firstStartMs();
  const len = ECONOMY.season.lengthDays * DAY;
  if (!Number.isFinite(now) || now < first) return { id: 0, startMs: first - len, endMs: first, daysLeft: Math.max(0, Math.ceil((first - now) / DAY)) };
  const i = Math.floor((now - first) / len);
  const startMs = first + i * len;
  return { id: i + 1, startMs, endMs: startMs + len, daysLeft: Math.max(0, Math.ceil((startMs + len - now) / DAY)) };
}

/** XP a tier costs (tier 1 is the first). */
export function tierCost(tier: number): number {
  const band = ECONOMY.season.tierXp;
  return band[Math.min(band.length - 1, Math.floor((tier - 1) / 10))];
}

/** Tiers reached with this much season XP, and the progress into the next one. */
export function seasonTier(xp: number): { tier: number; into: number; need: number; fraction: number } {
  let left = Math.max(0, Math.floor(Number.isFinite(xp) ? xp : 0));
  let tier = 0;
  while (tier < ECONOMY.season.tiers && left >= tierCost(tier + 1)) {
    left -= tierCost(tier + 1);
    tier++;
  }
  if (tier >= ECONOMY.season.tiers) return { tier, into: 0, need: 0, fraction: 1 };
  const need = tierCost(tier + 1);
  return { tier, into: left, need, fraction: left / need };
}

/** What each tier of a season gives. */
export function seasonTrack(season: number): TierReward[] {
  const items = new Map<number, Cosmetic>();
  for (const c of CATALOG) if (c.source.kind === 'season' && c.source.season === season) items.set(c.source.tier, c);
  return Array.from({ length: ECONOMY.season.tiers }, (_, i) => {
    const item = items.get(i + 1);
    return item ? { tier: i + 1, item, shards: 0 } : { tier: i + 1, shards: ECONOMY.season.tierShards };
  });
}

/** Move the season progress to the season running now (a new season starts the track again). */
export function rollSeason(s: EconomyState, now: number): EconomyState {
  const id = seasonAt(now).id;
  return s.season.id === id ? s : { ...s, season: { id, xp: 0, paid: 0 } };
}

/**
 * Add a run's XP to the season and pay every tier newly reached (once each: the ledger keys are
 * `season:<id>:<tier>`). Before season 1 nothing accrues.
 */
export function addSeasonXp(state: EconomyState, xp: number, now: number): { state: EconomyState; rewards: TierReward[] } {
  let s = rollSeason(state, now);
  if (s.season.id === 0 || !(xp > 0)) return { state: s, rewards: [] };
  s = { ...s, season: { ...s.season, xp: s.season.xp + Math.floor(xp) } };
  const reached = seasonTier(s.season.xp).tier;
  const rewards: TierReward[] = [];
  if (reached <= s.season.paid) return { state: s, rewards };
  const track = seasonTrack(s.season.id);
  for (let t = s.season.paid + 1; t <= reached; t++) {
    const r = track[t - 1];
    if (r.item && !s.owned.includes(r.item.id)) s = { ...s, owned: [...s.owned, r.item.id] };
    if (r.shards > 0) s = post(s, { k: `season:${s.season.id}:${t}`, t: 'earn', c: 'shards', n: r.shards, why: `season ${s.season.id} tier ${t}`, at: now });
    rewards.push(r);
  }
  return { state: { ...s, season: { ...s.season, paid: reached } }, rewards };
}

const SIGN_A = ['ECHO', 'RIFT', 'NOVA', 'TIDE', 'HALO', 'DUNE', 'FROST', 'EMBER', 'PRISM', 'VOLT', 'ORBIT', 'DRIFT', 'GLASS', 'SOLAR', 'LUNAR', 'STATIC'];
const SIGN_B = ['RUNNER', 'WARDEN', 'KEEPER', 'SHADOW', 'PILOT', 'HUNTER', 'SCOUT', 'RAVEN', 'LYNX', 'FALCON', 'WOLF', 'SPARK', 'GHOST', 'NOMAD', 'BLADE', 'COMET'];

/**
 * A player's name on the season board, made from the anonymous player id (no personal data),
 * e.g. "TIDE FALCON-7K". The same id always gives the same name.
 */
export function callSign(pid: string): string {
  let h = 2166136261;
  for (let i = 0; i < pid.length; i++) h = Math.imul(h ^ pid.charCodeAt(i), 16777619) >>> 0;
  const tag = (h >>> 8).toString(36).toUpperCase().slice(-2).padStart(2, '0');
  return `${SIGN_A[h & 15]} ${SIGN_B[(h >>> 4) & 15]}-${tag}`;
}
