/** Deck validation against the game's real data. Returns problems; empty means the deck is sound. */
import fs from 'node:fs';
import path from 'node:path';
import { GAME_ID_SPACES, gameIdResolves, resolveRef } from './gameData';
import { validateShape, type CardDef, type CardDeck } from './schema';

/** Wording that must never appear on a card, export or tool screen (CS-R10). */
export const FORBIDDEN_WORDING = /hackathon|contest|competition/i;

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

function readRepoFile(root: string, rel: string): string | null {
  const full = path.resolve(root, rel);
  if (!full.startsWith(path.resolve(root) + path.sep)) return null; // stay inside the repo
  try { return fs.readFileSync(full, 'utf8'); } catch { return null; }
}

function checkCard(c: CardDef, deck: CardDeck, root: string): string[] {
  const errs: string[] = [];
  const e = (m: string) => errs.push(`${c.id}: ${m}`);

  if (c.number > deck.setSize) e(`number ${c.number} exceeds set size ${deck.setSize}`);
  if (c.setSize !== deck.setSize) e(`setSize ${c.setSize} differs from deck ${deck.setSize}`);
  if (!gameIdResolves(c.gameRef)) e(`gameRef ${c.gameRef} does not resolve in the game`);

  // Name must come from the game or a repo document.
  if (c.nameRef.startsWith('game:')) {
    const v = resolveRef(c.nameRef.slice(5));
    if (typeof v !== 'string') e(`nameRef ${c.nameRef} does not resolve to a string`);
    else if (!norm(c.name).includes(norm(v))) e(`name "${c.name}" does not contain game name "${v}"`);
  } else {
    // `doc:<file>` checks the whole name; `doc:<file>#<phrase>` checks the phrase the name is
    // derived from (used when a card title is the blueprint's, not a title in the game).
    const [file, phrase] = c.nameRef.slice(4).split('#');
    const text = readRepoFile(root, file);
    const needle = phrase ?? c.name;
    if (text === null) e(`nameRef file ${file} not found`);
    else if (!norm(text).includes(norm(needle))) e(`"${needle}" not found in ${file}`);
  }

  if (c.subtitle && c.subtitleRef) {
    const file = c.subtitleRef.replace(/^doc:/, '');
    const text = readRepoFile(root, file);
    const phrase = norm(c.subtitle).replace(/^the /, '');
    if (text === null) e(`subtitleRef file ${file} not found`);
    else if (!norm(text).includes(phrase)) e(`subtitle "${c.subtitle}" not found in ${file}`);
  }

  // Art source.
  if (c.source.kind === 'model') {
    if (!c.source.ref.endsWith('.glb') || readRepoFile(root, c.source.ref) === null) e(`model ${c.source.ref} not found`);
  } else if (!gameIdResolves(c.source.ref)) e(`source ref ${c.source.ref} does not resolve in the game`);

  if (c.background && !GAME_ID_SPACES.region.includes(c.background)) e(`background ${c.background} is not a region id`);

  for (const s of c.stats) {
    const v = resolveRef(s.ref);
    if (v === undefined || typeof v === 'object') e(`stat "${s.label}" ref ${s.ref} does not resolve to a value`);
    else if (String(v) !== s.value) e(`stat "${s.label}" says ${s.value} but the game has ${String(v)} (${s.ref})`);
  }

  if (c.flavour) {
    const text = readRepoFile(root, c.flavour.source);
    if (text === null) e(`flavour source ${c.flavour.source} not found`);
    else if (!norm(text).includes(norm(c.flavour.text))) e(`flavour line not found verbatim in ${c.flavour.source}`);
  }
  return errs;
}

export function validateDeck(deck: unknown, root: string): string[] {
  const shape = validateShape(deck);
  if (shape.length) return shape;
  const d = deck as CardDeck;
  const errs: string[] = [];

  const seenNum = new Map<number, string>();
  const seenId = new Set<string>();
  for (const c of d.cards) {
    if (seenId.has(c.id)) errs.push(`${c.id}: duplicate id`);
    seenId.add(c.id);
    const prev = seenNum.get(c.number);
    if (prev) errs.push(`${c.id}: duplicate number ${c.number} (also ${prev})`);
    seenNum.set(c.number, c.id);
    errs.push(...checkCard(c, d, root));
  }
  if (FORBIDDEN_WORDING.test(JSON.stringify(d))) errs.push('deck contains forbidden wording');
  return errs;
}
