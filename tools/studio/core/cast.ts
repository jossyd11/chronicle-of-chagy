/**
 * Cast and billing rules (brief 3.2). CHAGY leads; PAKO and the Hedonistic Squirrel support.
 * Billing and status come from brand.json, so the owner can change them without code.
 */
import type { Brand, CastMember, FactsFile, Shot } from './types';

export interface CastIssue {
  severity: 'block' | 'warn';
  code: 'supporting-leads' | 'lead-missing' | 'lead-not-hero' | 'planned-cast' | 'planned-action' | 'internal-only' | 'unknown-cast';
  shotId?: string;
  assetId?: string;
  castId?: string;
  message: string;
}

const lead = (brand: Brand): CastMember | undefined => brand.cast.find((c) => c.billing === 'lead');

/** Checks one shot against billing and status. `use` = where the footage goes. */
export function checkShot(shot: Shot, brand: Brand, facts?: FactsFile, use: 'gameplay' | 'ad' | 'internal' = 'gameplay'): CastIssue[] {
  const issues: CastIssue[] = [];
  const L = lead(brand);
  const byId = new Map(brand.cast.map((c) => [c.id, c]));
  const heroes = shot.cast.filter((c) => c.role === 'hero');
  if (L) {
    const inShot = shot.cast.find((c) => c.id === L.id);
    // isolated captures of a supporting character (their secondary mark) are allowed without the lead
    const markOfSupport = shot.kind === 'isolated' && shot.isolate && shot.isolate !== 'chagy';
    if (!inShot && !markOfSupport) issues.push({ severity: 'warn', code: 'lead-missing', shotId: shot.id, castId: L.id, message: `${L.name} is not in this shot. Every campaign asset needs ${L.name}.` });
    if (inShot && inShot.role !== 'hero' && shot.cast.length > 1) issues.push({ severity: 'block', code: 'lead-not-hero', shotId: shot.id, castId: L.id, message: `${L.name} must be the hero of any shot they share.` });
  }
  for (const h of heroes) {
    const m = byId.get(h.id);
    if (!m) continue;
    if (m.billing !== 'lead' && !(shot.kind === 'isolated' && shot.isolate)) {
      issues.push({ severity: 'block', code: 'supporting-leads', shotId: shot.id, castId: m.id, message: `${m.name} is supporting cast and cannot lead a shot. Make ${L?.name ?? 'the lead'} the hero.` });
    }
  }
  for (const c of shot.cast) {
    const m = byId.get(c.id);
    if (!m) {
      issues.push({ severity: 'warn', code: 'unknown-cast', shotId: shot.id, castId: c.id, message: `"${c.id}" is not in brand.json cast.` });
      continue;
    }
    if (m.status === 'planned' && use !== 'internal') {
      issues.push({ severity: 'block', code: 'planned-cast', shotId: shot.id, castId: m.id, message: `${m.name} is marked planned. Planned characters cannot appear in gameplay footage or ads.` });
    }
    if (m.status === 'internal-only' && use !== 'internal') {
      issues.push({ severity: 'block', code: 'internal-only', shotId: shot.id, castId: m.id, message: `${m.name} is internal-only (rights or approval pending).` });
    }
  }
  // planned actions: shot requirements that point at planned facts or a cast member's planned actions
  const plannedFacts = new Set((facts?.facts ?? []).filter((f) => f.status === 'planned').map((f) => f.id));
  for (const r of shot.requires ?? []) {
    const plannedAction = brand.cast.some((m) => (m.plannedActions ?? []).includes(r));
    if (plannedFacts.has(r) || plannedAction) {
      issues.push({ severity: use === 'internal' ? 'warn' : 'block', code: 'planned-action', shotId: shot.id, message: `This shot needs "${r}", which is planned and not in the game yet. It cannot be used as gameplay footage.` });
    }
  }
  return issues;
}

export function checkShotList(shots: Shot[], brand: Brand, facts?: FactsFile, use: 'gameplay' | 'ad' | 'internal' = 'gameplay'): CastIssue[] {
  return shots.flatMap((s) => checkShot(s, brand, facts, use));
}

