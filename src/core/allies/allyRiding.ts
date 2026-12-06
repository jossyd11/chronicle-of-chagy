/**
 * An ally taking a free vehicle and riding alongside CHAGY (pure, no Three.js).
 *
 * `AllyRider` is the decision layer: when to look for a vehicle, which one, when to mount, and
 * when the ride must end. `rideSteer` is the driving: it turns the ally's own vehicle toward a
 * slot beside CHAGY's and produces the same `VehicleInput` the player's controls do, so the AI
 * drives through the exact `stepVehicle` physics CHAGY uses.
 *
 * Rules (tested in tests/allyRiding.test.ts):
 *  - a ride only starts while the ally is freed and active and CHAGY is driving;
 *  - only a free buggy or hoverbike, never CHAGY's vehicle, never one already taken;
 *  - every ride ends cleanly: CHAGY leaves his vehicle, the ally is downed, stuck, or too far away;
 *  - the same inputs give the same choices (no hidden randomness; `roll` is supplied by the caller).
 */
import { clamp, wrapAngle } from '../math';
import { MAX_SPEED, type VehicleInput } from '../vehicle';

export type RideKind = 'buggy' | 'hoverbike';
export type RidePhase = 'foot' | 'approach' | 'riding';

export const RIDE_CONFIG = {
  /** Only vehicles this close to the ally are considered (m). */
  seekRange: 40,
  /** ...and this close to CHAGY, so the ally never runs off the other way. */
  seekFromLeader: 45,
  /** Close enough to climb on (m). */
  mountReach: 2.6,
  /** Give up walking to a vehicle after this long (s). */
  approachTimeout: 9,
  /** After a ride ends or an approach fails, wait this long before looking again (s). */
  retryCooldown: 6,
  /** Chance to take a vehicle when one is available (rolled once per look). */
  takeChance: 1,
  /** How often to look for a vehicle while CHAGY drives (s). */
  lookEvery: 1.5,
  /** Riding slot: beside and a little behind CHAGY (m). */
  followSide: 4.6,
  followBack: 3.2,
  /** Steer at the slot led by CHAGY's velocity times this (s), so the ally drives where he is going. */
  lookAhead: 0.45,
  /** Speed gained per metre behind the slot (1/s). */
  catchUpGain: 1.5,
  /** Boost when this far off the slot and pointing at it (m). */
  boostDist: 18,
  /** Drift (handbrake) into turns sharper than this at speed (rad). */
  driftAngle: 1.15,
  driftMinSpeed: 9,
  /** Ride ends if the ally's vehicle stays this far from CHAGY for `farTime` (m, s). */
  farDist: 60,
  farTime: 2,
  /** Stuck: slower than this while far off the slot, for `stuckTime` (m/s, m, s). */
  stuckSpeed: 1.5,
  stuckDist: 8,
  stuckTime: 3,
  /** Climb off once slower than this after CHAGY has left his vehicle (m/s). */
  dismountSpeed: 3.5,
} as const;

export type RideConfig = { [K in keyof typeof RIDE_CONFIG]: number };

export interface RideVehicle {
  id: number;
  x: number;
  z: number;
  kind: 'buggy' | 'hoverbike' | 'crab';
  /** Nobody is in it (and no one has claimed it). */
  free: boolean;
}

export interface RideLeader {
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  /** CHAGY is in a vehicle (the id, or null on foot). */
  vehicleId: number | null;
}

export interface RideWorld {
  dt: number;
  /** The ally is freed, in the squad and not rebooting. */
  active: boolean;
  /** The ally's body on foot, or its vehicle while riding. */
  self: { x: number; z: number };
  /** The ally's vehicle speed while riding (m/s). */
  speed: number;
  leader: RideLeader;
  vehicles: readonly RideVehicle[];
  /** 0..1, used for the take-chance roll. */
  roll: () => number;
}

export type RideEvent = 'none' | 'seek' | 'mount' | 'dismount' | 'giveUp';
export type RideEndReason = 'leaderOnFoot' | 'downed' | 'stuck' | 'tooFar' | 'lost';

export interface RideStep {
  phase: RidePhase;
  vehicleId: number | null;
  event: RideEvent;
  reason?: RideEndReason;
}

export class AllyRider {
  phase: RidePhase = 'foot';
  vehicleId: number | null = null;
  private timer = 0;
  private cooldown = 0;
  private lookT = 0;
  private farT = 0;
  private stuckT = 0;
  /** Which side of CHAGY to ride on: 1 his left, -1 his right (the right vector here, (cos h, -sin h), is the model +X, which is his left). Sticky, so the ally does not cross over. */
  side: -1 | 1 = -1;

  constructor(private readonly cfg: RideConfig = { ...RIDE_CONFIG }) {}

