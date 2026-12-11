import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ECHO_LEAD_MAX_AGE_MS, parseEchoLead, serializeEchoLead } from '../src/core/market/echoRace';
import { FRAGMENT_DAILY_CAP, endLine, hudText, type Fragments } from '../src/core/market/fragments';
import { echoText, readMarketProgress, titleAria, titleLabel } from '../src/game/marketBridge';

const f = (balance: number, earnedToday = 0, day = '2026-12-10'): Fragments => ({ balance, day, earnedToday });

describe('end-of-run fragment line (TM-T16)', () => {
  it('says what the run gave and the total', () => {
    expect(endLine(2, f(4, 2), '2026-12-10')).toBe('+2 RUN FRAGMENTS · TOTAL 4');
    expect(endLine(1, f(1, 1), '2026-12-10')).toBe('+1 RUN FRAGMENT · TOTAL 1');
  });

  it('explains a run that gave none because of the daily limit, and otherwise just shows the total', () => {
    expect(endLine(0, f(6, FRAGMENT_DAILY_CAP), '2026-12-10')).toBe("RUN FRAGMENTS · TOTAL 6 · TODAY'S LIMIT REACHED");
    expect(endLine(0, f(6, FRAGMENT_DAILY_CAP, '2026-12-09'), '2026-12-10')).toBe('RUN FRAGMENTS · TOTAL 6');
  });

  it('makes no offer, whatever the run was (TM-R12)', () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: 2 }), fc.integer({ min: 0, max: 60 }), fc.integer({ min: 0, max: 6 }), (gained, balance, earned) => {
      const line = endLine(gained, f(balance, earned), '2026-12-10');
      expect(line).not.toMatch(/ready|bubble|buy|get|claim|now|last|hurry|only|miss|almost|spend|redeem/i);
    }));
  });

  it('keeps the HUD counter empty until there is something to show', () => {
    expect(hudText(0)).toBe('');
    expect(hudText(3)).toBe('3');
  });
});

describe('Echo on the title link', () => {
  const now = 1_800_000_000_000;
  it('round-trips a lead and ignores anything old, from the future, or malformed', () => {
    expect(parseEchoLead(serializeEchoLead(10, now), now)).toBe(10);
    expect(parseEchoLead(serializeEchoLead(-30, now), now + 1000)).toBe(-30);
    expect(parseEchoLead(serializeEchoLead(10, now), now + ECHO_LEAD_MAX_AGE_MS + 1)).toBeNull();
    expect(parseEchoLead(serializeEchoLead(10, now + 3_600_000), now)).toBeNull();
    for (const bad of [null, '', 'x', '{}', '{"v":2,"at":1,"lead":1}', `{"v":1,"at":${now},"lead":"9"}`, `{"v":1,"at":${now},"lead":null}`]) expect(parseEchoLead(bad, now)).toBeNull();
  });

  it('clamps what it reads and what it writes', () => {
    expect(parseEchoLead(`{"v":1,"at":${now},"lead":9999}`, now)).toBe(100);
    expect(JSON.parse(serializeEchoLead(-9999, now)).lead).toBe(-100);
  });

  it('adds the Echo to the label, never over a ready bubble', () => {
    expect(echoText(10)).toBe('10 AHEAD OF ECHO');
    expect(echoText(-20)).toBe('20 BEHIND ECHO');
    expect(echoText(0)).toBe('LEVEL WITH ECHO');
    expect(titleLabel({ kind: 'behind', gap: 20 }, 10)).toBe('MARU IS 20 BEHIND · 10 AHEAD OF ECHO');
    expect(titleLabel({ kind: 'plain' }, -5)).toBe('THE DEBT EXCHANGE · 5 BEHIND ECHO');
    expect(titleLabel({ kind: 'bubble' }, 10)).toBe('BUBBLE READY');
    expect(titleLabel({ kind: 'plain' })).toBe('THE DEBT EXCHANGE · COLLECT · CALL · TRADE');
    expect(titleAria({ kind: 'plain' }, 10)).toContain('10 ahead of echo');
  });
});

describe('Debt Exchange sets in the Collection Book', () => {
  it('lists every set with its size when nothing is owned', () => {
    const p = readMarketProgress();
    expect(p.length).toBeGreaterThanOrEqual(3);
    for (const s of p) {
      expect(s.have).toBe(0);
      expect(s.total).toBeGreaterThan(0);
    }
  });
});

describe('where the links live', () => {
  const html = readFileSync('index.html', 'utf8');
  it('starts both new links hidden, so Android and Playgama never show them', () => {
    expect(html).toMatch(/<a id="btn-market2"[^>]*\shidden>/);
    expect(html).toMatch(/<div id="end-market"[^>]*\shidden>/);
    expect(html).toMatch(/<div id="hud-frag"[^>]*\shidden>/);
  });
  it('opens the pause link in a new tab, so a paused run survives', () => {
    expect(html).toMatch(/<a id="btn-market2"[^>]*target="_blank"[^>]*rel="noopener"/);
  });
  it('unhides them only from the web-only bridge', () => {
    const users = ['src/main.ts', 'src/app.ts', 'src/game/Game.ts', 'src/game/marketBridge.ts'].filter((p) => readFileSync(p, 'utf8').includes('showMarketLinks'));
    expect(users).toEqual(['src/game/marketBridge.ts']);
    const main = readFileSync('src/main.ts', 'utf8');
    expect(main).toMatch(/if \(WEB_BUILD\)/);
    // WEB_BUILD is false for every app build (Android and iOS) and for Playgama
    const mode = readFileSync('src/config/buildMode.ts', 'utf8');
    expect(mode).toMatch(/WEB_BUILD = !APP_BUILD && !PLAYGAMA_BUILD/);
    expect(mode).toMatch(/APP_BUILD = ANDROID_BUILD \|\| IOS_BUILD/);
  });
});
