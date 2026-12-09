import { HOLD_DRAIN_RADIUS, HoldLine } from '../../core/mission/holdLine';
import type { MissionSpec } from '../../core/missions';
import { Rng } from '../../core/rng';
import type { Enemy } from '../enemies';
import { aliveTagged, walkableNear, type KindRun, type MissionWorld } from './world';

const TAG = 'holdLine';
const CUE_EVERY = 1.1;

/** Hold the Line: the defended point is where CHAGY stands when the contract rolls. */
export class HoldLineRun implements KindRun {
  private readonly m: HoldLine;
  private cue = 0;
  private lastWave = -1;
  private warned = false;

  private constructor(m: HoldLine) {
    this.m = m;
  }

  /** Null when there is no walkable ground to hold (the director then drops the contract quietly). */
  static start(w: MissionWorld, spec: MissionSpec): HoldLineRun | null {
    const at = walkableNear(w, w.player.x, w.player.z, 12);
    if (!at) return null;
    w.banner('HOLD THE LINE', 'Keep them off the marked ground', 3000);
    return new HoldLineRun(new HoldLine(at, spec.waves ?? 3, spec.perWave ?? 4, new Rng(spec.seed)));
  }

  progress(): number {
    return this.m.wave;
  }

  onKill(): void {
    // the machine counts what is alive, not kills
  }

  update(dt: number, w: MissionWorld): 'running' | 'won' | 'lost' {
    const mine = aliveTagged(w, TAG);
    let atPoint = 0;
    for (const e of mine) if (Math.hypot(e.x - this.m.point.x, e.z - this.m.point.z) < HOLD_DRAIN_RADIUS) atPoint++;
    for (const req of this.m.update(dt, atPoint, mine.length)) this.spawnGroup(w, req.count, req.angle, req.distance);
    if (this.m.state === 'fighting' && this.m.wave !== this.lastWave) {
      this.lastWave = this.m.wave;
      w.banner(`WAVE ${this.m.wave + 1}`, `${this.m.waves - this.m.wave} to go`, 1800);
    }
    if (this.m.integrity < 40 && !this.warned) { this.warned = true; w.toast('THE LINE IS BREAKING', 2200); }
    // the cue: a ring on the ground that goes from teal to red as the point wears down
    this.cue -= dt;
    if (this.cue <= 0) {
      this.cue = CUE_EVERY;
      const k = this.m.integrity / 100;
      w.fx.ring(this.m.point.x, this.m.point.z, k > 0.6 ? 0x19e3c9 : k > 0.3 ? 0xffb347 : 0xff3b5c, HOLD_DRAIN_RADIUS + 1.5, 1.2);
    }
    // enemies of this contract keep heading for the point
    for (const e of mine) if (e.script) e.script.target = this.m.point;
    if (this.m.state === 'won') { w.toast('LINE HELD', 2200); return 'won'; }
    if (this.m.state === 'lost') { w.toast('THE LINE BROKE', 2600); return 'lost'; }
    return 'running';
  }

  private spawnGroup(w: MissionWorld, count: number, angle: number, distance: number): void {
    const kinds = w.compose(count);
    const base = walkableNear(w, this.m.point.x + Math.cos(angle) * distance, this.m.point.z + Math.sin(angle) * distance, 14);
    if (!base) return;
    kinds.forEach((k, i) => {
      const e = w.spawn(k, base.x + (i % 3) * 1.6 - 1.6, base.z + Math.floor(i / 3) * 1.6, 'hunt');
      e.tag = TAG;
      e.script = { target: this.m.point };
    });
  }

  debug(): unknown {
    return { point: this.m.point, integrity: this.m.integrity, wave: this.m.wave, state: this.m.state };
  }

  dispose(w: MissionWorld): void {
    // whatever is left comes for CHAGY, as a normal hunter would
    for (const e of aliveTagged(w, TAG)) { e.script = null; e.tag = null; }
  }
}

export type { Enemy };
