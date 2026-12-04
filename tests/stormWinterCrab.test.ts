import { describe, expect, it } from 'vitest';
import { SPEED_OF_SOUND, StormController, tornadoPull, uproots, type StormEvent, type StormState } from '../src/core/storm';
import { CRAB_WEAPON, CrabGun, muzzleWorld } from '../src/core/crabWeapon';
import { DOME, START, WINTER, regionAt, regionWeights } from '../src/core/map';
import { Weather } from '../src/core/weather';
import { ICE_TRACTION, newVehicle, stepVehicle } from '../src/core/vehicle';

const player = { x: 0, z: 90 };

function runStorm(seed: number, seconds: number, dt = 0.05): { log: string[]; states: StormState[] } {
  const c = new StormController(seed);
  const log: string[] = [];
  const states: StormState[] = [];
  for (let t = 0; t < seconds; t += dt) {
    for (const ev of c.update(dt, player) as StormEvent[]) {
      if (ev.type === 'state') states.push(ev.state);
      log.push(ev.type === 'strike' ? `s${ev.x.toFixed(2)},${ev.z.toFixed(2)}` : ev.type === 'tornado' ? `t${ev.tornado.x.toFixed(2)},${ev.tornado.z.toFixed(2)}` : `state:${ev.state}`);
    }
  }
  return { log, states };
}

describe('storm controller', () => {
  it('gives the same events for the same seed, and different ones for another', () => {
    const a = runStorm(42, 900);
    const b = runStorm(42, 900);
    expect(a.log.length).toBeGreaterThan(10);
    expect(b.log).toEqual(a.log);
    expect(runStorm(43, 900).log).not.toEqual(a.log);
  });

  it('is independent of frame rate for its state order', () => {
    const a = runStorm(7, 700, 0.05).states;
    const b = runStorm(7, 700, 0.02).states;
    expect(b.slice(0, 5)).toEqual(a.slice(0, 5));
  });

  it('cycles clear, building, storm, peak, clearing in order', () => {
    const { states } = runStorm(5, 1500);
    const order: StormState[] = ['building', 'storm', 'peak', 'clearing', 'clear'];
    states.forEach((s, i) => expect(s).toBe(order[i % 5]));
    expect(states.length).toBeGreaterThanOrEqual(10);
  });

  it('keeps intensity within 0..1 and quiet when clear', () => {
    const c = new StormController(9);
    let max = 0;
    for (let t = 0; t < 1200; t += 0.1) {
      c.update(0.1, player);
      expect(c.intensity).toBeGreaterThanOrEqual(0);
      expect(c.intensity).toBeLessThanOrEqual(1);
      if (c.state === 'clear') expect(c.intensity).toBe(0);
      max = Math.max(max, c.intensity);
    }
    expect(max).toBeGreaterThan(0.9);
  });

  it('delays thunder by distance over the speed of sound', () => {
    const c = new StormController(3);
    c.force('peak');
    let n = 0;
    for (let t = 0; t < 120 && n < 5; t += 0.1) {
      for (const ev of c.update(0.1, player)) {
        if (ev.type !== 'strike') continue;
        n++;
        expect(ev.thunderDelay).toBeCloseTo(ev.distance / SPEED_OF_SOUND, 6);
        expect(ev.distance).toBeGreaterThanOrEqual(18 - 1e-6);
        expect(ev.distance).toBeLessThanOrEqual(150 + 1e-6);
      }
    }
    expect(n).toBe(5);
  });

  it('lets a tornado spawn, touch down, travel and dissipate, then be gone', () => {
    const c = new StormController(11);
    c.spawnTornado(player.x, player.z, 60, Math.PI);
    const phases: string[] = [];
    let strengthPeak = 0;
    for (let t = 0; t < 120 && c.tornado; t += 0.1) {
      c.update(0.1, player);
      const tor = c.tornado;
      if (!tor) break;
      if (phases[phases.length - 1] !== tor.phase) phases.push(tor.phase);
      strengthPeak = Math.max(strengthPeak, tor.strength);
      expect(tor.strength).toBeGreaterThanOrEqual(0);
      expect(tor.strength).toBeLessThanOrEqual(1);
    }
    expect(phases).toEqual(['forming', 'touchdown', 'travel', 'dissipating']);
    expect(strengthPeak).toBe(1);
    expect(c.tornado).toBeNull();
  });

  it('ends a tornado that wanders into the dome', () => {
    const c = new StormController(1);
    const t = c.spawnTornado(DOME.x, DOME.z, 0, 0);
    t.phase = 'travel';
    t.t = 0;
    t.dur = 100;
    t.strength = 1;
    c.update(0.1, player);
    expect(c.tornado?.phase).toBe('dissipating');
  });

  it('pulls harder close in, lifts nothing while forming, and spares what is not listed', () => {
    const c = new StormController(2);
    const t = c.spawnTornado(0, 0, 50, 0);
    t.phase = 'travel';
    t.strength = 1;
    expect(tornadoPull(t, 2)).toBeGreaterThan(tornadoPull(t, 10));
    expect(tornadoPull(t, t.radius * 3 + 1)).toBe(0);
    expect(uproots(t, 2, 'tree')).toBe(true);
    expect(uproots(t, t.radius * 3, 'tree')).toBe(false);
    t.phase = 'forming';
    expect(uproots(t, 2, 'tree')).toBe(false);
  });
});

