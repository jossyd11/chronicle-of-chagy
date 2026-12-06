import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { SCORE_CONFIG, computeScore, maxScore, type ScoreStats } from '../src/core/social/score';
import { buildRunSummary, type RunStatsInput } from '../src/core/social/runSummary';

const anyNum = fc.oneof(fc.double({ noNaN: false }), fc.integer({ min: -1e9, max: 1e9 }), fc.constant(Number.NaN), fc.constant(Number.POSITIVE_INFINITY), fc.constant(-0));
const stats = fc.record({ runScore: anyNum, alliesFreed: anyNum, enemiesDefeated: anyNum, contractsCompleted: anyNum, durationSec: anyNum, won: fc.boolean() });
const KEYS = ['runScore', 'alliesFreed', 'enemiesDefeated', 'contractsCompleted', 'durationSec'] as const;

describe('computeScore (S1-R2, S1-R3)', () => {
  it('is always a finite, non-negative integer within maxScore', () => {
    fc.assert(fc.property(stats, (s) => {
      const v = computeScore(s);
      expect(Number.isFinite(v)).toBe(true);
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(maxScore());
    }));
  });

  it('never decreases when any one stat increases', () => {
    fc.assert(fc.property(stats, fc.constantFrom(...KEYS), fc.double({ min: 0, max: 1e7, noNaN: true }), (s, key, more) => {
      const base = { ...s, [key]: Number.isFinite(s[key]) ? s[key] : 0 } as ScoreStats;
      const up = { ...base, [key]: base[key] + more } as ScoreStats;
      expect(computeScore(up)).toBeGreaterThanOrEqual(computeScore(base));
    }));
    fc.assert(fc.property(stats, (s) => {
      expect(computeScore({ ...s, won: true })).toBeGreaterThanOrEqual(computeScore({ ...s, won: false }));
    }));
  });

  it('is stable under reordering of equal inputs', () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: 99 }), (n) => {
      const a = computeScore({ runScore: n, alliesFreed: n, enemiesDefeated: 0, contractsCompleted: 0, durationSec: 0, won: false });
      const b = computeScore({ alliesFreed: n, runScore: n, durationSec: 0, contractsCompleted: 0, enemiesDefeated: 0, won: false });
      expect(a).toBe(b);
    }));
  });

  it('uses the configured weights (one ally is worth its weight)', () => {
    const zero: ScoreStats = { runScore: 0, alliesFreed: 0, enemiesDefeated: 0, contractsCompleted: 0, durationSec: 0, won: false };
    expect(computeScore(zero)).toBe(0);
    expect(computeScore({ ...zero, alliesFreed: 1 })).toBe(SCORE_CONFIG.weights.alliesFreed);
    expect(computeScore({ ...zero, won: true })).toBe(SCORE_CONFIG.winBonus);
    expect(computeScore({ ...zero, durationSec: 10_000 })).toBe(SCORE_CONFIG.weights.durationSec * SCORE_CONFIG.caps.durationSec);
    // a negative or broken weight counts as 0 rather than flipping monotonicity
    const bad = { ...SCORE_CONFIG, weights: { ...SCORE_CONFIG.weights, alliesFreed: -5 } };
    expect(computeScore({ ...zero, alliesFreed: 3 }, bad)).toBe(0);
  });
});

describe('buildRunSummary (S1-R1)', () => {
  const real: RunStatsInput = { runScore: 8420, alliesFreed: 2, enemiesDefeated: 31, contractsCompleted: 3, durationSec: 412.7, region: 'savanna' };
  const ctx = { date: '2026-12-05', gameVersion: '1.0.0', modifierId: 'fire-season', faction: 'pako' as const, outcome: 'timeout' as const };

  it('builds from real stats with every field and is frozen', () => {
    const s = buildRunSummary(real, ctx);
    expect(s).toEqual({
      v: 1, date: '2026-12-05', gameVersion: '1.0.0', modifierId: 'fire-season', faction: 'pako',
      score: 8420 + 2 * 1000 + 31 * 10 + 3 * 500 + 412 * 2, durationSec: 412, alliesFreed: 2, enemiesDefeated: 31,
      contractsCompleted: 3, regionReached: 'savanna', outcome: 'timeout',
    });
    expect(Object.isFrozen(s)).toBe(true);
    expect(() => { (s as { score: number }).score = 1; }).toThrow();
  });

  it('sanitises anything odd instead of throwing', () => {
    fc.assert(fc.property(fc.record({ runScore: anyNum, alliesFreed: anyNum, enemiesDefeated: anyNum, contractsCompleted: anyNum, durationSec: anyNum, region: fc.string() }), fc.string(), fc.string(), (st, date, mod) => {
      const s = buildRunSummary(st, { ...ctx, date, modifierId: mod });
      for (const k of ['score', 'durationSec', 'alliesFreed', 'enemiesDefeated', 'contractsCompleted'] as const) {
        expect(Number.isInteger(s[k]) && s[k] >= 0).toBe(true);
      }
      expect(s.regionReached).toMatch(/^[a-z0-9-]+$/);
      expect(s.modifierId).toMatch(/^[a-z0-9-]+$/);
      expect(s.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }));
  });
});
