/**
 * Vehicle footprints (pure, no Three.js): each kind is a short chain of circles along its body,
 * sized from the meshes in `render/buggy.ts` and the crab's hull, so the nose and tail collide
 * where they are drawn and a long body can turn without clipping. Heading 0 faces +z; forward is
 * (sin h, cos h), the vehicle's left is (cos h, -sin h).
 */
export type VehicleKind = 'buggy' | 'hoverbike' | 'crab';

export interface FootprintCircle {
  /** Offset along the nose (m, + forward). */
  z: number;
  r: number;
}

export interface Footprint {
  circles: readonly FootprintCircle[];
  /** Relative mass in vehicle-to-vehicle contact (the lighter one gives way more). */
  mass: number;
  /** Half the body width and length (m), for exit spots and the broad phase. */
  halfWidth: number;
  halfLength: number;
  /** Radius of a circle around the whole body, from the vehicle's origin. */
  bound: number;
}

const make = (circles: FootprintCircle[], mass: number): Footprint => {
  let halfWidth = 0;
  let halfLength = 0;
  let bound = 0;
  for (const c of circles) {
    halfWidth = Math.max(halfWidth, c.r);
    halfLength = Math.max(halfLength, Math.abs(c.z) + c.r);
    bound = Math.max(bound, Math.abs(c.z) + c.r);
  }
  return { circles, mass, halfWidth, halfLength, bound };
};

/**
 * - buggy: 4.4 m long (z -2.1..+2.35), 2.4 m wide at the hover pads.
 * - hoverbike: 4 m long (z -1.9..+2.1), about 1.2 m wide at the footboards.
 * - crab: the hull box is 2.4 x 3.0 m.
 */
export const FOOTPRINTS: Record<VehicleKind, Footprint> = {
  buggy: make([{ z: -0.95, r: 1.15 }, { z: 0.15, r: 1.18 }, { z: 1.2, r: 1.15 }], 1.6),
  hoverbike: make([{ z: -1.28, r: 0.62 }, { z: -0.2, r: 0.64 }, { z: 0.85, r: 0.62 }, { z: 1.48, r: 0.6 }], 1),
  crab: make([{ z: -0.3, r: 1.25 }, { z: 0.35, r: 1.25 }], 3),
};

/** World centre of footprint circle `c` for a vehicle at (x, z) facing `heading`. */
export function circleAt(x: number, z: number, heading: number, c: FootprintCircle, out: { x: number; z: number }): { x: number; z: number } {
  out.x = x + Math.sin(heading) * c.z;
  out.z = z + Math.cos(heading) * c.z;
  return out;
}

/** Nearest distance from a point to the footprint's surface (negative inside). */
export function distanceToFootprint(kind: VehicleKind, x: number, z: number, heading: number, px: number, pz: number): number {
  const fx = Math.sin(heading);
  const fz = Math.cos(heading);
  let best = Infinity;
  for (const c of FOOTPRINTS[kind].circles) {
    const d = Math.hypot(px - (x + fx * c.z), pz - (z + fz * c.z)) - c.r;
    if (d < best) best = d;
  }
  return best;
}
