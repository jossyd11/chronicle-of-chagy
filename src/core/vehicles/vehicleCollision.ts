/**
 * Vehicle collision (pure, no Three.js). Every vehicle is a chain of circles (`footprint.ts`):
 *  - `moveVehicle` carries a vehicle from where it was to where `stepVehicle` put it in short
 *    sub-steps, pushing the whole footprint out of static colliders, keeping it on drivable
 *    slopes, and stopping it at cliff edges instead of letting it drop off them;
 *  - `separateVehicles` pushes overlapping vehicles apart by mass and trades their closing speed,
 *    so a buggy shoves a hoverbike and bounces off the crab, parked or driven;
 *  - `pushOutOfFootprint` nudges a body (enemy, ally) out from under a slow vehicle;
 *  - `exitSpot` finds somewhere safe to step out.
 * Tested in tests/vehicleCollision.test.ts.
 */
import { FOOTPRINTS, type VehicleKind } from './footprint';
import type { VehicleState } from '../vehicle';

/** What the movement needs from the world. */
export interface VehicleWorld {
  /** Push a circle out of static colliders (returns true if it moved). */
  resolve(o: { x: number; z: number }, r: number): boolean;
  /** Keep a move from (x0, z0) on drivable slope (adjusts `o`). */
  fence(o: { x: number; z: number }, x0: number, z0: number): void;
  /** Ground height. */
  ground(x: number, z: number): number;
  /** Half the world's size; vehicles stay `edge` metres inside it. */
  worldHalf: number;
}

export const VEHICLE_MOVE = {
  /** Longest sub-step (m): shorter than the thinnest collider, so nothing is skipped at boost. */
  step: 0.4,
  /** A step that drops more than this per metre is a cliff edge, and is a wall (rise/run). */
  maxDrop: 1.6,
  /** Stay this far inside the world edge (m). */
  edge: 2,
  /** Restitution of vehicle-to-vehicle contact (0 dead, 1 elastic). */
  restitution: 0.25,
  /** Footprint resolve passes per sub-step. */
  passes: 2,
} as const;

export interface MoveResult {
  /** Total correction the world applied (m): zero when the path was clear. */
  pushX: number;
  pushZ: number;
  /** Stopped at a cliff edge on this move. */
  ledge: boolean;
}

const tmp = { x: 0, z: 0 };

/** Pushes the whole footprint of a vehicle at (o.x, o.z) out of static colliders. */
export function resolveFootprint(o: { x: number; z: number }, kind: VehicleKind, heading: number, w: Pick<VehicleWorld, 'resolve'>): boolean {
  const fp = FOOTPRINTS[kind];
  const fx = Math.sin(heading);
  const fz = Math.cos(heading);
  let any = false;
  for (let pass = 0; pass < VEHICLE_MOVE.passes; pass++) {
    let moved = false;
    for (const c of fp.circles) {
      tmp.x = o.x + fx * c.z;
      tmp.z = o.z + fz * c.z;
      const bx = tmp.x;
      const bz = tmp.z;
      if (w.resolve(tmp, c.r)) {
        o.x += tmp.x - bx;
        o.z += tmp.z - bz;
        moved = true;
      }
    }
    if (!moved) break;
    any = true;
  }
  return any;
}

/**
 * `st` holds where the vehicle wants to be (after `stepVehicle`); (x0, z0) is where it was.
 * Walks the way there in sub-steps and leaves `st.x/z` wherever the world allows. Velocity is
 * not changed: the caller bounces it with `crash` along the returned push.
 */
