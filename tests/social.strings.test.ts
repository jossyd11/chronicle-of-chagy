import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { STRINGS, clockText, countdownText, modDesc, modName, scoreText, t } from '../src/i18n/strings';
import { DAILY_MODIFIERS } from '../src/core/social/modifiers';

describe('strings dictionary (S1-R19)', () => {
  it('every modifier has a name and a description', () => {
    for (const m of DAILY_MODIFIERS) {
      expect(STRINGS.en[`mod.${m.id}.name` as keyof typeof STRINGS.en], m.id).toBeTruthy();
      expect(modDesc(m.id), m.id).not.toBe('');
      expect(modName(m.id)).toBe(STRINGS.en[`mod.${m.id}.name` as keyof typeof STRINGS.en]);
    }
    expect(modName('not-a-mod')).toBe('NOT-A-MOD');
  });

  it('fills placeholders and leaves unknown ones alone', () => {
    expect(t('daily.best', { score: '1,200' })).toBe('BEST TODAY 1,200');
    expect(t('daily.best')).toBe('BEST TODAY {score}');
    expect(t('link.bannerToday', { team: 'Team PAKO', score: 5 })).toContain('Team PAKO');
  });

  it('no English string contains markup', () => {
    for (const v of Object.values(STRINGS.en)) expect(v).not.toMatch(/[<>]/);
  });

  it('formatters are locale independent and never negative', () => {
    expect(scoreText(18420)).toBe('18,420');
    expect(scoreText(1234567)).toBe('1,234,567');
    expect(clockText(61)).toBe('1:01');
    expect(countdownText(3_723_000)).toBe('1:02:03');
    fc.assert(fc.property(fc.double({ noNaN: false }), (x) => {
      expect(scoreText(x)).toMatch(/^\d{1,3}(,\d{3})*$/);
      expect(clockText(x)).toMatch(/^\d+:\d{2}$/);
      expect(countdownText(x)).toMatch(/^\d+:\d{2}:\d{2}$/);
    }));
  });
});
