import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { EMPTY_STATS, parseStats, recordCall, recordCrack, recordVisit, serializeStats } from '../src/core/market/stats';

describe('your log (TM-T15)', () => {
  it('counts cracks and calls, practice apart from real', () => {
    let s = recordCrack(recordCrack(EMPTY_STATS, false), true);
    s = recordCall(recordCall(recordCall(s, false), false), true);
    expect(s).toMatchObject({ cracks: 1, practiceCracks: 1, calls: 2, practiceCalls: 1 });
  });

  it('counts a day once, in order, and ignores a clock that goes backwards', () => {
    let s = recordVisit(EMPTY_STATS, 20797);
    s = recordVisit(s, 20797);
    s = recordVisit(s, 20799);
    s = recordVisit(s, 20790);
    expect(s).toMatchObject({ days: 2, firstDay: 20797, lastDay: 20799 });
    expect(recordVisit(EMPTY_STATS, NaN)).toBe(EMPTY_STATS);
    expect(recordVisit(EMPTY_STATS, 0)).toBe(EMPTY_STATS);
  });

  it('survives a round trip, and any other stored value reads as empty or clamped', () => {
    fc.assert(fc.property(fc.array(fc.constantFrom('crack', 'practiceCrack', 'call', 'practiceCall'), { maxLength: 30 }), fc.integer({ min: 1, max: 30000 }), (acts, day) => {
      let s = recordVisit(EMPTY_STATS, day);
      for (const a of acts) s = a === 'crack' ? recordCrack(s, false) : a === 'practiceCrack' ? recordCrack(s, true) : a === 'call' ? recordCall(s, false) : recordCall(s, true);
      expect(parseStats(serializeStats(s))).toEqual(s);
    }));
    for (const bad of [null, '', 'x', '[]', '{"v":2}', '{"v":1,"firstDay":9,"lastDay":3}']) expect(parseStats(bad)).toEqual(EMPTY_STATS);
    expect(parseStats('{"v":1,"cracks":-5,"calls":1e99,"days":"x"}')).toMatchObject({ cracks: 0, calls: 1_000_000, days: 0 });
  });

  it('holds only counts and three day numbers: no id, wallet or time of day', () => {
    expect(Object.keys(EMPTY_STATS).sort()).toEqual(['calls', 'cracks', 'days', 'firstDay', 'lastDay', 'practiceCalls', 'practiceCracks', 'v']);
  });

  it('is kept on this device: the log code has no network, wallet or chain access', () => {
    for (const file of ['src/core/market/stats.ts', 'src/market/log.ts']) {
      const src = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      expect(src, file).not.toMatch(/fetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|navigator\.|gtag|analytics|\bchain\b|wallet|PublicKey/i);
    }
  });

  it('is read by the page only: the game never imports it', () => {
    const game = readFileSync('src/game/marketBridge.ts', 'utf8') + readFileSync('src/game/economy/EconomyFeature.ts', 'utf8');
    expect(game).not.toMatch(/market\/stats|chagy\.market\.stats/);
  });
});
