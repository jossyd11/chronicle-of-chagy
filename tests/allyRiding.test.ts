import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { AllyRider, AVOID_PROBES, RIDE_CONFIG, avoidSteer, pickVehicle, rideSlot, rideSteer, type RideLeader, type RideVehicle, type RideWorld } from '../src/core/allies/allyRiding';
import { MAX_SPEED, newVehicle, stepVehicle } from '../src/core/vehicle';

const leader = (o: Partial<RideLeader> = {}): RideLeader => ({ x: 0, z: 0, vx: 0, vz: 10, heading: 0, vehicleId: 0, ...o });
const fleet = (): RideVehicle[] => [
  { id: 0, x: 0, z: 0, kind: 'buggy', free: false }, // CHAGY's
  { id: 1, x: 10, z: 2, kind: 'hoverbike', free: true },
  { id: 2, x: 6, z: -3, kind: 'crab', free: true },
  { id: 3, x: 30, z: 0, kind: 'buggy', free: true },
];
const world = (o: Partial<RideWorld> = {}): RideWorld => ({ dt: 0.05, active: true, self: { x: 8, z: 0 }, speed: 0, leader: leader(), vehicles: fleet(), roll: () => 0, ...o });

/** Runs the rider until it reaches a phase (or gives up after n steps). */
function until(r: AllyRider, w: () => RideWorld, phase: string, n = 400): number {
  for (let i = 0; i < n; i++) { r.step(w()); if (r.phase === phase) return i; }
  return -1;
}

describe('ally riding: when a ride starts', () => {
  it('only while the ally is active and CHAGY is driving', () => {
    const r = new AllyRider();
    for (let i = 0; i < 100; i++) r.step(world({ leader: leader({ vehicleId: null }) }));
    expect(r.phase).toBe('foot');
    for (let i = 0; i < 100; i++) r.step(world({ active: false }));
    expect(r.phase).toBe('foot');
    expect(until(r, () => world(), 'approach')).toBeGreaterThanOrEqual(0);
  });

  it('picks the nearest free buggy or hoverbike, never the crab and never CHAGY\'s vehicle', () => {
    expect(pickVehicle(world())!.id).toBe(1);
    const taken = fleet().map((v) => (v.id === 1 ? { ...v, free: false } : v));
    expect(pickVehicle(world({ vehicles: taken }))!.id).toBe(3);
    expect(pickVehicle(world({ vehicles: [{ id: 0, x: 8, z: 0, kind: 'buggy', free: true }], leader: leader({ vehicleId: 0 }) }))).toBeNull();
    expect(pickVehicle(world({ vehicles: [{ id: 5, x: 8, z: 0, kind: 'crab', free: true }] }))).toBeNull();
  });

  it('ignores vehicles out of reach of the ally or far from CHAGY', () => {
    const far: RideVehicle[] = [{ id: 1, x: 8 + RIDE_CONFIG.seekRange + 1, z: 0, kind: 'buggy', free: true }];
    expect(pickVehicle(world({ vehicles: far }))).toBeNull();
    const awayFromLeader: RideVehicle[] = [{ id: 1, x: 8, z: 0, kind: 'buggy', free: true }];
    expect(pickVehicle(world({ vehicles: awayFromLeader, leader: leader({ x: 8 + RIDE_CONFIG.seekFromLeader + 2, z: 0 }) }))).toBeNull();
  });

  it('mounts when within reach, and only one rider can hold a vehicle', () => {
    const r = new AllyRider();
    until(r, () => world(), 'approach');
    expect(r.vehicleId).toBe(1);
    r.step(world({ self: { x: 10, z: 1 } }));
    expect(r.phase).toBe('riding');
    // a second rider sees the vehicle as taken (the game marks it occupied) and picks another
    const taken = fleet().map((v) => (v.id === 1 ? { ...v, free: false } : v));
    const r2 = new AllyRider();
    until(r2, () => world({ vehicles: taken }), 'approach');
    expect(r2.vehicleId).not.toBe(1);
  });

  it('respects the take chance through the supplied roll', () => {
    const r = new AllyRider({ ...RIDE_CONFIG, takeChance: 0.3 });
    for (let i = 0; i < 200; i++) r.step(world({ roll: () => 0.9 }));
    expect(r.phase).toBe('foot');
  });
});

