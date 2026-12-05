import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { buildTerrain } from '../src/core/terrain/buildTerrain';
import { reachable, moveOnTerrain } from '../src/core/terrain/walk';
import { lineOfSight, rayTerrain } from '../src/core/terrain/sight';
import { MESA_TERRAIN, MOUNTAINS, WALK } from '../src/core/terrain/terrainConfig';
import { LAIR, START, WORLD_HALF, regionWeights } from '../src/core/map';

const hf = buildTerrain();
const cellIndex = (x: number, z: number): number => Math.round((z + hf.half) / hf.cell) * hf.n + Math.round((x + hf.half) / hf.cell);
const worldPoint = fc.record({ x: fc.double({ min: -WORLD_HALF, max: WORLD_HALF, noNaN: true }), z: fc.double({ min: -WORLD_HALF, max: WORLD_HALF, noNaN: true }) });

describe('heightfield (G3, G5)', () => {
  it('is flat (exactly 0) outside every feature patch, and finite everywhere', () => {
    fc.assert(fc.property(worldPoint, ({ x, z }) => {
      const h = hf.heightAt(x, z);
      expect(Number.isFinite(h)).toBe(true);
      if (!hf.inPatch(x, z, 1.5)) expect(h).toBe(0);
    }), { numRuns: 2000 });
  });

  it('bakes the same world every time', () => {
    const again = buildTerrain();
    expect(again.data).toEqual(hf.data);
  });
});

describe('features (T1 to T4, T6)', () => {
  it('has three mountains; the tallest is over 30 m with a snow line, and every summit platform is at least 6 m across and flat', () => {
    expect(hf.summits.length).toBe(MOUNTAINS.length);
    expect(MOUNTAINS.length).toBe(3);
    const tallest = [...hf.summits].sort((a, b) => b.y - a.y)[0];
    expect(tallest.y).toBeGreaterThan(30);
    expect(tallest.snowLine).not.toBeNull();
    for (const s of hf.summits) {
      expect(s.r * 2).toBeGreaterThanOrEqual(6);
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) {
        expect(Math.abs(hf.heightAt(s.x + Math.sin(a) * 3, s.z + Math.cos(a) * 3) - s.y)).toBeLessThan(0.6);
      }
    }
  });

  it('every summit and the Mesa top can be reached on foot from the start (T2, T4)', () => {
    const seen = reachable(hf, START.x, START.z);
    for (const s of hf.summits) expect(seen[cellIndex(s.x, s.z)]).toBe(1);
    expect(seen[cellIndex(MESA_TERRAIN.x, MESA_TERRAIN.z)]).toBe(1);
  });

  it('every trail rises from flat ground to its summit and never gets steeper than the walk limit', () => {
    for (const t of hf.trails) {
      const s = hf.summits.find((q) => q.id === t.id)!;
      expect(t.points[0].y).toBe(0);
      expect(t.points[t.points.length - 1].y).toBeCloseTo(s.y, 3);
      for (let i = 1; i < t.points.length; i++) {
        const a = t.points[i - 1];
        const b = t.points[i];
        expect(Math.abs(b.y - a.y) / Math.hypot(b.x - a.x, b.z - a.z)).toBeLessThanOrEqual(WALK.maxSlope);
      }
    }
  });

  it('the Mesa is a real plateau with sheer walls: its north face is a cliff', () => {
    expect(hf.heightAt(MESA_TERRAIN.x, MESA_TERRAIN.z)).toBeGreaterThan(MESA_TERRAIN.height - 1);
    let cliffs = 0;
    for (let x = MESA_TERRAIN.x - 12; x <= MESA_TERRAIN.x + 12; x += 2) {
      let steepest = 0;
      for (let dz = -3; dz <= 3; dz += 0.25) steepest = Math.max(steepest, hf.slopeAt(x, MESA_TERRAIN.z - MESA_TERRAIN.hd + dz));
      if (steepest > WALK.cliffSlope) cliffs++;
    }
    expect(cliffs).toBeGreaterThan(8);
  });

  it('never raises ground inside the city, campus, dome, Rustworks, winter or the lair (T6)', () => {
    for (let j = 0; j < hf.n; j++) {
      for (let i = 0; i < hf.n; i++) {
        if (Math.abs(hf.data[j * hf.n + i]) <= 0.05) continue;
        const x = hf.coord(i);
        const z = hf.coord(j);
        const w = regionWeights(x, z);
        expect(Math.max(w.city, w.campus, w.dome, w.industrial, w.winter)).toBeLessThan(0.2);
        expect(Math.hypot(x - LAIR.x, z - LAIR.z)).toBeGreaterThan(LAIR.r + 6);
      }
    }
  });
});

