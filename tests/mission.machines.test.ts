import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { Rng } from '../src/core/rng';
import { HOLD_DRAIN_RADIUS, HoldLine } from '../src/core/mission/holdLine';
import { Escort, ESCORT_LEASH } from '../src/core/mission/escort';
import { TrackerHunt, TRACKER_TIME } from '../src/core/mission/trackerHunt';
import { BEACON_REACH, GUARD_SIGHT, MAX_ALARMS, PatrolBreaker, type GuardView } from '../src/core/mission/patrolBreaker';
import { GridNavigator } from '../src/core/nav/gridNavigator';

describe('HoldLine', () => {
  const mk = (): HoldLine => new HoldLine({ x: 0, z: 0 }, 3, 4, new Rng(5));

  it('runs prep, wave, clear, prep... and wins after the last wave', () => {
    const h = mk();
    let alive = 0;
    let spawned = 0;
    for (let t = 0; t < 600 && h.state !== 'won'; t += 0.25) {
      const req = h.update(0.25, 0, alive);
      for (const r of req) { alive += r.count; spawned += r.count; expect(r.target).toEqual({ x: 0, z: 0 }); }
      if (h.state === 'fighting' && alive > 0) alive = Math.max(0, alive - 2); // the player cuts them down
    }
    expect(h.state).toBe('won');
    expect(h.wave).toBe(3);
    expect(spawned).toBeGreaterThanOrEqual(12);
  });

  it('loses when enemies stand at the point long enough, and never goes below zero', () => {
    const h = mk();
    h.update(5.1, 0, 0); // first wave out
    for (let i = 0; i < 400 && h.state !== 'lost'; i++) h.update(0.1, 3, 6);
    expect(h.state).toBe('lost');
    expect(h.integrity).toBe(0);
    expect(h.update(1, 5, 5)).toEqual([]);
  });

  it('does not drain while nothing is at the point', () => {
    const h = mk();
    for (let i = 0; i < 100; i++) h.update(0.2, 0, 3);
    expect(h.integrity).toBe(100);
    expect(HOLD_DRAIN_RADIUS).toBeGreaterThan(0);
  });

  it('is deterministic for a seed', () => {
    const run = (): string => { const h = new HoldLine({ x: 3, z: 4 }, 3, 4, new Rng(11)); const out = []; for (let i = 0; i < 80; i++) out.push(h.update(0.2, 0, 0)); return JSON.stringify(out); };
    expect(run()).toBe(run());
  });
});

describe('Escort', () => {
  const route = [{ x: 0, z: 0 }, { x: 0, z: 40 }, { x: 30, z: 40 }, { x: 30, z: 90 }];
  const total = 40 + 30 + 50;

  it('measures its route and moves along it to the end', () => {
    const e = new Escort(route, new Rng(1));
    expect(e.length).toBeCloseTo(total, 6);
    for (let i = 0; i < 4000 && e.state === 'moving'; i++) e.update(0.1, 5, 0, 0);
    expect(e.state).toBe('won');
    expect(e.pose().x).toBeCloseTo(30, 3);
    expect(e.pose().z).toBeCloseTo(90, 3);
  });

  it('waits when CHAGY is far, and stops while enemies are on it', () => {
    const e = new Escort(route, new Rng(1));
    e.update(1, ESCORT_LEASH + 5, 0, 0);
    expect(e.s).toBe(0);
    expect(e.hold).toBe('wait');
    e.update(1, 3, 2, 2);
    expect(e.s).toBe(0);
    expect(e.hold).toBe('fight');
    e.update(1, 3, 0, 0);
    expect(e.s).toBeGreaterThan(0);
  });

  it('loses its integrity to enemies on it and is lost at zero', () => {
    const e = new Escort(route, new Rng(1));
    for (let i = 0; i < 400 && e.state === 'moving'; i++) e.update(0.1, 3, 3, 3);
    expect(e.state).toBe('lost');
    expect(e.hp).toBe(0);
  });

  it('sends flankers from the sides, never more than the cap, and only once under way', () => {
    const e = new Escort(route, new Rng(2), 4);
    let groups = 0;
    for (let i = 0; i < 400 && e.state === 'moving'; i++) {
      const req = e.update(0.1, 3, 0, 4); // already at the cap
      groups += req.length;
    }
    expect(groups).toBe(0);
    const f = new Escort(route, new Rng(2), 4);
    let sent = 0;
    for (let i = 0; i < 400 && f.state === 'moving'; i++) {
      const req = f.update(0.1, 3, 0, 0);
      for (const r of req) { sent++; expect(r.tag).toBe('escort'); expect(r.count).toBe(2); }
    }
    expect(sent).toBeGreaterThan(2);
  });

  it('s never decreases and stays inside the route', () => {
    fc.assert(fc.property(fc.array(fc.record({ dist: fc.double({ min: 0, max: 60, noNaN: true }), threat: fc.integer({ min: 0, max: 3 }) }), { maxLength: 200 }), (steps) => {
      const e = new Escort(route, new Rng(3));
      let prev = 0;
      for (const s of steps) { e.update(0.1, s.dist, s.threat, 0); if (e.s < prev || e.s > e.length + 1e-9) return false; prev = e.s; }
      return true;
    }));
  });
});

