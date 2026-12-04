import { clamp, wrapAngle } from './math';

export const VEHICLE_RADIUS = 1.35;
export const MAX_SPEED = 17;
export const BOOST_SPEED = 26;
/** Grip left on full ice, as a fraction of normal. */
export const ICE_TRACTION = 0.38;

export interface VehicleState {
  x: number;
  z: number;
  heading: number;
  /** Speed along the nose. Negative means reversing. */
  speed: number;
  /** Sideways speed. The bigger it is, the harder the buggy is sliding. */
  slip: number;
  vx: number;
  vz: number;
  /** Seconds of boost left. */
  boost: number;
}

export interface VehicleInput {
  /** Desired travel direction (a stick or WASD vector); length 0..1. */
  dx: number;
  dz: number;
  boost: boolean;
  handbrake: boolean;
  /** 1 = normal ground, lower = slippery. Scales grip and acceleration. Defaults to 1. */
  traction?: number;
}

export function newVehicle(x: number, z: number, heading: number): VehicleState {
  return { x, z, heading, speed: 0, slip: 0, vx: 0, vz: 0, boost: 0 };
}

/**
 * Arcade driving for a top-down camera: the stick says where you want to go, the buggy turns
 * toward it at a speed-dependent rate, accelerates along its nose, and slides sideways in
 * proportion to how hard it is turned. Boost with the handbrake held is a drift.
 */
export function stepVehicle(v: VehicleState, input: VehicleInput, dt: number): { drift: boolean; speed: number } {
  const mag = clamp(Math.hypot(input.dx, input.dz), 0, 1);
  const want = mag > 0.12 ? Math.atan2(input.dx, input.dz) : v.heading;
  const diff = wrapAngle(want - v.heading);
  const maxSpeed = v.boost > 0 ? BOOST_SPEED : MAX_SPEED;

  if (mag > 0.12) {
    const turn = (3.4 - 1.7 * clamp(Math.abs(v.speed) / MAX_SPEED, 0, 1)) * (input.handbrake ? 1.5 : 1);
    v.heading = wrapAngle(v.heading + clamp(diff, -turn * dt, turn * dt));
  }
  if (input.boost && v.boost <= 0) v.boost = 0.9;
  v.boost = Math.max(0, v.boost - dt);

  // throttle: full when pointing roughly ahead, coasting when pointing behind
  const ahead = mag > 0.12 && Math.abs(diff) < 1.75;
  const target = ahead ? maxSpeed * mag * (1 - 0.35 * clamp(Math.abs(diff) / 1.75, 0, 1)) : 0;
  const tr = clamp(input.traction ?? 1, 0.1, 1);
  const accel = (target > v.speed ? (v.boost > 0 ? 34 : 19) : input.handbrake ? 26 : 12) * (0.45 + 0.55 * tr);
  v.speed += clamp(target - v.speed, -accel * dt, accel * dt);
  if (v.speed > maxSpeed) v.speed += (maxSpeed - v.speed) * clamp(dt * 3, 0, 1);

  // velocity splits into along-nose and sideways; the sideways part bleeds off at the grip rate
  const fx = Math.sin(v.heading);
  const fz = Math.cos(v.heading);
  const rx = fz;
  const rz = -fx;
  let side = v.vx * rx + v.vz * rz;
  const grip = (input.handbrake ? 1.8 : 6.5) * tr;
  // turning at speed throws the tail out
  side += rx * 0 + Math.sin(diff) * v.speed * 0.9 * (mag > 0.12 ? dt * (input.handbrake ? 4 : 1.2) : 0);
  side *= Math.exp(-grip * dt);
  v.slip = side;
  v.vx = fx * v.speed + rx * side;
  v.vz = fz * v.speed + rz * side;
  v.x += v.vx * dt;
  v.z += v.vz * dt;
  return { drift: Math.abs(side) > 3.2 && Math.abs(v.speed) > 5, speed: Math.hypot(v.vx, v.vz) };
}

/** Bounce off something solid: lose speed, keep a little slide. Returns the speed lost. */
export function crash(v: VehicleState, nx: number, nz: number): number {
  const into = -(v.vx * nx + v.vz * nz);
  if (into <= 0) return 0;
  v.vx += nx * into * 1.35;
  v.vz += nz * into * 1.35;
  const fx = Math.sin(v.heading);
  const fz = Math.cos(v.heading);
  v.speed = v.vx * fx + v.vz * fz;
  return into;
}
