import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { ColliderGrid } from '../src/core/colliders';
import { FOOTPRINTS, distanceToFootprint, type VehicleKind } from '../src/core/vehicles/footprint';
import { exitSpot, moveVehicle, pushOutOfFootprint, separateVehicles, VEHICLE_MOVE, type VehicleWorld } from '../src/core/vehicles/vehicleCollision';
import { BOOST_SPEED, newVehicle, stepVehicle } from '../src/core/vehicle';

const flatWorld = (grid: ColliderGrid, ground: (x: number, z: number) => number = () => 0): VehicleWorld => ({
  resolve: (o, r) => grid.resolve(o, r),
  fence: () => {},
  ground,
  worldHalf: 130,
});

/** Deepest overlap of a footprint with the grid's colliders (m, 0 when clear). */
function overlap(grid: ColliderGrid, kind: VehicleKind, x: number, z: number, h: number): number {
  let worst = 0;
  for (const c of FOOTPRINTS[kind].circles) {
    const o = { x: x + Math.sin(h) * c.z, z: z + Math.cos(h) * c.z };
    const bx = o.x;
    const bz = o.z;
    grid.resolve(o, c.r);
    worst = Math.max(worst, Math.hypot(o.x - bx, o.z - bz));
  }
  return worst;
}

describe('vehicle footprints', () => {
  it('cover each body: nose and tail inside, beside the body outside', () => {
    // buggy nose ~ +2.3, tail ~ -2.1, pads at x 0.95..1.45
    expect(distanceToFootprint('buggy', 0, 0, 0, 0, 2.25)).toBeLessThan(0.05);
    expect(distanceToFootprint('buggy', 0, 0, 0, 0, -2.05)).toBeLessThan(0.05);
    expect(distanceToFootprint('hoverbike', 0, 0, 0, 0, 2.05)).toBeLessThan(0.05);
    // the hoverbike is narrow: a point 1 m to the side is clear of it (the old 1.35 m circle was not)
    expect(distanceToFootprint('hoverbike', 0, 0, 0, 1.0, 0)).toBeGreaterThan(0.3);
    expect(FOOTPRINTS.crab.mass).toBeGreaterThan(FOOTPRINTS.buggy.mass);
    expect(FOOTPRINTS.buggy.mass).toBeGreaterThan(FOOTPRINTS.hoverbike.mass);
  });
});

describe('moveVehicle', () => {
  it('leaves a clear path exactly where the vehicle wanted to go', () => {
    const g = new ColliderGrid();
    const st = { x: 3, z: 4, heading: 0.3 };
    const r = moveVehicle(st, 'buggy', 0, 0, flatWorld(g));
    expect(st.x).toBeCloseTo(3, 9);
    expect(st.z).toBeCloseTo(4, 9);
    expect(r.pushX).toBeCloseTo(0, 9);
    expect(r.pushZ).toBeCloseTo(0, 9);
  });

  it('never tunnels through the thinnest tree at boost speed with a 0.05 s step', () => {
    fc.assert(fc.property(fc.double({ min: -1.2, max: 1.2, noNaN: true }), fc.constantFrom<VehicleKind>('buggy', 'hoverbike', 'crab'), fc.constantFrom(1 / 60, 1 / 30, 0.05), (offset, kind, dt) => {
      const g = new ColliderGrid();
      g.addCircle({ x: offset, z: 20, r: 0.935 });
      const w = flatWorld(g);
      const v = newVehicle(0, 0, 0);
      v.boost = 99;
      v.speed = BOOST_SPEED;
      v.vz = BOOST_SPEED;
      for (let i = 0; i < Math.ceil(2 / dt); i++) {
        const x0 = v.x;
        const z0 = v.z;
        stepVehicle(v, { dx: 0, dz: 1, boost: true, handbrake: false }, dt);
        moveVehicle(v, kind, x0, z0, w);
        expect(overlap(g, kind, v.x, v.z, v.heading)).toBeLessThan(0.02);
        // no step ever jumps clean across it: before and after a step it is never on opposite
        // sides of the trunk while lined up with it
        if (Math.abs(v.x - offset) < 0.3 && z0 < 20 - 1 && v.z > 20 + 1) throw new Error('tunnelled');
      }
    }), { numRuns: 60 });
  });

  it('slides along a wall instead of sticking to it', () => {
    const g = new ColliderGrid();
    g.addBox({ x: 0, z: 10, hw: 20, hd: 1, h: 10 });
    const st = { x: 0, z: 6.5, heading: 0.6 };
    // wants to go diagonally into the wall
    st.x += 3;
    st.z += 3;
    moveVehicle(st, 'buggy', 0, 6.5, flatWorld(g));
    expect(st.x).toBeGreaterThan(1.5);
    expect(overlap(g, 'buggy', st.x, st.z, st.heading)).toBeLessThan(0.02);
  });

  it('stops at a cliff edge instead of dropping off it', () => {
    const g = new ColliderGrid();
    const ground = (_x: number, z: number): number => (z > 10 ? 0 : 6);
    const st = { x: 0, z: 9.2, heading: 0 };
    st.z = 11;
    const r = moveVehicle(st, 'buggy', 0, 9.2, flatWorld(g, ground));
    expect(r.ledge).toBe(true);
    expect(st.z).toBeLessThanOrEqual(10.01);
    // a gentle ramp down is fine
    const ramp = (_x: number, z: number): number => Math.max(0, 6 - z * 0.3);
    const s2 = { x: 0, z: 5, heading: 0 };
    s2.z = 8;
    expect(moveVehicle(s2, 'buggy', 0, 5, flatWorld(g, ramp)).ledge).toBe(false);
    expect(s2.z).toBeCloseTo(8, 6);
    expect(VEHICLE_MOVE.maxDrop).toBeGreaterThan(0.3);
  });
});

