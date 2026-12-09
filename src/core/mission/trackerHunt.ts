import type { Rng } from '../rng';
import type { NavPoint, Navigator } from '../nav/navigator';

/** The marked tracker runs when CHAGY comes within this. */
const FLEE_DIST = 20;
const RETARGET = 5;
/** Seconds CHAGY has to bring it down. */
export const TRACKER_TIME = 150;

export type TrackerState = 'hunting' | 'won' | 'lost';

export interface TrackerOrder {
  goal: NavPoint;
  /** Speed multiplier for the run. */
  speed: number;
}

/**
 * Tracker Hunt: one marked tracker, tougher than a common one, that does not stand and shoot. It
 * breaks line of sight: when CHAGY closes in it picks a reachable spot out of his sight (behind a
 * cliff, a building, round a bend) and runs there by the navigator's route. Pure; the game moves
 * the enemy and says when it dies.
 */
export class TrackerHunt {
  state: TrackerState = 'hunting';
  timeLeft = TRACKER_TIME;
  private goal: NavPoint | null = null;
  private retarget = 0;

  constructor(private readonly rng: Rng) {}

  get progress(): number {
    return this.state === 'won' ? 1 : 0;
  }

  onTrackerKilled(): void {
    if (this.state === 'hunting') this.state = 'won';
  }

  /** One frame. Returns where the tracker should run, or null when it may stand and fight. */
  update(dt: number, tracker: NavPoint, player: NavPoint, nav: Navigator | null): TrackerOrder | null {
    if (this.state !== 'hunting') return null;
    this.timeLeft -= dt;
    if (this.timeLeft <= 0) { this.state = 'lost'; return null; }
    this.retarget -= dt;
    const d = Math.hypot(tracker.x - player.x, tracker.z - player.z);
    if (d > FLEE_DIST) { this.goal = null; return null; }
    const reached = this.goal !== null && Math.hypot(this.goal.x - tracker.x, this.goal.z - tracker.z) < 2.5;
    // out of sight of CHAGY already and nobody close: hold the spot
    if (nav && !nav.lineClear(player.x, player.z, tracker.x, tracker.z) && d > 9 && reached) return null;
    if (!this.goal || reached || this.retarget <= 0) {
      this.goal = this.pickCover(tracker, player, nav);
      this.retarget = RETARGET;
    }
    return this.goal ? { goal: this.goal, speed: 1.55 } : null;
  }

  /** The best of a handful of seeded candidates: far from CHAGY, and hidden from him if there is anywhere hidden. */
  private pickCover(tracker: NavPoint, player: NavPoint, nav: Navigator | null): NavPoint | null {
    let best: NavPoint | null = null;
    let bestScore = -Infinity;
    for (let i = 0; i < 12; i++) {
      const a = this.rng.next() * Math.PI * 2;
      const r = 16 + this.rng.next() * 26;
      let c: NavPoint = { x: tracker.x + Math.cos(a) * r, z: tracker.z + Math.sin(a) * r };
      if (nav) {
        const w = nav.nearestWalkable(c.x, c.z, 6);
        if (!w) continue;
        c = w;
      }
      const away = Math.hypot(c.x - player.x, c.z - player.z);
      const hidden = nav ? !nav.lineClear(player.x, player.z, c.x, c.z) : false;
      // running past CHAGY to reach cover is no escape
      const toward = (c.x - tracker.x) * (player.x - tracker.x) + (c.z - tracker.z) * (player.z - tracker.z) > 0 ? 0.35 : 1;
      const score = (away + (hidden ? 14 : 0)) * toward;
      if (score > bestScore) { bestScore = score; best = c; }
    }
    return best;
  }
}
