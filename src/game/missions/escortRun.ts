import * as THREE from 'three';
import { Escort, ESCORT_THREAT_RADIUS } from '../../core/mission/escort';
import type { MissionSpec } from '../../core/missions';
import { Rng } from '../../core/rng';
import { ConvoyActor } from './convoyActor';
import { aliveTagged, walkableNear, type KindRun, type MissionWorld } from './world';

const TAG = 'escort';
const tmp = new THREE.Vector3();

/** Escort Convoy: the route is the navigator's own path to a point about the contract's length away. */
export class EscortRun implements KindRun {
  private readonly actor = new ConvoyActor();
  private cue = 0;
  private lastHold = '';
  private holdToast = 0;

  private constructor(private readonly m: Escort, private readonly dest: { x: number; z: number }, w: MissionWorld) {
    w.scene.add(this.actor.group);
  }

  /** Null when no route of about the right length can be found from here. */
  static start(w: MissionWorld, spec: MissionSpec): EscortRun | null {
    const nav = w.nav;
    if (!nav) return null;
    const want = spec.routeLength ?? 110;
    const rng = new Rng(spec.seed);
    const start = walkableNear(w, w.player.x + 4, w.player.z, 10);
    if (!start) return null;
    const a0 = rng.next() * Math.PI * 2;
    for (let k = 0; k < 10; k++) {
      const a = a0 + k * 0.63;
      const goal = nav.nearestWalkable(start.x + Math.cos(a) * want * 0.8, start.z + Math.sin(a) * want * 0.8, 14);
      if (!goal) continue;
      const path = nav.findPath(start.x, start.z, goal.x, goal.z, { maxNodes: 12000 });
      if (!path || path.partial || path.length < want * 0.6 || path.length > want * 1.7) continue;
      const route = [{ x: start.x, z: start.z }, ...path.points];
      w.banner('ESCORT THE CONVOY', 'Stay close. Clear the way.', 3200);
      return new EscortRun(new Escort(route, new Rng(spec.seed ^ 0x5bd1e995), 4 + Math.min(2, Math.floor(w.tier / 2))), goal, w);
    }
    return null;
  }

  progress(): number {
    return this.m.progress;
  }

  onKill(): void {}

  update(dt: number, w: MissionWorld): 'running' | 'won' | 'lost' {
    const pose = this.m.pose();
    const mine = aliveTagged(w, TAG);
    let threat = 0;
    for (const e of mine) if (Math.hypot(e.x - pose.x, e.z - pose.z) < ESCORT_THREAT_RADIUS) threat++;
    const playerDist = Math.hypot(w.player.x - pose.x, w.player.z - pose.z);
    for (const req of this.m.update(dt, playerDist, threat, mine.length)) {
      const base = walkableNear(w, req.around.x + Math.cos(req.angle) * req.distance, req.around.z + Math.sin(req.angle) * req.distance, 12);
      if (!base) continue;
      w.compose(req.count).forEach((k, i) => {
        const e = w.spawn(k, base.x + i * 1.6, base.z, 'hunt');
        e.tag = TAG;
        e.script = { target: { x: pose.x, z: pose.z } };
      });
    }
    // flankers keep heading for wherever the convoy is now
    const p = this.m.pose();
    for (const e of mine) if (e.script) e.script.target = { x: p.x, z: p.z };
    this.actor.setPose(p.x, w.groundY(p.x, p.z), p.z, p.heading, w.time);
    // the cue: the lamp is a pooled light, and a ring marks where the convoy is going
    this.actor.lampPosition(tmp);
    w.light({ id: 'convoy', priority: 2, intensity: 7, x: tmp.x, y: tmp.y, z: tmp.z, r: 1, g: 0.82, b: 0.48, distance: 16, decay: 1.7 });
    this.cue -= dt;
    if (this.cue <= 0) { this.cue = 1.4; w.fx.ring(this.dest.x, this.dest.z, 0xffd27a, 3.2, 1.4); }
    this.holdToast -= dt;
    if (this.m.hold !== this.lastHold && this.m.hold !== '' && this.holdToast <= 0) {
      this.holdToast = 6;
      w.toast(this.m.hold === 'wait' ? 'THE CONVOY IS WAITING FOR YOU' : 'CLEAR THE CONVOY', 1800);
    }
    this.lastHold = this.m.hold;
    if (this.m.state === 'won') { w.toast('CONVOY DELIVERED', 2400); return 'won'; }
    if (this.m.state === 'lost') { w.toast('THE CONVOY WAS LOST', 2600); return 'lost'; }
    return 'running';
  }

  debug(): unknown {
    return { pose: this.m.pose(), hp: this.m.hp, s: this.m.s, length: this.m.length, hold: this.m.hold, state: this.m.state };
  }

  dispose(w: MissionWorld): void {
    w.scene.remove(this.actor.group);
    this.actor.dispose();
    for (const e of aliveTagged(w, TAG)) { e.script = null; e.tag = null; }
  }
}
