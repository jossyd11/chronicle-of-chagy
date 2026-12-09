/** Paths and small file helpers shared by the server and the scripts. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const STUDIO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const GAME_ROOT = path.resolve(STUDIO_ROOT, '..', '..');
export const DATA = path.join(STUDIO_ROOT, 'data');
export const GAME_BUILD = path.join(DATA, 'game-build');
export const CAPTURES = path.join(DATA, 'captures');
export const RENDERS = path.join(DATA, 'renders');
export const EXPORTS = path.join(DATA, 'exports');
export const UPLOADS = path.join(DATA, 'uploads');
export const CONTEXT = path.join(STUDIO_ROOT, 'context');
/** The owner-approved logo files, committed to the repo (data/ is git-ignored). */
export const APPROVED_LOGO = path.join(STUDIO_ROOT, 'brand', 'logo');

for (const d of [DATA, CAPTURES, RENDERS, EXPORTS, UPLOADS]) fs.mkdirSync(d, { recursive: true });

export const readJson = <T>(file: string): T => JSON.parse(fs.readFileSync(file, 'utf8')) as T;
export const writeJson = (file: string, v: unknown): void => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(v, null, 2) + '\n');
};

/** The banned-term list lives at the repo root (banned-terms.json), outside the tool. */
export function loadBannedTerms(): string[] {
  const f = path.join(GAME_ROOT, 'banned-terms.json');
  if (!fs.existsSync(f)) return [];
  return (readJson<{ terms: string[] }>(f).terms ?? []).filter(Boolean);
}

/** Removes banned terms (any case, any separators) from text copied into the tool. */
export function scrubBanned(text: string, terms: string[]): string {
  let out = text;
  for (const t of terms) {
    const letters = t.toLowerCase().replace(/[^a-z0-9]/g, '').split('').map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const re = new RegExp(`${letters.join('[\\s\\-_.]*')}(?:[\\s\\-_]*20\\d\\d)?`, 'gi');
    out = out.replace(re, 'the contest');
  }
  return out;
}

/** Rejects ids that could escape a folder. */
export function safeId(id: string): string {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,120}$/.test(id) || id.includes('..')) throw Object.assign(new Error(`Bad id "${id}"`), { status: 400 });
  return id;
}
