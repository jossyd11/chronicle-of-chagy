import type { NavPoint, Navigator } from './navigator';

/** Path requests a frame may make, shared by every walker, so a crowd never costs a spike. */
export class NavBudget {
  left = 0;
  constructor(private readonly perFrame = 3) {
    this.left = perFrame;
  }
  /** Call once at the top of each frame. */
  refill(): void {
    this.left = this.perFrame;
  }
  take(): boolean {
    if (this.left <= 0) return false;
    this.left--;
    return true;
  }
}

export interface SteerOptions {
  /** Seconds between fresh routes while the way is blocked. */
  repathEvery?: number;
  /** A route is dropped when its goal has moved this far. */
  goalDrift?: number;
}

export interface Aim {
  x: number;
  z: number;
  /** True when this is a waypoint of a route round something; false when it is the goal itself. */
  routed: boolean;
}

/**
 * Steers one walker along a route. In the open (a clear straight line to the goal) it simply
 * returns the goal, so movement there is exactly what it was before navigation existed. Only
 * when the line is blocked does it fetch a route and hand back its waypoints one at a time.
 * Cosmetic with respect to rules: it picks where to walk, never how hard anything hits.
 */
export class NavSteer {
  private route: NavPoint[] | null = null;
  private idx = 0;
  private timer = 0;
  private goalX = 0;
  private goalZ = 0;

  constructor(private readonly opts: SteerOptions = {}, phase = 0) {
    this.timer = phase * (opts.repathEvery ?? 1);
  }

  get routing(): boolean {
    return this.route !== null;
  }

  clear(): void {
    this.route = null;
    this.idx = 0;
  }

  aim(dt: number, nav: Navigator, x: number, z: number, gx: number, gz: number, budget: NavBudget): Aim {
    const every = this.opts.repathEvery ?? 1;
    const drift = this.opts.goalDrift ?? 6;
    this.timer -= dt;
    if (nav.lineClear(x, z, gx, gz)) {
      this.clear();
      return { x: gx, z: gz, routed: false };
    }
    const stale = !this.route || this.timer <= 0 || Math.hypot(gx - this.goalX, gz - this.goalZ) > drift;
    if (stale && budget.take()) {
      const p = nav.findPath(x, z, gx, gz);
      this.timer = every;
      this.goalX = gx;
      this.goalZ = gz;
      if (p && p.points.length > 0) { this.route = p.points; this.idx = 0; }
      else this.clear();
    }
    const r = this.route;
    if (!r) return { x: gx, z: gz, routed: false };
    // move on to the next waypoint only when the line to it is clear: reaching a corner does not
    // license cutting across it
    while (this.idx < r.length - 1 && nav.lineClear(x, z, r[this.idx + 1].x, r[this.idx + 1].z)) this.idx++;
    return { x: r[this.idx].x, z: r[this.idx].z, routed: true };
  }
}
