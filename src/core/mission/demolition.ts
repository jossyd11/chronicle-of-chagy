import type { Rng } from '../rng';
import { ringPoints, type Pt } from './place';

const TIME_LIMIT = 150;

export type DemolitionState = 'running' | 'won' | 'lost';

/**
 * Demolition: marked siege rigs stand round the area, each dug in at its own spot until CHAGY
 * comes near. Bring all of them down before the clock runs out. Pure: it only counts and keeps the clock.
 */
export class Demolition {
  state: DemolitionState = 'running';
  readonly rigs: Pt[];
  down = 0;
  timeLeft = TIME_LIMIT;

  constructor(around: Pt, count: number, rng: Rng) {
    this.rigs = ringPoints(rng, around, count, 26, 40);
  }

  get progress(): number {
    return this.down;
  }

  /** A rig went down (the run reports it from the enemy's death). */
  onRigDown(): void {
    if (this.state !== 'running') return;
    this.down = Math.min(this.rigs.length, this.down + 1);
    if (this.down >= this.rigs.length) this.state = 'won';
  }

  update(dt: number): void {
    if (this.state !== 'running') return;
    this.timeLeft -= dt;
    if (this.timeLeft <= 0) { this.timeLeft = 0; this.state = 'lost'; }
  }
}