  /** Back to on foot with no claim (a new run, or the ally was recaptured). */
  reset(): void {
    this.phase = 'foot';
    this.vehicleId = null;
    this.timer = this.cooldown = this.lookT = this.farT = this.stuckT = 0;
  }

  /** Counts down the retry cooldown on frames where `step` is skipped (both on foot). */
  cool(dt: number): void {
    if (Number.isFinite(dt) && dt > 0) this.cooldown = Math.max(0, this.cooldown - dt);
  }

  /** Seats the ally on vehicle `id` straight away (debug and scripted moments). */
  claim(id: number, side: -1 | 1 = -1): void {
    this.phase = 'riding';
    this.vehicleId = id;
    this.side = side;
    this.farT = this.stuckT = 0;
  }

  step(w: RideWorld): RideStep {
    const c = this.cfg;
    const dt = Number.isFinite(w.dt) && w.dt > 0 ? w.dt : 0;
    this.cooldown = Math.max(0, this.cooldown - dt);
    const leaderDriving = w.leader.vehicleId !== null;

    if (this.phase === 'foot') {
      if (!w.active || !leaderDriving || this.cooldown > 0) return this.out('none');
      this.lookT -= dt;
      if (this.lookT > 0) return this.out('none');
      this.lookT = c.lookEvery;
      const v = pickVehicle(w, c);
      if (!v) return this.out('none');
      if (!(w.roll() < c.takeChance)) { this.cooldown = c.retryCooldown; return this.out('none'); }
      this.phase = 'approach';
      this.vehicleId = v.id;
      this.timer = 0;
      return this.out('seek');
    }

    const v = w.vehicles.find((x) => x.id === this.vehicleId);
    if (this.phase === 'approach') {
      this.timer += dt;
      // the claim lapses if someone else got in, CHAGY got out, or it is taking too long
      if (!v || !v.free || v.id === w.leader.vehicleId || !w.active || !leaderDriving || this.timer > c.approachTimeout) return this.giveUp();
      if (Math.hypot(v.x - w.self.x, v.z - w.self.z) <= c.mountReach) {
        this.phase = 'riding';
        this.farT = this.stuckT = 0;
        // ride on whichever side of CHAGY the ally already is
        const rx = Math.cos(w.leader.heading);
        const rz = -Math.sin(w.leader.heading);
        this.side = (v.x - w.leader.x) * rx + (v.z - w.leader.z) * rz >= 0 ? 1 : -1;
        return this.out('mount');
      }
      return this.out('none');
    }

    // riding
    if (!v) return this.end('lost');
    if (!w.active) return this.end('downed');
    const dLeader = Math.hypot(w.leader.x - w.self.x, w.leader.z - w.self.z);
    this.farT = dLeader > c.farDist ? this.farT + dt : 0;
    if (this.farT > c.farTime) return this.end('tooFar');
    if (!leaderDriving) {
      // CHAGY got out: brake (see rideSteer), then climb off once slow
      return Math.abs(w.speed) < c.dismountSpeed ? this.end('leaderOnFoot') : this.out('none');
    }
    const slot = rideSlot(w.leader, this.side, c);
    const off = Math.hypot(slot.x - w.self.x, slot.z - w.self.z);
    this.stuckT = Math.abs(w.speed) < c.stuckSpeed && off > c.stuckDist ? this.stuckT + dt : 0;
    if (this.stuckT > c.stuckTime) return this.end('stuck');
    return this.out('none');
  }

  private giveUp(): RideStep {
    this.phase = 'foot';
    this.vehicleId = null;
    this.cooldown = this.cfg.retryCooldown;
    return this.out('giveUp');
  }

  private end(reason: RideEndReason): RideStep {
    const id = this.vehicleId;
    this.phase = 'foot';
    this.vehicleId = null;
    this.cooldown = this.cfg.retryCooldown;
    return { phase: 'foot', vehicleId: id, event: 'dismount', reason };
  }

  private out(event: RideEvent): RideStep {
    return { phase: this.phase, vehicleId: this.vehicleId, event };
  }
}

/** The nearest free buggy or hoverbike within reach of the ally and of CHAGY, or null. */
export function pickVehicle(w: Pick<RideWorld, 'self' | 'leader' | 'vehicles'>, c: Pick<RideConfig, 'seekRange' | 'seekFromLeader'> = RIDE_CONFIG): RideVehicle | null {
  let best: RideVehicle | null = null;
  let bd = Infinity;
  for (const v of w.vehicles) {
    if (!v.free || v.kind === 'crab' || v.id === w.leader.vehicleId) continue;
    const d = Math.hypot(v.x - w.self.x, v.z - w.self.z);
    if (d > c.seekRange || Math.hypot(v.x - w.leader.x, v.z - w.leader.z) > c.seekFromLeader) continue;
    if (d < bd || (d === bd && best && v.id < best.id)) { bd = d; best = v; }
  }
  return best;
}

