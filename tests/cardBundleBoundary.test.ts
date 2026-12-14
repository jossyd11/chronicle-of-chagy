import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CARDS, CARD_LISTINGS } from '../src/core/economy';
import { CARD_VIEWS } from '../src/ui/economy/cardsData';
import type { CardDeck } from '../tools/card-foundry/schema';

/**
 * C8 waves 2 and 3 (power-ups, regions) are Foundry-only (docs/CARDS_FOUNDRY.md, "C8 waves"): the
 * CLI can render, proof and slab them with `--master`, but nothing should pull them into what the
 * game actually ships. The other card tests (economy.cards.test.ts, cardVault.test.ts) guard this
 * indirectly, by comparing the shipped files against a pilot+wave1 deck built by value; this file
 * states the boundary directly, by id, so a future wave merged into `gallery`'s file list or
 * `cards.ts` fails here first and says why.
 */
const ROOT = path.resolve(__dirname, '..');
const read = (rel: string): CardDeck => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const waveIds = (...files: string[]): string[] => files.flatMap((f) => read(f).cards.map((c) => c.id));
const FOUNDRY_ONLY_IDS = waveIds('cards/wave2.json', 'cards/wave3.json');

describe('card bundle boundary: waves 2 and 3 stay Foundry-only', () => {
  it('has at least the known wave 2 and wave 3 cards to check against (guards against an empty/misread fixture)', () => {
    expect(FOUNDRY_ONLY_IDS.length).toBeGreaterThanOrEqual(17); // 5 power-ups + 12 regions
    expect(FOUNDRY_ONLY_IDS).toContain('relic-dilation');
    expect(FOUNDRY_ONLY_IDS).toContain('region-the-knot');
  });

  it('are absent from the unlock rules table (src/core/economy/cards.ts)', () => {
    const shippedIds = CARDS.map((c) => c.id);
    for (const id of FOUNDRY_ONLY_IDS) expect(shippedIds, id).not.toContain(id);
  });

  it('are absent from the card listings and the Collection Book views (src/ui/economy/cardsData.ts)', () => {
    for (const id of FOUNDRY_ONLY_IDS) {
      expect(Object.prototype.hasOwnProperty.call(CARD_LISTINGS, id), id).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(CARD_VIEWS, id), id).toBe(false);
    }
  });

  it('are absent from the shipped card art (src/assets/cards), and nothing else stray sits there either', () => {
    const dir = path.join(ROOT, 'src/assets/cards');
    const files = fs.readdirSync(dir);
    for (const id of FOUNDRY_ONLY_IDS) expect(files, id).not.toContain(`${id}.webp`);
    // exact set: every file in the game's own card art is one of CARDS plus the shared back
    const expected = new Set([...CARDS.map((c) => `${c.id}.webp`), 'back.webp']);
    expect(new Set(files)).toEqual(expected);
  });

  it('are absent from the public Card Vault (public/vault/cards.json and public/vault/cards/)', () => {
    const vaultDir = path.join(ROOT, 'public/vault');
    const data = JSON.parse(fs.readFileSync(path.join(vaultDir, 'cards.json'), 'utf8')) as { cards: { id: string }[] };
    const shippedIds = data.cards.map((c) => c.id);
    for (const id of FOUNDRY_ONLY_IDS) expect(shippedIds, id).not.toContain(id);

    const files = fs.readdirSync(path.join(vaultDir, 'cards'));
    for (const id of FOUNDRY_ONLY_IDS) {
      expect(files, id).not.toContain(`${id}-400.webp`);
      expect(files, id).not.toContain(`${id}-800.webp`);
    }
    // exact set: two sizes per shipped card, plus the shared back
    const expected = new Set([...shippedIds, 'back'].flatMap((id) => [`${id}-400.webp`, `${id}-800.webp`]));
    expect(new Set(files)).toEqual(expected);
  });

  it('are only reachable through the CLI\'s --master flag, never through a bare npm script', () => {
    // every cards:* script in package.json must omit --master, so a wave only ever reaches
    // cards/out (git-ignored Foundry output) when a developer passes the flag by hand
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as { scripts: Record<string, string> };
    for (const [name, cmd] of Object.entries(pkg.scripts)) if (name.startsWith('cards:')) expect(cmd, name).not.toMatch(/--master/);
  });

  it('cannot reach gallery or package output even if --master is passed by hand: the CLI refuses it', () => {
    const cli = fs.readFileSync(path.join(ROOT, 'tools/card-foundry/cli.ts'), 'utf8');
    expect(cli).toMatch(/wantAll\s*&&\s*\['gallery',\s*'package'\]\.includes\(cmd/);
    // gallery's own file list names only wave 1 (master.json), never wave2/3, regardless of flags
    expect(cli).toMatch(/cmd === 'gallery' \? \['master\.json'\]/);
  });
});