export function moveVehicle(st: Pick<VehicleState, 'x' | 'z' | 'heading'>, kind: VehicleKind, x0: number, z0: number, w: VehicleWorld): MoveResult {
  const tx = st.x;
  const tz = st.z;
  const dx = tx - x0;
  const dz = tz - z0;
  const dist = Math.hypot(dx, dz);
  const n = Math.max(1, Math.min(64, Math.ceil(dist / VEHICLE_MOVE.step)));
  const sx = dx / n;
  const sz = dz / n;
  const lim = w.worldHalf - VEHICLE_MOVE.edge;
  const pos = { x: x0, z: z0 };
  let pushX = 0;
  let pushZ = 0;
  let ledge = false;
  for (let i = 0; i < n; i++) {
    const px = pos.x;
    const pz = pos.z;
    pos.x += sx;
    pos.z += sz;
    const wantX = pos.x;
    const wantZ = pos.z;
    resolveFootprint(pos, kind, st.heading, w);
    pos.x = Math.max(-lim, Math.min(lim, pos.x));
    pos.z = Math.max(-lim, Math.min(lim, pos.z));
    w.fence(pos, px, pz);
    // a sudden drop is the lip of a cliff: hold the vehicle on top
    const run = Math.hypot(pos.x - px, pos.z - pz);
    if (run > 1e-4 && w.ground(px, pz) - w.ground(pos.x, pos.z) > VEHICLE_MOVE.maxDrop * run) {
      pos.x = px;
      pos.z = pz;
      ledge = true;
    }
    pushX += pos.x - wantX;
    pushZ += pos.z - wantZ;
  }
  st.x = pos.x;
  st.z = pos.z;
  return { pushX, pushZ, ledge };
}

/** Rebuilds `speed` and `slip` from `vx/vz`, which `stepVehicle` reconstructs velocity from. */
export function syncFromVelocity(st: VehicleState): void {
  const fx = Math.sin(st.heading);
  const fz = Math.cos(st.heading);
  st.speed = st.vx * fx + st.vz * fz;
  st.slip = st.vx * fz - st.vz * fx;
}

export interface Body {
  st: VehicleState;
  kind: VehicleKind;
}

export interface Contact {
  a: number;
  b: number;
  /** Where they touched, and how hard (closing speed, m/s). */
  x: number;
  z: number;
  impact: number;
  /** How far they overlapped before the push (m). */
  depth: number;
}

/**
 * Pushes overlapping vehicles apart (the lighter one moves more) and removes their closing
 * speed with a little bounce. Returns the contacts, for sparks and sound.
 */
export function separateVehicles(bodies: readonly Body[], w?: Pick<VehicleWorld, 'resolve'>): Contact[] {
  const out: Contact[] = [];
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const A = bodies[i];
      const B = bodies[j];
      const fa = FOOTPRINTS[A.kind];
      const fb = FOOTPRINTS[B.kind];
      const cdx = B.st.x - A.st.x;
      const cdz = B.st.z - A.st.z;
      if (Math.hypot(cdx, cdz) > fa.bound + fb.bound) continue;
      // the deepest overlapping pair of circles decides the contact normal
      let best = 0;
      let nx = 0;
      let nz = 0;
      let cx = 0;
      let cz = 0;
      const afx = Math.sin(A.st.heading);
      const afz = Math.cos(A.st.heading);
      const bfx = Math.sin(B.st.heading);
      const bfz = Math.cos(B.st.heading);
      for (const ca of fa.circles) {
        const ax = A.st.x + afx * ca.z;
        const az = A.st.z + afz * ca.z;
        for (const cb of fb.circles) {
          const bx = B.st.x + bfx * cb.z;
          const bz = B.st.z + bfz * cb.z;
          const ddx = bx - ax;
          const ddz = bz - az;
          const d = Math.hypot(ddx, ddz);
          const pen = ca.r + cb.r - d;
          if (pen > best) {
            best = pen;
            if (d > 1e-6) { nx = ddx / d; nz = ddz / d; }
            else {
              // exactly on top of each other: split along the centre line, or, if the centres
              // coincide too, along a direction of its own for each pair so a stack fans out
              const l = Math.hypot(cdx, cdz);
              const ang = (i * 2.399963 + j * 1.618034) % (Math.PI * 2);
              nx = l > 1e-6 ? cdx / l : Math.cos(ang);
              nz = l > 1e-6 ? cdz / l : Math.sin(ang);
            }
            cx = ax + nx * ca.r;
            cz = az + nz * ca.r;
          }
        }
      }
      if (best <= 0) continue;
      // deeply inside each other (spawned or teleported together): the deepest circle pair can
      // point either way along a chain and flip-flop, so part along the centre line instead
      const cl = Math.hypot(cdx, cdz);
      if (best > 0.6 * Math.min(fa.halfWidth, fb.halfWidth) && cl > 1e-3) {
        nx = cdx / cl;
        nz = cdz / cl;
      }
      const ia = 1 / fa.mass;
      const ib = 1 / fb.mass;
      const k = best / (ia + ib);
      A.st.x -= nx * k * ia;
      A.st.z -= nz * k * ia;
      B.st.x += nx * k * ib;
      B.st.z += nz * k * ib;
      const vn = (B.st.vx - A.st.vx) * nx + (B.st.vz - A.st.vz) * nz;
      let impact = 0;
      if (vn < 0) {
        impact = -vn;
        const jn = (-(1 + VEHICLE_MOVE.restitution) * vn) / (ia + ib);
        A.st.vx -= nx * jn * ia;
        A.st.vz -= nz * jn * ia;
        B.st.vx += nx * jn * ib;
        B.st.vz += nz * jn * ib;
        syncFromVelocity(A.st);
        syncFromVelocity(B.st);
      }
      if (w) {
        resolveFootprint(A.st, A.kind, A.st.heading, w);
        resolveFootprint(B.st, B.kind, B.st.heading, w);
      }
      out.push({ a: i, b: j, x: cx, z: cz, impact, depth: best });
    }
  }
  return out;
}

