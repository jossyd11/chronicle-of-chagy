import type { SpawnRequest } from './types';

/** CHAGY coming this close to the cage wakes its guards. */
export const GUARD_TRIGGER = 28;
/** Seconds to free the captive: a base plus time to cross the map, within a floor and a ceiling. */
export function rescueTimeLimit(distance: number): number {
  return Math.min(200, Math.max(75, 60 + distance / 3));
}

export type RescueContractState = 'seek' | 'won' | 'lost';

/**
 * Rescue: a captive is locked in a Rift Cage somewhere on the map. Get there, hold the unbind key until
 * it is free, before the clock runs out. Coming near the cage wakes a guard group. Pure: the game says
 * how far CHAGY is from the cage and whether the cage has been freed (by the normal unbinding, which this
 * never changes), and gets back any guards to spawn.
 */
export class RescueContract {
  state: RescueContractState = 'seek';
  timeLeft: number;
  guardsWoken = false;

  constructor(readonly cage: { x: number; z: number }, startDistance: number, private readonly guards: number) {
    this.timeLeft = rescueTimeLimit(startDistance);
  }

  get progress(): number {
    return this.state === 'won' ? 1 : 0;
  }

  update(dt: number, playerDist: number, freed: boolean): SpawnRequest[] {
    if (this.state !== 'seek') return [];
    if (freed) { this.state = 'won'; return []; }
    this.timeLeft -= dt;
    if (this.timeLeft <= 0) { this.timeLeft = 0; this.state = 'lost'; return []; }
    if (this.guardsWoken || playerDist > GUARD_TRIGGER || this.guards <= 0) return [];
    this.guardsWoken = true;
    const half = Math.ceil(this.guards / 2);
    const mk = (angle: number, count: number): SpawnRequest => ({ count, angle, distance: 14, around: this.cage, target: null, tag: 'rescue' });
    return [mk(0.6, half), mk(0.6 + Math.PI, this.guards - half)].filter((r) => r.count > 0);
  }
}