export interface CoverageAsset {
  id: string;
  name: string;
  /** Cast ids present in the asset, with their role. */
  cast: { id: string; role: 'hero' | 'support' | 'background' }[];
  /** Measured share of frames where each cast member is on screen (video), 0..1. */
  onScreen?: Record<string, number>;
}

export interface CoverageReport {
  assets: number;
  rows: { id: string; name: string; billing: string; status: string; appearances: number; share: number; asHero: number; required: string; ok: boolean }[];
  issues: CastIssue[];
  matrix: { assetId: string; name: string; cells: Record<string, string> }[];
}

/** Where each character appears across a campaign, and whether the minimums are met. */
export function coverage(assets: CoverageAsset[], brand: Brand): CoverageReport {
  const issues: CastIssue[] = [];
  const n = assets.length;
  const rows = brand.cast.map((m) => {
    const appearances = assets.filter((a) => a.cast.some((c) => c.id === m.id)).length;
    const asHero = assets.filter((a) => a.cast.some((c) => c.id === m.id && c.role === 'hero')).length;
    const share = n ? appearances / n : 0;
    let required = '';
    let ok = true;
    if (m.billing === 'lead' && brand.coverage.chagyEveryAsset) {
      required = 'every asset';
      ok = appearances === n;
      for (const a of assets) {
        if (!a.cast.some((c) => c.id === m.id)) issues.push({ severity: 'block', code: 'lead-missing', assetId: a.id, castId: m.id, message: `${m.name} is missing from "${a.name}".` });
      }
    } else if (m.billing === 'supporting' && m.status === 'available') {
      required = `at least ${Math.round(brand.coverage.supportingMinShare * 100)}% of assets`;
      ok = share + 1e-9 >= brand.coverage.supportingMinShare;
      if (!ok) issues.push({ severity: 'warn', code: 'lead-missing', castId: m.id, message: `${m.name} appears in ${appearances} of ${n} assets; the minimum is ${required}.` });
      if (asHero > 0) issues.push({ severity: 'block', code: 'supporting-leads', castId: m.id, message: `${m.name} is the hero of ${asHero} asset(s). Supporting cast never leads.` });
    } else {
      required = m.status === 'available' ? 'none' : `${m.status}: excluded from footage`;
    }
    return { id: m.id, name: m.name, billing: m.billing, status: m.status, appearances, share, asHero, required, ok };
  });
  const matrix = assets.map((a) => ({
    assetId: a.id,
    name: a.name,
    cells: Object.fromEntries(brand.cast.map((m) => {
      const c = a.cast.find((x) => x.id === m.id);
      const s = a.onScreen?.[m.id];
      return [m.id, c ? `${c.role}${s !== undefined ? ` ${(s * 100).toFixed(0)}%` : ''}` : ''];
    })),
  }));
  return { assets: n, rows, issues, matrix };
}

/** Articles and outlines: the headline names the lead; no section is led by a supporting character. */
export function checkOutline(title: string, sections: string[], brand: Brand): CastIssue[] {
  const issues: CastIssue[] = [];
  const L = lead(brand);
  if (!L) return issues;
  const has = (s: string, name: string): number => s.toLowerCase().indexOf(name.toLowerCase());
  if (has(title, L.name) < 0) issues.push({ severity: 'block', code: 'lead-missing', message: `The headline must name ${L.name}.` });
  for (const m of brand.cast.filter((c) => c.billing === 'supporting')) {
    const i = has(title, m.name);
    const li = has(title, L.name);
    if (i >= 0 && (li < 0 || i < li)) issues.push({ severity: 'block', code: 'supporting-leads', castId: m.id, message: `${m.name} comes before ${L.name} in the headline.` });
  }
  sections.forEach((s, k) => {
    for (const m of brand.cast.filter((c) => c.billing === 'supporting')) {
      if (has(s, m.name) === 0 && has(s, L.name) < 0) issues.push({ severity: 'warn', code: 'supporting-leads', castId: m.id, message: `Section ${k + 1} is led by ${m.name} without ${L.name}.` });
    }
  });
  return issues;
}
