import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { FireField, CellState, FIRE, WIND, maxFireLifetime, reachFor, fuelAt, type FireGround } from '../src/core/fire';
import { buildTerrain } from '../src/core/terrain/buildTerrain';
import { CITY_BOX, WINTER } from '../src/core/map';
import { WATER } from '../src/core/terrain/terrainConfig';

/** A small flat test field: 96 x 96 cells over ±24 m (0.5 m cells), full fuel unless `fuel` says otherwise. */
function ground(fuel: (x: number, z: number) => number = () => 1, size = 96, half = 24): FireGround {
  const n = size * size;
  const baseFuel = new Float32Array(n);
  const height = new Float32Array(n);
  const cell = (half * 2) / size;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) baseFuel[j * size + i] = fuel(-half + (i + 0.5) * cell, -half + (j + 0.5) * cell);
  return { size, half, baseFuel, height };
}

function run(f: FireField, seconds: number, dt = 1 / 30, weather = {}): void {
  for (let t = 0; t < seconds; t += dt) f.step(dt, weather);
}

function inRange(f: FireField, g: FireGround): boolean {
  for (let k = 0; k < f.heat.length; k++) {
    const h = f.heat[k], u = f.fuel[k], c = f.char[k];
    if (!(h >= 0 && h <= 1 && u >= 0 && u <= g.baseFuel[k] + 1e-6 && c >= 0 && c <= 1)) return false;
  }
  return true;
}

const coord = fc.double({ min: -14, max: 14, noNaN: true });
const radius = fc.double({ min: 0.3, max: 3.5, noNaN: true });
const heatArb = fc.double({ min: 0.05, max: 1, noNaN: true });

describe('fire field: ranges and termination', () => {
  it('keeps heat, fuel and char in [0, 1] (fuel never above the grown level) under any ignitions and frame times', () => {
    fc.assert(fc.property(
      fc.array(fc.record({ x: coord, z: coord, r: radius, h: heatArb }), { minLength: 1, maxLength: 5 }),
      fc.array(fc.oneof(fc.double({ min: 0, max: 0.5, noNaN: true }), fc.constantFrom(NaN, -1, Infinity, 0, 1e9)), { minLength: 20, maxLength: 80 }),
      fc.integer({ min: 0, max: 1e6 }),
      (fires, dts, seed) => {
        const g = ground();
        const f = new FireField(g, seed);
        for (const b of fires) f.ignite(b.x, b.z, b.r, b.h);
        for (const dt of dts) f.step(dt, { rain: 0 });
        expect(inRange(f, g)).toBe(true);
        expect(f.burningCount).toBeGreaterThanOrEqual(0);
      },
    ), { numRuns: 60 });
  });

  it('always ends: every cell is plain grass again within the configured lifetime', () => {
    fc.assert(fc.property(coord, coord, radius, heatArb, fc.integer({ min: 0, max: 1e6 }), (x, z, r, h, seed) => {
      const g = ground();
      const f = new FireField(g, seed);
      f.ignite(x, z, r, h);
      run(f, maxFireLifetime(reachFor(3.5, 1), 3.5), 1 / 15);
      expect(f.activeCount).toBe(0);
      expect(f.burningCount).toBe(0);
      for (let k = 0; k < f.heat.length; k++) {
        expect(f.heat[k]).toBe(0);
        expect(f.char[k]).toBe(0);
        expect(f.fuel[k]).toBe(g.baseFuel[k]);
      }
    }), { numRuns: 12 });
  });

  it('embers fade to exactly zero (no glowing floor)', () => {
    const f = new FireField(ground(), 3);
    f.ignite(0, 0, 2, 1);
    run(f, FIRE.burnTime[1] * 6 + FIRE.emberTime[1] + 2);
    let hot = 0;
    for (let k = 0; k < f.heat.length; k++) if (f.heat[k] !== 0) hot++;
    expect(hot).toBe(0);
    // ...while the scar is still there
    let charred = 0;
    for (let k = 0; k < f.char.length; k++) if (f.char[k] > 0.5) charred++;
    expect(charred).toBeGreaterThan(20);
  });

  it('ignores garbage input', () => {
    const f = new FireField(ground(), 1);
    expect(f.ignite(NaN, 0, 1, 1)).toBe(0);
    expect(f.ignite(0, Infinity, 1, 1)).toBe(0);
    expect(f.ignite(0, 0, NaN, 1)).toBe(0);
    expect(f.ignite(0, 0, 1, 0)).toBe(0);
    expect(f.ignite(500, 500, 1, 1)).toBe(0);
    const v = f.version;
    f.step(1e9);
    expect(f.version - v).toBeLessThanOrEqual(FIRE.maxTicksPerStep);
  });
});

