import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { ColliderGrid } from '../src/core/colliders';
import { SHOT, burnAlong, easeAim, shotSlope, traceShot, type ShotWorld } from '../src/core/combat/aimSolve';

const flat = (): number => 0;

describe('shot slope', () => {
  it('flat-ground combat is unchanged: small rises fire level (golden values)', () => {
    // the old rule: |k| * min(reach, 12) < 0.45 snaps to 0
    expect(shotSlope(0, 30)).toBe(0);
    expect(shotSlope(0.03, 30)).toBe(0);
    expect(shotSlope(-0.037, 50)).toBe(0);
    expect(shotSlope(0.2, 30)).toBeCloseTo(0.2, 9);
    expect(shotSlope(-1.4, 30)).toBeCloseTo(-1.4, 9);
  });

  it('fires down a cliff the old ±2.5 limit could not reach, up to about 80 degrees', () => {
    expect(shotSlope(-3.21, 40)).toBeCloseTo(-3.21, 9);
    expect(shotSlope(-20, 40)).toBe(-SHOT.slopeMax);
    expect(shotSlope(20, 40)).toBe(SHOT.slopeMax);
    expect(Math.atan(SHOT.slopeMax) * 180 / Math.PI).toBeGreaterThan(79);
    expect(shotSlope(Number.NaN, 10)).toBe(0);
  });
});

describe('3D colliders', () => {
  const g = new ColliderGrid();
  g.addBox({ x: 0, z: 20, hw: 5, hd: 5, h: 10 }); // a 10 m building
  g.addCircle({ x: 0, z: 40, r: 1, h: 1 }); // a 1 m rock
  g.addCircle({ x: 0, z: 60, r: 1 }); // no height: blocks at any height
  it('a bullet over a rock or a roof flies on; inside them it stops', () => {
    expect(g.blockedAt(0, 0.5, 40, 0.05)).toBe(true);
    expect(g.blockedAt(0, 1.6, 40, 0.05)).toBe(false);
    expect(g.blockedAt(0, 9, 20, 0.05)).toBe(true);
    expect(g.blockedAt(0, 11, 20, 0.05)).toBe(false);
    expect(g.blockedAt(0, 500, 60, 0.05)).toBe(true);
  });

  it('a shot over a building hits a target behind and below it', () => {
    // a target 50 m out at 1 m, behind the 10 m building (z 15..25) and past the 1 m rock (z 40)
    // from 14 m up the line is at 14 - 13/50*15 = 10.1 m entering the roof, 7.5 m leaving: blocked
    expect(g.rayHit3d(0, 14, 0, 0, 1, (1 - 14) / 50, 50)).not.toBeNull();
    // from 40 m up it is 20 m over the roof and 9 m over the rock: a clear shot
    expect(g.rayHit3d(0, 40, 0, 0, 1, (1 - 40) / 50, 50)).toBeNull();
  });

  it('comes down onto a roof and is stopped where it meets it', () => {
    const t = g.rayHit3d(0, 14, 0, 0, 1, -0.2, 40)!;
    // enters the column at z 15 at y 11 (above), drops to 10 at z 20
    expect(t).toBeCloseTo(20, 4);
  });

  it('keeps the old 2D answers for movement', () => {
    expect(g.rayHit(0, 0, 0, 1, 100)).toBeCloseTo(15, 4);
    expect(g.blocked(0, 40, 0.05)).toBe(true);
  });

  it('never reports a hit beyond the ray or before its start', () => {
    fc.assert(fc.property(fc.double({ min: -30, max: 30, noNaN: true }), fc.double({ min: 0, max: 40, noNaN: true }), fc.double({ min: -6, max: 6, noNaN: true }), fc.double({ min: 1, max: 90, noNaN: true }), (x, y, slope, len) => {
      const t = g.rayHit3d(x, y, -10, 0, 1, slope, len);
      return t === null || (t >= 0 && t <= len + 1e-9);
    }));
  });
});

describe('traceShot and burns', () => {
  const g = new ColliderGrid();
  g.addBox({ x: 0, z: 20, hw: 2, hd: 2, h: 3 });
  // a ridge 2 m high from z 30 to 34
  const ground = (_x: number, z: number): number => (z > 30 && z < 34 ? 2 : 0);
  const w: ShotWorld = {
    prop: (ox, oy, oz, dx, dz, s, l) => g.rayHit3d(ox, oy, oz, dx, dz, s, l),
    terrain: (ox, oy, oz, dx, dz, s, l) => {
      for (let t = 0.1; t <= l; t += 0.1) if (oy + s * t < ground(ox + dx * t, oz + dz * t)) return t;
      return null;
    },
  };
  it('stops at the prop, or the ridge, or flies its full reach', () => {
    expect(traceShot(0, 1.2, 0, 0, 1, 0, 60, w).stop).toBe('prop');
    const over = traceShot(0, 4, 0, 0, 1, 0, 60, w);
    expect(over.stop).toBe('none');
    expect(over.len).toBe(60);
    const ridge = traceShot(3, 1.2, 0, 0, 1, 0, 60, w);
    expect(ridge.stop).toBe('terrain');
    expect(ridge.len).toBeGreaterThan(29.9);
    expect(ridge.len).toBeLessThan(30.3);
  });

  it('a beam fired off a summit scorches only where it nears the ground', () => {
    // from 20 m up, sloping down to land 40 m out
    const d = burnAlong(0, 20, 0, 0, 1, -0.5, 40, flat, 1.4, 1.7, true);
    expect(d.length).toBeGreaterThan(0);
    for (const t of d) expect(20 - 0.5 * t).toBeLessThan(SHOT.burnBand + 1e-9);
    // a level beam at 1.2 m on flat ground still burns all along (as before)
    const level = burnAlong(0, 1.1, 0, 0, 1, 0, 20, flat, 1.4, 1.7, true);
    expect(level.length).toBeGreaterThanOrEqual(11);
  });
});

describe('easeAim', () => {
  it('follows small moves at once and eases big jumps', () => {
    const cur = { x: 0, y: 1, z: 10 };
    easeAim(cur, { x: 0.5, y: 1, z: 10 }, 1 / 60);
    expect(cur.x).toBe(0.5);
    easeAim(cur, { x: 0.5, y: 30, z: 200 }, 1 / 60);
    expect(cur.y).toBeGreaterThan(1);
    expect(cur.y).toBeLessThan(30);
    for (let i = 0; i < 120; i++) easeAim(cur, { x: 0.5, y: 30, z: 200 }, 1 / 60);
    expect(cur.y).toBeCloseTo(30, 3);
  });
});
