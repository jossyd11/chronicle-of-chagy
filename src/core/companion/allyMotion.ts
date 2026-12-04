import { clamp, wrapAngle, type Vec2 } from '../math';

/**
 * How a freed ally actually moves through the world (the Squirrels and PAKO). `Companion`
 * decides what to do (follow, chase, shoot, strike); this module decides how the body gets
 * there: it accelerates and brakes instead of snapping, keeps its distance from friends and
 * foes, turns at a natural rate, faces its target while it strafes, lunges for a melee strike,
 * and when a cliff or a wall stops it, it notices within half a second and feels its way round.
 *
 * Pure and Three.js-free. The world is injected (`MotionWorld.walk`), so the game can plug in
 * colliders and terrain, and tests can plug in anything.
 */

export interface MotionWorld {
  /** The part of a move from (x, z) by (dx, dz) the world allows (walls, cliffs, edges). */
  walk(x: number, z: number, dx: number, dz: number): { dx: number; dz: number };
}

/** Something to keep clear of: another ally, the player, an enemy. */
export interface Neighbour {
  x: number;
  z: number;
  /** Desired clearance from it, metres (centre to centre). */
  clear: number;
}

export interface MotionGoal {
  x: number;
  z: number;
  /** Cruise speed, m/s. */
  speed: number;
  /** Start braking inside this distance, so it settles instead of overshooting. */
  arrive: number;
  /** Look at this point regardless of the direction of travel (strafing, aiming). */
  face?: Vec2 | null;
}

export const MOTION = {
  /** m/s^2: how fast it reaches cruise speed, and how fast it stops. */
  accel: 24,
  brake: 30,
  /** rad/s: turning while running, and while tracking a target. */
  turnRate: 9,
  faceTurnRate: 14,
  /** Below this speed it is standing; heading only changes to face something. */
  standSpeed: 0.35,
  /** Seconds of poor progress before it decides it is blocked and feels for a way round. */
  stuckTime: 0.4,
  /** How long it commits to a detour before trying the direct line again. */
  detourTime: 0.9,
  /** Directions it tries when blocked, relative to the line to the goal (radians). */
  feelers: [0.7, -0.7, 1.25, -1.25, 1.8, -1.8, 2.5, -2.5],
  /** Strength of the push away from neighbours, in m/s per metre of overlap. */
  separation: 8,
  lungeSpeed: 12,
  lungeTime: 0.16,
} as const;

export class AllyMotion {
  x: number;
  z: number;
  vx = 0;
  vz = 0;
  heading: number;
  /** Signed turn rate this tick (rad/s), for banking the body into turns. */
  turn = 0;
  private stuckT = 0;
  private detourT = 0;
  private detourAngle = 0;
  /** Metres of lunge still to travel. */
  private lungeLeft = 0;
  private lungeX = 0;
  private lungeZ = 0;

  constructor(x: number, z: number, heading = 0) {
    this.x = x;
    this.z = z;
    this.heading = heading;
  }

  get speed(): number {
    return Math.hypot(this.vx, this.vz);
  }

  /** True while it is working round an obstacle. */
  get detouring(): boolean {
    return this.detourT > 0;
  }

  /** Jump straight to a spot (a warp back to the player). Velocity is cleared. */
  warp(x: number, z: number, heading = this.heading): void {
    this.x = x;
    this.z = z;
    this.vx = 0;
    this.vz = 0;
    this.heading = heading;
    this.stuckT = 0;
    this.detourT = 0;
    this.lungeLeft = 0;
  }

