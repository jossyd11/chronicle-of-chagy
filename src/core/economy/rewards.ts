import { ECONOMY } from './config';
import { dayKey, hasKey, post, rollDay, type EconomyState } from './state';

/** What the game tells the economy when a run ends. Plain numbers: nothing here can reach back into the game. */
export interface RunSummary {
  /** Unique per run, so a run can be paid only once. */
  runId: string;
  score: number;
  kills: number;
  seconds: number;
  win: boolean;
  daily: boolean;
  /** The `rewardRuleId` of each contract completed this run, in order. */
  contracts: readonly string[];
  rescues: number;
  now: number;
}

export interface GrantLine {
  label: string;
  shards: number;
  xp: number;
}

export interface RunGrant {
  runId: string;
  lines: GrantLine[];
  shards: number;
  xp: number;
  /** True when a cap trimmed the shards. */
  capped: boolean;
  /** The run's shards a rewarded ad could double (0 in a Daily Challenge or when nothing was earned). */
  doublable: number;
}

const floor0 = (v: number): number => Math.max(0, Math.floor(Number.isFinite(v) ? v : 0));

/**
 * What this run is worth, as lines (for the end screen) and totals. Pure: the same summary and
 * state always give the same grant. Daily Challenge runs pay the fixed daily reward once a day and
 * nothing else, so a daily's score can never be farmed for shards.
 */
export function computeRunGrant(state: EconomyState, r: RunSummary): RunGrant {
  const s = rollDay(state, r.now);
  const lines: GrantLine[] = [];
  const first = state.stats.runs === 0;
  const R = ECONOMY.run;

  if (r.daily) {
    // a first-ever run that is a Daily still pays enough for the first purchase
    if (!s.day.dailyPaid) lines.push({ label: first ? 'FIRST RUN · DAILY CHALLENGE' : 'DAILY CHALLENGE', shards: first ? Math.max(ECONOMY.daily.shards, ECONOMY.firstRunMinimum) : ECONOMY.daily.shards, xp: ECONOMY.daily.xp + (first ? ECONOMY.xp.firstRun : 0) });
  } else {
    const base = floor0(r.score * R.perScore + r.kills * R.perKill + (r.seconds / 60) * R.perMinute) + (r.win ? R.winBonus : 0);
    const xp = floor0(r.score * ECONOMY.xp.perScore + r.kills * ECONOMY.xp.perKill + (r.seconds / 60) * ECONOMY.xp.perMinute) + (r.win ? ECONOMY.xp.winBonus : 0);
    const runShards = Math.max(R.minimum, first ? Math.max(base, ECONOMY.firstRunMinimum) : base);
    lines.push({ label: first ? 'FIRST RUN' : r.win ? 'RUN CLEARED' : 'RUN', shards: runShards, xp: first ? xp + ECONOMY.xp.firstRun : xp });

    const counts: Record<string, number> = { ...s.day.missions };
    let missionShards = 0;
    for (const rule of r.contracts) {
      const pay = ECONOMY.mission.rules[rule] ?? ECONOMY.mission.fallback;
      const n = counts[rule] ?? 0;
      const k = ECONOMY.mission.repeat[Math.min(n, ECONOMY.mission.repeat.length - 1)];
      counts[rule] = n + 1;
      const sh = Math.min(floor0(pay.shards * k), Math.max(0, ECONOMY.mission.maxShardsPerRun - missionShards));
      missionShards += sh;
      lines.push({ label: 'CONTRACT', shards: sh, xp: floor0(pay.xp * k) });
    }
    const rescues = Math.min(floor0(r.rescues), ECONOMY.rescue.maxPerRun);
    if (rescues > 0) lines.push({ label: rescues > 1 ? `RESCUES x${rescues}` : 'RESCUE', shards: rescues * ECONOMY.rescue.shards, xp: rescues * ECONOMY.rescue.xp });
  }

  let shards = lines.reduce((a, l) => a + l.shards, 0);
  const xp = lines.reduce((a, l) => a + l.xp, 0);
  // caps: per run, then what is left of today's allowance
  const room = Math.max(0, ECONOMY.caps.shardsPerDay - s.day.shards);
  const limit = Math.min(ECONOMY.caps.shardsPerRun, room);
  let capped = false;
  if (shards > limit) { shards = limit; capped = true; }
  const doublable = r.daily ? 0 : Math.min(ECONOMY.ads.doubleMax, shards);
  return { runId: r.runId, lines, shards, xp, capped, doublable };
}

