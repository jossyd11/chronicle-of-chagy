import type { Rng } from '../rng';
import type { SpawnRequest } from './types';

/** Seconds before the first pulse, and between pulses. */
const PREP = 4;
const PULSE_EVERY = 9;
/** CHAGY must stand this close to the stabilizer for it to charge. */
export const CHARGE_RADIUS = 14;
/** An enemy this close to the stabilizer wears its integrity down. */
export const RIFT_DRAIN_RADIUS = 4;
const DRAIN = 2.6;
/** Share of charge lost each second CHAGY is away from the stabilizer. */
const LEAK = 0.25;

export type RiftDefenseState = 'prep' | 'holding' | 'won' | 'lost';

/**
 * Rift Defense: a stabilizer is sealing a tear in time. It charges while CHAGY stays close, and the
 * tear sends a pulse of enemies every few seconds. They go for the stabilizer; each one at it wears
 * its integrity down. Charge to full to win, lose if the integrity runs out. Pure: it asks for
 * spawns and is told where CHAGY is and how many enemies are at the stabilizer.
 */
export class RiftDefense {
  state: RiftDefenseState = 'prep';
  /** 0 to 100. */
  charge = 0;
  integrity = 100;
  /** Pulses sent so far (the game flashes a cue each time this goes up). */
  pulses = 0;
  private timer = PREP;

  constructor(readonly point: { x: number; z: number }, /** Seconds of standing close that fill the charge. */ readonly duration: number, readonly perPulse: number, private readonly rng: Rng) {}

  get progress(): number {
    return Math.floor(this.charge);
  }

  update(dt: number, playerDist: number, atPoint: number): SpawnRequest[] {
    if (this.state === 'won' || this.state === 'lost') return [];
    if (atPoint > 0) this.integrity = Math.max(0, this.integrity - atPoint * DRAIN * dt);
    if (this.integrity <= 0) { this.state = 'lost'; return []; }
    if (this.state === 'holding') {
      if (playerDist <= CHARGE_RADIUS) this.charge = Math.min(100, this.charge + (100 / this.duration) * dt);
      else this.charge = Math.max(0, this.charge - LEAK * dt * (100 / this.duration) * 4);
      if (this.charge >= 100) { this.state = 'won'; return []; }
    }
    this.timer -= dt;
    if (this.timer > 0) return [];
    this.timer = PULSE_EVERY;
    this.state = 'holding';
    this.pulses++;
    // two mouths, opposite sides, a seeded turn each pulse
    const a = this.rng.next() * Math.PI * 2;
    const total = this.perPulse + Math.min(2, Math.floor(this.pulses / 3));
    const first = Math.ceil(total / 2);
    const mk = (angle: number, count: number): SpawnRequest => ({ count, angle, distance: 30 + this.rng.next() * 6, around: this.point, target: this.point, tag: 'riftDefense' });
    return [mk(a, first), mk(a + Math.PI, total - first)];
  }
}
