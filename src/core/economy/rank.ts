/** Legion rank from Legion XP: monotonic, never spent. Rank 1 at 0 XP; each rank asks a little more than the last. */
export const MAX_RANK = 30;

export const RANK_NAMES: readonly string[] = [
  'RECRUIT', 'OPERATIVE', 'VANGUARD', 'WARDEN', 'TIME KEEPER', 'CHRONO KNIGHT', 'LEGION CAPTAIN', 'MARSHAL', 'ARCHON', 'ECHO LORD',
];

/** Total XP needed to reach `rank` (rank 1 needs none). */
export function xpToReach(rank: number): number {
  const r = Math.max(1, Math.min(MAX_RANK, Math.floor(rank)));
  return Math.round(120 * Math.pow(r - 1, 1.6));
}

export function rankOf(xp: number): number {
  const x = Number.isFinite(xp) ? Math.max(0, xp) : 0;
  let lo = 1;
  let hi = MAX_RANK;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (xpToReach(mid) <= x) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export function rankName(rank: number): string {
  const r = Math.max(1, Math.floor(rank));
  return RANK_NAMES[Math.min(r, RANK_NAMES.length) - 1] + (r > RANK_NAMES.length ? ` ${r - RANK_NAMES.length + 1}` : '');
}

export interface RankProgress {
  rank: number;
  name: string;
  /** XP earned inside this rank, and what the rank asks in all (0 at the top). */
  into: number;
  need: number;
  fraction: number;
}

export function rankProgress(xp: number): RankProgress {
  const rank = rankOf(xp);
  const base = xpToReach(rank);
  const need = rank >= MAX_RANK ? 0 : xpToReach(rank + 1) - base;
  const into = Math.max(0, Math.floor(xp) - base);
  return { rank, name: rankName(rank), into, need, fraction: need === 0 ? 1 : Math.min(1, into / need) };
}

/** Ranks gained going from `before` to `after` XP (empty if none). */
export function rankUps(before: number, after: number): number[] {
  const out: number[] = [];
  for (let r = rankOf(before) + 1; r <= rankOf(after); r++) out.push(r);
  return out;
}