describe('crab guns', () => {
  it('fires at its rate, alternating muzzles', () => {
    const g = new CrabGun();
    const shots = [];
    for (let t = 0; t < 1; t += 0.01) shots.push(...g.update(0.01, true));
    expect(shots.length).toBeGreaterThanOrEqual(CRAB_WEAPON.rate - 1);
    expect(shots.length).toBeLessThanOrEqual(CRAB_WEAPON.rate + 2);
    expect(shots.slice(0, 4).map((s) => s.muzzle)).toEqual([0, 1, 0, 1]);
  });

  it('overheats, locks out, then recovers', () => {
    const g = new CrabGun();
    let fired = 0;
    let t = 0;
    while (!g.overheated && t < 10) { fired += g.update(0.01, true).length; t += 0.01; }
    expect(g.overheated).toBe(true);
    expect(fired).toBeGreaterThan(15);
    expect(g.update(0.5, true)).toHaveLength(0);
    for (let i = 0; i < 200; i++) g.update(0.01, false);
    expect(g.overheated).toBe(false);
    expect(g.update(0.01, true).length).toBeGreaterThan(0);
  });

  it('does not fire without the trigger and cools down', () => {
    const g = new CrabGun();
    for (let i = 0; i < 60; i++) g.update(0.01, true);
    const hot = g.heat;
    for (let i = 0; i < 100; i++) expect(g.update(0.01, false)).toHaveLength(0);
    expect(g.heat).toBeLessThan(hot);
  });

  it('places muzzles ahead of the crab whatever its heading', () => {
    for (const h of [0, 1, 2.5, -1.3]) {
      const m = muzzleWorld(CRAB_WEAPON, 0, 10, 20, h);
      const fwd = (m.x - 10) * Math.sin(h) + (m.z - 20) * Math.cos(h);
      expect(fwd).toBeCloseTo(CRAB_WEAPON.muzzles[0].z, 5);
    }
  });
});

describe('Pure Winter', () => {
  it('sits clear of the spawn and the dome, and reads as winter at its centre', () => {
    expect(regionAt(WINTER.x, WINTER.z)).toBe('winter');
    expect(regionWeights(WINTER.x, WINTER.z).winter).toBeCloseTo(1, 5);
    expect(regionWeights(START.x, START.z).winter).toBeLessThan(0.01);
    expect(regionWeights(DOME.x, DOME.z).winter).toBeLessThan(0.01);
    expect(regionWeights(WINTER.x + WINTER.r + 12, WINTER.z).winter).toBeLessThan(0.1);
  });

  it('snows in winter, builds up settled snow, and does not rain there', () => {
    const w = new Weather();
    const here = { campus: 0, city: 0, coast: 0, dome: 0, desert: 0, industrial: 0, winter: 1 };
    for (let i = 0; i < 1500; i++) w.update(0.1, 0, here, 0.8);
    expect(w.snow).toBeGreaterThan(0.8);
    expect(w.settled).toBeGreaterThan(0.5);
    expect(w.rain).toBeLessThan(0.05);
    const off = new Weather();
    for (let i = 0; i < 600; i++) off.update(0.1, 0, { ...here, winter: 0 }, 0.8);
    expect(off.snow).toBeLessThan(0.01);
  });

  it('cuts vehicle grip on ice: the same turn slides more', () => {
    const run = (traction: number): number => {
      const v = newVehicle(0, 0, 0);
      for (let i = 0; i < 120; i++) stepVehicle(v, { dx: 0, dz: 1, boost: false, handbrake: false, traction }, 1 / 60);
      let worst = 0;
      for (let i = 0; i < 90; i++) {
        stepVehicle(v, { dx: 1, dz: 0, boost: false, handbrake: false, traction }, 1 / 60);
        worst = Math.max(worst, Math.abs(v.slip));
      }
      return worst;
    };
    expect(ICE_TRACTION).toBeLessThan(1);
    expect(run(ICE_TRACTION)).toBeGreaterThan(run(1));
  });
});