  /** A short burst toward a point: the Dash Slash. Stops `stopAt` metres short of it. */
  lunge(tx: number, tz: number, stopAt: number): void {
    const dx = tx - this.x;
    const dz = tz - this.z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-3) return;
    const travel = clamp(d - stopAt, 0, MOTION.lungeSpeed * MOTION.lungeTime);
    if (travel <= 0.05) return;
    this.lungeLeft = travel;
    this.lungeX = (dx / d) * MOTION.lungeSpeed;
    this.lungeZ = (dz / d) * MOTION.lungeSpeed;
    this.heading = Math.atan2(dx, dz);
  }

  step(goal: MotionGoal, neighbours: readonly Neighbour[], world: MotionWorld, dt: number): void {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    let wantX = 0;
    let wantZ = 0;

    const lunging = this.lungeLeft > 0;
    if (lunging) {
      // exactly the planned distance, then it plants its feet
      const k = Math.min(1, this.lungeLeft / (MOTION.lungeSpeed * dt));
      this.vx = this.lungeX * k;
      this.vz = this.lungeZ * k;
      this.lungeLeft -= MOTION.lungeSpeed * dt * k;
      if (this.lungeLeft <= 1e-4) this.lungeLeft = 0;
    } else {
      // seek with arrival: full speed far away, easing to a stop on the goal
      const gx = goal.x - this.x;
      const gz = goal.z - this.z;
      const gd = Math.hypot(gx, gz);
      let speed = goal.speed * clamp(gd / Math.max(0.1, goal.arrive), 0, 1);
      if (gd < 0.12) speed = 0;
      let dirX = gd > 1e-6 ? gx / gd : 0;
      let dirZ = gd > 1e-6 ? gz / gd : 0;

      // blocked: swing the heading by the detour angle until the way is clear
      if (this.detourT > 0) {
        this.detourT -= dt;
        const c = Math.cos(this.detourAngle);
        const s = Math.sin(this.detourAngle);
        const rx = dirX * c - dirZ * s;
        const rz = dirX * s + dirZ * c;
        dirX = rx;
        dirZ = rz;
        speed = Math.max(speed, goal.speed * 0.8);
      }
      wantX = dirX * speed;
      wantZ = dirZ * speed;

      // keep personal space: a push from every neighbour that is too close
      for (const n of neighbours) {
        const dx = this.x - n.x;
        const dz = this.z - n.z;
        const d = Math.hypot(dx, dz);
        if (d >= n.clear) continue;
        const k = (n.clear - d) * MOTION.separation;
        if (d > 1e-4) {
          wantX += (dx / d) * k;
          wantZ += (dz / d) * k;
        } else {
          wantX += k; // exactly stacked: step aside along x
        }
      }
      const cap = Math.max(goal.speed, 1) * 1.15;
      const wl = Math.hypot(wantX, wantZ);
      if (wl > cap) {
        wantX = (wantX / wl) * cap;
        wantZ = (wantZ / wl) * cap;
      }

      // accelerate toward the wanted velocity, braking harder than it speeds up
      const dvx = wantX - this.vx;
      const dvz = wantZ - this.vz;
      const dl = Math.hypot(dvx, dvz);
      const slowing = Math.hypot(wantX, wantZ) < this.speed;
      const maxDv = (slowing ? MOTION.brake : MOTION.accel) * dt;
      if (dl > maxDv) {
        this.vx += (dvx / dl) * maxDv;
        this.vz += (dvz / dl) * maxDv;
      } else {
        this.vx = wantX;
        this.vz = wantZ;
      }
    }

    // move through the world and measure how much of the move it allowed
    const px = this.vx * dt;
    const pz = this.vz * dt;
    const asked = Math.hypot(px, pz);
    const got = asked > 1e-6 ? world.walk(this.x, this.z, px, pz) : { dx: 0, dz: 0 };
    this.x += got.dx;
    this.z += got.dz;
    const moved = Math.hypot(got.dx, got.dz);
    // the body only keeps the velocity the world let it have (sliding along a wall, not into it)
    this.vx = got.dx / dt;
    this.vz = got.dz / dt;
    if (lunging && this.lungeLeft === 0) {
      this.vx *= 0.1;
      this.vz *= 0.1;
    }

    const wanted = Math.hypot(goal.x - this.x, goal.z - this.z) > 0.6 && goal.speed > 0.5;
    if (wanted && asked > 1e-4 && moved < asked * 0.35 && !lunging) this.stuckT += dt;
    else this.stuckT = Math.max(0, this.stuckT - dt * 2);
    if (this.stuckT > MOTION.stuckTime && this.detourT <= 0) this.pickDetour(goal, world);

    this.turnToward(goal, dt);
  }

  private pickDetour(goal: MotionGoal, world: MotionWorld): void {
    const gx = goal.x - this.x;
    const gz = goal.z - this.z;
    const gd = Math.hypot(gx, gz) || 1;
    const probe = 1.2;
    // try each feeler, prefer the one that lets the most of a short probe through
    let best = 0;
    let bestGot = 0.25 * probe;
    for (const a of MOTION.feelers) {
      const c = Math.cos(a);
      const s = Math.sin(a);
      const dx = ((gx * c - gz * s) / gd) * probe;
      const dz = ((gx * s + gz * c) / gd) * probe;
      const got = world.walk(this.x, this.z, dx, dz);
      const g = Math.hypot(got.dx, got.dz);
      if (g > bestGot + 0.05) { bestGot = g; best = a; }
    }
    this.stuckT = 0;
    if (best === 0) return;
    this.detourAngle = best;
    this.detourT = MOTION.detourTime;
  }

  private turnToward(goal: MotionGoal, dt: number): void {
    let target = this.heading;
    let rate: number = MOTION.turnRate;
    if (goal.face) {
      target = Math.atan2(goal.face.x - this.x, goal.face.z - this.z);
      rate = MOTION.faceTurnRate;
    } else if (this.speed > MOTION.standSpeed) {
      target = Math.atan2(this.vx, this.vz);
    }
    const diff = wrapAngle(target - this.heading);
    const step = clamp(diff, -rate * dt, rate * dt);
    // ease the last few degrees so it settles, not ticks, onto the new heading
    const eased = Math.abs(diff) < 0.25 ? diff * Math.min(1, dt * 12) : step;
    this.heading = wrapAngle(this.heading + eased);
    this.turn = eased / dt;
  }
}

