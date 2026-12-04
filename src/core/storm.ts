import { Rng } from './rng';
import { clamp } from './math';
import { DOME, WORLD_HALF } from './map';

/** Speed of sound in air, metres per second. Thunder reaches you this long after the flash. */
export const SPEED_OF_SOUND = 343;

export type StormState = 'clear' | 'building' | 'storm' | 'peak' | 'clearing';

export interface StormConfig {
  /** [min, max] seconds spent in each state. */
  durations: Record<StormState, readonly [number, number]>;
  /** Chance that a storm spawns a tornado when it reaches its peak. */
  tornadoChance: number;
  /** [min, max] seconds between lightning strikes while storming and at the peak. */
  strikeGap: { storm: readonly [number, number]; peak: readonly [number, number] };
  /** [min, max] strike distance from the player, in metres. */
  strikeRange: readonly [number, number];
  /** First calm spell is short so a new player sees weather early. */
  firstClear: readonly [number, number];
}

export const STORM_CONFIG: StormConfig = {
  durations: { clear: [70, 130], building: [14, 22], storm: [25, 45], peak: [18, 30], clearing: [14, 22] },
  tornadoChance: 0.55,
  strikeGap: { storm: [4, 10], peak: [1.6, 5] },
  strikeRange: [18, 150],
  firstClear: [45, 80],
};

export type TornadoPhase = 'forming' | 'touchdown' | 'travel' | 'dissipating';

export interface TornadoState {
  id: number;
  x: number;
  z: number;
  heading: number;
  speed: number;
  phase: TornadoPhase;
  /** Seconds spent in the current phase, and how long the phase lasts. */
  t: number;
  dur: number;
  /** 0..1. Scales pull, damage and the uprooting threshold. */
  strength: number;
  /** Funnel radius at the ground, metres. */
  radius: number;
}

export const TORNADO_PHASES: Record<TornadoPhase, readonly [number, number]> = {
  forming: [4, 4],
  touchdown: [3, 3],
  travel: [26, 40],
  dissipating: [6, 6],
};

export type StormEvent =
  | { type: 'state'; state: StormState }
  | { type: 'strike'; x: number; z: number; distance: number; thunderDelay: number }
  | { type: 'tornado'; tornado: TornadoState };

/**
 * A deterministic storm: the same seed and the same player path give the same states, strikes and
 * tornado, whatever the frame rate. All randomness comes from one seeded stream.
 *
 * clear -> building -> storm -> peak -> clearing -> clear. Lightning falls during storm and peak. A tornado may
 * form at the peak.
 */
export class StormController {
  state: StormState = 'clear';
  /** Seconds in the current state and how long it lasts. */
  t = 0;
  dur: number;
  /** Smooth 0..1 storm strength. */
  intensity = 0;
  tornado: TornadoState | null = null;
  private strikeIn = 0;
  private rng: Rng;
  private nextTornadoId = 1;

  constructor(readonly seed: number, readonly cfg: StormConfig = STORM_CONFIG) {
    this.rng = new Rng(seed);
    this.dur = this.range(cfg.firstClear);
  }

  private range(r: readonly [number, number]): number {
    return r[0] + this.rng.next() * (r[1] - r[0]);
  }

  /** Jump to a state, as the debug command does. */
  force(state: StormState): StormEvent[] {
    const ev: StormEvent[] = [];
    this.enter(state, ev);
    return ev;
  }

  private enter(state: StormState, ev: StormEvent[]): void {
    this.state = state;
    this.t = 0;
    this.dur = this.range(this.cfg.durations[state]);
    this.strikeIn = state === 'storm' || state === 'peak' ? this.range(this.cfg.strikeGap[state]) * 0.5 : 0;
    ev.push({ type: 'state', state });
    if (state === 'peak' && !this.tornado && this.rng.next() < this.cfg.tornadoChance) this.pendingTornado = true;
  }

  private pendingTornado = false;

  private static readonly NEXT: Record<StormState, StormState> = { clear: 'building', building: 'storm', storm: 'peak', peak: 'clearing', clearing: 'clear' };

  private level(): number {
    const p = clamp(this.t / this.dur, 0, 1);
    switch (this.state) {
      case 'clear': return 0;
      case 'building': return 0.55 * p * p * (3 - 2 * p);
      case 'storm': return 0.55 + 0.3 * p;
      case 'peak': return 0.85 + 0.15 * Math.sin(p * Math.PI);
      case 'clearing': return 0.85 * (1 - p) * (1 - p);
    }
  }