/** Where the ally's vehicle should be: beside and a little behind CHAGY. */
export function rideSlot(leader: RideLeader, side: number, c: Pick<RideConfig, 'followSide' | 'followBack'> = RIDE_CONFIG): { x: number; z: number } {
  const sp = Math.hypot(leader.vx, leader.vz);
  // line up on the way he is travelling when moving, on his nose when parked
  const h = sp > 1 ? Math.atan2(leader.vx, leader.vz) : leader.heading;
  const fx = Math.sin(h);
  const fz = Math.cos(h);
  const rx = fz;
  const rz = -fx;
  return {
    x: leader.x + rx * side * c.followSide - fx * c.followBack,
    z: leader.z + rz * side * c.followSide - fz * c.followBack,
  };
}

export interface RideSteerState {
  x: number;
  z: number;
  heading: number;
  speed: number;
  boost: number;
}

/**
 * The controls for the ally's vehicle this frame: steer at the slot, match CHAGY's speed and
 * close the gap, boost on long straights, drift through hard turns. With CHAGY on foot it brakes
 * to a stop. Output is the same shape the player's stick produces.
 */
export function rideSteer(st: RideSteerState, leader: RideLeader, side: number, c: RideConfig = { ...RIDE_CONFIG }): VehicleInput {
  if (leader.vehicleId === null) return { dx: 0, dz: 0, boost: false, handbrake: Math.abs(st.speed) > 6 };
  const slot = rideSlot(leader, side, c);
  const dx = slot.x - st.x;
  const dz = slot.z - st.z;
  const d = Math.hypot(dx, dz);
  const leaderSpeed = Math.hypot(leader.vx, leader.vz);
  // ahead of the slot: ease off; behind: speed up in proportion to the gap
  const fx = Math.sin(st.heading);
  const fz = Math.cos(st.heading);
  const along = dx * fx + dz * fz;
  if (d < 1.2 && leaderSpeed < 1) return { dx: 0, dz: 0, boost: false, handbrake: false };
  // steer at where the slot is going (led by CHAGY's velocity); once close, run parallel to him
  // and correct gently, so the line stays tidy instead of weaving
  const ax = dx + leader.vx * c.lookAhead;
  const az = dz + leader.vz * c.lookAhead;
  const want = d > 3 || leaderSpeed < 1 ? Math.atan2(ax, az) : Math.atan2(leader.vx + dx * 0.6, leader.vz + dz * 0.6);
  const target = clamp(leaderSpeed + clamp(along, -6, 40) * c.catchUpGain, 0, MAX_SPEED);
  // below about 12% stick stepVehicle neither steers nor drives, so keep some throttle while off the slot
  const mag = Math.max(clamp(target / MAX_SPEED, 0, 1), d > 2 ? 0.25 : 0);
  const turn = Math.abs(wrapAngle(want - st.heading));
  return {
    dx: Math.sin(want) * mag,
    dz: Math.cos(want) * mag,
    boost: d > c.boostDist && turn < 0.3 && st.boost <= 0,
    handbrake: turn > c.driftAngle && Math.abs(st.speed) > c.driftMinSpeed,
  };
}

/** Headings tried around the wanted one when something solid is in the way (rad, in order). */
const AVOID_OFFSETS = [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.45, -1.45, 1.9, -1.9, 2.5, -2.5] as const;
/** Whisker lengths: a near and a far probe along each heading (m). */
export const AVOID_PROBES = [2.6, 5.2] as const;

/**
 * Bends `input` round obstacles: probes along the wanted heading and, if blocked, along headings
 * fanning out from it, and takes the first clear one (nearest the wanted heading; ties go to
 * `prefer`'s side, +1 = turn left). `blocked(x, z)` says whether a point is not drivable.
 * Returns the input unchanged when the way is clear or nothing is.
 */
export function avoidSteer(st: { x: number; z: number; heading: number }, input: VehicleInput, blocked: (x: number, z: number) => boolean, prefer: 1 | -1 = 1): VehicleInput {
  const mag = Math.hypot(input.dx, input.dz);
  if (mag < 0.12) return input;
  const want = Math.atan2(input.dx, input.dz);
  const clear = (h: number): boolean => AVOID_PROBES.every((r) => !blocked(st.x + Math.sin(h) * r, st.z + Math.cos(h) * r));
  for (const o of AVOID_OFFSETS) {
    const h = want + o * prefer;
    if (!clear(h)) continue;
    if (o === 0) return input;
    // turning off the line: no boost, a little less throttle the harder it swerves
    const m = Math.max(Math.min(mag, 0.25), mag * (1 - Math.abs(o) * 0.15));
    return { ...input, dx: Math.sin(h) * m, dz: Math.cos(h) * m, boost: false, handbrake: false };
  }
  return input;
}