/** How an ally fights at range: hold a band, back off from anything inside it, and strafe. */
export interface CombatStyle {
  /** Distance band it likes to fight from, metres. */
  near: number;
  far: number;
  /** Closes to touch for a strike (Dash Slash) when the strike is ready. */
  melee: boolean;
}

export interface CombatPlanInput {
  self: Vec2;
  target: Vec2 & { r: number };
  style: CombatStyle;
  /** +1 or -1: which way this ally circles, so a squad spreads round a target. */
  side: number;
  /** The melee strike is off cooldown. */
  strikeReady: boolean;
  /** It has a clear shot from where it stands. */
  sees: boolean;
  /** Seconds, to swing the strafe direction over time. */
  time: number;
  /** Cruise speed, m/s. */
  speed: number;
}

/**
 * Where an engaged ally wants to be next, and what it looks at. Melee: close in to touch on an
 * angle of its own round the target. Ranged: hold the band; back away (kiting) from a target
 * that walks inside it; drift sideways while shooting so it is never a sitting duck; and with
 * no clear shot, circle wider and closer to find one.
 */
export function planCombat(i: CombatPlanInput): MotionGoal {
  const dx = i.self.x - i.target.x;
  const dz = i.self.z - i.target.z;
  const d = Math.hypot(dx, dz) || 1e-3;
  const ux = dx / d;
  const uz = dz / d;
  const face = { x: i.target.x, z: i.target.z };

  if (i.style.melee && i.strikeReady) {
    // approach on a slight angle of its own, so two strikers do not arrive on the same spot
    const a = i.side * 0.5;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const touch = i.target.r + 0.9;
    const ox = (ux * c - uz * s) * touch;
    const oz = (ux * s + uz * c) * touch;
    return { x: i.target.x + ox, z: i.target.z + oz, speed: i.speed * 1.1, arrive: 0.8, face: d < 8 ? face : null };
  }

  let want = clamp(d, i.style.near, i.style.far);
  // kiting: a target inside the band gets space taken back at a brisk walk
  if (d < i.style.near) want = i.style.near + 0.8;
  // no line: come in a little and swing round to find one
  const swing = i.sees ? 0.32 + 0.12 * Math.sin(i.time * 0.9 + i.side) : 0.95;
  if (!i.sees) want = Math.max(i.style.near, Math.min(want, d * 0.8));
  const a = i.side * swing;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const rx = ux * c - uz * s;
  const rz = ux * s + uz * c;
  const speed = d < i.style.near ? i.speed : i.sees ? i.speed * 0.5 : i.speed * 0.9;
  return { x: i.target.x + rx * want, z: i.target.z + rz * want, speed, arrive: 1.4, face: d < i.style.far + 6 ? face : null };
}

/**
 * The formation slot behind a leader moving along `heading`, in world space. Slots are given in
 * the leader's frame: x to the right, z behind.
 */
export function slotWorld(leader: Vec2, heading: number, slot: Vec2): Vec2 {
  const fx = Math.sin(heading);
  const fz = Math.cos(heading);
  // the side vector, perpendicular to the heading on the ground plane
  const rx = fz;
  const rz = -fx;
  return { x: leader.x + rx * slot.x - fx * slot.z, z: leader.z + rz * slot.x - fz * slot.z };
}
