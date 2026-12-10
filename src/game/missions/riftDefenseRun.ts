import { CHARGE_RADIUS, RIFT_DRAIN_RADIUS, RiftDefense } from '../../core/mission/riftDefense';
import type { MissionSpec } from '../../core/missions';
import { Rng } from '../../core/rng';
import { aliveTagged, walkableNear, type KindRun, type MissionWorld } from './world';

const TAG = 'riftDefense';

/** Rift Defense: the stabilizer stands where CHAGY is when the contract rolls; pulses come out of two tears at the edge. */
export class RiftDefenseRun implements KindRun {
  private cue = 0;
  private lastPulses = 0;
  private warned = false;

  private constructor(private readonly m: RiftDefense) {}

  /** Null when there is no walkable ground to set the stabilizer on (the contract is then dropped quietly). */
  static start(w: MissionWorld, spec: MissionSpec): RiftDefenseRun | null {
    const at = walkableNear(w, w.player.x, w.player.z, 12);
    if (!at) return null;
    w.banner('RIFT DEFENSE', 'Stay close to the stabilizer. Keep the pulses off it', 3200);
    w.vfx.play('rift.seal', at.x, at.z);
    return new RiftDefenseRun(new RiftDefense(at, spec.duration ?? 40, spec.perWave ?? 3, new Rng(spec.seed)));
  }

  progress(): number {
    return this.m.progress;
  }

  onKill(): void {
    // the machine counts what is at the stabilizer, not kills
  }

  update(dt: number, w: MissionWorld): 'running' | 'won' | 'lost' {
    const mine = aliveTagged(w, TAG);
    let atPoint = 0;
    for (const e of mine) if (Math.hypot(e.x - this.m.point.x, e.z - this.m.point.z) < RIFT_DRAIN_RADIUS) atPoint++;
    const dist = Math.hypot(w.player.x - this.m.point.x, w.player.z - this.m.point.z);
    for (const req of this.m.update(dt, dist, atPoint)) this.spawnGroup(w, req.count, req.angle, req.distance);
    // the cue: a ring at the stabilizer, teal to red as it wears down, and a pulse of light
    this.cue -= dt;
    if (this.cue <= 0) {
      this.cue = 1.3;
      const k = this.m.integrity / 100;
      w.fx.ring(this.m.point.x, this.m.point.z, k > 0.6 ? 0x19e3c9 : k > 0.3 ? 0xffb347 : 0xff3b5c, CHARGE_RADIUS * 0.5, 1.3);
      w.vfx.play('rift.pulse', this.m.point.x, this.m.point.z);
    }
    if (dist > CHARGE_RADIUS && this.m.state === 'holding' && !this.warned) { this.warned = true; w.toast('GET BACK TO THE STABILIZER', 2000); }
    if (dist <= CHARGE_RADIUS) this.warned = false;
    if (this.m.integrity < 40 && this.m.state === 'holding') w.toast('THE STABILIZER IS FAILING', 1400);
    for (const e of mine) if (e.script) e.script.target = this.m.point;
    if (this.m.state === 'won') { w.vfx.play('rift.seal', this.m.point.x, this.m.point.z); w.toast('RIFT SEALED', 2400); return 'won'; }
    if (this.m.state === 'lost') { w.toast('THE STABILIZER FAILED', 2600); return 'lost'; }
    return 'running';
  }

  private spawnGroup(w: MissionWorld, count: number, angle: number, distance: number): void {
    if (this.m.pulses !== this.lastPulses) this.lastPulses = this.m.pulses;
    const kinds = w.compose(count);
    const base = walkableNear(w, this.m.point.x + Math.cos(angle) * distance, this.m.point.z + Math.sin(angle) * distance, 14);
    if (!base) return;
    w.vfx.play('rift.open', base.x, base.z);
    kinds.forEach((k, i) => {
      const e = w.spawn(k, base.x + (i % 3) * 1.6 - 1.6, base.z + Math.floor(i / 3) * 1.6, 'hunt');
      e.tag = TAG;
      e.script = { target: this.m.point };
    });
  }

  debug(): unknown {
    return { point: this.m.point, charge: +this.m.charge.toFixed(1), integrity: +this.m.integrity.toFixed(1), pulses: this.m.pulses, state: this.m.state };
  }

  dispose(w: MissionWorld): void {
    for (const e of aliveTagged(w, TAG)) { e.script = null; e.tag = null; }
  }
}
