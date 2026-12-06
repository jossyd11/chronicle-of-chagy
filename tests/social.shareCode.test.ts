import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { SHARE_CODE, decodeShareCode, encodeShareCode, type ShareInput } from '../src/core/social/shareCode';
import { maxScore } from '../src/core/social/score';
import { addDays, hash32 } from '../src/core/social/dailySeed';

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const result: fc.Arbitrary<ShareInput> = fc.record({
  d: fc.integer({ min: 0, max: 29_000 }).map((n) => addDays('2020-01-01', n)),
  s: fc.integer({ min: 0, max: maxScore() }),
  a: fc.integer({ min: 0, max: SHARE_CODE.maxAllies }),
  f: fc.constantFrom('squirrel' as const, 'pako' as const),
});

describe('share code (S1-R13, S1-R15)', () => {
  it('round trips: decode(encode(x)) equals x, in 18 url-safe characters', () => {
    fc.assert(fc.property(result, (x) => {
      const code = encodeShareCode(x)!;
      expect(code).toMatch(/^[A-Za-z0-9_-]{18}$/);
      const back = decodeShareCode(code)!;
      expect({ d: back.d, s: back.s, a: back.a, f: back.f }).toEqual(x);
      expect(back.v).toBe(1);
    }));
  });

  it('rejects any single-character change', () => {
    fc.assert(fc.property(result, fc.nat(), fc.nat(), (x, pos, sym) => {
      const code = encodeShareCode(x)!;
      const i = pos % code.length;
      const ch = B64[sym % 64] === code[i] ? B64[(sym + 1) % 64] : B64[sym % 64];
      const bad = code.slice(0, i) + ch + code.slice(i + 1);
      expect(decodeShareCode(bad)).toBeNull();
    }), { numRuns: 2000 });
  });

  it('rejects dropped, added or swapped characters', () => {
    fc.assert(fc.property(result, fc.nat(), (x, pos) => {
      const code = encodeShareCode(x)!;
      const i = pos % (code.length - 1);
      expect(decodeShareCode(code.slice(0, i) + code.slice(i + 1))).toBeNull();
      expect(decodeShareCode(code + 'A')).toBeNull();
      if (code[i] !== code[i + 1]) expect(decodeShareCode(code.slice(0, i) + code[i + 1] + code[i] + code.slice(i + 2))).toBeNull();
    }));
  });

  it('never throws and never returns text from the input, whatever it is given', () => {
    const weird = fc.oneof(
      fc.string({ maxLength: 200 }),
      fc.string({ unit: 'binary', maxLength: 200 }),
      fc.constantFrom('', '<script>alert(1)</script>', '"><img src=x onerror=alert(1)>', 'A'.repeat(100_000), '%00', '====', 'AAAAAAAAAAAAAAAAAA'),
      fc.anything(),
    );
    fc.assert(fc.property(weird, (input) => {
      let out: unknown;
      expect(() => { out = decodeShareCode(input); }).not.toThrow();
      if (out !== null) {
        const o = out as { d: string; s: number; a: number; f: string };
        expect(o.d).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(['squirrel', 'pako']).toContain(o.f);
        expect(Number.isInteger(o.s) && Number.isInteger(o.a)).toBe(true);
      }
    }), { numRuns: 1000 });
  });

  it('caps input length before doing any work', () => {
    const code = encodeShareCode({ d: '2026-12-05', s: 18420, a: 3, f: 'pako' })!;
    expect(decodeShareCode(code + 'x'.repeat(SHARE_CODE.maxLength))).toBeNull();
  });

  it('encode refuses out-of-range results instead of producing a bad code', () => {
    for (const bad of [
      { d: '2019-12-31', s: 1, a: 1, f: 'pako' },
      { d: '2026-02-30', s: 1, a: 1, f: 'pako' },
      { d: '2026-12-05', s: -1, a: 1, f: 'pako' },
      { d: '2026-12-05', s: 1.5, a: 1, f: 'pako' },
      { d: '2026-12-05', s: maxScore() + 1, a: 1, f: 'pako' },
      { d: '2026-12-05', s: 1, a: 100, f: 'pako' },
      { d: '2026-12-05', s: 1, a: 1, f: 'maru' },
    ]) expect(encodeShareCode(bad as ShareInput)).toBeNull();
    expect(encodeShareCode(null as unknown as ShareInput)).toBeNull();
  });

  it('a correctly checksummed code with an unknown version, faction or out-of-range field is still rejected', () => {
    // hand-built from the documented layout, so this also pins the byte format
    const build = (ver: number, day: number, score: number, allies: number, faction: number): string => {
      const b = [ver, (day >>> 8) & 255, day & 255, (score >>> 24) & 255, (score >>> 16) & 255, (score >>> 8) & 255, score & 255, allies, faction];
      const c = hash32(SHARE_CODE.salt + String.fromCharCode(...b));
      const bytes = [...b, (c >>> 24) & 255, (c >>> 16) & 255, (c >>> 8) & 255, c & 255];
      let bin = '';
      for (const x of bytes) bin += String.fromCharCode(x);
      return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    };
    const day = 2530; // 2026-12-05
    const ok = build(1, day, 18420, 3, 1);
    expect(ok).toBe(encodeShareCode({ d: '2026-12-05', s: 18420, a: 3, f: 'pako' }));
    expect(decodeShareCode(ok)?.s).toBe(18420);
    expect(decodeShareCode(build(2, day, 18420, 3, 1))).toBeNull(); // unknown version
    expect(decodeShareCode(build(1, day, 18420, 3, 2))).toBeNull(); // unknown faction
    expect(decodeShareCode(build(1, day, 18420, 200, 1))).toBeNull(); // allies over the cap
    expect(decodeShareCode(build(1, day, 0xffffffff, 3, 1))).toBeNull(); // impossible score
    expect(decodeShareCode(build(1, 65535, 1, 1, 1))).toBeNull(); // day past 2100
  });
});
