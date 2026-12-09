import type { Rng } from '../rng';
import type { NavPoint } from '../nav/navigator';
import type { SpawnRequest } from './types';

/** Metres per second along the route. Slow on purpose: the player has to keep up and clear the way. */
const SPEED = 2.4;
/** CHAGY farther than this and the convoy waits. */
export const ESCORT_LEASH = 24;
/** An enemy this close is attacking the convoy. */
export const ESCORT_THREAT_RADIUS = 6;
const DRAIN = 2.6;
const FLANK_EVERY = 13;

export type EscortState = 'moving' | 'won' | 'lost';

export interface ConvoyPose {
  x: number;
  z: number;
  heading: number;
}

/**
 * Escort Convoy: a slow vehicle follows a route that the navigator found; flankers come from the
 * sides and go for it. It stops while CHAGY is far away or while enemies are on it, and loses
 * integrity while they are. Pure: the route comes in, poses and spawn requests go out.
 */
export class Escort {
  state: EscortState = 'moving';
  hp = 100;
  /** Metres travelled along the route. */
  s = 0;
  /** Why it is standing still, for the HUD: '', 'wait' (CHAGY too far) or 'fight' (enemies on it). */
  hold: '' | 'wait' | 'fight' = '';
  private readonly cum: number[] = [0];
  private flank = FLANK_EVERY * 0.6;

  constructor(readonly route: readonly NavPoint[], private readonly rng: Rng, private readonly maxFlankers = 4) {
    for (let i = 1; i < route.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(route[i].x - route[i - 1].x, route[i].z - route[i - 1].z));
  }

  get length(): number {
    return this.cum[this.cum.length - 1] ?? 0;
  }

  get progress(): number {
    return Math.floor(this.s);
  }

  pose(): ConvoyPose {
    const r = this.route;
    if (r.length === 0) return { x: 0, z: 0, heading: 0 };
    if (r.length === 1 || this.s <= 0) {
      const b = r[Math.min(1, r.length - 1)];
      return { x: r[0].x, z: r[0].z, heading: Math.atan2(b.x - r[0].x, b.z - r[0].z) };
    }
    const s = Math.min(this.s, this.length);
    let i = 1;
    while (i < this.cum.length - 1 && this.cum[i] < s) i++;
    const seg = this.cum[i] - this.cum[i - 1] || 1;
    const t = (s - this.cum[i - 1]) / seg;
    const a = r[i - 1];
    const b = r[i];
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, heading: Math.atan2(b.x - a.x, b.z - a.z) };
  }

  /** One frame. `playerDist` is CHAGY's distance to the convoy, `threat` the enemies within `ESCORT_THREAT_RADIUS`, `flankers` the mission enemies alive. */
  update(dt: number, playerDist: number, threat: number, flankers: number): SpawnRequest[] {
    if (this.state !== 'moving') return [];
    if (threat > 0) this.hp = Math.max(0, this.hp - threat * DRAIN * dt);
    if (this.hp <= 0) { this.state = 'lost'; return []; }
    this.hold = threat > 0 ? 'fight' : playerDist > ESCORT_LEASH ? 'wait' : '';
    if (this.hold === '') this.s = Math.min(this.length, this.s + SPEED * dt);
    if (this.s >= this.length) { this.state = 'won'; return []; }
    const out: SpawnRequest[] = [];
    if (this.s > 8) {
      this.flank -= dt;
      if (this.flank <= 0 && flankers < this.maxFlankers) {
        this.flank = FLANK_EVERY;
        const p = this.pose();
        const side = this.rng.next() < 0.5 ? -1 : 1;
        // the side of the route, a little ahead of the convoy, so they cross its path
        const angle = Math.PI / 2 - p.heading + side * Math.PI / 2;
        out.push({ count: 2, angle, distance: 24 + this.rng.next() * 6, around: { x: p.x, z: p.z }, target: { x: p.x, z: p.z }, tag: 'escort' });
      }
    }
    return out;
  }
}
