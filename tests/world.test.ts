import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { CAMPUS, CITY_BOX, DOME, START, WORLD_HALF, generateLayout, regionAt, regionWeights } from '../src/core/map';
import { ColliderGrid } from '../src/core/colliders';
import { DAY_LENGTH, gradeAtPhase, nightness, phaseAt } from '../src/core/daynight';
import { BOOST_SPEED, newVehicle, stepVehicle } from '../src/core/vehicle';
import { Rng } from '../src/core/rng';
import { newPed, stepPed } from '../src/core/crowd';
import { ThreatDirector, tierFor, TIER_KILLS } from '../src/core/threat';
import { Weather, stormAt } from '../src/core/weather';

describe('P13 world layout', () => {
  const layout = generateLayout(2026);
  it('is deterministic for a seed', () => {
    expect(generateLayout(2026)).toEqual(layout);
  });
  it('keeps every prop inside the world and the start zone clear', () => {
    for (const c of layout.circles) {
      expect(Math.abs(c.x)).toBeLessThanOrEqual(WORLD_HALF);
      expect(Math.abs(c.z)).toBeLessThanOrEqual(WORLD_HALF);
      expect(Math.hypot(c.x - START.x, c.z - START.z)).toBeGreaterThan(c.r + 5);
    }
  });
  it('leaves the Mend Dome empty and puts the start in the campus', () => {
    for (const c of layout.circles) expect(Math.hypot(c.x - DOME.x, c.z - DOME.z)).toBeGreaterThan(DOME.r);
    expect(regionAt(START.x, START.z)).toBe('campus');
    expect(regionAt(DOME.x, DOME.z)).toBe('dome');
    expect(regionAt(0, (CITY_BOX.z0 + CITY_BOX.z1) / 2 - 10)).toBe('city');
  });
  it('provides enough to find and meet', () => {
    expect(layout.pizzas.length).toBeGreaterThanOrEqual(10);
    expect(layout.camps.length).toBeGreaterThanOrEqual(8);
    expect(layout.vehicles.length).toBeGreaterThanOrEqual(4);
    expect(layout.buildings.length).toBeGreaterThan(20);
  });
  it('region weights stay within 0..1', () => {
    fc.assert(fc.property(fc.double({ min: -150, max: 150, noNaN: true }), fc.double({ min: -150, max: 150, noNaN: true }), (x, z) => {
      const w = regionWeights(x, z);
      for (const v of [w.campus, w.city, w.coast, w.dome]) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
      expect(Math.hypot(CAMPUS.x, CAMPUS.z)).toBeGreaterThan(0);
    }));
  });
});

describe('P14 colliders', () => {
  const g = new ColliderGrid();
  g.addCircle({ x: 10, z: 10, r: 2 });
  g.addBox({ x: -20, z: 5, hw: 6, hd: 4, h: 10 });
  it('never leaves a mover inside a blocker', () => {
    fc.assert(fc.property(fc.double({ min: -40, max: 40, noNaN: true }), fc.double({ min: -40, max: 40, noNaN: true }), fc.double({ min: 0.3, max: 1.6, noNaN: true }), (x, z, r) => {
      const o = { x, z };
      g.resolve(o, r);
      expect(g.blocked(o.x, o.z, r - 0.01)).toBe(false);
    }), { numRuns: 300 });
  });
  it('rays stop at the first blocker', () => {
    expect(g.rayHit(0, 10, 1, 0, 30)).toBeCloseTo(8, 1);
    expect(g.rayHit(0, 10, -1, 0, 30)).toBeNull();
    expect(g.rayHit(-40, 5, 1, 0, 40)).toBeCloseTo(14, 1);
  });
});

describe('P15 day and night', () => {
  it('starts at golden hour and is darkest at the middle of the cycle', () => {
    expect(nightness(phaseAt(0))).toBe(0);
    expect(nightness(0.5)).toBe(1);
    expect(phaseAt(DAY_LENGTH * 2.25)).toBeCloseTo(0.25, 6);
  });
  it('blends colours smoothly and keeps them in a sane range', () => {
    fc.assert(fc.property(fc.double({ min: 0, max: 1, noNaN: true }), (p) => {
      const g = gradeAtPhase(p);
      for (const c of [...g.horizon, ...g.sun, ...g.fog, ...g.grassBase]) { expect(c).toBeGreaterThanOrEqual(0); expect(c).toBeLessThan(2); }
    }));
  });
});

