import { describe, expect, it } from 'vitest';
import { FACTS_MAX_AGE_MS, parseFacts, titleState, type MarketFacts } from '../src/core/market/titleState';

const NOW = Date.UTC(2026, 11, 10, 12, 0, 0);
const TODAY = Math.floor(NOW / 86_400_000);
const facts = (over: Partial<MarketFacts> = {}): MarketFacts => ({ at: NOW - 1000, freeDay: TODAY, fragmentDay: 0, rewardsLeft: 0, gap: 50, played: false, ...over });

describe('what the title link says', () => {
  it('is the plain name with no facts, or facts too old to mean anything', () => {
    expect(titleState(null, 0, NOW)).toEqual({ kind: 'plain' });
    expect(titleState(facts({ freeDay: 0, at: NOW - FACTS_MAX_AGE_MS - 1 }), 0, NOW)).toEqual({ kind: 'plain' });
    expect(titleState(facts({ at: Number.NaN }), 0, NOW)).toEqual({ kind: 'plain' });
  });

  it('says a bubble is ready when the daily bubble is unused today', () => {
    expect(titleState(facts({ freeDay: TODAY - 1 }), 0, NOW)).toEqual({ kind: 'bubble' });
    expect(titleState(facts({ freeDay: TODAY }), 0, NOW)).toEqual({ kind: 'plain' });
  });

  it('says a bubble is ready for an owed reward bubble, or for 6 fragments not yet used today', () => {
    expect(titleState(facts({ rewardsLeft: 1 }), 0, NOW).kind).toBe('bubble');
    expect(titleState(facts(), 6, NOW).kind).toBe('bubble');
    expect(titleState(facts(), 5, NOW).kind).toBe('plain');
    expect(titleState(facts({ fragmentDay: TODAY }), 6, NOW).kind).toBe('plain');
  });

  it('turns over at 00:00 UTC without the market page being open', () => {
    const f = facts({ freeDay: TODAY });
    expect(titleState(f, 0, NOW).kind).toBe('plain');
    expect(titleState(f, 0, (TODAY + 1) * 86_400_000).kind).toBe('bubble');
  });

  it('shows how far behind MARU is once a call has been made, and a bubble comes first', () => {
    expect(titleState(facts({ played: true, gap: 20 }), 0, NOW)).toEqual({ kind: 'behind', gap: 20 });
    expect(titleState(facts({ played: false, gap: 20 }), 0, NOW).kind).toBe('plain');
    expect(titleState(facts({ played: true, gap: 20, rewardsLeft: 2 }), 0, NOW).kind).toBe('bubble');
    expect(titleState(facts({ played: true, gap: 400 }), 0, NOW).kind).toBe('plain');
  });

  it('reads the stored facts defensively', () => {
    expect(parseFacts(null)).toBeNull();
    expect(parseFacts('nope')).toBeNull();
    expect(parseFacts('{"at":"x"}')).toBeNull();
    expect(parseFacts('{"at":5,"rewardsLeft":-3,"gap":"?"}')).toEqual({ at: 5, freeDay: 0, fragmentDay: 0, rewardsLeft: 0, gap: 50, played: false });
  });
});
