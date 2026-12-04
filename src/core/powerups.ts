import type { EnemyKind } from './waves';

export type PowerUpId = 'echo' | 'dilation' | 'overclock' | 'aegis' | 'slipstream' | 'nova';

export interface PowerUpDef {
  id: PowerUpId;
  name: string;
  /** One line shown when it is picked up. */
  blurb: string;
  /** Seconds. Instant power-ups use 0. */
  duration: number;
  /** Relative drop weight. */
  weight: number;
  color: number;
  letter: string;
}

export const POWERUPS: Record<PowerUpId, PowerUpDef> = {
  echo: {
    id: 'echo', name: 'ECHO SHADOW', letter: 'E', duration: 24, weight: 24, color: 0x6ff7ff,
    blurb: 'Your shadow repeats every shot and dash half a second late',
  },
  dilation: {
    id: 'dilation', name: 'TIME DILATION', letter: 'T', duration: 7, weight: 14, color: 0xb18cff,
    blurb: 'The world slows. You do not',
  },
  overclock: {
    id: 'overclock', name: 'OVERCLOCK', letter: 'O', duration: 12, weight: 16, color: 0xffb347,
    blurb: 'Infinite ammo and faster fire',
  },
  aegis: {
    id: 'aegis', name: 'AEGIS', letter: 'A', duration: 15, weight: 16, color: 0x4da3ff,
    blurb: 'A shield that soaks damage and throws bullets back',
  },
  slipstream: {
    id: 'slipstream', name: 'SLIPSTREAM', letter: 'S', duration: 12, weight: 14, color: 0x6dff9c,
    blurb: 'Faster legs, quicker dashes, dashes cost no debt',
  },
  nova: {
    id: 'nova', name: 'CHRONO NOVA', letter: 'N', duration: 0, weight: 16, color: 0xff6a4d,
    blurb: 'A shockwave that hurls everything away',
  },
};

export const POWERUP_IDS = Object.keys(POWERUPS) as PowerUpId[];
/** Picking up a power-up you already have extends it, up to this multiple of its duration. */
export const STACK_CAP = 1.6;
/** Aegis shield strength. */
export const SHIELD_HP = 70;

interface RngLike {
  next(): number;
}

/** Weighted pick. `exclude` is ignored if it would leave nothing to pick. */
export function rollPowerUp(rng: RngLike, exclude: readonly PowerUpId[] = []): PowerUpId {
  let pool = POWERUP_IDS.filter((id) => !exclude.includes(id));
  if (pool.length === 0) pool = POWERUP_IDS;
  const total = pool.reduce((s, id) => s + POWERUPS[id].weight, 0);
  let r = rng.next() * total;
  for (const id of pool) {
    r -= POWERUPS[id].weight;
    if (r <= 0) return id;
  }
  return pool[pool.length - 1];
}

/** Timers for the active power-ups. Pure, so it is easy to test. */
export class PowerUps {
  private t: Record<PowerUpId, number> = { echo: 0, dilation: 0, overclock: 0, aegis: 0, slipstream: 0, nova: 0 };

  /** Returns 'instant' for one-shot power-ups, 'started' when newly active, 'extended' otherwise. */
  activate(id: PowerUpId): 'instant' | 'started' | 'extended' {
    const def = POWERUPS[id];
    if (def.duration <= 0) return 'instant';
    const was = this.t[id] > 0;
    this.t[id] = Math.min(def.duration * STACK_CAP, this.t[id] + def.duration);
    return was ? 'extended' : 'started';
  }

  /** Advance time. Returns the power-ups that ran out during this step. */
  update(dt: number): PowerUpId[] {
    const expired: PowerUpId[] = [];
    if (!(dt > 0)) return expired;
    for (const id of POWERUP_IDS) {
      if (this.t[id] <= 0) continue;
      this.t[id] = Math.max(0, this.t[id] - dt);
      if (this.t[id] === 0) expired.push(id);
    }
    return expired;
  }

  /** End a power-up early (for example when the Aegis shield is spent). */
  deactivate(id: PowerUpId): void {
    this.t[id] = 0;
  }

  isActive(id: PowerUpId): boolean {
    return this.t[id] > 0;
  }

  remaining(id: PowerUpId): number {
    return this.t[id];
  }

  /** 0..1 of the base duration (can read slightly over 1 when stacked, so it is clamped). */
  fraction(id: PowerUpId): number {
    const d = POWERUPS[id].duration;
    return d > 0 ? Math.min(1, this.t[id] / d) : 0;
  }

  active(): PowerUpId[] {
    return POWERUP_IDS.filter((id) => this.t[id] > 0);
  }

  clear(): void {
    for (const id of POWERUP_IDS) this.t[id] = 0;
  }
}

/** Seconds without a drop after which the next kill is guaranteed to drop one. */
export const PITY_SECONDS = 28;
/** No more than this many power-up orbs on the field at once. */
export const MAX_ORBS = 3;
/** Kills in wave 1 before the first Echo Shadow is handed out. */
export const FIRST_ECHO_KILLS = 4;

const DROP_CHANCE: Record<EnemyKind, number> = { scrapper: 0.045, drone: 0.12, brute: 1, maru: 1, trooper: 0.1, sentinel: 0.15, tracker: 0.15, colossus: 1 };

/**
 * Decides when enemies drop power-ups. Random drops are rare, so skill rewards (streaks,
 * wave clears) and a pity timer carry the pacing. The first Echo Shadow is guaranteed early.
 */
export class DropDirector {
  private lastDrop = 0;
  private echoGiven = false;
  private killsInWave1 = 0;
  private recent: PowerUpId[] = [];

  constructor(private readonly rng: RngLike) {}

  reset(now = 0): void {
    this.lastDrop = now;
    this.echoGiven = false;
    this.killsInWave1 = 0;
    this.recent = [];
  }

  private pick(): PowerUpId {
    const id = rollPowerUp(this.rng, this.recent);
    this.recent = [id, ...this.recent].slice(0, 2);
    return id;
  }

  private drop(now: number, id: PowerUpId): PowerUpId {
    this.lastDrop = now;
    if (id === 'echo') this.echoGiven = true;
    return id;
  }

  /** Called for every kill. Returns the power-up to drop where the enemy died, if any. */
  onKill(kind: EnemyKind, now: number, wave: number, orbsOnField: number): PowerUpId | null {
    if (!this.echoGiven && wave === 1) {
      this.killsInWave1++;
      if (this.killsInWave1 >= FIRST_ECHO_KILLS && orbsOnField < MAX_ORBS) return this.drop(now, 'echo');
    }
    if (orbsOnField >= MAX_ORBS) return null;
    const pity = now - this.lastDrop >= PITY_SECONDS;
    if (pity || this.rng.next() < DROP_CHANCE[kind]) return this.drop(now, this.pick());
    return null;
  }

  /** Streaks, wave clears and boss phases always reward the player. */
  reward(now: number): PowerUpId {
    return this.drop(now, this.pick());
  }
}
