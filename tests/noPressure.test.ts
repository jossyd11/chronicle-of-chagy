import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HOSTS, S } from '../src/market/strings';

/** TM-R12: no fake near-misses, invented countdowns or scarcity, or prompts to buy right after a loss. */
const strings = (v: unknown, out: string[] = []): string[] => {
  if (typeof v === 'string') out.push(v);
  else if (typeof v === 'function') {
    // a template: call it with plain values to read its text
    try { out.push(String((v as (...a: unknown[]) => unknown)(3, 10, 'x', 'y', 5))); } catch { /* not a text template */ }
  } else if (v && typeof v === 'object') for (const x of Object.values(v)) strings(x, out);
  return out;
};
const all = [...strings(S), ...strings(HOSTS)];

describe('no pressure copy (TM-R12)', () => {
  it('reads every player-facing string', () => expect(all.length).toBeGreaterThan(100));

  it('has no scarcity, hurry or near-miss wording', () => {
    const banned = /\b(hurry|last chance|limited time|only \d+ left|running out|almost|so close|just missed|don'?t miss|act now|sale|discount|expires? in|ends in|selling fast)\b/i;
    expect(all.filter((s) => banned.test(s))).toEqual([]);
  });

  it('says nothing about buying in the lines that answer a lost call or a catch', () => {
    const afterLoss = [HOSTS.maru.loss, HOSTS.maru.caught, S.chase.caught];
    for (const s of afterLoss) expect(s).not.toMatch(/bubble|buy|crack|sol\b|pay/i);
  });

  it('keeps the chase code from touching bubbles, the shop or toasts on a loss', () => {
    const src = readFileSync('src/market/calls.ts', 'utf8');
    for (const word of ['openCache', 'crack', 'caches', 'S.bubbles']) expect(src).not.toContain(word);
  });

  it('draws the only countdown from the real call timer', () => {
    const src = readFileSync('src/market/calls.ts', 'utf8');
    expect(src).toContain('live.endsAt - Date.now()');
    expect(src).not.toMatch(/Math\.random/);
  });

  it('never picks what a crack looks like before the result exists', () => {
    const src = readFileSync('src/market/crack.ts', 'utf8');
    // everything except the reveal itself: after `showReveal` starts, the result is known
    const rest = src.slice(0, src.indexOf('const showReveal')) + src.slice(src.indexOf('const startRoll'));
    expect(rest).not.toMatch(/\.rarity|RARITIES\[|REVEAL\[/);
    expect(src.slice(src.indexOf('const showReveal')).startsWith('const showReveal = (): void => {\n    if (!outcome) return;')).toBe(true);
  });
});
