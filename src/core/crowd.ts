import type { Rng } from './rng';
import { clamp } from './math';

export interface PedHome { cx: number; cz: number; hw: number; hd: number }

export interface Ped {
  x: number;
  z: number;
  heading: number;
  speed: number;
  tx: number;
  tz: number;
  fleeT: number;
  idleT: number;
  phase: number;
  hue: number;
  home: PedHome;
}

export interface Alert { x: number; z: number; r: number }

export const WALK_SPEED = 1.5;
export const FLEE_SPEED = 4.8;

export function newPed(x: number, z: number, home: PedHome, rng: Rng): Ped {
  return { x, z, heading: rng.next() * 6.28, speed: 0, tx: x, tz: z, fleeT: 0, idleT: rng.next() * 3, phase: rng.next() * 6.28, hue: rng.next(), home };
}

/**
 * A civilian: wanders between spots inside their district, stops to idle, and bolts away from
 * gunfire and fast vehicles. Cheap enough to run for dozens at once.
 */
export function stepPed(p: Ped, dt: number, rng: Rng, alerts: readonly Alert[]): void {
  for (const a of alerts) {
    const d = Math.hypot(p.x - a.x, p.z - a.z);
    if (d < a.r) {
      p.fleeT = 2.6 + rng.next();
      const l = d || 1;
      p.tx = p.x + ((p.x - a.x) / l) * 14;
      p.tz = p.z + ((p.z - a.z) / l) * 14;
    }
  }
  p.fleeT = Math.max(0, p.fleeT - dt);
  const fleeing = p.fleeT > 0;

  if (!fleeing) {
    p.idleT -= dt;
    if (p.idleT > 0) { p.speed *= Math.exp(-8 * dt); p.phase += dt * p.speed * 4; return; }
    if (Math.hypot(p.tx - p.x, p.tz - p.z) < 0.8) {
      p.tx = clamp(p.x + rng.range(-12, 12), p.home.cx - p.home.hw, p.home.cx + p.home.hw);
      p.tz = clamp(p.z + rng.range(-12, 12), p.home.cz - p.home.hd, p.home.cz + p.home.hd);
      p.idleT = rng.chance(0.4) ? rng.range(1, 4) : 0;
    }
  }
  const dx = p.tx - p.x;
  const dz = p.tz - p.z;
  const d = Math.hypot(dx, dz);
  const want = fleeing ? FLEE_SPEED : WALK_SPEED;
  p.speed += (want - p.speed) * clamp(dt * 6, 0, 1);
  if (d > 0.05) {
    const target = Math.atan2(dx, dz);
    let diff = target - p.heading;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    p.heading += diff * clamp(dt * 8, 0, 1);
    p.x += Math.sin(p.heading) * p.speed * dt;
    p.z += Math.cos(p.heading) * p.speed * dt;
  }
  // stay in the district
  p.x = clamp(p.x, p.home.cx - p.home.hw, p.home.cx + p.home.hw);
  p.z = clamp(p.z, p.home.cz - p.home.hd, p.home.cz + p.home.hd);
  p.phase += dt * (3 + p.speed * 2.2);
}
