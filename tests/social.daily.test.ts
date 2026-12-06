import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { addDays, dailySeed, hash32, majorVersion, msToNextUtcDay, utcDayKey } from '../src/core/social/dailySeed';
import { challengeDateForLink, generateDailyChallenge } from '../src/core/social/dailyChallenge';
import { DAILY_MODIFIERS, NEUTRAL_MODS, modsFor } from '../src/core/social/modifiers';
import { Rng } from '../src/core/rng';
import { DEFAULT_MISSION_ORDER, MissionDirector } from '../src/core/missions';

// any instant from 2020 to 2100
const instant = fc.integer({ min: Date.UTC(2020, 0, 1), max: Date.UTC(2100, 0, 1) });
const version = fc.tuple(fc.nat(40), fc.nat(40), fc.nat(40)).map(([a, b, c]) => `${a}.${b}.${c}`);

describe('UTC day key (S1-R5)', () => {
  it('is the UTC calendar day, whatever the device time zone', () => {
    expect(utcDayKey(Date.UTC(2026, 11, 5, 23, 59, 59))).toBe('2026-12-05');
    expect(utcDayKey(Date.UTC(2026, 11, 6, 0, 0, 0))).toBe('2026-12-06');
    fc.assert(fc.property(instant, (ms) => {
      const d = new Date(ms);
      expect(utcDayKey(ms)).toBe(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`);
    }));
  });

  it('the countdown is in (0, 24 h] and lands exactly on the next day', () => {
    fc.assert(fc.property(instant, (ms) => {
      const left = msToNextUtcDay(ms);
      expect(left).toBeGreaterThan(0);
      expect(left).toBeLessThanOrEqual(86_400_000);
      expect(utcDayKey(ms + left)).toBe(addDays(utcDayKey(ms), 1));
      expect(utcDayKey(ms + left - 1)).toBe(utcDayKey(ms));
    }));
  });
});

describe('daily challenge determinism (S1-R4)', () => {
  it('two devices get deeply equal challenges for any date and version', () => {
    fc.assert(fc.property(instant, version, (ms, v) => {
      const date = utcDayKey(ms);
      // "device A" and "device B": separate calls, separate Rng instances, nothing shared
      expect(generateDailyChallenge(date, v)).toEqual(generateDailyChallenge(date, v));
    }));
  });

  it('a patch or minor release keeps the challenge; a major release changes the seed', () => {
    expect(generateDailyChallenge('2026-12-05', '1.0.0')).toEqual(generateDailyChallenge('2026-12-05', '1.7.3'));
    expect(dailySeed('2026-12-05', '1.0.0')).not.toBe(dailySeed('2026-12-05', '2.0.0'));
    expect(majorVersion('v3.2.1')).toBe('3');
    expect(majorVersion('garbage')).toBe('0');
  });

  it('changing the date changes the seed', () => {
    fc.assert(fc.property(instant, fc.integer({ min: 1, max: 3000 }), (ms, n) => {
      const a = utcDayKey(ms);
      expect(dailySeed(a, '1.0.0')).not.toBe(dailySeed(addDays(a, n), '1.0.0'));
    }));
  });

  it('every field is valid: one known modifier, a full contract rotation, 32-bit seeds', () => {
    fc.assert(fc.property(instant, (ms) => {
      const c = generateDailyChallenge(utcDayKey(ms), '1.0.0');
      expect(DAILY_MODIFIERS.map((m) => m.id)).toContain(c.modifierId);
      expect([...c.contractIds].sort()).toEqual([...DEFAULT_MISSION_ORDER].sort());
      for (const s of [c.seed, c.cageAnchorSeed, c.stormSeed]) expect(Number.isInteger(s) && s >= 0 && s < 2 ** 32).toBe(true);
      expect(c.weatherId).toBe(c.modifierId === 'rain-day' ? 'rain' : 'storm-cycle');
      expect(Object.isFrozen(c)).toBe(true);
    }));
  });

  it('over a year, every modifier comes up', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 365; i++) seen.add(generateDailyChallenge(addDays('2027-01-01', i), '1.0.0').modifierId);
    expect(seen.size).toBe(DAILY_MODIFIERS.length);
  });

  it('hash32 is stable (pinned values, so a refactor cannot silently change every day)', () => {
    expect(hash32('')).toBe(hash32(''));
    expect(dailySeed('2026-12-05', '1.0.0')).toBe(hash32('2026-12-05:1'));
    expect(hash32('2026-12-05:1')).toBe(4008943758);
    expect(generateDailyChallenge('2026-12-05', '1.0.0').seed).toBe(4008943758);
  });
});

describe('the existing generators take the seed', () => {
  it('Rng.reseed restarts the exact stream of new Rng(seed)', () => {
    fc.assert(fc.property(fc.nat(), fc.nat(), (a, b) => {
      const r = new Rng(a);
      r.next(); r.next();
      r.reseed(b);
      const fresh = new Rng(b);
      for (let i = 0; i < 5; i++) expect(r.next()).toBe(fresh.next());
    }));
  });

  it('MissionDirector rolls contracts in the challenge order, and bad orders fall back', () => {
    const c = generateDailyChallenge('2026-12-05', '1.0.0');
    const m = new MissionDirector(new Rng(c.seed));
    m.setOrder(c.contractIds);
    const rolled: string[] = [];
    for (let i = 0; i < 3; i++) {
      m.update(10, 0, 'savanna', 0, 0, 2);
      rolled.push(m.current!.def.kind);
      m.current = null;
    }
    expect(rolled).toEqual([...c.contractIds]);
    m.setOrder(['nope']);
    m.reset();
    m.update(10, 0, 'savanna', 0, 0, 2);
    expect(m.current!.def.kind).toBe(DEFAULT_MISSION_ORDER[0]);
  });
});

describe('modifiers (S1-R7)', () => {
  it('there are 7, ids are unique, and every knob is finite and non-negative', () => {
    expect(DAILY_MODIFIERS).toHaveLength(7);
    expect(new Set(DAILY_MODIFIERS.map((m) => m.id)).size).toBe(7);
    for (const m of DAILY_MODIFIERS) {
      for (const [k, v] of Object.entries(modsFor(m.id))) {
        if (typeof v === 'number') expect(Number.isFinite(v) && v >= 0, `${m.id}.${k}`).toBe(true);
      }
    }
    expect(modsFor('unknown')).toEqual(NEUTRAL_MODS);
  });
});

describe('deep link day (S1-R14)', () => {
  it('plays the link day if it is today or yesterday, otherwise today', () => {
    expect(challengeDateForLink('2026-12-05', '2026-12-05')).toBe('2026-12-05');
    expect(challengeDateForLink('2026-12-04', '2026-12-05')).toBe('2026-12-04');
    expect(challengeDateForLink('2026-12-01', '2026-12-05')).toBe('2026-12-05');
    expect(challengeDateForLink('2026-12-09', '2026-12-05')).toBe('2026-12-05');
    expect(challengeDateForLink('2026-13-40', '2026-12-05')).toBe('2026-12-05');
  });
});
