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

  it('keeps grading and listing facts out of the deck: they live in the registry, one card can have many slabs', () => {
    for (const c of load().cards) for (const k of ['certId', 'listing', 'slabs', 'grader', 'grade']) expect(k in c, `${c.id}.${k}`).toBe(false);
    const bad = clone();
    (bad.cards[0] as unknown as Record<string, unknown>).certId = '12345678';
    expect(validateDeck(bad, ROOT).join('\n')).toMatch(/certId belongs in cards\/registry\.json/);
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
    const maru = card(d, 'enemy-maru');
    maru.source = { kind: 'pending', ref: 'enemy:maru' };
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
      expect(fs.readFileSync(f, 'utf8'), f).not.toMatch(/(from|import)\s*\(?\s*['"][^'"]*(tools\/|card-foundry|cards\/series1)/);
    }
  });

  it('loads the capture studio only in the cards build mode, so no other build carries it', () => {
    const main = fs.readFileSync(path.join(ROOT, 'src/main.ts'), 'utf8');
    expect(main).toMatch(/MODE === 'cards'[\s\S]*cardstudio\/studio/);
    for (const f of walk(path.join(ROOT, 'src')).filter((p) => /\.ts$/.test(p) && !p.includes('cardstudio') && !p.endsWith('main.ts'))) {
      expect(fs.readFileSync(f, 'utf8'), f).not.toMatch(/cardstudio/);
    }
  });

  it('makes no network calls and has no wallet code in the tool (CS-R11)', () => {
    const files = walk(path.join(ROOT, 'tools/card-foundry')).filter((p) => p.endsWith('.ts'));
    for (const f of files) {
      expect(fs.readFileSync(f, 'utf8'), f).not.toMatch(/\bfetch\(|XMLHttpRequest|node:https|WebSocket|wallet/i);
    }
    // the only socket is the loopback file server for the studio build, and the only settings read are the two browser paths
    for (const f of files.filter((p) => !p.endsWith('runtime.ts'))) {
      expect(fs.readFileSync(f, 'utf8'), f).not.toMatch(/node:http|process\.env/);
    }
    const runtime = fs.readFileSync(path.join(ROOT, 'tools/card-foundry/runtime.ts'), 'utf8');
    expect(runtime).toMatch(/listen\(0, '127\.0\.0\.1'/);
    expect([...runtime.matchAll(/process\.env\.(\w+)/g)].map((m) => m[1]).sort()).toEqual(['CHROMIUM_PATH', 'PLAYWRIGHT_DIR']);
  });
});

describe('card foundry: local file server', () => {
  it('serves only inside its folder, even next to a folder whose name starts the same', async () => {
    const { default: http } = await import('node:http');
    const os = await import('node:os');
    const { serve } = await import('../tools/card-foundry/runtime');
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'serve-'));
    fs.mkdirSync(path.join(base, 'out'));
    fs.mkdirSync(path.join(base, 'out-x'));
    fs.writeFileSync(path.join(base, 'out', 'a.txt'), 'inside');
    fs.writeFileSync(path.join(base, 'out-x', 'secret.txt'), 'outside');
    const server = await serve(path.join(base, 'out'));
    const get = (p: string): Promise<number> => new Promise((res) => http.get(server.url + p, (r) => { r.resume(); res(r.statusCode ?? 0); }));
    try {
      expect(await get('a.txt')).toBe(200);
      expect(await get('../out-x/secret.txt')).toBe(404);
      expect(await get('..%2Fout-x%2Fsecret.txt')).toBe(404);
    } finally {
      server.close();
      fs.rmSync(base, { recursive: true, force: true });
    }
  });
});

describe('C8 waves (cards/master.json, wave2.json, wave3.json)', () => {
  const read = (f: string): CardDeck['cards'] => JSON.parse(fs.readFileSync(path.join(ROOT, 'cards', f), 'utf8')).cards;
  const combined = (): CardDeck => ({ ...load(), cards: [...load().cards, ...read('master.json'), ...read('wave2.json'), ...read('wave3.json')] });
  it('checks out against the game with the pilot, numbered without gaps, with no repeats', () => {
    expect(validateDeck(combined(), ROOT)).toEqual([]);
    expect(read('master.json').map((c) => c.number)).toEqual(Array.from({ length: 11 }, (_, i) => 19 + i));
    expect(read('wave2.json').map((c) => c.number)).toEqual(Array.from({ length: 5 }, (_, i) => 30 + i));
    expect(read('wave3.json').map((c) => c.number)).toEqual(Array.from({ length: 12 }, (_, i) => 35 + i));
    // a character can appear in several cards, but never twice in the same pose
    const keys = combined().cards.map((c) => `${c.gameRef}|${c.studio.subject}|${c.studio.ref}|${c.studio.action ?? ''}|${c.studio.weapon ?? ''}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
  it('leaves the pilot untouched', () => {
    expect(load().cards).toHaveLength(18);
  });
  it('keeps CHAGY, PAKO and the squirrels ahead of the robots', () => {
    const cards = combined().cards;
    const people = cards.filter((c) => c.type === 'hero' || c.type === 'ally' || /^ally:|^player:/.test(c.gameRef) || /^powerup-/.test(c.studio.ref)).length;
    const robots = cards.filter((c) => c.type === 'enemy').length;
    expect(people).toBeGreaterThan(robots * 3);
  });
});
