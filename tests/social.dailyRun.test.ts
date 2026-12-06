import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { DAILY_RUN, DailyRun, outcomeFor, runSetup, scaledCount } from '../src/core/social/dailyRun';
import { generateDailyChallenge } from '../src/core/social/dailyChallenge';
import { DAILY_MODIFIERS, NEUTRAL_MODS, modsFor } from '../src/core/social/modifiers';
import { buildRunSummary } from '../src/core/social/runSummary';
import { computeScore } from '../src/core/social/score';
import { decodeShareCode, encodeShareCode } from '../src/core/social/shareCode';
import { freshProgress, recordRun, setFaction } from '../src/core/social/socialProgress';
import { TimeDebt } from '../src/core/timeDebt';
import { SocialFeature } from '../src/game/social/SocialFeature';
import type { SaveStorage } from '../src/core/regions/saveGame';

const memory = (): SaveStorage => { const m = new Map<string, string>(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }; };
const stats = (simNow: number) => ({ runScore: 4000, alliesFreed: 2, enemiesDefeated: 20, contractsCompleted: 1, region: 'savanna', simNow });

describe('daily run clock (S1-R9)', () => {
  it('runs 8 minutes of sim time and never goes below 0', () => {
    const r = new DailyRun(generateDailyChallenge('2026-12-05', '1.0.0'), 100);
    expect(DAILY_RUN.limitSec).toBe(480);
    expect(r.remaining(100)).toBe(480);
    expect(r.remaining(100 + 479)).toBe(1);
    expect(r.expired(100 + 479.9)).toBe(false);
    expect(r.expired(100 + 480)).toBe(true);
    fc.assert(fc.property(fc.double({ min: -1e6, max: 1e6, noNaN: true }), (t) => {
      const left = r.remaining(t);
      expect(left).toBeGreaterThanOrEqual(0);
      expect(left).toBeLessThanOrEqual(480);
      expect(r.elapsed(t)).toBeCloseTo(480 - left, 9);
    }));
  });

  it('ends on win, loss or timer: causes map to outcomes, and retiring is a loss', () => {
    expect(outcomeFor('victory')).toBe('win');
    expect(outcomeFor('timeout')).toBe('timeout');
    expect(outcomeFor('robots')).toBe('loss');
    expect(outcomeFor('collapse')).toBe('loss');
    expect(outcomeFor('retire')).toBe('loss');
  });
});

describe('rollover (S1-R6)', () => {
  it('a run started before 00:00 UTC keeps its seed after midnight, and the next challenge is the new day', () => {
    let clock = Date.UTC(2026, 11, 5, 23, 58, 0);
    const social = new SocialFeature(() => clock, memory(), true);
    const before = social.todayChallenge();
    social.beginRun(before, 0);
    clock = Date.UTC(2026, 11, 6, 0, 3, 0); // the run crosses midnight
    expect(social.daily).toEqual(before);
    expect(social.daily!.seed).toBe(generateDailyChallenge('2026-12-05', '1.0.0').seed);
    const end = social.endRun('timeout', stats(300))!;
    expect(end.summary.date).toBe('2026-12-05'); // scored on the day it was played
    expect(social.againChallenge()!.date).toBe('2026-12-06'); // then the new challenge is offered
    expect(social.againChallenge()!.seed).not.toBe(before.seed);
  });
});

