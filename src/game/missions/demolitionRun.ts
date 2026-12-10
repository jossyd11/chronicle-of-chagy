import { Demolition } from '../../core/mission/demolition';
import type { MissionSpec } from '../../core/missions';
import { Rng } from '../../core/rng';
import type { Enemy } from '../enemies';
import { aliveTagged, walkableNear, type KindRun, type MissionWorld } from './world';

const TAG = 'demolition';

/** Demolition: marked siege rigs (heavy walkers) dug in round the area; they hold until CHAGY comes near. */
export class DemolitionRun implements KindRun {
  private cue = 0;
  private next = 0;
  private readonly counted = new Set<Enemy>();
  private warned = false;

  private constructor(private readonly m: Demolition, private readonly rigs: Enemy[]) {}

  /** Null when a rig cannot be set on walkable ground (the contract is then dropped quietly). */
  static start(w: MissionWorld, spec: MissionSpec): DemolitionRun | null {
    const m = new Demolition({ x: w.player.x, z: w.player.z }, spec.items ?? 3, new Rng(spec.seed));
    // every rig needs walkable ground before any is spawned, so a refused contract leaves nothing behind
    const spots = m.rigs.map((p) => walkableNear(w, p.x, p.z, 10));
    if (spots.some((a) => !a)) return null;
    const rigs: Enemy[] = spots.map((at) => {
      const e = w.spawn('brute', at!.x, at!.z, 'patrol', 1.8);
      e.tag = TAG;
      return e;
    });
    w.banner('DEMOLITION', 'Bring down every marked rig before the clock runs out', 3200);
    return new DemolitionRun(m, rigs);
  }

  progress(): number {
    return this.m.progress;
  }

  onKill(): void {
    // counted in `update`, where the blast cue can be drawn
  }

  private count(e: Enemy, w: MissionWorld): void {
    if (this.counted.has(e)) return;
    this.counted.add(e);
    this.m.onRigDown();
    w.vfx.play('demo.blast', e.x, e.z);
  }

  update(dt: number, w: MissionWorld): 'running' | 'won' | 'lost' {
    for (const e of this.rigs) if (e.dead && !this.counted.has(e)) { this.count(e, w); }
    this.m.update(dt);
    this.cue -= dt;
    if (this.cue <= 0) {
      this.cue = 0.6;
      for (let k = 0; k < this.rigs.length; k++) {
        const i = (this.next + k) % this.rigs.length;
        if (this.rigs[i].dead) continue;
        this.next = i + 1;
        w.vfx.play('demo.rig', this.rigs[i].x, this.rigs[i].z);
        break;
      }
    }
    if (this.m.timeLeft < 30 && !this.warned) { this.warned = true; w.toast('30 SECONDS', 1600); }
    if (this.m.state === 'won') { w.toast('ALL RIGS DOWN', 2400); return 'won'; }
    if (this.m.state === 'lost') { w.toast('OUT OF TIME', 2600); return 'lost'; }
    return 'running';
  }

  debug(): unknown {
    return { rigs: this.rigs.map((e) => ({ x: +e.x.toFixed(1), z: +e.z.toFixed(1), dead: e.dead })), down: this.m.down, timeLeft: +this.m.timeLeft.toFixed(1), state: this.m.state };
  }

  dispose(w: MissionWorld): void {
    for (const e of aliveTagged(w, TAG)) e.tag = null;
  }
}
