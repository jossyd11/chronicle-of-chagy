import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  FRAGMENTS_PER_BUBBLE, FRAGMENT_BALANCE_CAP, FRAGMENT_DAILY_CAP, NO_FRAGMENTS, canRedeem, earn, fragmentDay, parseFragments, serializeFragments, spend, worth, type Fragments,
} from '../src/core/market/fragments';

const D1 = '2026-12-10';
const D2 = '2026-12-11';

describe('run fragments', () => {
  it('gives 1 for a run and 2 for a win', () => {
    expect([worth(false), worth(true)]).toEqual([1, 2]);
    expect(earn(NO_FRAGMENTS, false, D1)).toMatchObject({ gained: 1, state: { balance: 1, day: D1, earnedToday: 1 } });
    expect(earn(NO_FRAGMENTS, true, D1).gained).toBe(2);
  });

  it('stops at 6 a day and starts again on the next UTC date', () => {
    let f: Fragments = NO_FRAGMENTS;
    for (let i = 0; i < 5; i++) f = earn(f, true, D1).state; // 2 + 2 + 2, then nothing
    expect(f).toEqual({ balance: 6, day: D1, earnedToday: 6 });
    expect(earn(f, true, D1).gained).toBe(0);
    expect(earn(f, true, D2)).toMatchObject({ gained: 2, state: { balance: 8, day: D2, earnedToday: 2 } });
  });

  it('counts a revived run once: a loss that becomes a win adds only the difference', () => {
    const first = earn(NO_FRAGMENTS, false, D1);
    expect(first.gained).toBe(1);
    const second = earn(first.state, true, D1, first.gained);
    expect(second.gained).toBe(1);
    expect(second.state.balance).toBe(2);
    // and a revived run that ends as a loss again adds nothing
    expect(earn(first.state, false, D1, first.gained).gained).toBe(0);
  });

  it('is one rent-only bubble for 6, spent whole', () => {
    expect(FRAGMENTS_PER_BUBBLE).toBe(6);
    expect(canRedeem({ balance: 5, day: D1, earnedToday: 5 })).toBe(false);
    expect(spend({ balance: 5, day: D1, earnedToday: 5 })).toBeNull();
    expect(spend({ balance: 8, day: D1, earnedToday: 6 })).toEqual({ balance: 2, day: D1, earnedToday: 6 });
  });

  it('names the UTC date, whatever the machine timezone', () => {
    expect(fragmentDay(Date.UTC(2026, 11, 10, 23, 59, 59))).toBe(D1);
    expect(fragmentDay(Date.UTC(2026, 11, 11, 0, 0, 0))).toBe(D2);
    expect(fragmentDay(Number.NaN)).toBe('1970-01-01');
  });

  it('reads stored values defensively and keeps them in range', () => {
    expect(parseFragments(null)).toEqual(NO_FRAGMENTS);
    expect(parseFragments('not json')).toEqual(NO_FRAGMENTS);
    expect(parseFragments('{"balance":-5,"day":"soon","earnedToday":"x"}')).toEqual(NO_FRAGMENTS);
    expect(parseFragments('{"balance":9999,"day":"2026-12-10","earnedToday":99}')).toEqual({ balance: FRAGMENT_BALANCE_CAP, day: D1, earnedToday: FRAGMENT_DAILY_CAP });
    const f = { balance: 4, day: D1, earnedToday: 4 };
    expect(parseFragments(serializeFragments(f))).toEqual(f);
  });

  it('property: never more than 6 a day, never more than the balance cap, balance never negative', () => {
    const run = fc.record({ win: fc.boolean(), day: fc.constantFrom(D1, D2), revived: fc.boolean() });
    fc.assert(
      fc.property(fc.array(run, { maxLength: 80 }), (runs) => {
        let f: Fragments = NO_FRAGMENTS;
        for (const r of runs) {
          const first = earn(f, r.win, r.day);
          f = first.state;
          if (r.revived) f = earn(f, true, r.day, first.gained).state;
          expect(f.earnedToday).toBeLessThanOrEqual(FRAGMENT_DAILY_CAP);
          expect(f.balance).toBeLessThanOrEqual(FRAGMENT_BALANCE_CAP);
          expect(f.balance).toBeGreaterThanOrEqual(0);
        }
      }),
      { numRuns: 200 },
    );
  });
});
