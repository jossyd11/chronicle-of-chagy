import { Rng } from '../rng';
import { DEFAULT_MISSION_ORDER } from '../missions';
import { DAILY_MODIFIERS } from './modifiers';
import { addDays, dailySeed, daysBetween, hash32, oracleSeed } from './dailySeed';
import { isDateKey } from './types';

/**
 * Today's challenge (S1-R4): the same object on every device for the same UTC date and game
 * major version. Everything is drawn from the existing `Rng`, seeded with `dailySeed`, in a
 * fixed order. The run then reseeds the game's own `Rng` with `seed`, the storm with
 * `stormSeed`, the Rift Cage director with `cageAnchorSeed` and the contract rotation with
 * `contractIds`, so everyone starts the day from the same world state.
 */
export interface DailyChallenge {
  readonly date: string;
  readonly seed: number;
  /** Exactly one modifier from `DAILY_MODIFIERS` (S1-R7 allows at most one). */
  readonly modifierId: string;
  /** 'rain' when the modifier forces it, otherwise 'storm-cycle' (the seeded storm timeline). */
  readonly weatherId: string;
  readonly stormSeed: number;
  /** The contract rotation, a seeded order of the contract kinds. */
  readonly contractIds: readonly string[];
  readonly cageAnchorSeed: number;
  /** Present when the world was drawn by the RIFT ORACLE (MagicBlock VRF on Solana). */
  readonly oracle?: RiftDraw;
}

/** A RIFT ORACLE draw for one day, as /api/rift/day serves it. */
export interface RiftDraw {
  /** The 32 random bytes, hex. */
  readonly randomness: string;
  /** The day's account on Solana and a link to check it. */
  readonly account: string;
  readonly explorer: string;
}

export function generateDailyChallenge(date: string, gameVersion: string, oracle?: RiftDraw): DailyChallenge {
  const seed = oracle ? oracleSeed(oracle.randomness, gameVersion) : dailySeed(date, gameVersion);
  const rng = new Rng(seed);
  const mod = rng.pick(DAILY_MODIFIERS);
  // Fisher-Yates over a copy of the default rotation
  const contracts = [...DEFAULT_MISSION_ORDER] as string[];
  for (let i = contracts.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [contracts[i], contracts[j]] = [contracts[j], contracts[i]];
  }
  const cageAnchorSeed = rng.uint32();
  // the storm gets its own hash so a new modifier table never shifts the weather
  const stormSeed = hash32(`${date}:storm:${seed}`);
  return Object.freeze({
    date,
    seed,
    modifierId: mod.id,
    weatherId: mod.weather ?? 'storm-cycle',
    stormSeed,
    contractIds: Object.freeze(contracts),
    cageAnchorSeed,
    ...(oracle ? { oracle: Object.freeze({ ...oracle }) } : {}),
  });
}

/**
 * Which day a deep link should play (S1-R14): the link's own day if it is today or yesterday
 * (a friend may open it just after midnight UTC), otherwise today.
 */
export function challengeDateForLink(linkDate: string, today: string): string {
  if (!isDateKey(linkDate) || !isDateKey(today)) return today;
  const age = daysBetween(linkDate, today);
  return age === 0 || age === 1 ? linkDate : today;
}

/** The day before `today` (for "yesterday" labels). */
export function previousDay(today: string): string {
  return addDays(today, -1);
}
