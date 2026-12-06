import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  PROGRESS_KEY, bestFor, daysPlayedThisWeek, freshProgress, loadProgress, parseProgress, recordRun,
  serializeProgress, setFaction, weekStart, writeProgress,
} from '../src/core/social/socialProgress';
import { addDays } from '../src/core/social/dailySeed';
import type { SaveStorage } from '../src/core/regions/saveGame';

const day = fc.integer({ min: 0, max: 20_000 }).map((n) => addDays('2024-01-01', n));
const runs = fc.array(fc.tuple(fc.integer({ min: -3, max: 3 }), fc.integer({ min: 0, max: 5_000_000 })), { maxLength: 40 });

function memory(): SaveStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

describe('social progress (S1-R8, S1-R16, S1-R17)', () => {
  it("a day's best score never decreases, whatever runs come in", () => {
    fc.assert(fc.property(day, runs, (today, list) => {
      let p = freshProgress();
      let best = 0;
      for (const [, score] of list) {
        p = recordRun(p, today, score, today);
        expect(bestFor(p, today)).toBeGreaterThanOrEqual(best);
        best = Math.max(best, score);
        expect(bestFor(p, today)).toBe(best);
      }
    }));
  });

  it('days played this week is always between 0 and 7', () => {
    fc.assert(fc.property(day, runs, (today, list) => {
      let p = freshProgress();
      for (const [offset, score] of list) p = recordRun(p, addDays(today, offset), score, today);
      const n = daysPlayedThisWeek(p, today);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThanOrEqual(7);
    }));
  });

  it('counts each day of the ISO week once, Monday to Sunday', () => {
    const mon = '2026-11-30';
    expect(weekStart('2026-12-05')).toBe(mon); // a Saturday
    expect(weekStart(mon)).toBe(mon);
    let p = freshProgress();
    for (let i = 0; i < 7; i++) p = recordRun(recordRun(p, addDays(mon, i), 10, addDays(mon, i)), addDays(mon, i), 20, addDays(mon, i));
    expect(daysPlayedThisWeek(p, addDays(mon, 6))).toBe(7);
    // last Sunday is not this week
    expect(daysPlayedThisWeek(recordRun(freshProgress(), addDays(mon, -1), 5, mon), mon)).toBe(0);
  });

  it('a corrupt, foreign or outdated save gives a fresh valid state and never throws', () => {
    const junk = fc.oneof(
      fc.string(), fc.constant(null), fc.constant('{"v":2,"faction":"pako"}'), fc.constant('[]'), fc.constant('{"v":1,"best":{"2026-12-05":-3,"x":5},"played":[1,"no"]}'),
      fc.jsonValue().map((j) => JSON.stringify(j)), fc.constant('{'.repeat(50_000)),
    );
    fc.assert(fc.property(junk, (raw) => {
      let p: ReturnType<typeof parseProgress> | undefined;
      expect(() => { p = parseProgress(raw as string | null); }).not.toThrow();
      expect(p!.v).toBe(1);
      expect(p!.faction === null || p!.faction === 'squirrel' || p!.faction === 'pako').toBe(true);
      for (const [d, s] of Object.entries(p!.best)) { expect(d).toMatch(/^\d{4}-\d{2}-\d{2}$/); expect(Number.isInteger(s) && s >= 0).toBe(true); }
    }));
    const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('quota'); } };
    expect(loadProgress(broken)).toEqual(freshProgress());
    expect(writeProgress(broken, freshProgress())).toBe(false);
  });

  it('faction, best and days played persist through storage', () => {
    const s = memory();
    let p = setFaction(freshProgress(), 'pako');
    p = recordRun(p, '2026-12-05', 18420, '2026-12-05');
    expect(writeProgress(s, p)).toBe(true);
    expect(s.data.has(PROGRESS_KEY)).toBe(true);
    const back = loadProgress(s);
    expect(back).toEqual(p);
    expect(back.faction).toBe('pako');
    expect(bestFor(back, '2026-12-05')).toBe(18420);
    // the faction can be changed at any time
    expect(setFaction(back, 'squirrel').faction).toBe('squirrel');
    expect(parseProgress(serializeProgress(back))).toEqual(back);
  });

  it('keeps history bounded and drops bad input', () => {
    let p = freshProgress();
    for (let i = 0; i < 200; i++) p = recordRun(p, addDays('2026-01-01', i), i, addDays('2026-01-01', i));
    expect(p.played.length).toBeLessThanOrEqual(21);
    expect(Object.keys(p.best).length).toBeLessThanOrEqual(21);
    expect(recordRun(p, 'bad', 5, '2026-12-05')).toBe(p);
    expect(recordRun(p, '2026-12-05', -1, '2026-12-05')).toBe(p);
    expect(recordRun(p, '2026-12-05', Number.NaN, '2026-12-05')).toBe(p);
  });
});
