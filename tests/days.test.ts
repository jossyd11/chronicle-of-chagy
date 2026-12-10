import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import {
  NO_CALLS, NO_STREAK, PAID_CAP_PER_DAY, SIGNALS, countCall, dailyReady, dailySignal, dayOf, graceAvailable, paidLeft, touchDay, weekOf, type Streak,
} from '../src/core/market/days';

vi.stubEnv('VITE_MARKET_PROGRAM_ID', 'Vote111111111111111111111111111111111111111');
const chain = await import('../src/market/chain');

// 2024-01-01 00:00:00 UTC was a Monday
const MONDAY = 19_723;
const play = (days: number[], from: Streak = NO_STREAK): Streak => days.reduce(touchDay, from);

describe('UTC days and weeks', () => {
  it('turns over exactly at 00:00:00 UTC', () => {
    expect(dayOf(0)).toBe(0);
    expect(dayOf(86_399)).toBe(0);
    expect(dayOf(86_400)).toBe(1);
    expect(dayOf(MONDAY * 86_400 - 1)).toBe(MONDAY - 1);
    expect(dayOf(MONDAY * 86_400)).toBe(MONDAY);
  });

  it('does not depend on the machine timezone', () => {
    // 23:30 on a Sunday in UTC-8 is already Monday in UTC
    const sundayEveningLosAngeles = Date.UTC(2024, 0, 7, 23, 30) / 1000 + 8 * 3600;
    expect(dayOf(sundayEveningLosAngeles)).toBe(MONDAY + 7);
    expect(dayOf(Date.UTC(2024, 0, 7, 23, 59, 59) / 1000)).toBe(MONDAY + 6);
  });

  it('starts weeks on Monday', () => {
    const week = weekOf(MONDAY);
    for (let d = 0; d < 7; d++) expect(weekOf(MONDAY + d)).toBe(week);
    expect(weekOf(MONDAY + 7)).toBe(week + 1);
    expect(weekOf(MONDAY - 1)).toBe(week - 1);
  });
});

describe('day streak with a free missed day (TM-R10)', () => {
  it('counts each new day once', () => {
    expect(play([MONDAY]).streak).toBe(1);
    expect(play([MONDAY, MONDAY, MONDAY]).streak).toBe(1);
    expect(play([MONDAY, MONDAY + 1, MONDAY + 2]).streak).toBe(3);
  });

  it('forgives one missed day a week, and only one', () => {
    expect(play([MONDAY, MONDAY + 2]).streak).toBe(2); // missed Tuesday
    expect(play([MONDAY, MONDAY + 2, MONDAY + 4]).streak).toBe(1); // missed Thursday too: not free any more
    expect(play([MONDAY, MONDAY + 3]).streak).toBe(1); // two days in a row always break it
  });

  it('gives the free day back in a new week', () => {
    const s = play([MONDAY + 4, MONDAY + 6]); // Friday, miss Saturday, Sunday: free
    expect(s.streak).toBe(2);
    // Monday is the next day (3); missing Tuesday of the new week is free again (4)
    expect(play([MONDAY + 7, MONDAY + 9], s).streak).toBe(4);
    // but a real break of several days starts over
    expect(play([MONDAY + 10], s).streak).toBe(1);
    // an unbroken streak crossing a week boundary keeps its free day for the next week
    const run = play([MONDAY + 5, MONDAY + 6, MONDAY + 7, MONDAY + 9]); // miss Tuesday of the new week
    expect(run.streak).toBe(4);
  });

  it('puts a missed Sunday in the old week and a missed Monday in the new one', () => {
    // Saturday, miss Sunday, play Monday: the free day is spent in the old week
    const a = play([MONDAY + 5, MONDAY + 7]);
    expect(a.streak).toBe(2);
    expect(a.graceWeek).toBe(weekOf(MONDAY + 6));
    // ...so missing the following Tuesday is free again (new week)
    expect(touchDay(a, MONDAY + 9).streak).toBe(3);
    // Sunday, miss Monday, play Tuesday: the free day belongs to the new week, and the old week's is untouched
    const b = play([MONDAY + 6, MONDAY + 8]);
    expect(b.graceWeek).toBe(weekOf(MONDAY + 7));
    expect(graceAvailable(b, MONDAY + 9)).toBe(false);
    expect(graceAvailable(b, MONDAY + 15)).toBe(true);
  });

  it('ignores a day that is not later than the last', () => {
    const s = play([MONDAY + 3]);
    expect(touchDay(s, MONDAY + 1)).toEqual(s);
  });

  it('property: a step is a reset to 1, a step up by one, or no change; it never skips ahead', () => {
    const gaps = fc.array(fc.integer({ min: 0, max: 6 }), { maxLength: 80 });
    fc.assert(
      fc.property(fc.integer({ min: MONDAY, max: MONDAY + 800 }), gaps, (start, steps) => {
        let s = NO_STREAK;
        let today = start;
        for (const gap of steps) {
          today += gap;
          const next = touchDay(s, today);
          if (s.day === 0) expect(next.streak).toBe(1);
          else if (gap === 0) expect(next).toEqual(s);
          else expect([1, s.streak + 1]).toContain(next.streak);
          if (gap >= 3 && s.day !== 0) expect(next.streak).toBe(1);
          if (gap === 1) expect(next.streak).toBe(s.streak + 1);
          expect(next.day).toBeGreaterThanOrEqual(s.day);
          s = next;
        }
      }),
      { numRuns: 300 },
    );
  });
});

