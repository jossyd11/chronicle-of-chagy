import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MEMORIES, memoryFile } from '../src/core/market/memories';
import { HOSTS, MEMORY_LINES, S, lookup } from '../src/market/strings';

/** Words from the generic framing that the Debt Exchange replaces (docs/story-bible.md, "The Debt Exchange"). */
const OLD = /\brelics?\b|time cache|\bcaches?\b|market calls?|leaderboard|time market/i;

/** Every string in `S`, calling the template functions with sample arguments. */
function allStrings(node: unknown, out: string[] = []): string[] {
  if (typeof node === 'string') out.push(node);
  else if (typeof node === 'function') out.push((node as (...a: (string | number)[]) => string)('x', 1, 2, 3));
  else if (typeof node === 'object' && node !== null) for (const v of Object.values(node)) allStrings(v, out);
  return out;
}

const html = readFileSync('market.html', 'utf8');

describe('strings', () => {
  it('has no words from the old framing', () => {
    for (const text of allStrings(S)) expect(text, text).not.toMatch(OLD);
    for (const text of allStrings(HOSTS)) expect(text, text).not.toMatch(OLD);
    for (const text of Object.values(MEMORY_LINES)) expect(text, text).not.toMatch(OLD);
  });

  it('resolves every data-s and data-s-aria path in market.html', () => {
    const paths = [...html.matchAll(/data-s(?:-aria)?="([^"]+)"/g)].map((m) => m[1]);
    expect(paths.length).toBeGreaterThan(20);
    for (const path of paths) expect(lookup(path), path).toBeTypeOf('string');
  });

  it('has no old-framing words in the visible text or head of market.html', () => {
    const text = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ');
    expect(text).not.toMatch(OLD);
    expect(html.match(/<meta name="description" content="([^"]*)"/)?.[1]).not.toMatch(OLD);
  });

  it('keeps the visible page text in sync with strings.ts', () => {
    for (const m of html.matchAll(/data-s="([^"]+)"[^>]*>([^<]+)</g)) {
      // the fallback text in the HTML is what shows before scripts run: it must match
      if (m[2].trim()) expect(m[2].trim(), m[1]).toBe(lookup(m[1]));
    }
  });
});

/** First visit shows no wallet, SOL or chain words (docs: "The Debt Exchange", first visit). */
const CHAIN = /wallet|\bsol\b|solana|devnet|vrf|magicblock|onchain|chain|mint|oracle|rollup|airdrop|ephemeral/i;

describe('first visit', () => {
  it('starts as a first visit and hides everything else until the player is past it', () => {
    expect(html).toMatch(/<html[^>]*class="first"/);
    for (const id of ['st-chase', 'st-back', 'tabs']) expect(html, id).toMatch(new RegExp(`id="${id}"[^>]*class="[^"]*returning-only`));
  });

  it('uses no chain words in the text a first visit can see', () => {
    const first = [S.page.title, S.page.leadFirst, S.bubbles.heading, S.bubbles.blurbFirst, S.bubbles.tapLabel, S.bubbles.keep, S.bubbles.practiceFirst, S.bubbles.oddsLabel, HOSTS.pako.idle, HOSTS.pako.garage, S.page.back];
    for (const text of first) expect(text, text).not.toMatch(CHAIN);
    for (const line of Object.values(MEMORY_LINES)) expect(line, line).not.toMatch(CHAIN);
  });

  it('has a chain-free fallback for every first-only element', () => {
    for (const m of html.matchAll(/class="[^"]*first-only[^"]*"[^>]*data-s="([^"]+)"/g)) expect(lookup(m[1]), m[1]).not.toMatch(CHAIN);
  });
});

describe('Memory lines (DRAFT until the owner approves)', () => {
  it('has one line per Memory, no stray keys', () => {
    expect(Object.keys(MEMORY_LINES).sort()).toEqual(MEMORIES.map(memoryFile).sort());
  });

  it('keeps each line to one sentence group of at most 90 characters', () => {
    for (const [file, line] of Object.entries(MEMORY_LINES)) {
      expect(line.length, file).toBeGreaterThan(0);
      expect(line.length, file).toBeLessThanOrEqual(90);
    }
  });

  it('is what the metadata files say', () => {
    for (const memory of MEMORIES) {
      const file = memoryFile(memory);
      const meta = JSON.parse(readFileSync(`public/relics/${file}.json`, 'utf8')) as { description: string };
      expect(meta.description, file).toBe(MEMORY_LINES[file]);
    }
  });

  it('never frames CHAGY as injured', () => {
    for (const line of Object.values(MEMORY_LINES)) expect(line).not.toMatch(/\b(limp|wound|injur|hurt|crippl)/i);
  });
});