describe('ally riding: every ride ends cleanly', () => {
  const mounted = (): AllyRider => {
    const r = new AllyRider();
    until(r, () => world(), 'approach');
    r.step(world({ self: { x: 10, z: 1 } }));
    expect(r.phase).toBe('riding');
    return r;
  };
  it('when CHAGY gets out, once the vehicle has slowed', () => {
    const r = mounted();
    const s1 = r.step(world({ self: { x: 10, z: 2 }, speed: 12, leader: leader({ vehicleId: null }) }));
    expect(s1.event).toBe('none');
    const s2 = r.step(world({ self: { x: 10, z: 2 }, speed: 1, leader: leader({ vehicleId: null }) }));
    expect(s2).toMatchObject({ event: 'dismount', reason: 'leaderOnFoot', vehicleId: 1 });
    expect(r.phase).toBe('foot');
  });
  it('at once when downed', () => {
    expect(mounted().step(world({ active: false, speed: 15 }))).toMatchObject({ event: 'dismount', reason: 'downed' });
  });
  it('when stuck or left far behind', () => {
    const a = mounted();
    let s = a.step(world({ self: { x: 40, z: -40 }, speed: 0 }));
    for (let i = 0; i < 100 && s.event !== 'dismount'; i++) s = a.step(world({ self: { x: 40, z: -40 }, speed: 0 }));
    expect(s.reason).toBe('stuck');
    const b = mounted();
    for (let i = 0; i < 100 && s.reason !== 'tooFar'; i++) s = b.step(world({ self: { x: 200, z: 0 }, speed: 20 }));
    expect(s.reason).toBe('tooFar');
  });
  it('when the vehicle disappears', () => {
    expect(mounted().step(world({ vehicles: [] }))).toMatchObject({ event: 'dismount', reason: 'lost' });
  });
  it('an approach gives up on timeout or when the vehicle is taken', () => {
    const r = new AllyRider();
    until(r, () => world(), 'approach');
    const taken = fleet().map((v) => (v.id === 1 ? { ...v, free: false } : v));
    expect(r.step(world({ vehicles: taken })).event).toBe('giveUp');
    const t = new AllyRider();
    until(t, () => world(), 'approach');
    let s = t.step(world());
    for (let i = 0; i < 400 && s.event !== 'giveUp'; i++) s = t.step(world());
    expect(s.event).toBe('giveUp');
  });
  it('never gets stuck in a phase: any sequence of worlds keeps the state consistent', () => {
    fc.assert(fc.property(fc.array(fc.record({ active: fc.boolean(), driving: fc.boolean(), x: fc.integer({ min: -80, max: 80 }), speed: fc.integer({ min: 0, max: 26 }), drop: fc.boolean() }), { maxLength: 300 }), (seq) => {
      const r = new AllyRider();
      for (const s of seq) {
        const out = r.step(world({ active: s.active, self: { x: s.x, z: 0 }, speed: s.speed, leader: leader({ vehicleId: s.driving ? 0 : null }), vehicles: s.drop ? [] : fleet() }));
        expect(r.phase === 'foot').toBe(r.vehicleId === null);
        if (out.event === 'mount') expect(out.vehicleId).not.toBe(0);
        if (r.phase !== 'foot') expect(r.vehicleId).not.toBe(0);
      }
    }));
  });
  it('same inputs give the same choices', () => {
    const run = () => { const r = new AllyRider(); const log: string[] = []; for (let i = 0; i < 300; i++) { const s = r.step(world({ self: { x: 10 - i * 0.02, z: 1 }, speed: i % 30 })); log.push(`${s.phase}:${s.vehicleId}:${s.event}`); } return log.join('|'); };
    expect(run()).toBe(run());
  });
});

