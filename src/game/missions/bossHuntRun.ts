import { BossHunt, WindupEdge } from '../../core/mission/bossHunt';
import type { MissionSpec } from '../../core/missions';
import { Rng } from '../../core/rng';
import type { Enemy } from '../enemies';
import { walkableNear, type KindRun, type MissionWorld } from './world';

const TAG = 'bossHunt';

/**
 * Boss Hunt: one marked colossus. The enemy already draws its own ground telegraph for the big slam;
 * this adds a light flash at the start of the wind-up and a ring that follows the boss across the field.
 * Both are cosmetic: the wind-up time and the hit are the enemy's own.
 */
export class BossHuntRun implements KindRun {
  private cue = 0;
  private warned = false;
  private readonly edge = new WindupEdge();

  private constructor(private readonly m: BossHunt, private readonly boss: Enemy) {}

  static start(w: MissionWorld, spec: MissionSpec): BossHuntRun | null {
    const rng = new Rng(spec.seed);
    for (let k = 0; k < 8; k++) {
      const a = rng.next() * Math.PI * 2;
      const at = walkableNear(w, w.player.x + Math.cos(a) * 34, w.player.z + Math.sin(a) * 34, 8);
      if (!at) continue;
      const e = w.spawn('colossus', at.x, at.z, 'hunt', 2);
      e.tag = TAG;
      w.banner('BOSS HUNT', 'A colossus is coming. Watch the ground for its slam', 3400);
      w.vfx.play('boss.mark', at.x, at.z);
      return new BossHuntRun(new BossHunt(), e);
    }
    return null;
  }

  progress(): number {
    return this.m.progress;
  }

  onKill(e: Enemy): void {
    if (e === this.boss) this.m.onBossDown();
  }

  update(dt: number, w: MissionWorld): 'running' | 'won' | 'lost' {
    const e = this.boss;
    if (e.dead) this.m.onBossDown();
    else {
      this.m.update(dt);
      if (this.edge.step(e.windup, e.windupMax)) w.vfx.play('boss.slam', e.x, e.z);
      this.cue -= dt;
      if (this.cue <= 0) { this.cue = 1.2; w.vfx.play('boss.mark', e.x, e.z); }
      if (this.m.timeLeft < 30 && !this.warned) { this.warned = true; w.toast('30 SECONDS', 1800); }
    }
    if (this.m.state === 'won') { w.toast('COLOSSUS DOWN', 2400); return 'won'; }
    if (this.m.state === 'lost') { w.toast('IT GOT AWAY', 2600); e.tag = null; return 'lost'; }
    return 'running';
  }

  debug(): unknown {
    return { x: this.boss.x, z: this.boss.z, dead: this.boss.dead, windup: this.boss.windup, timeLeft: +this.m.timeLeft.toFixed(1), state: this.m.state };
  }

  dispose(): void {
    this.boss.tag = null;
  }
}