describe('separateVehicles', () => {
  it('a buggy driving into a parked hoverbike shoves it and loses speed; they end apart', () => {
    const buggy = newVehicle(0, 0, 0);
    buggy.speed = 14;
    buggy.vz = 14;
    const bike = newVehicle(0, 2.8, Math.PI / 2);
    const bodies = [{ st: buggy, kind: 'buggy' as const }, { st: bike, kind: 'hoverbike' as const }];
    const contacts = separateVehicles(bodies);
    expect(contacts.length).toBe(1);
    expect(contacts[0].impact).toBeGreaterThan(10);
    expect(bike.vz).toBeGreaterThan(5);
    expect(buggy.vz).toBeLessThan(14);
    // momentum along the contact is conserved (masses 1.6 and 1)
    expect(1.6 * buggy.vz + 1 * bike.vz).toBeCloseTo(1.6 * 14, 6);
    // and they no longer overlap
    expect(separateVehicles(bodies).length).toBe(0);
  });

  it('the crab barely moves when a hoverbike hits it', () => {
    const crab = newVehicle(0, 0, 0);
    const bike = newVehicle(0, -2.5, 0);
    bike.speed = bike.vz = 12;
    separateVehicles([{ st: crab, kind: 'crab' }, { st: bike, kind: 'hoverbike' }]);
    expect(Math.abs(crab.vz)).toBeLessThan(Math.abs(bike.vz) + 6);
    expect(crab.vz).toBeLessThan(5);
  });

  it('never leaves a pile of vehicles overlapping or non-finite', () => {
    const kinds: VehicleKind[] = ['buggy', 'hoverbike', 'crab'];
    fc.assert(fc.property(fc.array(fc.record({ x: fc.double({ min: -4, max: 4, noNaN: true }), z: fc.double({ min: -4, max: 4, noNaN: true }), h: fc.double({ min: -3, max: 3, noNaN: true }), k: fc.integer({ min: 0, max: 2 }), v: fc.double({ min: -20, max: 20, noNaN: true }) }), { minLength: 2, maxLength: 5 }), (spec) => {
      const bodies = spec.map((s) => { const st = newVehicle(s.x, s.z, s.h); st.vx = s.v; return { st, kind: kinds[s.k] }; });
      for (let i = 0; i < 40; i++) separateVehicles(bodies);
      for (const b of bodies) expect(Number.isFinite(b.st.x) && Number.isFinite(b.st.vx) && Number.isFinite(b.st.speed)).toBe(true);
      expect(Math.max(0, ...separateVehicles(bodies).map((c) => c.depth))).toBeLessThan(0.05);
    }), { numRuns: 120 });
  });
});

describe('pushOutOfFootprint and exitSpot', () => {
  it('moves a body out from under a vehicle', () => {
    const st = { x: 0, z: 0, heading: 0 };
    const o = { x: 0.2, z: 1 };
    expect(pushOutOfFootprint(st, 'buggy', o, 0.6)).toBeGreaterThan(0);
    expect(distanceToFootprint('buggy', 0, 0, 0, o.x, o.z)).toBeGreaterThanOrEqual(0.6 - 1e-6);
  });

  it('picks the driver side first, then the others, and gives up when nowhere is safe', () => {
    const st = { x: 0, z: 0, heading: 0 };
    const first = exitSpot(st, 'buggy', () => true)!;
    expect(first.x).toBeGreaterThan(1.5); // the vehicle's left is +x at heading 0
    const noLeft = exitSpot(st, 'buggy', (x) => x < 0)!;
    expect(noLeft.x).toBeLessThan(-1.5);
    const onlyBack = exitSpot(st, 'buggy', (_x, z) => z < -2)!;
    expect(onlyBack.z).toBeLessThan(-2);
    expect(exitSpot(st, 'buggy', () => false)).toBeNull();
    // every returned spot is clear of the body
    fc.assert(fc.property(fc.double({ min: -3.2, max: 3.2, noNaN: true }), fc.constantFrom<VehicleKind>('buggy', 'hoverbike', 'crab'), (h, kind) => {
      const s = exitSpot({ x: 5, z: -3, heading: h }, kind, () => true)!;
      return distanceToFootprint(kind, 5, -3, h, s.x, s.z) > 0.5;
    }));
  });
});

describe('exitSpot in a tight spot', () => {
  it('finds a corner or a spot further out when every side is shut', () => {
    const st = { x: 0, z: 0, heading: 0 };
    const corner = exitSpot(st, 'buggy', (x, z) => Math.abs(x) > 1 && Math.abs(z) > 1)!;
    expect(corner).not.toBeNull();
    const far = exitSpot(st, 'crab', (x, z) => Math.hypot(x, z) > 5)!;
    expect(Math.hypot(far.x, far.z)).toBeGreaterThan(5);
  });
});
