import { Salvage } from '../../core/mission/salvage';
import type { MissionSpec } from '../../core/missions';
import { Rng } from '../../core/rng';
import { aliveTagged, walkableNear, type KindRun, type MissionWorld } from './world';

const TAG = 'salvage';

/** Salvage Run: crates marked by amber beams; the clock gains a few seconds for each one. */
export class SalvageRun implements KindRun {
  private cue = 0;
  private next = 0;
  private warned = false;

  private constructor(private readonly m: Salvage, private readonly around: { x: number; z: number }) {}

  /** Null when a crate cannot be set on walkable ground (the contract is then dropped quietly). */
  static start(w: MissionWorld, spec: MissionSpec): SalvageRun | null {
    const around = { x: w.player.x, z: w.player.z };
    const m = new Salvage(around, spec.items ?? 4, new Rng(spec.seed));
    for (const c of m.crates) {
      const at = walkableNear(w, c.x, c.z, 10);
      if (!at) return null;
      c.x = at.x;
      c.z = at.z;
    }
    w.banner('SALVAGE RUN', 'Gather every crate. Each one buys time', 3000);
    return new SalvageRun(m, around);
  }

  progress(): number {
    return this.m.progress;
  }

  onKill(): void {
    // kills do not count here
  }

  update(dt: number, w: MissionWorld): 'running' | 'won' | 'lost' {
    for (const req of this.m.update(dt, w.player)) {
      const base = walkableNear(w, w.player.x + Math.cos(req.angle) * req.distance, w.player.z + Math.sin(req.angle) * req.distance, 12);
      if (!base) continue;
      w.compose(req.count).forEach((k, i) => { const e = w.spawn(k, base.x + i * 1.6, base.z, 'hunt'); e.tag = TAG; });
      w.toast('AMBUSH', 1600);
    }
    for (const c of this.m.lastPicked) { w.vfx.play('salvage.pickup', c.x, c.z); w.toast(`CRATE ${this.m.collected}/${this.m.crates.length} · +10s`, 1400); }
    // the cue: one crate's beam every half second, round and round, so a light shaft marks each
    this.cue -= dt;
    if (this.cue <= 0) {
      this.cue = 0.5;
      for (let k = 0; k < this.m.crates.length; k++) {
        const i = (this.next + k) % this.m.crates.length;
        if (this.m.isTaken(i)) continue;
        this.next = i + 1;
        w.vfx.play('salvage.crate', this.m.crates[i].x, this.m.crates[i].z);
        break;
      }
    }
    if (this.m.timeLeft < 15 && !this.warned) { this.warned = true; w.toast('15 SECONDS', 1600); }
    if (this.m.state === 'won') { w.toast('ALL CRATES SECURED', 2400); return 'won'; }
    if (this.m.state === 'lost') { w.toast('OUT OF TIME', 2600); return 'lost'; }
    return 'running';
  }

  debug(): unknown {
    return { crates: this.m.crates.map((c, i) => ({ x: +c.x.toFixed(1), z: +c.z.toFixed(1), taken: this.m.isTaken(i) })), collected: this.m.collected, timeLeft: +this.m.timeLeft.toFixed(1), state: this.m.state, around: this.around };
  }

  dispose(w: MissionWorld): void {
    for (const e of aliveTagged(w, TAG)) e.tag = null;
  }
}