export interface Applied {
  state: EconomyState;
  grant: RunGrant;
  /** False if this run had already been paid (the state is unchanged). */
  paid: boolean;
}

/** Pay a run once. A second call with the same `runId` changes nothing. */
export function applyRun(state: EconomyState, r: RunSummary): Applied {
  const s0 = rollDay(state, r.now);
  const grant = computeRunGrant(s0, r);
  if (hasKey(s0, `run:${r.runId}`)) return { state: s0, grant, paid: false };
  let s = post(s0, { k: `run:${r.runId}`, t: 'earn', c: 'shards', n: grant.shards, why: 'run', at: r.now });
  s = post(s, { k: `run-xp:${r.runId}`, t: 'earn', c: 'xp', n: grant.xp, why: 'run', at: r.now });
  // a zero-shard grant posts no ledger line; remember the run anyway so it cannot be paid twice
  if (!hasKey(s, `run:${r.runId}`)) s = { ...s, keys: [...s.keys, `run:${r.runId}`].slice(-ECONOMY.keysKeep) };
  const missions = { ...s.day.missions };
  if (!r.daily) for (const rule of r.contracts) missions[rule] = (missions[rule] ?? 0) + 1;
  s = {
    ...s,
    stats: { runs: s.stats.runs + 1, kills: s.stats.kills + floor0(r.kills), contracts: s.stats.contracts + (r.daily ? 0 : r.contracts.length), dailies: s.stats.dailies + (r.daily && !s.day.dailyPaid ? 1 : 0), rescues: s.stats.rescues + floor0(r.rescues) },
    day: { ...s.day, missions, shards: s.day.shards + grant.shards, dailyPaid: s.day.dailyPaid || r.daily },
  };
  return { state: s, grant, paid: true };
}

export type AdBonus = 'double' | 'chest';

export interface AdClaim {
  state: EconomyState;
  shards: number;
  ok: boolean;
  reason?: string;
}

/** What a rewarded ad could add right now, for the end screen: nothing in a Daily Challenge, and nothing past the daily limit. */
export function adOffers(state: EconomyState, grant: RunGrant | null, daily: boolean, now: number): { double: number; chest: number } {
  const s = rollDay(state, now);
  if (daily || s.day.ads >= ECONOMY.ads.perDay) return { double: 0, chest: 0 };
  const double = grant && !hasKey(s, `ad-double:${grant.runId}`) ? grant.doublable : 0;
  return { double, chest: s.day.chest ? 0 : ECONOMY.ads.chestShards };
}

/** Pay a rewarded-ad bonus after the ad completed. Idempotent per run (double) and per day (chest); capped per day. */
export function claimAdBonus(state: EconomyState, kind: AdBonus, grant: RunGrant | null, daily: boolean, now: number): AdClaim {
  const s = rollDay(state, now);
  if (daily) return { state: s, shards: 0, ok: false, reason: 'daily challenge' };
  if (s.day.ads >= ECONOMY.ads.perDay) return { state: s, shards: 0, ok: false, reason: 'daily limit' };
  if (kind === 'double') {
    if (!grant) return { state: s, shards: 0, ok: false, reason: 'no run' };
    const n = Math.min(ECONOMY.ads.doubleMax, grant.doublable);
    const key = `ad-double:${grant.runId}`;
    if (n <= 0 || hasKey(s, key)) return { state: s, shards: 0, ok: false, reason: 'already claimed' };
    const next = post(s, { k: key, t: 'earn', c: 'shards', n, why: 'ad double', at: now });
    return { state: { ...next, day: { ...next.day, ads: next.day.ads + 1 } }, shards: n, ok: true };
  }
  if (s.day.chest) return { state: s, shards: 0, ok: false, reason: 'chest already opened' };
  const next = post(s, { k: `ad-chest:${dayKey(now)}`, t: 'earn', c: 'shards', n: ECONOMY.ads.chestShards, why: 'ad chest', at: now });
  return { state: { ...next, day: { ...next.day, ads: next.day.ads + 1, chest: true } }, shards: ECONOMY.ads.chestShards, ok: true };
}

