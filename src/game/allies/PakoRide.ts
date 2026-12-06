import type * as THREE from 'three';
import { AllyRider, avoidSteer, rideSteer, type RideLeader, type RideStep, type RideVehicle } from '../../core/allies/allyRiding';
import { clamp, wrapAngle } from '../../core/math';
import { crash, stepVehicle, VEHICLE_RADIUS, type VehicleState } from '../../core/vehicle';
import type { AllyMotion } from '../../core/companion/allyMotion';
import type { PakoActor } from '../../render/ally/PakoActor';

/** The parts of a game vehicle the ride needs (structurally the same as Game's VehicleEnt). */
export interface RideableVehicle {
  st: VehicleState;
  mesh: { group: THREE.Object3D; place(x: number, z: number, heading: number, speed: number, slip: number, time: number, occupied: boolean): void; seatTop?(): number };
  kind: 'buggy' | 'hoverbike' | 'crab';
  occupied: boolean;
}

/** What the game lends the ride: world queries and effects, so this module stays out of Game.ts. */
export interface RideHost {
  vehicles(): readonly RideableVehicle[];
  /** CHAGY's vehicle, or null on foot. */
  driving(): RideableVehicle | null;
  leaderOnFoot(): { x: number; z: number; vx: number; vz: number; heading: number };
  roll(): number;
  /** Push a circle out of the static colliders. */
  resolve(o: { x: number; z: number }, r: number): void;
  /** Keep a step on drivable slope. */
  fence(st: { x: number; z: number }, x0: number, z0: number): void;
  /** Pitch and roll a vehicle body to the terrain. */
  tilt(o: THREE.Object3D, heading: number, dt: number): void;
  /** Grip 0..1 at a point (ice). */
  traction(x: number, z: number): number;
  worldHalf: number;
  clock(): number;
  /** Dust (and, when `mark`, tyre marks) where the vehicle slides; boost trail when boosting. */
  skid(st: VehicleState, sliding: boolean, mark: boolean): void;
  /** A short burst where he climbs on or off. */
  puff(x: number, z: number): void;
}

/** What the squad loop should do with PAKO this frame. */
export type RideControl =
  | { mode: 'foot' }
  | { mode: 'approach'; goal: { x: number; z: number } }
  | { mode: 'riding'; vehicle: RideableVehicle };

const FOOT: RideControl = { mode: 'foot' };

/** Seat heights if a mesh does not report its own (m above the vehicle origin). */
const SEAT_FALLBACK = { buggy: 0.9, hoverbike: 0.92, crab: 1.2 } as const;
/** How far beside the vehicle he lands when climbing off (m). */
const DISMOUNT_SIDE = 2.3;
/** Two vehicles never get closer than this, centre to centre (m). */
const VEHICLE_CLEAR = 3.1;

/**
 * PAKO taking a free buggy or hoverbike when CHAGY drives, and driving it beside him with the
 * same physics CHAGY uses. Decisions come from `AllyRider` (pure); this class turns them into
 * world changes: claiming the vehicle, stepping it, seating PAKO, and letting go cleanly.
 */
export class PakoRide {
  readonly rider = new AllyRider();
  private veh: RideableVehicle | null = null;
  private skidT = 0;
  /** Which way he swerves round things (+1 left), kept for a moment so he does not dither. */
  private avoidSide: 1 | -1 = 1;
  private avoidT = 0;
  private readonly probe = { x: 0, z: 0 };
  last: RideStep | null = null;

  constructor(private readonly host: RideHost) {}

  get vehicle(): RideableVehicle | null {
    return this.veh;
  }

  private world(): { leader: RideLeader; list: RideVehicle[] } {
    const all = this.host.vehicles();
    const drv = this.host.driving();
    const list = all.map((v, id) => ({ id, x: v.st.x, z: v.st.z, kind: v.kind, free: !v.occupied || v === this.veh }));
    const leader: RideLeader = drv
      ? { x: drv.st.x, z: drv.st.z, vx: drv.st.vx, vz: drv.st.vz, heading: drv.st.heading, vehicleId: all.indexOf(drv) }
      : { ...this.host.leaderOnFoot(), vehicleId: null };
    return { leader, list };
  }

