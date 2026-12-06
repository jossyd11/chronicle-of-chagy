import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { encodeShareCode, readDeepLink, withoutShareParam } from '../src/core/social';
import { linkBannerText } from '../src/ui/social/DeepLinkBanner';

const TODAY = '2026-12-05';
const code = (d = TODAY, s = 18420, a = 4, f: 'squirrel' | 'pako' = 'squirrel') => encodeShareCode({ d, s, a, f })!;

describe('deep link (S1-R14)', () => {
  it('reads a valid code from the query string, next to other parameters', () => {
    const link = readDeepLink(`?social=1&c=${code()}&debug`, TODAY);
    expect(link).not.toBeNull();
    expect(link!.code).toMatchObject({ d: TODAY, s: 18420, a: 4, f: 'squirrel' });
    expect(link!.playDate).toBe(TODAY);
    expect(link!.linkIsToday).toBe(true);
  });

  it("plays the link's day when it is today or yesterday, otherwise today", () => {
    expect(readDeepLink(`?c=${code('2026-12-04')}`, TODAY)!.playDate).toBe('2026-12-04');
    expect(readDeepLink(`?c=${code('2026-12-03')}`, TODAY)!.playDate).toBe(TODAY);
    expect(readDeepLink(`?c=${code('2026-12-06')}`, TODAY)!.playDate).toBe(TODAY); // from the future
  });

  it('banner names the faction and the score, never a person', () => {
    expect(linkBannerText(readDeepLink(`?c=${code()}`, TODAY)!)).toBe("A Team Squirrel player scored 18,420 on today's Daily. Can you beat it?");
    expect(linkBannerText(readDeepLink(`?c=${code('2026-12-04', 7, 0, 'pako')}`, TODAY)!)).toBe('A Team PAKO player scored 7 on the Daily for 2026-12-04. Can you beat it?');
  });

  it('banner text only ever holds plain characters (S1-R15)', () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: 2 ** 31 }), fc.integer({ min: 0, max: 255 }), fc.boolean(), (s, a, pako) => {
      const c = encodeShareCode({ d: TODAY, s, a, f: pako ? 'pako' : 'squirrel' });
      if (!c) return;
      const link = readDeepLink(`?c=${c}`, TODAY);
      expect(link).not.toBeNull();
      expect(linkBannerText(link!)).toMatch(/^[A-Za-z0-9 ,.'?-]+$/);
    }));
  });

  it('removes only the share code from the query', () => {
    expect(withoutShareParam(`?social=1&c=${code()}`)).toBe('?social=1');
    expect(withoutShareParam(`?c=${code()}`)).toBe('');
    expect(withoutShareParam('?debug=')).toBe('?debug=');
  });
});

describe('bad links are ignored (S1-R15)', () => {
  it('missing, empty, oversized and garbage codes give null', () => {
    for (const q of ['', '?', '?c=', '?c', '?x=1', '?c=%3Cscript%3E', '?c=<img src=x onerror=alert(1)>', `?c=${'A'.repeat(5000)}`, '?c=%E0%A4%A']) {
      expect(readDeepLink(q, TODAY), q).toBeNull();
    }
    expect(readDeepLink(undefined, TODAY)).toBeNull();
    expect(readDeepLink(42, TODAY)).toBeNull();
  });

  it('any single-character change to a valid code is rejected', () => {
    const good = code();
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    fc.assert(fc.property(fc.integer({ min: 0, max: good.length - 1 }), fc.constantFrom(...alphabet), (i, ch) => {
      if (good[i] === ch) return;
      const bad = good.slice(0, i) + ch + good.slice(i + 1);
      expect(readDeepLink(`?c=${bad}`, TODAY)).toBeNull();
    }), { numRuns: 500 });
  });

  it('never throws on arbitrary query strings', () => {
    fc.assert(fc.property(fc.string({ maxLength: 300 }), (q) => {
      expect(() => readDeepLink(q, TODAY)).not.toThrow();
      expect(() => readDeepLink(`?c=${q}`, TODAY)).not.toThrow();
    }), { numRuns: 1000 });
  });
});