/**
 * A revived run ends a second time. The first end already paid its grant; this pays only what the
 * whole run is worth beyond that, so reviving never pays twice for the same minutes and never
 * costs the player what the extra minutes earned. `before` is the state as it was before the first
 * payment, so the first-run and daily rules see what they saw then.
 */
export function topUpRun(before: EconomyState, current: EconomyState, r: RunSummary, paid: RunGrant): Applied {
  const whole = computeRunGrant(before, r);
  const shards = Math.max(0, whole.shards - paid.shards);
  const xp = Math.max(0, whole.xp - paid.xp);
  const topKey = `run-top:${r.runId}`;
  const grant: RunGrant = {
    runId: r.runId, shards, xp, capped: whole.capped, doublable: r.daily ? 0 : Math.min(ECONOMY.ads.doubleMax, shards),
    lines: shards + xp > 0 ? [{ label: 'AFTER THE REVIVE', shards, xp }] : [],
  };
  if (hasKey(current, topKey)) return { state: current, grant, paid: false };
  let s = post(current, { k: topKey, t: 'earn', c: 'shards', n: shards, why: 'run top-up', at: r.now });
  s = post(s, { k: `${topKey}:xp`, t: 'earn', c: 'xp', n: xp, why: 'run top-up', at: r.now });
  if (!hasKey(s, topKey)) s = { ...s, keys: [...s.keys, topKey].slice(-ECONOMY.keysKeep) };
  s = { ...s, day: { ...s.day, shards: s.day.shards + shards } };
  return { state: s, grant, paid: true };
}

/** The supply drop right now: what it pays, how many are left today, and when the next one is ready (ms; 0 = now). */
export interface SupplyOffer {
  shards: number;
  left: number;
  readyAt: number;
}

export function supplyOffer(state: EconomyState, now: number): SupplyOffer {
  const s = rollDay(state, now);
  const left = Math.max(0, ECONOMY.ads.supplyPerDay - s.day.supply);
  const readyAt = s.day.supplyAt > 0 ? s.day.supplyAt + ECONOMY.ads.supplyGapMs : 0;
  return { shards: left > 0 ? ECONOMY.ads.supplyShards : 0, left, readyAt: readyAt > now ? readyAt : 0 };
}

/** Pay a supply drop after its rewarded ad completed. Capped per day, spaced out, idempotent per slot. */
export function claimSupply(state: EconomyState, now: number): AdClaim {
  const s = rollDay(state, now);
  const o = supplyOffer(s, now);
  if (o.left <= 0) return { state: s, shards: 0, ok: false, reason: 'daily limit' };
  if (o.readyAt > now) return { state: s, shards: 0, ok: false, reason: 'too soon' };
  const key = `ad-supply:${dayKey(now)}:${s.day.supply + 1}`;
  const next = post(s, { k: key, t: 'earn', c: 'shards', n: ECONOMY.ads.supplyShards, why: 'ad supply drop', at: now });
  if (next === s) return { state: s, shards: 0, ok: false, reason: 'already claimed' };
  return { state: { ...next, day: { ...next.day, supply: s.day.supply + 1, supplyAt: now } }, shards: ECONOMY.ads.supplyShards, ok: true };
}

/** The daily chest offered outside a run's end screen (title, shop): the same chest, once a day, inside the shared cap. */
export function chestOffer(state: EconomyState, now: number): number {
  return adOffers(state, null, false, now).chest;
}
