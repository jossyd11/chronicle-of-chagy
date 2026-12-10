import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DOME_WEEKLY_GOAL, callsThisWeek, domeFill, onePerPlayer } from '../src/core/market/dome';

const W = 2_970;
const p = (owner: string, week: number, weekCalls: number) => ({ owner, week, weekCalls });

describe('Mend the Dome (TM-R11)', () => {
  it('has a fixed goal', () => expect(DOME_WEEKLY_GOAL).toBe(500));

  it('adds up everyone’s calls this week', () => {
    const fill = domeFill([p('a', W, 10), p('b', W, 25), p('c', W, 5)], W);
    expect(fill).toMatchObject({ calls: 40, goal: 500, full: false, players: 3 });
    expect(fill.fraction).toBeCloseTo(0.08);
  });

  it('counts nothing from an earlier week: the Dome starts empty on Monday', () => {
    expect(domeFill([p('a', W - 1, 400), p('b', W, 3)], W).calls).toBe(3);
    expect(domeFill([p('a', W - 1, 400)], W)).toMatchObject({ calls: 0, fraction: 0, full: false, players: 0 });
  });

  it('is full at the goal and never more than full', () => {
    expect(domeFill([p('a', W, 499)], W).full).toBe(false);
    const full = domeFill([p('a', W, 300), p('b', W, 300)], W);
    expect(full).toMatchObject({ calls: 600, fraction: 1, full: true });
  });

  it('counts a player once even when two copies of their record exist', () => {
    const records = [p('a', W, 12), p('a', W, 9), p('b', W, 1)];
    expect(onePerPlayer(records)).toHaveLength(2);
    expect(domeFill(records, W).calls).toBe(13); // the first copy listed (the rollup one) wins
  });

  it('shows a player their own count, and 0 once their count is from an earlier week', () => {
    expect(callsThisWeek(W, 7, W)).toBe(7);
    expect(callsThisWeek(W - 1, 7, W)).toBe(0);
  });

  it('property: the total is the sum of this week’s calls, and the fraction stays in 0 to 1', () => {
    const record = fc.record({ owner: fc.constantFrom('a', 'b', 'c', 'd', 'e', 'f'), week: fc.integer({ min: W - 2, max: W }), weekCalls: fc.integer({ min: 0, max: 400 }) });
    fc.assert(
      fc.property(fc.array(record, { maxLength: 30 }), (records) => {
        const fill = domeFill(records, W);
        const expected = onePerPlayer(records).filter((r) => r.week === W).reduce((n, r) => n + r.weekCalls, 0);
        expect(fill.calls).toBe(expected);
        expect(fill.fraction).toBeGreaterThanOrEqual(0);
        expect(fill.fraction).toBeLessThanOrEqual(1);
        expect(fill.full).toBe(expected >= DOME_WEEKLY_GOAL);
      }),
      { numRuns: 300 },
    );
  });
});