describe('TrackerHunt', () => {
  const open = (): GridNavigator => {
    const n = 60;
    return new GridNavigator({ n, cell: 1, origin: 0, walk: new Uint8Array(n * n).fill(1), height: new Float32Array(n * n), radius: 0.5 });
  };

  it('stands and fights when CHAGY is far, and runs when he closes in', () => {
    const h = new TrackerHunt(new Rng(4));
    expect(h.update(0.1, { x: 30, z: 30 }, { x: 5, z: 5 }, open())).toBeNull();
    const order = h.update(0.1, { x: 20, z: 20 }, { x: 14, z: 14 }, open())!;
    expect(order).not.toBeNull();
    expect(order.speed).toBeGreaterThan(1);
    // it runs away from him, not into him
    expect(Math.hypot(order.goal.x - 14, order.goal.z - 14)).toBeGreaterThan(Math.hypot(20 - 14, 20 - 14));
  });

  it('prefers cover out of CHAGY\'s sight when there is some', () => {
    const n = 60;
    const walk = new Uint8Array(n * n).fill(1);
    // a wall across x = 25 from z = 0..50
    for (let z = 0; z < 50; z++) for (let x = 24; x <= 26; x++) walk[z * n + x] = 0;
    const nav = new GridNavigator({ n, cell: 1, origin: 0, walk, height: new Float32Array(n * n), radius: 0.5 });
    const h = new TrackerHunt(new Rng(9));
    const order = h.update(0.1, { x: 30, z: 25 }, { x: 36, z: 25 }, nav)!;
    expect(order).not.toBeNull();
    expect(nav.lineClear(36, 25, order.goal.x, order.goal.z)).toBe(false);
  });

  it('is won when the tracker dies and lost when time runs out', () => {
    const a = new TrackerHunt(new Rng(1));
    a.onTrackerKilled();
    expect(a.state).toBe('won');
    const b = new TrackerHunt(new Rng(1));
    for (let t = 0; t < TRACKER_TIME + 2 && b.state === 'hunting'; t += 1) b.update(1, { x: 50, z: 50 }, { x: 0, z: 0 }, null);
    expect(b.state).toBe('lost');
  });
});

describe('PatrolBreaker', () => {
  const clear = (): boolean => true;
  const blocked = (): boolean => false;
  const mk = (): PatrolBreaker => new PatrolBreaker([{ x: 30, z: 0 }, { x: -30, z: 0 }], [[{ x: 10, z: 0 }, { x: 10, z: 10 }], [{ x: -10, z: 0 }, { x: -10, z: 10 }]]);
  const guard = (x: number, z: number, facing: number): GuardView => ({ x, z, facing });

  it('a guard sees only inside its cone and range, and hears very close', () => {
    const p = mk();
    const g = guard(0, 0, 0); // looking along +z
    expect(p.sees(g, 0, 10, clear)).toBe(true);
    expect(p.sees(g, 0, GUARD_SIGHT.range + 1, clear)).toBe(false);
    expect(p.sees(g, 10, 0, clear)).toBe(false); // off to the side
    expect(p.sees(g, 0, -2, clear)).toBe(true); // behind but within hearing
    expect(p.sees(g, 0, 10, blocked)).toBe(false); // a wall between
  });

  it('being watched raises an alarm; staying hidden lets the meter fall; three alarms lose', () => {
    const p = mk();
    const guards = [guard(0, 0, 0), guard(0, 100, 0)];
    let alarms = 0;
    for (let i = 0; i < 40; i++) alarms += p.update(0.1, { x: 0, z: 8 }, guards, clear).length;
    expect(alarms).toBeGreaterThanOrEqual(1);
    expect(p.update(0.1, { x: 0, z: 8 }, guards, clear)).toEqual([]); // the meter starts over after an alarm
    const q = mk();
    for (let i = 0; i < 6; i++) q.update(0.1, { x: 0, z: 8 }, guards, clear);
    const before = q.alert;
    for (let i = 0; i < 6; i++) q.update(0.1, { x: 50, z: 50 }, guards, clear);
    expect(q.alert).toBeLessThan(before);
    const r = mk();
    for (let i = 0; i < 400 && r.state === 'sneaking'; i++) r.update(0.1, { x: 0, z: 8 }, guards, clear);
    expect(r.state).toBe('lost');
    expect(r.alarms).toBe(MAX_ALARMS);
  });

  it('switching off every beacon wins, and progress drains if CHAGY leaves', () => {
    const p = mk();
    const far = [guard(0, 200, 0), guard(0, -200, 0)];
    for (let i = 0; i < 12; i++) p.update(0.1, { x: 30, z: BEACON_REACH - 1 }, far, clear);
    expect(p.beacons[0].progress).toBeGreaterThan(0.4);
    for (let i = 0; i < 20; i++) p.update(0.1, { x: 0, z: 0 }, far, clear);
    expect(p.beacons[0].progress).toBeLessThan(0.4);
    for (let i = 0; i < 40; i++) p.update(0.1, { x: 30, z: 0 }, far, clear);
    for (let i = 0; i < 40; i++) p.update(0.1, { x: -30, z: 0 }, far, clear);
    expect(p.progress).toBe(2);
    expect(p.state).toBe('won');
  });

  it('guards walk their loops: the goal advances when reached', () => {
    const p = mk();
    const g0 = p.goal(0);
    p.update(0.1, { x: 90, z: 90 }, [guard(g0.x, g0.z, 0), null], clear);
    expect(p.goal(0)).not.toEqual(g0);
  });
});