  /** One frame. `active` is false while PAKO reboots or is not following. */
  update(dt: number, active: boolean, motion: AllyMotion, actor: PakoActor): RideControl {
    // on foot with CHAGY on foot too: nothing can start, so skip building the world view
    if (!this.veh && this.rider.phase === 'foot' && !this.host.driving()) {
      this.rider.cool(dt);
      return FOOT;
    }
    const { leader, list } = this.world();
    const st = this.veh?.st;
    const step = this.rider.step({ dt, active, self: st ? { x: st.x, z: st.z } : { x: motion.x, z: motion.z }, speed: st ? st.speed : motion.speed, leader, vehicles: list, roll: () => this.host.roll() });
    this.last = step;
    if (step.event === 'mount' && step.vehicleId !== null) this.mount(this.host.vehicles()[step.vehicleId], actor);
    else if (step.event === 'dismount') this.dismount(motion, actor);

    if (this.veh && this.rider.phase === 'riding') {
      this.drive(dt, this.veh, leader, motion, actor);
      return { mode: 'riding', vehicle: this.veh };
    }
    if (this.rider.phase === 'approach' && this.rider.vehicleId !== null) {
      const v = this.host.vehicles()[this.rider.vehicleId];
      if (v) return { mode: 'approach', goal: { x: v.st.x, z: v.st.z } };
    }
    return FOOT;
  }

  private mount(v: RideableVehicle | undefined, actor: PakoActor): void {
    if (!v || v.kind === 'crab') return;
    this.veh = v;
    v.occupied = true;
    actor.setRiding(v.kind);
    this.host.puff(v.st.x, v.st.z);
  }

  private dismount(motion: AllyMotion, actor: PakoActor): void {
    const v = this.veh;
    actor.setRiding(null);
    this.veh = null;
    if (!v) return;
    v.occupied = false;
    // climb off on his right, or his left if that side is a wall, a drop, the map edge or CHAGY's
    // vehicle; failing both, straight down where he sits
    const rx = Math.cos(v.st.heading);
    const rz = -Math.sin(v.st.heading);
    let spot = { x: v.st.x, z: v.st.z };
    for (const s of [-1, 1]) {
      const c = { x: v.st.x + rx * s * DISMOUNT_SIDE, z: v.st.z + rz * s * DISMOUNT_SIDE };
      if (!this.blocked(v.st.x, v.st.z, c.x, c.z, 0.6)) { spot = c; break; }
    }
    this.host.resolve(spot, 0.6);
    motion.x = spot.x;
    motion.z = spot.z;
    motion.vx = motion.vz = 0;
    motion.heading = v.st.heading;
    this.host.puff(spot.x, spot.z);
  }

  /** Lets go at once (a new run, or PAKO recaptured): the vehicle is free again. */
  release(actor?: PakoActor | null): void {
    if (this.veh) this.veh.occupied = false;
    this.veh = null;
    actor?.setRiding(null);
    this.rider.reset();
  }

  /** Debug: put PAKO straight onto vehicle `i` (if it is a free buggy or hoverbike). */
  forceMount(i: number, motion: AllyMotion, actor: PakoActor): boolean {
    const v = this.host.vehicles()[i];
    if (!v || v.occupied || v.kind === 'crab') return false;
    if (this.veh) this.release(actor);
    this.rider.claim(i, -1);
    this.mount(v, actor);
    motion.x = v.st.x;
    motion.z = v.st.z;
    return true;
  }

  /** Is (x, z) somewhere his vehicle cannot be: inside a collider, up a cliff, off the map, or on CHAGY? */
  private blocked(x0: number, z0: number, x: number, z: number, r = VEHICLE_RADIUS): boolean {
    const h = this.host;
    const lim = h.worldHalf - 3;
    if (Math.abs(x) > lim || Math.abs(z) > lim) return true;
    const q = this.probe;
    q.x = x;
    q.z = z;
    h.resolve(q, r);
    if (Math.hypot(q.x - x, q.z - z) > 0.05) return true;
    h.fence(q, x0, z0);
    if (Math.hypot(q.x - x, q.z - z) > 0.05) return true;
    const drv = h.driving();
    return !!drv && Math.hypot(drv.st.x - x, drv.st.z - z) < VEHICLE_CLEAR;
  }

