import { BY_ID, SLOTS } from './catalog';
import { ECONOMY } from './config';
import type { RunSummary } from './rewards';
import { grantUnlocks } from './shop';
import { newEconomy, post, type EconomyState } from './state';

/**
 * The server ledger's pure rules (P8 E2): what the server does with a client's numbers before it
 * runs the same payment rules as the game. Imports nothing outside core/economy.
 */

const whole = (v: unknown, max = Number.MAX_SAFE_INTEGER): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, Math.floor(v))) : 0);

/**
 * Imported counters, made plausible: under the ceilings in `ECONOMY.sync.importStatsMax`, and no
 * count larger than the runs could have produced (a Daily is a run, a run frees at most 5 cages and
 * finishes at most 12 contracts). Honest saves are untouched; this does not stop a determined
 * cheat, it stops nonsense (and what it could unlock is only cosmetic).
 */
export function boundStats(st: Partial<EconomyState['stats']> | undefined): EconomyState['stats'] {
  const max = ECONOMY.sync.importStatsMax;
  const runs = whole(st?.runs, max.runs);
  return {
    runs,
    kills: whole(st?.kills, max.kills),
    contracts: whole(st?.contracts, Math.min(max.contracts, runs * ECONOMY.sync.contractsPerRun)),
    dailies: whole(st?.dailies, Math.min(max.dailies, runs)),
    rescues: whole(st?.rescues, Math.min(max.rescues, runs * ECONOMY.rescue.maxPerRun)),
  };
}

/**
 * Take progress made before the server ledger existed, once. Items are kept in full (unknown ones
 * dropped); shards and XP are kept up to the import limits; stats and the equipped look carry over.
 */
export function importLocal(local: EconomyState, now: number): EconomyState {
  let s = newEconomy(now);
  const shards = whole(local.shards, ECONOMY.sync.importShardsMax);
  const xp = whole(local.xp, ECONOMY.sync.importXpMax);
  s = post(s, { k: 'import:shards', t: 'earn', c: 'shards', n: shards, why: 'import', at: now });
  s = post(s, { k: 'import:xp', t: 'earn', c: 'xp', n: xp, why: 'import', at: now });
  const owned = [...s.owned];
  for (const id of Array.isArray(local.owned) ? local.owned : []) if (typeof id === 'string' && BY_ID.has(id) && !owned.includes(id)) owned.push(id);
  const equipped = { ...s.equipped };
  for (const slot of SLOTS) {
    const id = local.equipped?.[slot];
    if (typeof id === 'string' && owned.includes(id) && BY_ID.get(id)?.slot === slot) equipped[slot] = id;
  }
  s = {
    ...s, owned, equipped,
    stats: boundStats(local.stats ?? s.stats),
    seenRank: Math.max(1, whole(local.seenRank)),
    // never taken on trust: a slab is a real physical object, so only the server ledger may ever set this (state.ts)
    slabCardIds: [],
  };
  // earned items (titles) are re-earned from the stats, season items only on the track, and slab items only from
  // slabCardIds (just cleared above): none of these are taken on trust from a local save
  s = { ...s, owned: s.owned.filter((id) => { const k = BY_ID.get(id)?.source.kind; return k !== 'earn' && k !== 'season' && k !== 'slab'; }) };
  s = grantUnlocks(s).state;
  // an equipped item that was not kept goes back to the default for its slot
  const base = newEconomy(now).equipped;
  const worn = { ...s.equipped };
  for (const slot of SLOTS) if (!s.owned.includes(worn[slot])) worn[slot] = base[slot];
  return { ...s, equipped: worn };
}

export interface RunClaim {
  score: unknown;
  kills: unknown;
  seconds: unknown;
  win: unknown;
  daily: unknown;
  contracts: unknown;
  rescues: unknown;
}

/**
 * A client's run, made safe: whole non-negative numbers, the length bounded by what the server saw
 * (`elapsedSec`, or the offline limit when the run never reached the server at its start), at
 * most so many contracts and rescues. The payment rules and caps then apply as in the game.
 */
export function boundRun(c: RunClaim, runId: string, elapsedSec: number | null, now: number): RunSummary {
  const maxSec = elapsedSec === null ? ECONOMY.sync.offlineRunMaxSeconds : elapsedSec + ECONOMY.sync.runSlackSeconds;
  const contracts = Array.isArray(c.contracts) ? c.contracts.filter((r): r is string => typeof r === 'string' && r.length <= 40).slice(0, ECONOMY.sync.contractsPerRun) : [];
  return {
    runId,
    score: whole(c.score, 1e9),
    kills: whole(c.kills, 1e6),
    seconds: whole(c.seconds, maxSec),
    win: c.win === true,
    daily: c.daily === true,
    contracts,
    rescues: whole(c.rescues, ECONOMY.rescue.maxPerRun),
    now,
  };
}
