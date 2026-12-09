import type { NavPoint } from '../nav/navigator';

export const GUARD_SIGHT = { range: 15, halfAngle: (38 * Math.PI) / 180, hearing: 3.5 };
/** Seconds in plain view before a guard raises the alarm, and seconds for the meter to drain when unseen. */
const ALERT_FILL = 1.1;
const ALERT_DRAIN = 3;
/** Seconds within reach of a beacon to switch it off. */
const DISABLE_TIME = 2.2;
export const BEACON_REACH = 3.2;
/** Alarms CHAGY may set off before the contract fails. */
export const MAX_ALARMS = 3;

export type PatrolState = 'sneaking' | 'won' | 'lost';

export interface Beacon {
  x: number;
  z: number;
  /** 0..1, how far it is switched off. */
  progress: number;
  off: boolean;
}

export interface GuardView {
  x: number;
  z: number;
  /** Radians, 0 = +z, the way `Enemy.facing` is measured. */
  facing: number;
}

export interface PatrolRoute {
  points: NavPoint[];
  idx: number;
}

/** Can the guard at (ax, az) see (bx, bz) with nothing in the way? Supplied by the game. */
export type SightLine = (ax: number, az: number, bx: number, bz: number) => boolean;

/**
 * Patrol Breaker: switch off the beacons without being seen. Each guard walks a loop and sees in a
 * cone; being in a cone fills an alert meter, and a full meter is an alarm (reinforcements come for
 * CHAGY). Three alarms fail the contract. Pure: guard positions come in each frame, waypoints,
 * alarms and the verdict go out.
 */
export class PatrolBreaker {
  state: PatrolState = 'sneaking';
  readonly beacons: Beacon[];
  readonly routes: PatrolRoute[];
  alarms = 0;
  /** 0..1, the highest meter of any guard (for the HUD and the beacon light). */
  alert = 0;
  private readonly meters: number[];

  constructor(beacons: readonly NavPoint[], routes: readonly NavPoint[][]) {
    this.beacons = beacons.map((b) => ({ x: b.x, z: b.z, progress: 0, off: false }));
    this.routes = routes.map((points) => ({ points: [...points], idx: 0 }));
    this.meters = routes.map(() => 0);
  }

  get progress(): number {
    return this.beacons.filter((b) => b.off).length;
  }

  /** Where guard `i` should be walking now. */
  goal(i: number): NavPoint {
    const r = this.routes[i];
    return r.points[r.idx % r.points.length];
  }

  /** True when guard `i` can see the player: inside the cone, in range, in line of sight; or right on top of him. */
  sees(g: GuardView, px: number, pz: number, los: SightLine): boolean {
    const dx = px - g.x;
    const dz = pz - g.z;
    const d = Math.hypot(dx, dz);
    if (d > GUARD_SIGHT.range) return false;
    if (d > GUARD_SIGHT.hearing) {
      const diff = Math.atan2(Math.sin(Math.atan2(dx, dz) - g.facing), Math.cos(Math.atan2(dx, dz) - g.facing));
      if (Math.abs(diff) > GUARD_SIGHT.halfAngle) return false;
    }
    return los(g.x, g.z, px, pz);
  }

  /**
   * One frame. `guards[i]` is where guard i is now (a missing entry means it is down). Returns the indices
   * of the guards that raised the alarm this frame.
   */
  update(dt: number, player: NavPoint, guards: readonly (GuardView | null)[], los: SightLine): number[] {
    if (this.state !== 'sneaking') return [];
    const raised: number[] = [];
    let top = 0;
    guards.forEach((g, i) => {
      if (!g) { this.meters[i] = 0; return; }
      // advance along the loop when close to the current point
      const gp = this.goal(i);
      if (Math.hypot(gp.x - g.x, gp.z - g.z) < 1.6) this.routes[i].idx++;
      const seen = this.sees(g, player.x, player.z, los);
      this.meters[i] = Math.max(0, Math.min(1, this.meters[i] + (seen ? dt / ALERT_FILL : -dt / ALERT_DRAIN)));
      if (this.meters[i] >= 1) { this.meters[i] = 0; raised.push(i); }
      top = Math.max(top, this.meters[i]);
    });
    this.alert = top;
    if (raised.length > 0) {
      this.alarms += raised.length;
      if (this.alarms >= MAX_ALARMS) { this.state = 'lost'; return raised; }
    }
    for (const b of this.beacons) {
      if (b.off) continue;
      const near = Math.hypot(b.x - player.x, b.z - player.z) < BEACON_REACH;
      b.progress = Math.max(0, Math.min(1, b.progress + (near ? dt / DISABLE_TIME : -dt / 4)));
      if (b.progress >= 1) b.off = true;
    }
    if (this.beacons.every((b) => b.off)) this.state = 'won';
    return raised;
  }
}