  private drive(dt: number, v: RideableVehicle, leader: RideLeader, motion: AllyMotion, actor: PakoActor): void {
    const st = v.st;
    const h = this.host;
    let input = rideSteer(st, leader, this.rider.side);
    // swerve round trees, rocks, walls and steep ground instead of pushing into them
    this.avoidT -= dt;
    if (this.avoidT <= 0) {
      const turn = wrapAngle(Math.atan2(input.dx, input.dz) - st.heading);
      this.avoidSide = turn < 0 ? -1 : 1;
    }
    const steered = avoidSteer(st, input, (x, z) => this.blocked(st.x, st.z, x, z), this.avoidSide);
    if (steered !== input) this.avoidT = 0.8;
    input = steered;
    input.traction = h.traction(st.x, st.z);
    const x0 = st.x;
    const z0 = st.z;
    stepVehicle(st, input, dt);
    const pre = { x: st.x, z: st.z };
    h.resolve(st, VEHICLE_RADIUS);
    const lim = h.worldHalf - 2;
    st.x = clamp(st.x, -lim, lim);
    st.z = clamp(st.z, -lim, lim);
    h.fence(st, x0, z0);
    const px = st.x - pre.x;
    const pz = st.z - pre.z;
    const pl = Math.hypot(px, pz);
    if (pl > 1e-3) crash(st, px / pl, pz / pl);
    // never sit on CHAGY's vehicle: ease out of the overlap (at most 0.25 m a frame, so a ram is a
    // shove, not a teleport) and drop only the speed into him, keeping the slide along him
    const drv = h.driving();
    if (drv) {
      const dx = st.x - drv.st.x;
      const dz = st.z - drv.st.z;
      const d = Math.hypot(dx, dz);
      if (d < VEHICLE_CLEAR && d > 1e-4) {
        const nx = dx / d;
        const nz = dz / d;
        const push = Math.min(VEHICLE_CLEAR - d, 0.25);
        const q = { x: st.x + nx * push, z: st.z + nz * push };
        h.resolve(q, VEHICLE_RADIUS);
        st.x = q.x;
        st.z = q.z;
        const into = (st.vx - drv.st.vx) * nx + (st.vz - drv.st.vz) * nz;
        if (into < 0) {
          st.vx -= nx * into;
          st.vz -= nz * into;
          st.speed = st.vx * Math.sin(st.heading) + st.vz * Math.cos(st.heading);
        }
      }
    }
    // marks and dust, the same rules as CHAGY's ride
    const sp = Math.hypot(st.vx, st.vz);
    const sliding = (Math.abs(st.slip) > 2.4 || (input.handbrake && sp > 5)) && sp > 4;
    this.skidT -= dt;
    const mark = sliding && this.skidT <= 0;
    if (mark) this.skidT = 0.045;
    if (sliding || (st.boost > 0 && sp > 4)) h.skid(st, sliding, mark);

    v.mesh.place(st.x, st.z, st.heading, st.speed, st.slip, h.clock(), true);
    h.tilt(v.mesh.group, st.heading, dt);
    const seat = v.mesh.seatTop?.() ?? SEAT_FALLBACK[v.kind];
    actor.placeSeat(st.x, st.z, st.heading, seat, v.mesh.group.rotation.x, v.mesh.group.rotation.z, { speed: st.speed, slip: st.slip, boost: st.boost > 0 });
    // the squad layer reads PAKO's position and pace from his motion body
    motion.x = st.x;
    motion.z = st.z;
    motion.vx = st.vx;
    motion.vz = st.vz;
    motion.heading = st.heading;
    motion.turn = 0;
  }
}