describe('SocialFeature end of run (S1-R1, S1-R8)', () => {
  it('a daily run produces a RunSummary and keeps the best per day; a normal run produces none', () => {
    const social = new SocialFeature(() => Date.UTC(2026, 11, 5, 12), memory(), true);
    social.setProgress(setFaction(social.progress, 'pako'));
    expect(social.endRun('robots', stats(10))).toBeNull(); // no daily run going
    social.beginRun(social.todayChallenge(), 0);
    const a = social.endRun('victory', stats(200))!;
    expect(a.summary).toMatchObject({ outcome: 'win', faction: 'pako', date: '2026-12-05', durationSec: 200, alliesFreed: 2 });
    expect(a.newBest).toBe(true);
    social.beginRun(social.todayChallenge(), 0);
    const b = social.endRun('robots', { ...stats(50), runScore: 10 })!;
    expect(b.newBest).toBe(false);
    expect(social.progress.best['2026-12-05']).toBe(a.summary.score);
    expect(social.againChallenge()).not.toBeNull();
  });

  it('with the flag off everything is neutral', () => {
    const social = new SocialFeature(() => Date.UTC(2026, 11, 5), memory(), false);
    const setup = social.beginRun(social.todayChallenge(), 0);
    expect(setup.daily).toBeNull();
    expect(social.mods).toEqual(NEUTRAL_MODS);
    expect(social.timedOut(1e9)).toBe(false);
    expect(social.endRun('timeout', stats(1))).toBeNull();
    expect(social.againChallenge()).toBeNull();
  });
});

describe('run setup feeds the existing generators', () => {
  it('a normal run keeps the old seeds and neutral knobs', () => {
    const r = runSetup(null);
    expect(r).toMatchObject({ rngSeed: null, stormSeed: null, cageSeed: 1337, cagesTotal: 5, cagesActive: 2, contractOrder: [] });
    expect(r.mods).toEqual(NEUTRAL_MODS);
  });

  it('a daily run uses the challenge seeds; double allies doubles the cages', () => {
    for (const m of DAILY_MODIFIERS) {
      const ch = { ...generateDailyChallenge('2026-12-05', '1.0.0'), modifierId: m.id };
      const r = runSetup(ch);
      expect(r.rngSeed).toBe(ch.seed);
      expect(r.stormSeed).toBe(ch.stormSeed);
      expect(r.cageSeed).toBe(ch.cageAnchorSeed);
      expect(r.contractOrder).toEqual(ch.contractIds);
      expect(r.cagesTotal).toBe(m.id === 'double-allies' ? 10 : 5);
      expect(r.mods).toEqual(modsFor(m.id));
    }
  });

  it('patrol scaling keeps at least one enemy and never adds any', () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: 20 }), fc.double({ min: 0, max: 2, noNaN: true }), (n, s) => {
      const k = scaledCount(n, s);
      expect(k).toBeLessThanOrEqual(n);
      if (n > 0) expect(k).toBeGreaterThanOrEqual(1);
    }));
  });
});

describe('no Time Debt coupling (hard rule)', () => {
  it('only time-surge touches Time Debt gain; allies (double-allies) never do', () => {
    for (const m of DAILY_MODIFIERS) expect(modsFor(m.id).debtGain, m.id).toBe(m.id === 'time-surge' ? 1.35 : 1);
    expect(modsFor('double-allies').debtGain).toBe(1);
  });

  it('scoring, summaries, share codes and progress never change a TimeDebt', () => {
    fc.assert(fc.property(fc.double({ min: 0, max: 99, noNaN: true }), fc.integer({ min: 0, max: 99 }), (v, allies) => {
      const debt = new TimeDebt();
      debt.add(v);
      const before = { value: debt.value, stage: debt.stage() };
      const s = buildRunSummary({ runScore: 1000, alliesFreed: allies, enemiesDefeated: 3, contractsCompleted: 1, durationSec: 60, region: 'savanna' },
        { date: '2026-12-05', gameVersion: '1.0.0', modifierId: 'double-allies', faction: 'squirrel', outcome: 'loss' });
      computeScore({ runScore: 1, alliesFreed: allies, enemiesDefeated: 1, contractsCompleted: 1, durationSec: 1, won: false });
      decodeShareCode(encodeShareCode({ d: s.date, s: s.score, a: s.alliesFreed, f: s.faction }));
      recordRun(freshProgress(), s.date, s.score, s.date);
      const social = new SocialFeature(() => Date.UTC(2026, 11, 5), memory(), true);
      social.beginRun(social.todayChallenge(), 0);
      social.endRun('timeout', { runScore: 1, alliesFreed: allies, enemiesDefeated: 1, contractsCompleted: 1, region: 'campus', simNow: 5 });
      expect({ value: debt.value, stage: debt.stage() }).toEqual(before);
    }), { numRuns: 50 });
  });
});