  /** Spawn a tornado `dist` metres from (px, pz), travelling roughly toward the player. */
  spawnTornado(px: number, pz: number, dist: number, bearing = this.rng.next() * Math.PI * 2): TornadoState {
    const x = clamp(px + Math.sin(bearing) * dist, -WORLD_HALF + 6, WORLD_HALF - 6);
    const z = clamp(pz + Math.cos(bearing) * dist, -WORLD_HALF + 6, WORLD_HALF - 6);
    const toward = Math.atan2(px - x, pz - z);
    const t: TornadoState = {
      id: this.nextTornadoId++,
      x,
      z,
      heading: toward + (this.rng.next() - 0.5) * 1.1,
      speed: 5 + this.rng.next() * 3,
      phase: 'forming',
      t: 0,
      dur: TORNADO_PHASES.forming[0],
      strength: 0,
      radius: 5 + this.rng.next() * 2.5,
    };
    this.tornado = t;
    return t;
  }

  update(dt: number, player: { x: number; z: number }): StormEvent[] {
    const ev: StormEvent[] = [];
    this.t += dt;
    if (this.t >= this.dur) this.enter(StormController.NEXT[this.state], ev);
    this.intensity = this.level();

    if (this.pendingTornado) {
      this.pendingTornado = false;
      ev.push({ type: 'tornado', tornado: this.spawnTornado(player.x, player.z, 55 + this.rng.next() * 30) });
    }

    if (this.state === 'storm' || this.state === 'peak') {
      this.strikeIn -= dt;
      if (this.strikeIn <= 0) {
        this.strikeIn = this.range(this.cfg.strikeGap[this.state]);
        const a = this.rng.next() * Math.PI * 2;
        const d = this.cfg.strikeRange[0] + this.rng.next() * (this.cfg.strikeRange[1] - this.cfg.strikeRange[0]);
        const x = clamp(player.x + Math.sin(a) * d, -WORLD_HALF + 2, WORLD_HALF - 2);
        const z = clamp(player.z + Math.cos(a) * d, -WORLD_HALF + 2, WORLD_HALF - 2);
        const distance = Math.hypot(x - player.x, z - player.z);
        ev.push({ type: 'strike', x, z, distance, thunderDelay: distance / SPEED_OF_SOUND });
      }
    }

    if (this.tornado) this.stepTornado(this.tornado, dt);
    return ev;
  }

  private stepTornado(t: TornadoState, dt: number): void {
    t.t += dt;
    if (t.phase !== 'forming') {
      // a lazy meander so the path is not a straight line
      t.heading += Math.sin(t.t * 0.45 + t.id * 1.7) * 0.22 * dt;
      t.x += Math.sin(t.heading) * t.speed * dt;
      t.z += Math.cos(t.heading) * t.speed * dt;
    }
    const p = clamp(t.t / t.dur, 0, 1);
    if (t.phase === 'forming') t.strength = 0.3 * p;
    else if (t.phase === 'touchdown') t.strength = 0.3 + 0.7 * p;
    else if (t.phase === 'travel') t.strength = 1;
    else t.strength = 1 - p;

    // the dome is a sanctuary, and the world has an edge: either one ends the tornado early
    const inDome = Math.hypot(t.x - DOME.x, t.z - DOME.z) < DOME.r + 3;
    const offMap = Math.abs(t.x) > WORLD_HALF - 3 || Math.abs(t.z) > WORLD_HALF - 3;
    if ((inDome || offMap) && t.phase !== 'dissipating') this.setPhase(t, 'dissipating');

    if (t.t >= t.dur) {
      if (t.phase === 'forming') this.setPhase(t, 'touchdown');
      else if (t.phase === 'touchdown') this.setPhase(t, 'travel');
      else if (t.phase === 'travel') this.setPhase(t, 'dissipating');
      else this.tornado = null;
    }
  }

  private setPhase(t: TornadoState, phase: TornadoPhase): void {
    t.phase = phase;
    t.t = 0;
    const r = TORNADO_PHASES[phase];
    t.dur = r[0] + this.rng.next() * (r[1] - r[0]);
  }
}

/** How hard a tornado pulls on something `d` metres from its axis. 0 outside 3 radii. */
export function tornadoPull(t: TornadoState, d: number): number {
  const reach = t.radius * 3;
  if (d >= reach) return 0;
  const k = 1 - d / reach;
  return t.strength * k * k;
}

/** Things a tornado can lift, with how heavy they are and how well they hold on. Anything not listed is protected. */
export const UPROOT = {
  tree: { mass: 1, resistance: 0.28 },
  sapling: { mass: 0.5, resistance: 0.15 },
} as const;
export type Uprootable = keyof typeof UPROOT;

/** Does a tornado tear this object loose from `d` metres away? Strength falls off with distance, heavy and rooted things resist. */
export function uproots(t: TornadoState, d: number, kind: Uprootable): boolean {
  if (t.phase === 'forming') return false;
  return tornadoPull(t, d) * 2.2 > UPROOT[kind].resistance + UPROOT[kind].mass * 0.05;
}
