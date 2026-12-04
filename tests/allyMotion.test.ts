import { describe, expect, it } from 'vitest';
import { AllyMotion, MOTION, planCombat, slotWorld, type MotionWorld } from '../src/core/companion/allyMotion';
import { wrapAngle } from '../src/core/math';

const open: MotionWorld = { walk: (_x, _z, dx, dz) => ({ dx, dz }) };

/** A wall along x = 5 from z = -3 to z = 3: moves that would cross it are stopped at it. */
const wall: MotionWorld = {
  walk(x, z, dx, dz) {
    const nx = x + dx;
    const nz = z + dz;
    if (x < 5 && nx >= 4.6 && Math.abs(nz) < 3) return { dx: Math.max(0, 4.6 - x), dz };
    return { dx, dz };
  },
};

function run(m: AllyMotion, goal: Parameters<AllyMotion['step']>[0], world: MotionWorld, seconds: number, n: Parameters<AllyMotion['step']>[1] = []): number {
  let maxSpeed = 0;
  for (let t = 0; t < seconds; t += 1 / 60) {
    m.step(goal, n, world, 1 / 60);
    maxSpeed = Math.max(maxSpeed, m.speed);
  }
  return maxSpeed;
}

describe('AllyMotion', () => {
  it('accelerates instead of snapping, and settles on the goal without overshooting', () => {
    const m = new AllyMotion(0, 0);
    m.step({ x: 10, z: 0, speed: 5, arrive: 1.5 }, [], open, 1 / 60);
    expect(m.speed).toBeLessThan(1);
    let maxX = 0;
    for (let i = 0; i < 300; i++) { m.step({ x: 10, z: 0, speed: 5, arrive: 1.5 }, [], open, 1 / 60); maxX = Math.max(maxX, m.x); }
    expect(Math.abs(m.x - 10)).toBeLessThan(0.2);
    expect(maxX).toBeLessThan(10.3);
    expect(m.speed).toBeLessThan(0.3);
  });

  it('never moves faster than its cruise speed by much', () => {
    const m = new AllyMotion(0, 0);
    expect(run(m, { x: 50, z: 30, speed: 5.4, arrive: 1.5 }, open, 3)).toBeLessThanOrEqual(5.4 * 1.15 + 1e-6);
  });

  it('turns at a limited rate, and faces a target while moving sideways', () => {
    const m = new AllyMotion(0, 0, 0);
    m.step({ x: 0, z: -10, speed: 5, arrive: 1 }, [], open, 1 / 60);
    // one tick cannot swing it round
    expect(Math.abs(wrapAngle(m.heading))).toBeLessThan(MOTION.faceTurnRate / 60 + 1e-6);
    run(m, { x: 10, z: 0, speed: 4, arrive: 1, face: { x: 0, z: 10 } }, open, 1.5);
    expect(Math.abs(wrapAngle(m.heading - Math.atan2(0 - m.x, 10 - m.z)))).toBeLessThan(0.05);
  });

  it('keeps clear of neighbours', () => {
    const m = new AllyMotion(0, 0);
    run(m, { x: 0, z: 0, speed: 5, arrive: 1 }, open, 1, [{ x: 0.3, z: 0, clear: 1.6 }]);
    expect(Math.hypot(m.x - 0.3, m.z)).toBeGreaterThan(1.05);
  });

  it('notices a wall and feels its way round it', () => {
    const m = new AllyMotion(0, 0);
    run(m, { x: 10, z: 0, speed: 5, arrive: 1 }, wall, 8);
    expect(m.x).toBeGreaterThan(8);
  });

  it('a lunge covers ground fast, stops short of the target and then ends', () => {
    const m = new AllyMotion(0, 0);
    m.lunge(3, 0, 1);
    let peak = 0;
    for (let i = 0; i < 30; i++) { m.step({ x: m.x, z: m.z, speed: 0, arrive: 1 }, [], open, 1 / 60); peak = Math.max(peak, m.speed); }
    expect(peak).toBeGreaterThan(MOTION.lungeSpeed * 0.9);
    expect(m.x).toBeLessThanOrEqual(2.05);
    expect(m.x).toBeGreaterThan(1.5);
  });

  it('ignores bad time steps', () => {
    const m = new AllyMotion(1, 2);
    m.step({ x: 9, z: 9, speed: 5, arrive: 1 }, [], open, Number.NaN);
    m.step({ x: 9, z: 9, speed: 5, arrive: 1 }, [], open, -1);
    expect([m.x, m.z]).toEqual([1, 2]);
  });
});

describe('planCombat', () => {
  const style = { near: 6, far: 11, melee: false };
  const base = { target: { x: 0, z: 0, r: 0.6 }, style, side: 1, strikeReady: false, sees: true, time: 0, speed: 5 };

  it('a ranged ally backs off from a target inside its band', () => {
    const g = planCombat({ ...base, self: { x: 2, z: 0 } });
    expect(Math.hypot(g.x, g.z)).toBeGreaterThan(6);
    expect(g.face).toEqual({ x: 0, z: 0 });
  });

  it('a ranged ally in its band drifts sideways but stays in the band', () => {
    const g = planCombat({ ...base, self: { x: 9, z: 0 } });
    expect(Math.hypot(g.x, g.z)).toBeCloseTo(9, 5);
    expect(Math.abs(g.z)).toBeGreaterThan(1);
  });

  it('allies on opposite sides circle opposite ways', () => {
    const a = planCombat({ ...base, self: { x: 9, z: 0 }, side: 1 });
    const b = planCombat({ ...base, self: { x: 9, z: 0 }, side: -1 });
    expect(Math.sign(a.z)).toBe(-Math.sign(b.z));
  });

  it('with no clear shot it swings wider to find one', () => {
    const seen = planCombat({ ...base, self: { x: 9, z: 0 } });
    const blind = planCombat({ ...base, self: { x: 9, z: 0 }, sees: false });
    expect(Math.abs(Math.atan2(blind.z, blind.x))).toBeGreaterThan(Math.abs(Math.atan2(seen.z, seen.x)));
  });

  it('a striker with the strike ready closes to touch', () => {
    const g = planCombat({ ...base, self: { x: 9, z: 0 }, style: { near: 0, far: 0, melee: true }, strikeReady: true });
    expect(Math.hypot(g.x, g.z)).toBeCloseTo(1.5, 5);
  });
});

describe('slotWorld', () => {
  it('slots behind the leader stay behind as the leader turns', () => {
    for (const h of [0, 1, 2.5, -2]) {
      const s = slotWorld({ x: 0, z: 0 }, h, { x: 0, z: 3 });
      expect(s.x * Math.sin(h) + s.z * Math.cos(h)).toBeCloseTo(-3, 5);
    }
  });
});
