/** Loads the editable context: brand, facts, product context, lore, skills, specs, styles, shots. */
import fs from 'node:fs';
import path from 'node:path';
import type { Brand, FactsFile, Shot, SpecPreset, StylePack } from '../core/types.ts';
import { CONTEXT, STUDIO_ROOT, loadBannedTerms, readJson, safeId, writeJson } from '../server/paths.ts';

export const SHOTS_DIR = path.join(STUDIO_ROOT, 'shots');
export const SPECS_DIR = path.join(STUDIO_ROOT, 'specs');
export const STYLES_DIR = path.join(STUDIO_ROOT, 'styles');
export const SKILLS_DIR = path.join(STUDIO_ROOT, 'skills');
export const CHECKLISTS_DIR = path.join(STUDIO_ROOT, 'checklists');

export const brand = (): Brand => readJson<Brand>(path.join(CONTEXT, 'brand.json'));
export const saveBrand = (b: Brand): void => writeJson(path.join(CONTEXT, 'brand.json'), b);

export function facts(): FactsFile {
  const f = path.join(CONTEXT, 'facts.json');
  if (!fs.existsSync(f)) throw new Error('context/facts.json is missing. Run "npm run facts".');
  return readJson<FactsFile>(f);
}

export const productContext = (): string => fs.readFileSync(path.join(CONTEXT, 'product-marketing.md'), 'utf8');

export function lore(): string {
  const dir = path.join(CONTEXT, 'lore');
  if (!fs.existsSync(dir)) return '';
  return fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort().map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n\n');
}

export interface LoreSection { title: string; body: string; chapter: number | null }

/** Splits the story bible into its `##` sections (chapters, Hook Bank, ...). */
export function loreSections(): LoreSection[] {
  const f = path.join(CONTEXT, 'lore', 'story-bible.md');
  if (!fs.existsSync(f)) return [];
  const text = fs.readFileSync(f, 'utf8');
  const out: LoreSection[] = [];
  for (const part of text.split(/^## /m).slice(1)) {
    const [head, ...rest] = part.split('\n');
    const m = /^Chapter (\d+):\s*(.+)$/.exec(head.trim());
    out.push({ title: m ? m[2].trim() : head.trim(), body: rest.join('\n').trim(), chapter: m ? Number(m[1]) : null });
  }
  return out;
}

export function hookBank(): string[] {
  const s = loreSections().find((x) => /hook bank/i.test(x.title));
  return s ? s.body.split('\n').map((l) => l.replace(/^[-*]\s*/, '').trim()).filter(Boolean) : [];
}

export const bannedTerms = (): string[] => loadBannedTerms();

function readDir<T>(dir: string): T[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => readJson<T>(path.join(dir, f)));
}

export const shots = (): Shot[] => readDir<Shot>(SHOTS_DIR);
export const shot = (id: string): Shot => readJson<Shot>(path.join(SHOTS_DIR, `${safeId(id)}.json`));
export const saveShot = (s: Shot): void => writeJson(path.join(SHOTS_DIR, `${safeId(s.id)}.json`), s);
export const deleteShot = (id: string): void => fs.rmSync(path.join(SHOTS_DIR, `${safeId(id)}.json`), { force: true });
export const specs = (): SpecPreset[] => readDir<SpecPreset>(SPECS_DIR);
export const spec = (id: string): SpecPreset => readJson<SpecPreset>(path.join(SPECS_DIR, `${safeId(id)}.json`));
export const saveSpec = (s: SpecPreset): void => writeJson(path.join(SPECS_DIR, `${safeId(s.id)}.json`), s);
export const styles = (): StylePack[] => readDir<StylePack>(STYLES_DIR);
export const style = (id: string): StylePack => readJson<StylePack>(path.join(STYLES_DIR, `${safeId(id)}.json`));
export const saveStyle = (s: StylePack): void => writeJson(path.join(STYLES_DIR, `${safeId(s.id)}.json`), s);

export interface Skill { name: string; description: string; kind: string; version: string; body: string; related: string[] }

export function skills(): Skill[] {
  if (!fs.existsSync(SKILLS_DIR)) return [];
  return fs.readdirSync(SKILLS_DIR).filter((d) => fs.existsSync(path.join(SKILLS_DIR, d, 'SKILL.md'))).sort().map((d) => skill(d));
}

export function skill(name: string): Skill {
  const text = fs.readFileSync(path.join(SKILLS_DIR, safeId(name), 'SKILL.md'), 'utf8');
  const fm = /^---\n([\s\S]*?)\n---\n/.exec(text);
  const meta: Record<string, string> = {};
  for (const l of (fm?.[1] ?? '').split('\n')) { const i = l.indexOf(':'); if (i > 0) meta[l.slice(0, i).trim()] = l.slice(i + 1).trim(); }
  const related = [...text.matchAll(/\]\(\.\.\/([\w-]+)\/SKILL\.md\)/g)].map((m) => m[1]);
  return { name: meta.name ?? name, description: meta.description ?? '', kind: meta.kind ?? '', version: meta.version ?? '0', body: fm ? text.slice(fm[0].length) : text, related };
}
