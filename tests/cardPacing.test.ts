import { describe, expect, it } from 'vitest';
import { CARDS } from '../src/core/economy';
import { PROFILES, simulate } from '../tools/card-foundry/pacing';

/**
 * Guards the feel of the card unlock thresholds (src/core/economy/cards.ts). The player profiles in
 * tools/card-foundry/pacing.ts are assumptions, not measurements, so the bands are wide: they catch
 * a threshold edit that makes the set trivial or out of reach, not a few days of drift.
 */
const by = (name: string) => simulate(PROFILES.find((p) => p.name === name)!);
const casual = by('casual');
const regular = by('regular');
const dedicated = by('dedicated');

describe('card pacing', () => {
  it('is deterministic', () => {
    expect(simulate(PROFILES[1])).toEqual(simulate(PROFILES[1]));
  });

  it('hooks on the first day without giving the set away', () => {
    expect(casual.firstDay).toBeGreaterThanOrEqual(3);
    expect(casual.firstDay).toBeLessThanOrEqual(5);
    expect(regular.firstDay).toBeGreaterThanOrEqual(4);
    expect(regular.firstDay).toBeLessThanOrEqual(6);
    expect(dedicated.firstDay).toBeLessThanOrEqual(10);
  });

  it('lets every profile finish the set, in a sensible time', () => {
    expect(casual.completeDay).not.toBeNull();
    expect(casual.completeDay!).toBeGreaterThanOrEqual(45);
    expect(casual.completeDay!).toBeLessThanOrEqual(90);
    expect(regular.completeDay!).toBeGreaterThanOrEqual(12);
    expect(regular.completeDay!).toBeLessThanOrEqual(30);
    expect(dedicated.completeDay!).toBeGreaterThanOrEqual(6);
    expect(dedicated.completeDay!).toBeLessThanOrEqual(16);
  });

  it('keeps the big names for later and the common cards for the start', () => {
    for (const c of CARDS.filter((x) => x.rarity === 'common')) expect(regular.day[c.id], c.id).toBeLessThanOrEqual(3);
    expect(regular.day['ally-pako']).toBeGreaterThanOrEqual(6);
    expect(regular.day['enemy-bigbang']).toBeGreaterThanOrEqual(5);
    expect(casual.day['ally-pako']).toBeGreaterThan(casual.day['enemy-maru']);
  });

  it('ties the last legendary to Daily Challenges, which cannot be rushed: dedicated players wait for it too', () => {
    // one Daily a day at most, so even a player who plays every day needs ten days for PAKO
    expect(dedicated.day['ally-pako']).toBeGreaterThanOrEqual(10);
    // and the gap between casual and regular is about the gap in days played, not the gap in volume
    expect(casual.day['ally-pako'] / regular.day['ally-pako']).toBeLessThan(4);
  });

  it('trickles: no more than a handful of cards unlock on any one day after the first', () => {
    for (const r of [casual, regular]) {
      const perDay = new Map<number, number>();
      for (const d of Object.values(r.day)) if (d > 1) perDay.set(d, (perDay.get(d) ?? 0) + 1);
      for (const [d, n] of perDay) expect(n, `${r.profile} day ${d}`).toBeLessThanOrEqual(4);
    }
  });

  it('spreads the unlocks over time for a regular player: a new card every few days', () => {
    const days = [...new Set(Object.values(regular.day))].sort((a, b) => a - b);
    for (let i = 1; i < days.length; i++) expect(days[i] - days[i - 1], `after day ${days[i - 1]}`).toBeLessThanOrEqual(9);
  });
});