/**
 * Moves a round body of radius `r` out from under a vehicle's footprint. Returns the push (m),
 * or 0 if it was clear.
 */
export function pushOutOfFootprint(st: Pick<VehicleState, 'x' | 'z' | 'heading'>, kind: VehicleKind, o: { x: number; z: number }, r: number): number {
  const fx = Math.sin(st.heading);
  const fz = Math.cos(st.heading);
  let total = 0;
  for (const c of FOOTPRINTS[kind].circles) {
    const cx = st.x + fx * c.z;
    const cz = st.z + fz * c.z;
    const dx = o.x - cx;
    const dz = o.z - cz;
    const d = Math.hypot(dx, dz);
    const min = c.r + r;
    if (d >= min) continue;
    const ux = d > 1e-6 ? dx / d : fz;
    const uz = d > 1e-6 ? dz / d : -fx;
    o.x = cx + ux * min;
    o.z = cz + uz * min;
    total += min - d;
  }
  return total;
}

/**
 * Where CHAGY can step out: beside the driver's door first, then the other side, the back and
 * the front, each a little clear of the body, then a second ring further out. `ok(x, z)` must say
 * whether a spot is standable (no collider, walkable slope, no water, no cliff drop, no other
 * vehicle). Null when nowhere is safe.
 */
export function exitSpot(st: Pick<VehicleState, 'x' | 'z' | 'heading'>, kind: VehicleKind, ok: (x: number, z: number) => boolean, clearance = 0.9): { x: number; z: number } | null {
  const fp = FOOTPRINTS[kind];
  const fx = Math.sin(st.heading);
  const fz = Math.cos(st.heading);
  // the vehicle's left is (cos h, -sin h): the old exit side, kept first
  const lx = fz;
  const lz = -fx;
  for (const extra of [0, 1.2, 2.6]) {
    const side = fp.halfWidth + clearance + extra;
    const end = fp.halfLength + clearance + extra;
    // the four sides first, then the four corners (a narrow gap often leaves only a corner)
    const cs = side * 0.75;
    const ce = end * 0.75;
    const tries: [number, number][] = [
      [lx * side, lz * side],
      [-lx * side, -lz * side],
      [-fx * end, -fz * end],
      [fx * end, fz * end],
      [lx * cs - fx * ce, lz * cs - fz * ce],
      [-lx * cs - fx * ce, -lz * cs - fz * ce],
      [lx * cs + fx * ce, lz * cs + fz * ce],
      [-lx * cs + fx * ce, -lz * cs + fz * ce],
    ];
    for (const [ox, oz] of tries) {
      const x = st.x + ox;
      const z = st.z + oz;
      if (ok(x, z)) return { x, z };
    }
  }
  return null;
}
