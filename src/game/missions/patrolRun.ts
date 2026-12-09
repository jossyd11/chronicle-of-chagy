import { BEACON_REACH, GUARD_SIGHT, PatrolBreaker } from '../../core/mission/patrolBreaker';
import type { MissionSpec } from '../../core/missions';
import { Rng } from '../../core/rng';
import type { EnemyKind } from '../../core/waves';
import type { Enemy } from '../enemies';
import { walkableNear, type KindRun, type MissionWorld } from './world';

const TAG = 'guard';
const AMBER = 0xffb347;
const CYAN = 0x19e3c9;

/** Patrol Breaker: beacons to switch off, guards who walk loops and see in cones. */
export class PatrolRun implements KindRun {
  private readonly guards: Enemy[] = [];
  private coneT = 0;
  private cueT = 0;

  private constructor(private readonly m: PatrolBreaker) {}

  static start(w: MissionWorld, spec: MissionSpec): PatrolRun | null {
    const rng = new Rng(spec.seed);
    const count = spec.beacons ?? 3;
    const beacons: { x: number; z: number }[] = [];
    const routes: { x: number; z: number }[][] = [];
    const a0 = rng.next() * Math.PI * 2;
    for (let i = 0; i < count; i++) {
      // spread round CHAGY, 28 to 46 m out, each on walkable ground
      const a = a0 + (i / count) * Math.PI * 2 + (rng.next() - 0.5) * 0.5;
      const r = 28 + rng.next() * 18;
      const b = walkableNear(w, w.player.x + Math.cos(a) * r, w.player.z + Math.sin(a) * r, 10);
      if (!b) continue;
      beacons.push(b);
      const loop: { x: number; z: number }[] = [];
      for (let k = 0; k < 4; k++) {
        const pa = a + (k / 4) * Math.PI * 2;
        const pt = walkableNear(w, b.x + Math.cos(pa) * 8, b.z + Math.sin(pa) * 8, 5);
        if (pt) loop.push(pt);
      }
      routes.push(loop.length >= 2 ? loop : [b, { x: b.x + 4, z: b.z }]);
    }
    if (beacons.length < 2) return null;
    const run = new PatrolRun(new PatrolBreaker(beacons, routes));
    routes.forEach((route, i) => {
      const kind: EnemyKind = w.tier >= 2 && i % 2 === 1 ? 'trooper' : 'scrapper';
      const e = w.spawn(kind, route[0].x, route[0].z, 'patrol');
      e.tag = TAG;
      e.script = { deaf: true, goal: { x: route[0].x, z: route[0].z, speed: 0.55 } };
      run.guards.push(e);
    });
    w.banner('BREAK THE PATROL', 'Switch off the beacons. Stay out of their sight.', 3400);
    return run;
  }

  progress(): number {
    return this.m.progress;
  }

  onKill(): void {}

  update(dt: number, w: MissionWorld): 'running' | 'won' | 'lost' {
    const views = this.guards.map((g) => (g.dead || g.tag !== TAG ? null : { x: g.x, z: g.z, facing: g.facing }));
    const raised = this.m.update(dt, w.player, views, (ax, az, bx, bz) => w.sight(ax, az, bx, bz));
    this.guards.forEach((g, i) => {
      if (g.dead || g.tag !== TAG) return;
      const goal = this.m.goal(i);
      g.script = { deaf: true, goal: { x: goal.x, z: goal.z, speed: 0.55 } };
    });
    for (const i of raised) this.alarm(w, i);
    this.cues(dt, w);
    if (this.m.state === 'won') { w.toast('PATROL BROKEN', 2400); this.release(); return 'won'; }
    if (this.m.state === 'lost') { w.toast('YOU WERE SEEN', 2600); this.release(); return 'lost'; }
    return 'running';
  }

  /** A guard raised the alarm: it turns hunter, and reinforcements come for CHAGY. */
  private alarm(w: MissionWorld, i: number): void {
    const g = this.guards[i];
    if (g && !g.dead) { g.script = null; g.tag = null; g.mode = 'hunt'; }
    w.toast(`SPOTTED · ${this.m.alarms}/3`, 1800);
    const a = w.rng.next() * Math.PI * 2;
    const at = walkableNear(w, w.player.x + Math.cos(a) * 26, w.player.z + Math.sin(a) * 26, 10);
    if (at) w.compose(2).forEach((k, n) => { const e = w.spawn(k, at.x + n * 1.5, at.z, 'hunt'); e.tag = null; });
  }

  private cues(dt: number, w: MissionWorld): void {
    this.cueT -= dt;
    if (this.cueT <= 0) {
      this.cueT = 0.9;
      // a light shaft over each beacon: amber while it is armed, cyan once it is off; a ring shows the reach
      for (const b of this.m.beacons) {
        w.fx.beam(b.x, b.z, b.x, b.z, b.off ? CYAN : AMBER, 0.5, 1.0, 0, 0, 22);
        if (!b.off) w.fx.ring(b.x, b.z, b.progress > 0 ? CYAN : AMBER, BEACON_REACH, 1.0);
      }
    }
    // the guards' cones, drawn as two edge lines on the ground so they can be read and avoided
    this.coneT -= dt;
    if (this.coneT <= 0) {
      this.coneT = 0.18;
      this.guards.forEach((g) => {
        if (g.dead || g.tag !== TAG) return;
        for (const s of [-1, 1]) {
          const a = g.facing + s * GUARD_SIGHT.halfAngle;
          w.fx.beam(g.x, g.z, g.x + Math.sin(a) * GUARD_SIGHT.range, g.z + Math.cos(a) * GUARD_SIGHT.range, AMBER, 0.07, 0.22, 0.12);
        }
      });
    }
  }

  private release(): void {
    for (const g of this.guards) if (!g.dead && g.tag === TAG) { g.script = null; g.tag = null; }
  }

  debug(): unknown {
    return { beacons: this.m.beacons.map((b) => ({ x: b.x, z: b.z, off: b.off, progress: b.progress })), alarms: this.m.alarms, alert: this.m.alert, guards: this.guards.map((g) => ({ x: g.x, z: g.z, facing: g.facing, dead: g.dead, tag: g.tag })) };
  }

  dispose(): void {
    this.release();
  }
}