describe('calls per week for Mend the Dome (TM-R11)', () => {
  const calls = (days: number[]) => days.reduce(countCall, NO_CALLS);

  it('counts every settled call, several a day included', () => {
    expect(calls([MONDAY, MONDAY, MONDAY + 1]).calls).toBe(3);
  });

  it('starts again at 00:00 UTC on Monday, not on the first call after it', () => {
    const sunday = calls([MONDAY + 6, MONDAY + 6, MONDAY + 6]);
    expect(sunday).toEqual({ week: weekOf(MONDAY), calls: 3 });
    const monday = countCall(sunday, MONDAY + 7);
    expect(monday).toEqual({ week: weekOf(MONDAY) + 1, calls: 1 });
    expect(countCall(monday, MONDAY + 7).calls).toBe(2);
  });

  it('property: the count is the number of calls made in the latest week', () => {
    fc.assert(
      fc.property(fc.integer({ min: MONDAY, max: MONDAY + 500 }), fc.array(fc.integer({ min: 0, max: 5 }), { maxLength: 60 }), (start, steps) => {
        let day = start;
        let w = NO_CALLS;
        const days: number[] = [];
        for (const gap of steps) {
          day += gap;
          days.push(day);
          w = countCall(w, day);
          expect(w.calls).toBe(days.filter((d) => weekOf(d) === weekOf(day)).length);
        }
      }),
      { numRuns: 200 },
    );
  });
});

describe('the daily bubble and the paid cap (TM-R4, TM-R13)', () => {
  it('offers one daily bubble per UTC day', () => {
    expect(dailyReady(0, MONDAY)).toBe(true);
    expect(dailyReady(MONDAY, MONDAY)).toBe(false);
    expect(dailyReady(MONDAY, MONDAY + 1)).toBe(true);
  });

  it('allows 10 paid cracks a day, counted from a fresh start each UTC day', () => {
    expect(PAID_CAP_PER_DAY).toBe(10);
    expect(paidLeft(0, 0, MONDAY)).toBe(10);
    expect(paidLeft(MONDAY, 4, MONDAY)).toBe(6);
    expect(paidLeft(MONDAY, 10, MONDAY)).toBe(0);
    expect(paidLeft(MONDAY, 10, MONDAY + 1)).toBe(10);
    expect(paidLeft(MONDAY, 99, MONDAY)).toBe(0);
  });
});

describe('the Daily Signal (TM-R9)', () => {
  it('is SOL, BTC or ETH, fixed for the whole UTC day and changing at midnight', () => {
    for (let d = MONDAY; d < MONDAY + 30; d++) {
      expect(SIGNALS).toContain(dailySignal(d));
      expect(dailySignal(dayOf(d * 86_400))).toBe(dailySignal(d));
      expect(dailySignal(dayOf(d * 86_400 + 86_399))).toBe(dailySignal(d));
      expect(dailySignal(dayOf((d + 1) * 86_400))).not.toBe(dailySignal(d));
    }
  });

  it('gives each feed a third of the days', () => {
    const count = Object.fromEntries(SIGNALS.map((s) => [s, 0]));
    for (let d = MONDAY; d < MONDAY + 300; d++) count[dailySignal(d)]++;
    expect(Object.values(count)).toEqual([100, 100, 100]);
  });

  it('uses the names of the feeds the page can call', () => {
    expect(chain.FEEDS.map((f) => f.name)).toEqual([...SIGNALS]);
  });
});

/** The fixture is written by `cargo test` from the program's own day rules. */
describe('TypeScript matches the program', () => {
  const fixture = JSON.parse(readFileSync('tests/fixtures/market-days.json', 'utf8')) as {
    stamps: [number, number, number][];
    runs: [number, number, number, number][][];
    counts: [number, number, number][][];
  };

  it('numbers days and weeks the same at every midnight and Monday', () => {
    expect(fixture.stamps.length).toBeGreaterThan(20);
    for (const [t, day, week] of fixture.stamps) {
      expect(dayOf(t), `day of ${t}`).toBe(day);
      expect(weekOf(dayOf(t)), `week of ${t}`).toBe(week);
    }
  });

  it('counts every week the same way', () => {
    expect(fixture.counts.length).toBeGreaterThanOrEqual(40);
    for (const run of fixture.counts) {
      let w = NO_CALLS;
      for (const [today, week, calls] of run) {
        w = countCall(w, today);
        expect(w, `day ${today}`).toEqual({ week, calls });
      }
    }
  });

  it('runs every streak the same way', () => {
    expect(fixture.runs.length).toBeGreaterThanOrEqual(50);
    for (const run of fixture.runs) {
      let s = NO_STREAK;
      for (const [today, day, streak, graceWeek] of run) {
        s = touchDay(s, today);
        expect(s, `day ${today}`).toEqual({ day, streak, graceWeek });
      }
    }
  });
});
