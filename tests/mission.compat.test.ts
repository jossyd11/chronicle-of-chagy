import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { MissionDirector as Classic } from './fixtures/classicMissions';
import { DEFAULT_MISSION_ORDER, EXTENDED_MISSION_ORDER, MISSION_DEFS, MissionDirector, missionLine } from '../src/core/missions';
import { Rng } from '../src/core/rng';
import type { Region } from '../src/core/map';
import type { EnemyKind } from '../src/core/waves';

const REGIONS: Region[] = ['campus', 'savanna', 'city', 'coast', 'dome', 'desert', 'industrial', 'winter'];
const KINDS: EnemyKind[] = ['scrapper', 'drone', 'brute'];

type Op = { t: 'update'; dt: number; tier: number; region: number; camps: number } | { t: 'kill'; k: number } | { t: 'camp'; i: number } | { t: 'survive'; dt: number; d: number } | { t: 'claim' };

const opArb: fc.Arbitrary<Op> = fc.oneof(
  fc.record({ t: fc.constant('update' as const), dt: fc.double({ min: 0.05, max: 6, noNaN: true }), tier: fc.integer({ min: 0, max: 5 }), region: fc.integer({ min: 0, max: 7 }), camps: fc.integer({ min: 0, max: 3 }) }),
  fc.record({ t: fc.constant('kill' as const), k: fc.integer({ min: 0, max: 2 }) }),
  fc.record({ t: fc.constant('camp' as const), i: fc.integer({ min: 0, max: 2 }) }),
  fc.record({ t: fc.constant('survive' as const), dt: fc.double({ min: 0.05, max: 5, noNaN: true }), d: fc.double({ min: 0, max: 30, noNaN: true }) }),
  fc.record({ t: fc.constant('claim' as const) }),
);

const view = (m: { def: { kind: string }; huntKind: string | null; progress: number; goal: number; campIndex: number | null; anchor: { x: number; z: number } | null; complete: boolean } | null): unknown =>
  m && { kind: m.def.kind, huntKind: m.huntKind, progress: m.progress, goal: m.goal, campIndex: m.campIndex, anchor: m.anchor, complete: m.complete };

describe('MissionDirector keeps the original three contracts exactly', () => {
  it('matches the pre-refactor director step for step, for any seed and any events (Daily Challenge safety)', () => {
    fc.assert(fc.property(fc.integer({ min: 1, max: 1_000_000 }), fc.array(opArb, { maxLength: 150 }), (seed, ops) => {
      const a = new Classic(new Rng(seed));
      const b = new MissionDirector(new Rng(seed));
      for (const op of ops) {
        if (op.t === 'update') {
          a.update(op.dt, op.tier, REGIONS[op.region], 10, 20, op.camps);
          b.update(op.dt, op.tier, REGIONS[op.region], 10, 20, op.camps);
        } else if (op.t === 'kill') { a.onKill(KINDS[op.k]); b.onKill(KINDS[op.k]); }
        else if (op.t === 'camp') { a.onCampCleared(op.i); b.onCampCleared(op.i); }
        else if (op.t === 'survive') { a.tickSurvive(op.dt, op.d); b.tickSurvive(op.dt, op.d); }
        else { const ra = a.claim(); const rb = b.claim(); if (JSON.stringify(ra) !== JSON.stringify(rb)) return false; }
        if (JSON.stringify(view(a.current)) !== JSON.stringify(view(b.current))) return false;
        if (a.completedCount !== b.completedCount) return false;
      }
      return true;
    }), { numRuns: 200 });
  });

  it('a seeded daily order of the original kinds behaves the same, and an unknown order falls back', () => {
    for (const order of [['survive', 'hunt', 'defend'], ['defend', 'defend', 'hunt'], ['nope'], []]) {
      const a = new Classic(new Rng(77));
      const b = new MissionDirector(new Rng(77));
      a.setOrder(order);
      b.setOrder(order);
      for (let i = 0; i < 12; i++) {
        a.update(7, 1, 'savanna', 0, 0, 2); b.update(7, 1, 'savanna', 0, 0, 2);
        expect(view(b.current)).toEqual(view(a.current));
        if (a.current) { a.current.complete = true; b.current!.complete = true; expect(b.claim()).toEqual(a.claim()); }
      }
    }
  });

  it('without capabilities the extended rotation degrades to the originals, with them it runs the new contracts', () => {
    const run = (caps: boolean): string[] => {
      const d = new MissionDirector(new Rng(5));
      d.setOrder(EXTENDED_MISSION_ORDER);
      d.setSeed(123);
      if (caps) d.setCapabilities({ navmesh: true, vfx: false, cosmeticPhysics: false });
      const seen: string[] = [];
      for (let i = 0; i < EXTENDED_MISSION_ORDER.length; i++) {
        d.update(20, 3, 'industrial', 0, 0, 2);
        seen.push(d.current!.def.kind);
        d.current!.complete = true;
        d.claim();
      }
      return seen;
    };
    expect(run(false).every((k) => ['hunt', 'defend', 'survive'].includes(k))).toBe(true);
    const full = run(true);
    expect(full).toEqual(expect.arrayContaining(['holdLine', 'patrolBreaker']));
  });

  it('is deterministic for a seed: the same run seed rolls the same contracts and parameters', () => {
    const roll = (seed: number): string => {
      const d = new MissionDirector(new Rng(9));
      d.setOrder(EXTENDED_MISSION_ORDER);
      d.setSeed(seed);
      d.setCapabilities({ navmesh: true, vfx: false, cosmeticPhysics: false });
      const out: unknown[] = [];
      for (let i = 0; i < 7; i++) { d.update(20, 3, 'savanna', 5, 5, 2); out.push({ k: d.current!.def.kind, spec: d.current!.spec }); d.current!.complete = true; d.claim(); }
      return JSON.stringify(out);
    };
    expect(roll(42)).toBe(roll(42));
    expect(roll(42)).not.toBe(roll(43));
  });

  it('the new contracts never relieve Time Debt and a failed one is retired for a fresh roll', () => {
    for (const k of ['holdLine', 'escort', 'trackerHunt', 'patrolBreaker'] as const) expect(MISSION_DEFS[k].debtRelief).toBe(0);
    const d = new MissionDirector(new Rng(1));
    d.setOrder(['holdLine']);
    d.setCapabilities({ navmesh: true, vfx: false, cosmeticPhysics: false });
    d.update(10, 3, 'savanna', 0, 0, 0);
    expect(d.current?.def.kind).toBe('holdLine');
    expect(missionLine(d.current!)).toContain('WAVE');
    d.fail();
    expect(d.claim()).toBeNull();
    d.update(0.1, 3, 'savanna', 0, 0, 0);
    expect(d.current).toBeNull();
    expect(DEFAULT_MISSION_ORDER).toEqual(['hunt', 'defend', 'survive']);
  });
});