describe('P16 vehicle', () => {
  it('never exceeds boost speed and stays finite', () => {
    fc.assert(fc.property(fc.array(fc.record({ dx: fc.double({ min: -1, max: 1, noNaN: true }), dz: fc.double({ min: -1, max: 1, noNaN: true }), boost: fc.boolean(), handbrake: fc.boolean() }), { minLength: 20, maxLength: 200 }), (inputs) => {
      const v = newVehicle(0, 0, 0);
      for (const i of inputs) {
        stepVehicle(v, i, 1 / 60);
        expect(Number.isFinite(v.x) && Number.isFinite(v.z)).toBe(true);
        expect(Math.hypot(v.vx, v.vz)).toBeLessThan(BOOST_SPEED + 6);
      }
    }));
  });
  it('accelerates toward where you point and slides when the handbrake is on', () => {
    const v = newVehicle(0, 0, 0);
    for (let i = 0; i < 90; i++) stepVehicle(v, { dx: 0, dz: 1, boost: false, handbrake: false }, 1 / 60);
    expect(v.speed).toBeGreaterThan(12);
    let drifted = false;
    for (let i = 0; i < 60; i++) drifted = stepVehicle(v, { dx: 1, dz: 0, boost: false, handbrake: true }, 1 / 60).drift || drifted;
    expect(drifted).toBe(true);
  });
});

describe('P17 civilians and the threat director', () => {
  it('civilians stay in their district and flee gunfire', () => {
    const rng = new Rng(3);
    const home = { cx: 0, cz: 0, hw: 20, hd: 20 };
    const p = newPed(0, 0, home, rng);
    for (let i = 0; i < 600; i++) stepPed(p, 1 / 30, rng, i === 100 ? [{ x: 1, z: 0, r: 20 }] : []);
    expect(Math.abs(p.x)).toBeLessThanOrEqual(20);
    expect(Math.abs(p.z)).toBeLessThanOrEqual(20);
    const q = newPed(0, 0, home, rng);
    stepPed(q, 1 / 30, rng, [{ x: -2, z: 0, r: 20 }]);
    expect(q.fleeT).toBeGreaterThan(0);
    expect(q.tx).toBeGreaterThan(0);
  });
  it('tiers rise with kills and never fall', () => {
    let last = 0;
    for (let k = 0; k < 200; k++) { const t = tierFor(k); expect(t).toBeGreaterThanOrEqual(last); last = t; }
    expect(tierFor(TIER_KILLS[2])).toBe(2);
  });
  it('sends patrols on a timer, never while safe or swamped', () => {
    const d = new ThreatDirector(new Rng(9));
    let sent = 0;
    for (let i = 0; i < 3000; i++) if (d.update(0.1, 0, 1, 'savanna', false)) sent++;
    expect(sent).toBeGreaterThan(4);
    const d2 = new ThreatDirector(new Rng(9));
    for (let i = 0; i < 3000; i++) expect(d2.update(0.1, 0, 1, 'savanna', true)).toBeNull();
    const d3 = new ThreatDirector(new Rng(9));
    for (let i = 0; i < 3000; i++) expect(d3.update(0.1, 99, 1, 'savanna', false)).toBeNull();
  });
});

describe('P18 weather', () => {
  it('is dry most of the time and rains in the city, dusts the savanna', () => {
    expect(stormAt(0)).toBe(0);
    const peak = stormAt(210 * 0.75);
    expect(peak).toBeGreaterThan(0.9);
    const city = new Weather();
    const sav = new Weather();
    for (let i = 0; i < 600; i++) {
      city.update(0.1, 210 * 0.75, { campus: 0, city: 1, coast: 0, dome: 0, desert: 0, industrial: 0, winter: 0 });
      sav.update(0.1, 210 * 0.75, { campus: 0, city: 0, coast: 0, dome: 0, desert: 0, industrial: 0, winter: 0 });
    }
    expect(city.rain).toBeGreaterThan(0.8);
    expect(city.dust).toBeLessThan(0.05);
    expect(sav.dust).toBeGreaterThan(0.8);
    expect(sav.rain).toBeLessThan(0.05);
  });
});
