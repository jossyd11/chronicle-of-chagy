import { TrackerHunt } from '../../core/mission/trackerHunt';
import type { MissionSpec } from '../../core/missions';
import { Rng } from '../../core/rng';
import type { Enemy } from '../enemies';
import { walkableNear, type KindRun, type MissionWorld } from './world';

const TAG = 'tracker';

/** Tracker Hunt: one tough tracker that runs for cover instead of standing in the open. */
export class TrackerRun implements KindRun {
  private cue = 0;
  private warned = false;

  private constructor(private readonly m: TrackerHunt, private readonly enemy: Enemy) {}

  static start(w: MissionWorld, spec: MissionSpec): TrackerRun | null {
    const rng = new Rng(spec.seed);
    for (let k = 0; k < 8; k++) {
      const a = rng.next() * Math.PI * 2;
      const at = walkableNear(w, w.player.x + Math.cos(a) * 32, w.player.z + Math.sin(a) * 32, 8);
      if (!at) continue;
      const e = w.spawn('tracker', at.x, at.z, 'hunt', 2.2);
      e.tag = TAG;
      e.script = { goal: null };
      w.banner('RUN DOWN THE TRACKER', 'It will not stand and fight. Cut it off.', 3200);
      return new TrackerRun(new TrackerHunt(new Rng(spec.seed ^ 0x2545f491)), e);
    }
    return null;
  }

  progress(): number {
    return this.m.progress;
  }

  onKill(e: Enemy): void {
    if (e === this.enemy) this.m.onTrackerKilled();
  }

  update(dt: number, w: MissionWorld): 'running' | 'won' | 'lost' {
    const e = this.enemy;
    if (e.dead) this.m.onTrackerKilled();
    else {
      e.mode = 'hunt'; // it never loses interest and goes back to wandering
      const order = this.m.update(dt, e, w.player, w.nav);
      e.script = { goal: order ? { x: order.goal.x, z: order.goal.z, speed: order.speed } : null };
      // the cue: a ring that follows it, so it can be found across a field
      this.cue -= dt;
      if (this.cue <= 0) { this.cue = 0.9; w.fx.ring(e.x, e.z, 0xb18cff, 2.4, 1.0); }
      if (this.m.timeLeft < 30 && !this.warned) { this.warned = true; w.toast('30 SECONDS', 1800); }
    }
    if (this.m.state === 'won') { w.toast('TRACKER DOWN', 2200); return 'won'; }
    if (this.m.state === 'lost') { w.toast('THE TRACKER GOT AWAY', 2600); e.script = null; e.tag = null; return 'lost'; }
    return 'running';
  }

  debug(): unknown {
    return { x: this.enemy.x, z: this.enemy.z, dead: this.enemy.dead, goal: this.enemy.script?.goal ?? null, timeLeft: this.m.timeLeft, state: this.m.state };
  }

  dispose(): void {
    this.enemy.script = null;
    this.enemy.tag = null;
  }
}
