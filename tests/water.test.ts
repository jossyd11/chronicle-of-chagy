import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { FALLS, PulseEmitter, arcAt, fallSpeed, fallTime, waterLayout, wetAt } from '../src/core/water';
import { getTerrain } from '../src/core/terrain';
import { WATER } from '../src/core/terrain/terrainConfig';

describe('falls maths', () => {
  it('the arc lands exactly the drop below the lip after fallTime', () => {
    fc.assert(fc.property(fc.double({ min: 0.5, max: 40, noNaN: true }), (drop) => {
      const a = arcAt(fallTime(drop));
      expect(a.down).toBeCloseTo(drop, 6);
      expect(a.out).toBeCloseTo(FALLS.lipSpeed * fallTime(drop), 6);
    }));
  });

  it('water speeds up as it falls, starting at the lip speed', () => {
    expect(fallSpeed(0)).toBeCloseTo(FALLS.lipSpeed, 9);
    fc.assert(fc.property(fc.double({ min: 0, max: 5, noNaN: true }), fc.double({ min: 0.001, max: 1, noNaN: true }), (t, d) => {
      expect(fallSpeed(t + d)).toBeGreaterThan(fallSpeed(t));
    }));
  });

  it('bad input is harmless', () => {
    expect(fallTime(-3)).toBe(0);
    expect(arcAt(-1)).toEqual({ out: 0, down: 0 });
  });
});

describe('pulse emitter', () => {
  it('averages its rate over time (within 5%) and never emits for bad dt', () => {
    fc.assert(fc.property(fc.double({ min: 5, max: 200, noNaN: true }), fc.integer({ min: 1, max: 1e6 }), (rate, seed) => {
      const e = new PulseEmitter(rate, seed);
      let n = 0;
      for (let i = 0; i < 60 * 60; i++) n += e.step(1 / 60);
      expect(n / 60).toBeGreaterThan(rate * 0.95);
      expect(n / 60).toBeLessThan(rate * 1.05);
      expect(e.step(NaN) + e.step(-1) + e.step(0) + e.step(Infinity)).toBe(0);
    }), { numRuns: 30 });
  });

  it('gives the same total at 30 and 144 fps', () => {
    const run = (fps: number) => { const e = new PulseEmitter(80, 3); let n = 0; for (let i = 0; i < fps * 30; i++) n += e.step(1 / fps); return n; };
    expect(Math.abs(run(30) - run(144))).toBeLessThanOrEqual(2);
  });

  it('pulses: the rate really swings between quiet and busy', () => {
    let lo = Infinity, hi = 0;
    for (let t = 0; t < 30; t += 0.01) { const v = PulseEmitter.envelope(t); lo = Math.min(lo, v); hi = Math.max(hi, v); expect(v).toBeGreaterThanOrEqual(0); }
    expect(lo).toBeLessThan(0.6);
    expect(hi).toBeGreaterThan(1.8);
  });
});

describe('water layout on the real map', () => {
  const L = waterLayout(getTerrain());

  it('the falls land inside the pool, in water at least half a metre deep', () => {
    expect(Math.hypot(L.impact.x - L.pool.x, L.impact.z - L.pool.z)).toBeLessThan(L.pool.r);
    expect(L.pool.y - getTerrain().heightAt(L.impact.x, L.impact.z)).toBeGreaterThan(0.5);
  });

  it('the lip is on the Mesa top and the water leaves it heading off the cliff', () => {
    expect(L.lip.y).toBeGreaterThan(7);
    expect(Math.hypot(L.dir.x, L.dir.z)).toBeCloseTo(1, 6);
    expect(getTerrain().heightAt(L.lip.x + L.dir.x * 2, L.lip.z + L.dir.z * 2)).toBeLessThan(L.lip.y - 3);
  });

  it('wetness is in [0, 1], soaked right behind the falls and dry far away', () => {
    fc.assert(fc.property(fc.double({ min: -130, max: 130, noNaN: true }), fc.double({ min: -130, max: 130, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }), (x, z, j) => {
      const w = wetAt(L, x, getTerrain().heightAt(x, z), z, j);
      expect(w).toBeGreaterThanOrEqual(0);
      expect(w).toBeLessThanOrEqual(1);
    }), { numRuns: 200 });
    expect(wetAt(L, L.lip.x, L.lip.y - 4, L.lip.z, 0.5)).toBeGreaterThan(0.8);
    expect(wetAt(L, L.lip.x + 30, 0, L.lip.z - 30, 0.5)).toBe(0);
    expect(wetAt(L, WATER.pool.x + WATER.pool.r + 0.2, WATER.poolLevel + 0.3, WATER.pool.z, 0.5)).toBeGreaterThan(0.5);
  });
});
