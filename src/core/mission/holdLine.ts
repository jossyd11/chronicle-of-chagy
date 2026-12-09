import type { Rng } from '../rng';
import type { SpawnRequest } from './types';

/** Seconds of calm before each wave (the first one is a little longer). */
const PREP_FIRST = 5;
const PREP = 6;
/** An enemy this close to the point is wearing it down. */
export const HOLD_DRAIN_RADIUS = 4;
/** Integrity lost per second per enemy at the point (out of 100). */
const DRAIN = 3.2;

export type HoldState = 'prep' | 'fighting' | 'won' | 'lost';

/**
 * Hold the Line: waves come from two sides and head for a defended point, routing round whatever
 * stands between. Each enemy at the point wears its integrity down; CHAGY wins by cutting every
 * wave down before the point gives. Pure: it asks the game to spawn groups and is told how many
 * of its enemies live and how many stand at the point.
 */
export class HoldLine {
  state: HoldState = 'prep';
  /** Waves fully cleared. */
  wave = 0;
  integrity = 100;
  private prep = PREP_FIRST;
  private spawned = false;

  constructor(readonly point: { x: number; z: number }, readonly waves: number, readonly perWave: number, private readonly rng: Rng) {}

  /** The kill count for the HUD line. */
  get progress(): number {
    return this.wave;
  }

  /**
   * One frame. `atPoint` is how many mission enemies are within `HOLD_DRAIN_RADIUS` of the point,
   * `alive` how many mission enemies are alive in all. Returns any groups to spawn.
   */
  update(dt: number, atPoint: number, alive: number): SpawnRequest[] {
    if (this.state === 'won' || this.state === 'lost') return [];
    if (atPoint > 0) this.integrity = Math.max(0, this.integrity - atPoint * DRAIN * dt);
    if (this.integrity <= 0) { this.state = 'lost'; return []; }
    if (this.state === 'prep') {
      this.prep -= dt;
      if (this.prep > 0) return [];
      this.state = 'fighting';
      this.spawned = true;
      return this.spawnWave();
    }
    // fighting: the wave is over when everything it spawned is down
    if (this.spawned && alive === 0) {
      this.wave++;
      this.spawned = false;
      if (this.wave >= this.waves) this.state = 'won';
      else { this.state = 'prep'; this.prep = PREP; }
    }
    return [];
  }

  private spawnWave(): SpawnRequest[] {
    const a = this.rng.next() * Math.PI * 2;
    const total = this.perWave + Math.min(2, this.wave);
    const first = Math.ceil(total / 2);
    const mk = (angle: number, count: number): SpawnRequest => ({
      count, angle, distance: 38 + this.rng.next() * 6, around: this.point, target: this.point, tag: 'holdLine',
    });
    return [mk(a, first), mk(a + Math.PI + (this.rng.next() - 0.5) * 1.2, total - first)];
  }
}