describe('fire field: where fire may go', () => {
  it('never spreads onto zero-fuel ground (water, snow, rock) and cannot cross it', () => {
    // a 3 m strip of water at x in [2, 5]; grass both sides
    const g = ground((x) => (x > 2 && x < 5 ? 0 : 1));
    fc.assert(fc.property(fc.integer({ min: 0, max: 1e6 }), fc.double({ min: -10, max: -3, noNaN: true }), (seed, x0) => {
      const f = new FireField(g, seed);
      f.ignite(x0, 0, 3, 1);
      for (let s = 0; s < 40 * 30; s++) {
        f.step(1 / 30);
        if (s % 15 !== 0) continue;
        for (let a = 0; a < f.activeCount; a++) {
          const k = f.active[a];
          expect(g.baseFuel[k]).toBeGreaterThan(0);
          expect(f.cellX(k)).toBeLessThan(2);
        }
      }
    }), { numRuns: 8 });
  });

  it('hits below the scorch threshold never burn or spread beyond their footprint', () => {
    fc.assert(fc.property(coord, coord, radius, fc.double({ min: 0.05, max: FIRE.scorchBelow - 0.01, noNaN: true }), (x, z, r, h) => {
      const f = new FireField(ground(), 9);
      f.ignite(x, z, r, h);
      for (let s = 0; s < 120; s++) {
        f.step(1 / 30);
        expect(f.burningCount).toBe(0);
        for (let a = 0; a < f.activeCount; a++) {
          const k = f.active[a];
          expect(f.state[k]).not.toBe(CellState.Burning);
          expect(Math.hypot(f.cellX(k) - x, f.cellZ(k) - z)).toBeLessThanOrEqual(r * 1.2 + f.cell);
        }
      }
    }), { numRuns: 40 });
  });

  it('spreads mostly downwind, and no further than its reach', () => {
    const f = new FireField(ground(), 5);
    f.ignite(0, 0, 2, 1);
    let sx = 0, sz = 0, n = 0, far = 0;
    const reach = reachFor(2, 1);
    for (let s = 0; s < 30 * 30; s++) f.step(1 / 30);
    for (let k = 0; k < f.char.length; k++) {
      if (f.char[k] <= 0.5) continue;
      const x = f.cellX(k), z = f.cellZ(k);
      sx += x; sz += z; n++;
      far = Math.max(far, Math.hypot(x, z));
    }
    expect(n).toBeGreaterThan(30);
    // the burn's centre of mass moved downwind
    expect((sx / n) * WIND.x + (sz / n) * WIND.z).toBeGreaterThan(0.4);
    expect(far).toBeLessThanOrEqual(2 * 1.2 + reach + 1);
  });

  it('rain puts fires out: less ground burns and the flames end sooner', () => {
    const burnt = (weather: object): [number, number] => {
      const f = new FireField(ground(), 11);
      f.ignite(0, 0, 2.5, 1);
      let flames = 0;
      for (let s = 0; s < 20 * 30; s++) { f.step(1 / 30, weather); if (f.burningCount > 0) flames = s; }
      let n = 0;
      for (let k = 0; k < f.char.length; k++) if (f.char[k] > 0.5) n++;
      return [n, flames];
    };
    const [dry, dryT] = burnt({});
    const [wet, wetT] = burnt({ rain: 1 });
    const [snowy] = burnt({ snow: 0.8, settled: 0.5 });
    expect(wet).toBeLessThan(dry * 0.6);
    expect(wetT).toBeLessThan(dryT);
    expect(snowy).toBeLessThan(dry * 0.6);
  });
});

