import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { PAKO_ABILITIES as A, PakoAbilities, capAllyDamage, releaseDamage, type AbilityEvent, type AbilityInput } from '../src/core/allies/pakoAbilities';

const calm = (o: Partial<AbilityInput> = {}): AbilityInput => ({ dt: 0.1, active: true, seated: false, enemiesNear: 0, enemiesInBlast: 0, nearestEnemy: Infinity, chagyHp01: 1, chagyDistance: 5, chagyDead: false, ...o });
const run = (a: PakoAbilities, i: AbilityInput, seconds: number): AbilityEvent[] => {
  const ev: AbilityEvent[] = [];
  for (let t = 0; t < seconds; t += i.dt) ev.push(...a.step(i));
  return ev;
};
const kinds = (ev: AbilityEvent[]): string[] => ev.map((e) => e.kind);

describe('Taunt Fire', () => {
  it('gestures for 1.2 s, taunts for 4 s, then waits out its 14 s cooldown', () => {
    const a = new PakoAbilities();
    const first = a.step(calm({ enemiesNear: 3 }));
    expect(kinds(first)).toEqual(['tauntGesture']);
    const ev = run(a, calm({ enemiesNear: 3 }), 1.25);
    expect(kinds(ev)).toContain('taunt');
    expect(a.taunting).toBe(true);
    const later = run(a, calm({ enemiesNear: 3 }), 4.1);
    expect(kinds(later)).toContain('tauntEnd');
    // no second taunt until the cooldown (from the gesture) is up
    expect(kinds(run(a, calm({ enemiesNear: 3 }), 8))).not.toContain('tauntGesture');
    expect(kinds(run(a, calm({ enemiesNear: 3 }), 1.2))).toContain('tauntGesture');
  });
  it('needs two enemies close, and never starts from a seat', () => {
    expect(kinds(run(new PakoAbilities(), calm({ enemiesNear: 1 }), 3))).not.toContain('tauntGesture');
    expect(kinds(run(new PakoAbilities(), calm({ enemiesNear: 5, seated: true }), 3))).not.toContain('tauntGesture');
  });
  it('a downed PAKO stops the gesture and ends a taunt at once', () => {
    const a = new PakoAbilities();
    run(a, calm({ enemiesNear: 3 }), 1.45);
    expect(a.taunting).toBe(true);
    expect(kinds(a.step(calm({ active: false })))).toContain('tauntEnd');
    expect(a.taunting).toBe(false);
  });
});

describe('Last Present', () => {
  it('flies to CHAGY under 25% health, lands with a heal and a stun, once per 90 s', () => {
    const a = new PakoAbilities();
    expect(kinds(a.step(calm({ chagyHp01: 0.3 })))).not.toContain('presentThrow');
    expect(kinds(a.step(calm({ chagyHp01: 0.2 })))).toContain('presentThrow');
    const land = run(a, calm({ chagyHp01: 0.2 }), 0.7).filter((e) => e.kind === 'presentLand');
    expect(land.length).toBe(1);
    expect(land[0]).toMatchObject({ heal: 25, stunRadius: 3 });
    expect(kinds(run(a, calm({ chagyHp01: 0.1 }), 85))).not.toContain('presentThrow');
    expect(kinds(run(a, calm({ chagyHp01: 0.1 }), 6))).toContain('presentThrow');
  });
  it('only when CHAGY is in reach and alive; a seated PAKO can still throw', () => {
    expect(kinds(run(new PakoAbilities(), calm({ chagyHp01: 0.1, chagyDistance: 40 }), 1))).not.toContain('presentThrow');
    expect(kinds(run(new PakoAbilities(), calm({ chagyHp01: 0, chagyDead: true }), 1))).not.toContain('presentThrow');
    expect(kinds(run(new PakoAbilities(), calm({ chagyHp01: 0.1, seated: true }), 1))).toContain('presentThrow');
  });
});

