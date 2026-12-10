import type { Rng } from '../rng';
import { ringPoints, type Pt } from './place';
import type { SpawnRequest } from './types';

/** CHAGY picks a crate up from this close. */
export const PICKUP_RADIUS = 2.4;
const START_TIME = 80;
/** Seconds each crate adds. */
const BONUS = 10;

export type SalvageState = 'running' | 'won' | 'lost';

/**
 * Salvage Run: crates lie round the spot where the contract rolled; gather them all before the
 * clock runs out. Each pick-up adds a few seconds, and the third crate wakes an ambush. Pure.
 */
export class Salvage {
  state: SalvageState = 'running';
  readonly crates: Pt[];
  collected = 0;
  timeLeft = START_TIME;
  private readonly taken: boolean[];
  /** Crates picked up on the last `update` (the game plays a cue for each). */
  lastPicked: Pt[] = [];

  constructor(around: Pt, count: number, private readonly rng: Rng) {
    this.crates = ringPoints(rng, around, count, 13, 26);
    this.taken = this.crates.map(() => false);
  }

  get progress(): number {
    return this.collected;
  }

  isTaken(i: number): boolean {
    return this.taken[i];
  }

  update(dt: number, player: Pt): SpawnRequest[] {
    this.lastPicked = [];
    if (this.state !== 'running') return [];
    this.timeLeft -= dt;
    const out: SpawnRequest[] = [];
    for (let i = 0; i < this.crates.length; i++) {
      if (this.taken[i]) continue;
      const c = this.crates[i];
      if (Math.hypot(c.x - player.x, c.z - player.z) > PICKUP_RADIUS) continue;
      this.taken[i] = true;
      this.collected++;
      this.timeLeft += BONUS;
      this.lastPicked.push(c);
      if (this.collected === 3 || this.collected === 5) {
        out.push({ count: 2 + (this.collected === 5 ? 1 : 0), angle: this.rng.next() * Math.PI * 2, distance: 22, around: player, target: null, tag: 'salvage' });
      }
    }
    if (this.collected >= this.crates.length) this.state = 'won';
    else if (this.timeLeft <= 0) { this.timeLeft = 0; this.state = 'lost'; }
    return out;
  }
}