describe('fire field: determinism and reset', () => {
  it('same seed, same inputs, same fire', () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: 1e6 }), coord, coord, (seed, x, z) => {
      const a = new FireField(ground(), seed);
      const b = new FireField(ground(), seed);
      a.ignite(x, z, 2.2, 1);
      b.ignite(x, z, 2.2, 1);
      run(a, 6);
      run(b, 6);
      expect(a.heat).toEqual(b.heat);
      expect(a.char).toEqual(b.char);
      expect(a.fuel).toEqual(b.fuel);
    }), { numRuns: 10 });
  });

  it('gives the same result at 20 fps and at 144 fps (fixed step)', () => {
    const a = new FireField(ground(), 4);
    const b = new FireField(ground(), 4);
    a.ignite(1, 1, 2, 1);
    b.ignite(1, 1, 2, 1);
    for (let i = 0; i < 6 * 20; i++) a.step(1 / 20);
    for (let i = 0; i < 6 * 144; i++) b.step(1 / 144);
    // within a tick of each other: same cells burnt
    let diff = 0;
    for (let k = 0; k < a.char.length; k++) if ((a.char[k] > 0.5) !== (b.char[k] > 0.5)) diff++;
    expect(diff).toBeLessThan(12);
  });

  it('reset clears everything and reports the cleared cells', () => {
    const g = ground();
    const f = new FireField(g, 2);
    f.ignite(0, 0, 3, 1);
    run(f, 2);
    const before = f.activeCount;
    f.reset();
    expect(f.activeCount).toBe(0);
    expect(f.clearedCount).toBeGreaterThanOrEqual(before);
    expect(inRange(f, g)).toBe(true);
    for (let k = 0; k < f.char.length; k++) expect(f.char[k]).toBe(0);
    f.ackCleared();
    expect(f.clearedCount).toBe(0);
  });

  it('respects the burning-cell cap', () => {
    const f = new FireField(ground(() => 1, 256, 64), 8);
    for (let i = 0; i < 60; i++) f.ignite(-60 + (i % 10) * 12, -60 + Math.floor(i / 10) * 20, 6, 1);
    for (let s = 0; s < 90; s++) { f.step(1 / 30); expect(f.burningCount).toBeLessThanOrEqual(FIRE.maxBurning); }
  });
});

describe('fuel map on the real world', () => {
  const hf = buildTerrain();
  it('has grass fuel on the savanna and none on water, city streets or Pure Winter', () => {
    expect(fuelAt(hf, 50, 20)).toBeGreaterThan(0.5);
    expect(fuelAt(hf, -40, 20)).toBeGreaterThan(0.5);
    expect(fuelAt(hf, (CITY_BOX.x0 + CITY_BOX.x1) / 2, (CITY_BOX.z0 + CITY_BOX.z1) / 2)).toBe(0);
    expect(fuelAt(hf, WINTER.x, WINTER.z)).toBe(0);
    expect(fuelAt(hf, WATER.pool.x, WATER.pool.z)).toBe(0);
    expect(fuelAt(hf, 0, 140)).toBe(0);
  });

  it('is always in [0, 1]', () => {
    fc.assert(fc.property(fc.double({ min: -135, max: 135, noNaN: true }), fc.double({ min: -135, max: 135, noNaN: true }), (x, z) => {
      const f = fuelAt(hf, x, z);
      expect(f >= 0 && f <= 1).toBe(true);
    }), { numRuns: 3000 });
  });
});