describe('Absorb and Release', () => {
  it('stores what the shield soaks, winds up for 1.5 s at full charge, then releases', () => {
    const a = new PakoAbilities();
    a.absorb(25);
    a.absorb(25);
    expect(a.charge01).toBeCloseTo(50 / 60, 9);
    expect(kinds(run(a, calm({ enemiesInBlast: 2 }), 1))).not.toContain('windup');
    a.absorb(30);
    expect(a.stored).toBe(60);
    expect(kinds(a.step(calm({ enemiesInBlast: 2 })))).toEqual(['windup']);
    a.step(calm({ enemiesInBlast: 2 }));
    expect(a.windup01).toBeGreaterThan(0);
    const ev = run(a, calm({ enemiesInBlast: 2 }), 1.6);
    expect(kinds(ev)).toContain('release');
    expect(a.stored).toBe(0);
    a.absorb(60);
    expect(kinds(run(a, calm({ enemiesInBlast: 2 }), 20))).not.toContain('windup');
    expect(kinds(run(a, calm({ enemiesInBlast: 2 }), 6))).toContain('windup');
  });
  it('waits for something in the blast, keeps the charge if he goes down mid wind-up', () => {
    const a = new PakoAbilities();
    a.absorb(999);
    expect(kinds(run(a, calm(), 3))).not.toContain('windup');
    a.step(calm({ enemiesInBlast: 1 }));
    a.step(calm({ active: false }));
    expect(a.windup01).toBe(0);
    expect(a.stored).toBe(60);
  });
  it('damage falls from 60 at the centre to 30 at the rim and 0 beyond; it never kills', () => {
    expect(releaseDamage(0)).toBe(60);
    expect(releaseDamage(A.release.radius)).toBeCloseTo(30, 9);
    expect(releaseDamage(A.release.radius + 0.01)).toBe(0);
    fc.assert(fc.property(fc.double({ min: 0, max: 500, noNaN: true }), fc.double({ min: 0, max: 500, noNaN: true }), (hp, dmg) => {
      const d = capAllyDamage(hp, dmg);
      return d >= 0 && d <= dmg && (hp <= 1 || hp - d >= 1 - 1e-9);
    }));
  });
});

describe('kick and invariants', () => {
  it('kicks an enemy in his face, on a cooldown, not while gesturing', () => {
    const a = new PakoAbilities();
    expect(kinds(a.step(calm({ nearestEnemy: 1.5 })))).toEqual(['kick']);
    expect(kinds(run(a, calm({ nearestEnemy: 1.5 }), 2.4))).not.toContain('kick');
    expect(kinds(run(a, calm({ nearestEnemy: 1.5 }), 0.4))).toContain('kick');
  });
  it('random inputs never produce non-finite timers or charge out of range', () => {
    fc.assert(fc.property(fc.array(fc.record({ dt: fc.double({ min: -1, max: 1 }), active: fc.boolean(), seated: fc.boolean(), near: fc.integer({ min: 0, max: 6 }), hp: fc.double({ min: 0, max: 1, noNaN: true }), soak: fc.double({ min: -10, max: 80, noNaN: true }) }), { maxLength: 200 }), (steps) => {
      const a = new PakoAbilities();
      for (const s of steps) {
        a.absorb(s.soak);
        a.step(calm({ dt: s.dt, active: s.active, seated: s.seated, enemiesNear: s.near, enemiesInBlast: s.near, nearestEnemy: s.near ? 1 : Infinity, chagyHp01: s.hp }));
        for (const v of [a.tauntCd, a.tauntLeft, a.presentCd, a.releaseCd, a.kickCd, a.stored, a.windup01]) expect(Number.isFinite(v)).toBe(true);
        expect(a.charge01).toBeGreaterThanOrEqual(0);
        expect(a.charge01).toBeLessThanOrEqual(1);
      }
    }));
  });
});

describe('seating cuts a move short', () => {
  it('a gesture or wind-up started on foot never lands from the seat', () => {
    const a = new PakoAbilities();
    a.step(calm({ enemiesNear: 3 }));
    expect(kinds(run(a, calm({ enemiesNear: 3, seated: true }), 2))).not.toContain('taunt');
    const b = new PakoAbilities();
    b.absorb(A.release.capacity);
    expect(kinds(b.step(calm({ enemiesInBlast: 2 })))).toContain('windup');
    expect(kinds(run(b, calm({ enemiesInBlast: 2, seated: true }), A.release.windup + 0.5))).not.toContain('release');
  });
});
