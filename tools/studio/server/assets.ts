/**
 * Asset library: the game's real assets plus owner uploads (Drive art, music), each with type,
 * size, rights status and source path. Rights default to "unknown"; unknown-rights assets cannot
 * be used in ads. Rights decisions live in context/asset-rights.json so they are reviewed in git.
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { CONTEXT, DATA, GAME_ROOT, UPLOADS, readJson, writeJson } from './paths.ts';

export type Rights = 'unknown' | 'cleared' | 'restricted';

export interface Asset {
  id: string;
  path: string;
  type: 'model' | 'image' | 'audio' | 'font' | 'video' | 'other';
  bytes: number;
  width?: number;
  height?: number;
  rights: Rights;
  license?: string;
  note?: string;
  source: 'game' | 'upload';
}

const RIGHTS_FILE = path.join(CONTEXT, 'asset-rights.json');
const INDEX_FILE = path.join(DATA, 'assets.json');

interface RightsFile { default: Rights; note?: string; rules: { match: string; rights: Rights; license?: string; note?: string }[] }

export function rightsFile(): RightsFile {
  return fs.existsSync(RIGHTS_FILE) ? readJson<RightsFile>(RIGHTS_FILE) : { default: 'unknown', rules: [] };
}

function rightsFor(rel: string): { rights: Rights; license?: string; note?: string } {
  const rf = rightsFile();
  for (const r of rf.rules) {
    const re = new RegExp(`^${r.match.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '.*').replace(/(?<!\.)\*/g, '[^/]*')}$`);
    if (re.test(rel)) return { rights: r.rights, license: r.license, note: r.note };
  }
  return { rights: rf.default };
}

const typeOf = (f: string): Asset['type'] => {
  const e = path.extname(f).toLowerCase();
  if (['.glb', '.gltf'].includes(e)) return 'model';
  if (['.png', '.jpg', '.jpeg', '.webp', '.svg', '.gif'].includes(e)) return 'image';
  if (['.mp3', '.wav', '.ogg', '.m4a', '.flac', '.aac'].includes(e)) return 'audio';
  if (['.woff', '.woff2', '.ttf', '.otf'].includes(e)) return 'font';
  if (['.mp4', '.mov', '.webm'].includes(e)) return 'video';
  return 'other';
};

function walk(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name === 'node_modules' || e.name === 'source') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

export async function indexAssets(): Promise<Asset[]> {
  const roots: [string, Asset['source']][] = [[path.join(GAME_ROOT, 'src', 'assets'), 'game'], [path.join(GAME_ROOT, 'public'), 'game'], [UPLOADS, 'upload']];
  const out: Asset[] = [];
  for (const [root, source] of roots) {
    for (const f of walk(root)) {
      const type = typeOf(f);
      if (type === 'other') continue;
      const rel = path.relative(source === 'upload' ? DATA : GAME_ROOT, f).split(path.sep).join('/');
      const a: Asset = { id: rel.replace(/[^a-zA-Z0-9._-]+/g, '_'), path: rel, type, bytes: fs.statSync(f).size, source, ...rightsFor(rel) };
      if (type === 'image' && !f.endsWith('.svg')) {
        try { const m = await sharp(f).metadata(); a.width = m.width; a.height = m.height; } catch { /* unreadable */ }
      }
      out.push(a);
    }
  }
  writeJson(INDEX_FILE, { indexedAt: new Date().toISOString(), assets: out });
  return out;
}

export function assets(): Asset[] {
  return fs.existsSync(INDEX_FILE) ? readJson<{ assets: Asset[] }>(INDEX_FILE).assets : [];
}

export function setRights(rel: string, rights: Rights, license?: string, note?: string): void {
  const rf = rightsFile();
  rf.rules = rf.rules.filter((r) => r.match !== rel);
  rf.rules.unshift({ match: rel, rights, license, note });
  writeJson(RIGHTS_FILE, rf);
}

export function assetFile(a: Asset): string {
  return a.source === 'upload' ? path.join(DATA, a.path) : path.join(GAME_ROOT, a.path);
}

/** Ads may only use cleared assets. */
export function assertAdUsable(list: Asset[]): void {
  const bad = list.filter((a) => a.rights !== 'cleared');
  if (bad.length) throw new Error(`Not cleared for ads: ${bad.map((a) => a.path).join(', ')}`);
}