describe('walking (M2)', () => {
  const nearMountain = fc.record({
    m: fc.constantFrom(...MOUNTAINS),
    a: fc.double({ min: 0, max: Math.PI * 2, noNaN: true }),
    r: fc.double({ min: 0, max: 1.1, noNaN: true }),
    dir: fc.double({ min: 0, max: Math.PI * 2, noNaN: true }),
    len: fc.double({ min: 0.01, max: 0.4, noNaN: true }),
  });

  it('a move never climbs steeper than the walk limit', () => {
    fc.assert(fc.property(nearMountain, ({ m, a, r, dir, len }) => {
      const x = m.x + Math.sin(a) * r * m.radius;
      const z = m.z + Math.cos(a) * r * m.radius;
      const mv = moveOnTerrain(hf, x, z, Math.sin(dir) * len, Math.cos(dir) * len);
      const d = Math.hypot(mv.dx, mv.dz);
      const rise = hf.heightAt(x + mv.dx, z + mv.dz) - hf.heightAt(x, z);
      if (d > 1e-6 && rise > 0) expect(rise / d).toBeLessThanOrEqual(WALK.maxSlope + 1e-9);
      expect(d).toBeLessThanOrEqual(len + 1e-9);
    }), { numRuns: 3000 });
  });

  it('on flat ground every move passes unchanged', () => {
    const mv = moveOnTerrain(hf, START.x, START.z, 0.3, -0.2);
    expect(mv).toEqual({ dx: 0.3, dz: -0.2 });
  });
});

describe('sight (C1, C3)', () => {
  it('a peak blocks the view between its opposite feet; open ground does not', () => {
    const m = MOUNTAINS[0];
    expect(lineOfSight(hf, m.x - m.radius * 1.3, 1.2, m.z, m.x + m.radius * 1.3, 1.2, m.z)).toBe(false);
    expect(lineOfSight(hf, 0, 1.2, 80, 20, 1.2, 60)).toBe(true);
  });

  it('from the edge of every summit platform, open ground far below is visible in most directions', () => {
    for (const s of hf.summits) {
      let clear = 0;
      const dirs = 16;
      for (let k = 0; k < dirs; k++) {
        const a = (k / dirs) * Math.PI * 2;
        const ex = s.x + Math.sin(a) * s.r;
        const ez = s.z + Math.cos(a) * s.r;
        const tx = s.x + Math.sin(a) * 70;
        const tz = s.z + Math.cos(a) * 70;
        if (lineOfSight(hf, ex, s.y + 1.6, ez, tx, hf.heightAt(tx, tz) + 1.2, tz)) clear++;
      }
      expect(clear).toBeGreaterThanOrEqual(dirs / 2);
    }
  });

  it('a downward ray lands on the ground height', () => {
    fc.assert(fc.property(fc.constantFrom(...MOUNTAINS), fc.double({ min: -15, max: 15, noNaN: true }), fc.double({ min: -15, max: 15, noNaN: true }), (m, ox, oz) => {
      const x = m.x + ox;
      const z = m.z + oz;
      const t = rayTerrain(hf, x, 80, z, 0, -1, 0, 200);
      expect(t).not.toBeNull();
      expect(80 - t!).toBeCloseTo(hf.heightAt(x, z), 1);
    }), { numRuns: 300 });
  });
});
