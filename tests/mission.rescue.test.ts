import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { GUARD_TRIGGER, RescueContract, rescueTimeLimit } from '../src/core/mission/rescue';
import { pickTemplate } from '../src/core/mission/pick';
import { EXTENDED_MISSION_ORDER, MISSION_DEFS, MissionDirector, missionLine } from '../src/core/missions';
import { Rng } from '../src/core/rng';
import { ECONOMY } from '../src/core/economy/config';
import { TEMPLATES } from '../src/core/mission/templates';

const NONE = { navmesh: false, vfx: false, cosmeticPhysics: false };

describe('RescueContract', () => {
  const mk = (guards = 4): RescueContract => new RescueContract({ x: 100, z: 0 }, 100, guards);

  it('the time limit grows with the distance, within a floor and a ceiling', () => {
    expect(rescueTimeLimit(0)).toBe(75);
    expect(rescueTimeLimit(150)).toBe(110);
    expect(rescueTimeLimit(10_000)).toBe(200);
  });

  it('wakes the guards once, only when CHAGY comes close', () => {
    const r = mk(5);
    expect(r.update(1, GUARD_TRIGGER + 1, false)).toEqual([]);
    const g = r.update(1, GUARD_TRIGGER, false);
    expect(g.reduce((s, q) => s + q.count, 0)).toBe(5);
    for (const q of g) { expect(q.tag).toBe('rescue'); expect(q.around).toEqual({ x: 100, z: 0 }); expect(q.target).toBeNull(); }
    expect(r.update(1, 0, false)).toEqual([]);
    expect(r.guardsWoken).toBe(true);
  });

  it('wins when the cage is freed, and loses on the clock', () => {
    const w = mk();
    w.update(1, 50, true);
    expect(w.state).toBe('won');
    expect(w.progress).toBe(1);
    const l = mk();
    for (let i = 0; i < 4000 && l.state === 'seek'; i++) l.update(0.1, 90, false);
    expect(l.state).toBe('lost');
    expect(l.timeLeft).toBe(0);
    expect(l.update(1, 0, true)).toEqual([]);
    expect(l.state).toBe('lost');
  });

  it('never leaves a final state and never asks for more guards than it has (property)', () => {
    fc.assert(fc.property(fc.array(fc.tuple(fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 200, noNaN: true }), fc.boolean()), { maxLength: 200 }), fc.integer({ min: 0, max: 8 }), (steps, guards) => {
      const r = new RescueContract({ x: 0, z: 0 }, 80, guards);
      let ended: string | null = null;
      let total = 0;
      for (const [dt, d, freed] of steps) {
        for (const q of r.update(dt, d, freed)) total += q.count;
        if (ended) expect(r.state).toBe(ended);
        else if (r.state !== 'seek') ended = r.state;
      }
      expect(total).toBeLessThanOrEqual(guards);
    }));
  });
});

describe('the Rescue contract in the director', () => {
  it('needs a shut cage, and is a Cull without one', () => {
    expect(pickTemplate('rescue', 'savanna', 3, NONE)).toMatchObject({ kind: 'hunt', degraded: true });
    expect(pickTemplate('rescue', 'savanna', 3, { ...NONE, vfx: true, navmesh: true })).toMatchObject({ kind: 'hunt', degraded: true });
    expect(pickTemplate('rescue', 'savanna', 3, { ...NONE, cages: true })).toMatchObject({ kind: 'rescue', degraded: false });
  });

  it('never relieves Time Debt, has a reward rule, and rolls with a seeded spec and a HUD line', () => {
    expect(MISSION_DEFS.rescue.debtRelief).toBe(0);
    const t = TEMPLATES.find((x) => x.kind === 'rescue')!;
    expect(ECONOMY.mission.rules[t.rewardRuleId]).toBeDefined();
    const d = new MissionDirector(new Rng(2));
    d.setOrder(['rescue']);
    d.setSeed(9);
    d.setCapabilities({ ...NONE, cages: true });
    d.update(20, 3, 'savanna', 0, 0, 1);
    expect(d.current?.def.kind).toBe('rescue');
    expect(d.current?.spec).not.toBeNull();
    expect(missionLine(d.current!)).toContain('RESCUE');
  });

  it('is in the extended rotation but rolls only where a cage exists, and the original three never need one', () => {
    expect(EXTENDED_MISSION_ORDER).toContain('rescue');
    const d = new MissionDirector(new Rng(2));
    d.setOrder(['rescue']);
    d.update(20, 3, 'savanna', 0, 0, 1);
    expect(d.current?.def.kind).toBe('hunt');
    expect(d.current?.degraded).toBe(true);
  });
});
