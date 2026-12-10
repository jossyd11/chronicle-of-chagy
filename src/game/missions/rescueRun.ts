import { RescueContract } from '../../core/mission/rescue';
import type { MissionSpec } from '../../core/missions';
import { aliveTagged, walkableNear, type KindRun, type MissionWorld } from './world';

const TAG = 'rescue';

/** Rescue: free a captive from the nearest Rift Cage that is still shut. The unbinding itself is the game's own (hold G). */
export class RescueRun implements KindRun {
  private cue = 0;
  private warned = false;

  private constructor(private readonly m: RescueContract, private readonly cageId: string) {}

  /** Null when every spawned cage is already open or none has appeared yet (the contract is then dropped quietly). */
  static start(w: MissionWorld, _spec: MissionSpec): RescueRun | null {
    let best: { id: string; x: number; z: number; d: number } | null = null;
    for (const c of w.cages()) {
      const d = Math.hypot(c.x - w.player.x, c.z - w.player.z);
      if (!best || d < best.d) best = { ...c, d };
    }
    if (!best) return null;
    w.banner('RESCUE', 'Reach the marked cage and hold G to free the captive', 3400);
    w.vfx.play('rescue.mark', best.x, best.z);
    return new RescueRun(new RescueContract({ x: best.x, z: best.z }, best.d, 3 + Math.min(3, w.tier)), best.id);
  }

  progress(): number {
    return this.m.progress;
  }

  onKill(): void {
    // kills do not count here
  }

  update(dt: number, w: MissionWorld): 'running' | 'won' | 'lost' {
    const freed = !w.cages().some((c) => c.id === this.cageId);
    const dist = Math.hypot(w.player.x - this.m.cage.x, w.player.z - this.m.cage.z);
    for (const req of this.m.update(dt, dist, freed)) {
      const base = walkableNear(w, this.m.cage.x + Math.cos(req.angle) * req.distance, this.m.cage.z + Math.sin(req.angle) * req.distance, 10);
      if (!base) continue;
      w.vfx.play('rescue.guards', base.x, base.z);
      w.compose(req.count).forEach((k, i) => { const e = w.spawn(k, base.x + i * 1.6, base.z, 'hunt'); e.tag = TAG; });
    }
    if (this.m.guardsWoken && !this.warned) { this.warned = true; w.toast('THE CAGE IS GUARDED', 2000); }
    // the cue: a violet ring and light shaft on the cage, so it can be found across the map
    this.cue -= dt;
    if (this.cue <= 0) { this.cue = 1.4; w.vfx.play('rescue.mark', this.m.cage.x, this.m.cage.z); }
    if (this.m.state === 'won') { w.toast('CAPTIVE FREE', 2400); return 'won'; }
    if (this.m.state === 'lost') { w.toast('THE CAGE HELD', 2600); return 'lost'; }
    return 'running';
  }

  debug(): unknown {
    return { cage: this.m.cage, cageId: this.cageId, timeLeft: +this.m.timeLeft.toFixed(1), guardsWoken: this.m.guardsWoken, state: this.m.state };
  }

  dispose(w: MissionWorld): void {
    for (const e of aliveTagged(w, TAG)) e.tag = null;
  }
}
