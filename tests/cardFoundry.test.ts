import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { CardDeck } from '../tools/card-foundry/schema';
import { validateDeck } from '../tools/card-foundry/validate';

const ROOT = path.resolve(__dirname, '..');
const load = (): CardDeck => JSON.parse(fs.readFileSync(path.join(ROOT, 'cards/series1.json'), 'utf8'));
const clone = (): CardDeck => structuredClone(load());
const card = (d: CardDeck, id: string) => d.cards.find((c) => c.id === id)!;

describe('card foundry: series 1 pilot data', () => {
  it('is valid against the schema and the game data', () => {
    expect(validateDeck(load(), ROOT)).toEqual([]);
  });

  it('has the 18 pilot cards, numbered 1..18 of 72, with the blueprint rarities', () => {
    const d = load();
    expect(d.cards).toHaveLength(18);
    expect(d.setSize).toBe(72);
    expect(d.cards.map((c) => c.number)).toEqual(Array.from({ length: 18 }, (_, i) => i + 1));
    const rarity = d.cards.map((c) => c.rarity[0].toUpperCase());
    // L legendary, E epic, R rare, U uncommon, C common, in blueprint section 3.3 order
    expect(rarity.join('')).toBe('LLLCUURLECERREREER');
  });

  it('leaves certId and listing empty until real values exist', () => {
    for (const c of load().cards) {
      expect(c.certId).toBeUndefined();
      expect(c.listing).toBeUndefined();
    }
  });

  it('records every unresolved item as a todo instead of inventing it', () => {
    const d = load();
    for (const c of d.cards) if (c.source.kind === 'pending') expect(c.source.todo).toBeTruthy();
    expect(card(d, 'ally-pako').subtitle).toBeUndefined();
  });
});

describe('card foundry: validation catches mismatches', () => {
  it('fails on a stat that differs from the game', () => {
    const d = clone();
    card(d, 'enemy-maru').stats[0].value = '999';
    expect(validateDeck(d, ROOT).join('\n')).toMatch(/enemy-maru: stat "Health" says 999 but the game has 1100/);
  });

  it('fails on a stat ref that does not exist', () => {
    const d = clone();
    card(d, 'enemy-maru').stats[0].ref = 'enemy.maru.nope';
    expect(validateDeck(d, ROOT).join('\n')).toMatch(/does not resolve to a value/);
  });

  it('fails on a name that is not the game name', () => {
    const d = clone();
    card(d, 'weapon-horizon-rail').name = 'Skyline Rail';
    expect(validateDeck(d, ROOT).join('\n')).toMatch(/does not contain game name/);
  });

  it('fails on an id that does not resolve', () => {
    const d = clone();
    card(d, 'weapon-horizon-rail').gameRef = 'weapon:railgun';
    expect(validateDeck(d, ROOT).join('\n')).toMatch(/gameRef weapon:railgun does not resolve/);
  });

  it('fails on an unknown background region and a missing model', () => {
    const d = clone();
    card(d, 'hero-chagy').background = 'frozen-eve';
    card(d, 'vehicle-robotic-crab').source.ref = 'src/assets/world/no_such_model.glb';
    const out = validateDeck(d, ROOT).join('\n');
    expect(out).toMatch(/background frozen-eve is not a region id/);
    expect(out).toMatch(/model src\/assets\/world\/no_such_model.glb not found/);
  });

  it('fails on a flavour line that is not verbatim in its source', () => {
    const d = clone();
    card(d, 'hero-chagy').flavour = { text: 'Time is a tool.', source: 'docs/story-bible.md' };
    expect(validateDeck(d, ROOT).join('\n')).toMatch(/flavour line not found verbatim/);
  });

  it('fails on duplicate numbers, duplicate ids and numbers outside the set', () => {
    const d = clone();
    d.cards[1].number = 1;
    d.cards[2].id = d.cards[0].id;
    d.cards[3].number = 73;
    const out = validateDeck(d, ROOT).join('\n');
    expect(out).toMatch(/duplicate number 1/);
    expect(out).toMatch(/duplicate id/);
    expect(out).toMatch(/exceeds set size 72/);
  });

  it('fails on pending art without a todo, and on bad enums', () => {
    const d = clone();
    delete card(d, 'enemy-maru').source.todo;
    (card(d, 'hero-chagy') as { rarity: string }).rarity = 'mythic';
    const out = validateDeck(d, ROOT).join('\n');
    expect(out).toMatch(/pending art needs source.todo/);
    expect(out).toMatch(/rarity must be one of/);
  });

  it('fails on forbidden wording anywhere in the deck', () => {
    const d = clone();
    card(d, 'hero-chagy').artDirection = 'Hackathon edition';
    expect(validateDeck(d, ROOT).join('\n')).toMatch(/forbidden wording/);
  });
});

describe('card foundry: isolation and safety', () => {
  const walk = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);

  it('keeps the tool out of the game bundle (CS-R7)', () => {
    for (const f of walk(path.join(ROOT, 'src')).filter((p) => /\.(ts|js|css|html)$/.test(p))) {
      expect(fs.readFileSync(f, 'utf8'), f).not.toMatch(/card-foundry|cards\/series1/);
    }
  });

  it('makes no network calls and has no wallet code in the tool (CS-R11)', () => {
    for (const f of walk(path.join(ROOT, 'tools/card-foundry')).filter((p) => p.endsWith('.ts'))) {
      expect(fs.readFileSync(f, 'utf8'), f).not.toMatch(/\bfetch\(|XMLHttpRequest|node:https?|WebSocket|wallet|process\.env/i);
    }
  });
});