describe('ally riding: driving', () => {
  it('the slot is beside and behind CHAGY, on the chosen side', () => {
    const L = leader({ x: 0, z: 0, vx: 0, vz: 0.001, heading: 0 });
    const left = rideSlot(L, -1);
    const right = rideSlot(L, 1);
    expect(left.z).toBeLessThan(0);
    expect(right.z).toBeLessThan(0);
    expect(Math.sign(left.x)).not.toBe(Math.sign(right.x));
  });

  it('catches up to the slot beside a CHAGY driving straight, through the real vehicle physics, without passing him', () => {
    for (const startX of [-25, 15]) {
      const st = newVehicle(startX, -20, 0);
      let L = leader({ x: 0, z: 0, vx: 0, vz: 15, heading: 0 });
      let maxAhead = -Infinity;
      for (let i = 0; i < 20 * 20; i++) {
        L = { ...L, z: L.z + L.vz * 0.05 };
        stepVehicle(st, rideSteer(st, L, -1), 0.05);
        if (i > 200) maxAhead = Math.max(maxAhead, st.z - L.z);
      }
      const slot = rideSlot(L, -1);
      expect(Math.hypot(st.x - slot.x, st.z - slot.z)).toBeLessThan(3);
      expect(maxAhead).toBeLessThan(2);
    }
  });

  it('follows CHAGY through a turn and stays near the slot', () => {
    const st = newVehicle(-4, -3, 0);
    let L = leader({ x: 0, z: 0, vx: 0, vz: 14, heading: 0 });
    let worst = 0;
    for (let i = 0; i < 600; i++) {
      const h = Math.min(Math.PI, i * 0.006);
      L = { ...L, heading: h, vx: Math.sin(h) * 14, vz: Math.cos(h) * 14, x: L.x + Math.sin(h) * 14 * 0.05, z: L.z + Math.cos(h) * 14 * 0.05 };
      stepVehicle(st, rideSteer(st, L, -1), 0.05);
      if (i > 120) { const s = rideSlot(L, -1); worst = Math.max(worst, Math.hypot(st.x - s.x, st.z - s.z)); }
    }
    expect(worst).toBeLessThan(9);
  });

  it('brakes to a stop when CHAGY is on foot', () => {
    const st = newVehicle(0, 0, 0);
    st.speed = MAX_SPEED; st.vz = MAX_SPEED;
    for (let i = 0; i < 200; i++) stepVehicle(st, rideSteer(st, leader({ vehicleId: null }), -1), 0.05);
    expect(Math.abs(st.speed)).toBeLessThan(RIDE_CONFIG.dismountSpeed);
  });
});

describe('avoidSteer', () => {
  const st = { x: 0, z: 0, heading: 0 };
  const ahead = { dx: 0, dz: 1, boost: true, handbrake: false };
  // a wall of trees across the road 3..6 m ahead, from x = -2 to x = 4
  const wall = (x: number, z: number): boolean => z > 1.5 && z < 6.5 && x > -2 && x < 4;

  it('leaves a clear line alone', () => {
    expect(avoidSteer(st, ahead, () => false)).toBe(ahead);
  });

  it('swerves to a clear heading when the way ahead is blocked, and drops the boost', () => {
    const out = avoidSteer(st, ahead, wall, 1);
    expect(out).not.toBe(ahead);
    expect(out.boost).toBe(false);
    const h = Math.atan2(out.dx, out.dz);
    for (const r of AVOID_PROBES) expect(wall(Math.sin(h) * r, Math.cos(h) * r)).toBe(false);
    expect(Math.hypot(out.dx, out.dz)).toBeGreaterThan(0.12);
  });

  it('tries the preferred side first', () => {
    const open = (x: number, z: number): boolean => z > 1.5 && Math.abs(x) < 1.5; // a post dead ahead
    const left = Math.atan2(avoidSteer(st, ahead, open, 1).dx, 1);
    const right = Math.atan2(avoidSteer(st, ahead, open, -1).dx, 1);
    expect(left).toBeGreaterThan(0);
    expect(right).toBeLessThan(0);
  });

  it('keeps the input when boxed in, and ignores a released stick', () => {
    expect(avoidSteer(st, ahead, () => true)).toBe(ahead);
    const idle = { dx: 0, dz: 0, boost: false, handbrake: false };
    expect(avoidSteer(st, idle, () => true)).toBe(idle);
  });

  it('always returns a finite stick no longer than the input', () => {
    fc.assert(fc.property(fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }), fc.double({ min: 0.2, max: 1, noNaN: true }), fc.integer({ min: 0, max: 30 }), (h, m, seed) => {
      const inp = { dx: Math.sin(h) * m, dz: Math.cos(h) * m, boost: false, handbrake: false };
      const out = avoidSteer(st, inp, (x, z) => Math.sin(x * 1.3 + seed) * Math.cos(z * 0.7) > 0.3);
      return Number.isFinite(out.dx) && Number.isFinite(out.dz) && Math.hypot(out.dx, out.dz) <= m + 1e-9;
    }));
  });
});
