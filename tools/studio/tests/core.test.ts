import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { canApprove, checkClaims, resolveFlag } from '../core/claims.ts';
import { checkShot, checkShotList, coverage, checkOutline } from '../core/cast.ts';
import { analyseFlashes, type FlashFrame } from '../core/flash.ts';
import { preflight, contrastRatio, type MeasuredFile } from '../core/preflight.ts';
import { clampSize, parseRatio, planCrop, sizeForRatio } from '../core/reframe.ts';
import { humanise, sanitisePII, scoreText } from '../core/text.ts';
import type { Brand, FactsFile, Shot, SpecPreset } from '../core/types.ts';

const root = path.resolve(__dirname, '..');
const facts = JSON.parse(fs.readFileSync(path.join(root, 'context/facts.json'), 'utf8')) as FactsFile;
const brand = JSON.parse(fs.readFileSync(path.join(root, 'context/brand.json'), 'utf8')) as Brand;
const lore = fs.readFileSync(path.join(root, 'context/lore/story-bible.md'), 'utf8');
const banned = (JSON.parse(fs.readFileSync(path.join(root, '../../banned-terms.json'), 'utf8')) as { terms: string[] }).terms;
const ctx = { facts, lore, bannedTerms: banned, use: 'ad' as const };
const shot = (id: string): Shot => JSON.parse(fs.readFileSync(path.join(root, 'shots', `${id}.json`), 'utf8'));
const spec = (id: string): SpecPreset => JSON.parse(fs.readFileSync(path.join(root, 'specs', `${id}.json`), 'utf8'));

describe('claims guard', () => {
  it('passes copy built from real facts', () => {
    const f = checkClaims('His shadow lags half a second behind. CHAGY fights MARU with the Chrono Pistol and rides a hoverbike.', ctx);
    expect(f.filter((x) => x.severity === 'block')).toEqual([]);
  });
  it('blocks an injected made-up feature', () => {
    const f = checkClaims('Team up in multiplayer raids and climb the leaderboard with your guild.', ctx);
    expect(f.map((x) => x.kind)).toContain('unknown-feature');
    expect(canApprove(f).ok).toBe(false);
  });
  it('blocks financial language and needs a written note to resolve it', () => {
    const f = checkClaims('Play to earn and get the airdrop. Huge returns.', ctx);
    const fin = f.filter((x) => x.kind === 'financial');
    expect(fin.length).toBeGreaterThanOrEqual(3);
    expect(canApprove(f).ok).toBe(false);
    expect(() => resolveFlag(f, fin[0].id, 'admin', 'ok')).toThrow();
  });
  it('blocks superlatives and unverified numbers', () => {
    const f = checkClaims('The best action game, with 300 levels and 10k players.', ctx);
    expect(f.some((x) => x.kind === 'superlative')).toBe(true);
    expect(f.filter((x) => x.kind === 'unverified-number').length).toBeGreaterThanOrEqual(2);
  });
  it('allows numbers that are facts', () => {
    expect(checkClaims('Seven weapons. Six power-ups. 24 seconds of echo.', ctx).filter((x) => x.kind === 'unverified-number' && x.severity === 'block')).toEqual([]);
  });
  it('blocks planned features in ads', () => {
    const f = checkClaims('Fight BIGBANG in the Cage Chamber.', ctx);
    expect(f.filter((x) => x.kind === 'planned-feature' && x.severity === 'block').length).toBeGreaterThanOrEqual(2);
  });
  it('catches the banned term in any spelling and never lets it be accepted', () => {
    const t = banned[0];
    const spelled = `${t.slice(0, 4).toUpperCase()}-${t.slice(4)} 2026`;
    const f = checkClaims(`Made for ${spelled}`, ctx);
    const b = f.find((x) => x.kind === 'banned-term')!;
    expect(b).toBeTruthy();
    expect(() => resolveFlag(f, b.id, 'admin', 'fine')).toThrow();
  });
  it('flags squirrel themes that ad platforms restrict', () => {
    expect(checkClaims('The squirrel gets drunk on booze.', ctx).some((x) => x.kind === 'sensitive')).toBe(true);
  });
  it('approves once every flag is resolved', () => {
    let f = checkClaims('An amazing run.', ctx);
    for (const x of f) f = resolveFlag(f, x.id, 'admin', 'footage backs it');
    expect(canApprove(f).ok).toBe(true);
  });
});

describe('cast and billing', () => {
  it('accepts CHAGY-led shots', () => {
    expect(checkShot(shot('ensemble-cast'), brand, facts).filter((i) => i.severity === 'block')).toEqual([]);
  });
  it('flags a shot list where PAKO or the squirrel leads', () => {
    const bad: Shot = { ...shot('pako-squad-fight'), id: 'x', cast: [{ id: 'chagy', role: 'support' }, { id: 'pako', role: 'hero' }] };
    const bad2: Shot = { ...shot('squirrel-squad-fight'), id: 'y', cast: [{ id: 'hedonistic-squirrel', role: 'hero' }] };
    const codes = checkShotList([bad, bad2], brand, facts).map((i) => i.code);
    expect(codes).toContain('supporting-leads');
    expect(codes).toContain('lead-not-hero');
  });
  it('blocks a planned PAKO action from gameplay footage', () => {
    expect(checkShot(shot('pako-weapon-combat'), brand, facts).some((i) => i.code === 'planned-action' && i.severity === 'block')).toBe(true);
  });
  it('blocks a squirrel marked planned from footage and ads', () => {
    const b2: Brand = { ...brand, cast: brand.cast.map((c) => (c.id === 'hedonistic-squirrel' ? { ...c, status: 'planned' } : c)) };
    expect(checkShot(shot('squirrel-squad-fight'), b2, facts, 'ad').some((i) => i.code === 'planned-cast')).toBe(true);
  });
  it('coverage report: CHAGY in every asset, supporting minimum, hero misuse', () => {
    const assets = [
      { id: 'a', name: 'A', cast: [{ id: 'chagy', role: 'hero' as const }, { id: 'pako', role: 'support' as const }] },
      { id: 'b', name: 'B', cast: [{ id: 'chagy', role: 'hero' as const }, { id: 'hedonistic-squirrel', role: 'support' as const }] },
      { id: 'c', name: 'C', cast: [{ id: 'chagy', role: 'hero' as const }] },
    ];
    const r = coverage(assets, brand);
    expect(r.rows.find((x) => x.id === 'chagy')!.ok).toBe(true);
    expect(r.rows.find((x) => x.id === 'pako')!.ok).toBe(true);
    expect(r.issues.filter((i) => i.severity === 'block')).toEqual([]);
    const r2 = coverage([...assets, { id: 'd', name: 'D', cast: [{ id: 'pako', role: 'hero' as const }] }], brand);
    expect(r2.issues.some((i) => i.code === 'supporting-leads')).toBe(true);
    expect(r2.issues.some((i) => i.code === 'lead-missing' && i.assetId === 'd')).toBe(true);
  });
  it('article headlines name CHAGY first', () => {
    expect(checkOutline('PAKO and CHAGY', [], brand).some((i) => i.code === 'supporting-leads')).toBe(true);
    expect(checkOutline('CHAGY, Chapter 3: MARU', [], brand)).toEqual([]);
  });
});

describe('preflight', () => {
  const sol = spec('solana-dapp-store');
  const good: MeasuredFile[] = [
    { file: 'icon.png', kind: 'icon', format: 'png', width: 512, height: 512, bytes: 200000, hasTransparency: false },
    { file: 'banner.png', kind: 'banner', format: 'png', width: 1200, height: 600, bytes: 900000 },
    ...[1, 2, 3].map((i) => ({ file: `p${i}.jpg`, kind: 'preview', format: 'jpg', width: 1920, height: 1080, bytes: 1_500_000 })),
    { file: 'p4.mp4', kind: 'preview', format: 'mp4', width: 1920, height: 1080, bytes: 20_000_000, durationSec: 8, flashOk: true },
    { file: 'app-name.txt', kind: 'app-name', format: 'txt', width: 0, height: 0, bytes: 18, text: 'Chronicle of CHAGY' },
    { file: 'short.txt', kind: 'short-description', format: 'txt', width: 0, height: 0, bytes: 33, text: 'Your shadow lags. Time is a debt.' },
    { file: 'long.txt', kind: 'long-description', format: 'txt', width: 0, height: 0, bytes: 10, text: 'Long text.' },
    { file: 'new.txt', kind: 'whats-new', format: 'txt', width: 0, height: 0, bytes: 10, text: 'First release.' },
  ];
  it('passes the exact dApp Store sizes', () => {
    const r = preflight(sol, good);
    expect(r.issues).toEqual([]);
    expect(r.ok).toBe(true);
  });
  it('blocks a wrong size, an oversize file, transparency and mismatched previews', () => {
    const bad = good.map((f) => ({ ...f }));
    bad[0] = { ...bad[0], width: 500, hasTransparency: true };
    bad[2] = { ...bad[2], bytes: 3_400_000 };
    bad[3] = { ...bad[3], width: 1080, height: 1920 };
    bad[5] = { ...bad[5], bytes: 31_000_000 };
    const rules = preflight(sol, bad).issues.map((i) => i.rule);
    expect(rules).toEqual(expect.arrayContaining(['dimensions', 'transparency', 'file-size', 'match-first']));
  });
  it('enforces text limits and counts', () => {
    const bad = good.filter((f) => f.kind !== 'preview' || f.file === 'p1.jpg').map((f) => (f.kind === 'app-name' ? { ...f, text: 'Chronicle of CHAGY: The Time Debt' } : f));
    const rules = preflight(sol, bad).issues.map((i) => i.rule);
    expect(rules).toEqual(expect.arrayContaining(['count', 'text-length']));
  });
  it('Telegram presets are labelled unverified', () => {
    const t = spec('telegram-mini-app');
    expect(t.status).toBe('unverified');
    expect(t.verifiedOn).toBeNull();
    expect(sol.verifiedOn).toBe('2026-12-08');
  });
  it('caption contrast maths', () => {
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 0);
  });
});

describe('flash analyser', () => {
  const frame = (v: number, r = v, g = v, b = v): FlashFrame => {
    const rgb = new Uint8Array(16 * 9 * 3);
    for (let i = 0; i < 16 * 9; i++) { rgb[i * 3] = r; rgb[i * 3 + 1] = g; rgb[i * 3 + 2] = b; }
    return { width: 16, height: 9, rgb };
  };
  it('fails a strobe (10 Hz full-frame black/white)', () => {
    const frames = Array.from({ length: 60 }, (_, i) => frame(Math.floor(i / 3) % 2 ? 255 : 10));
    const r = analyseFlashes(frames, 30);
    expect(r.ok).toBe(false);
    expect(r.maxFlashesPerSecond).toBeGreaterThan(3);
    expect(r.failures[0].startSec).toBeLessThan(1);
  });
  it('passes a single impact flash and a slow fade', () => {
    const one = Array.from({ length: 60 }, (_, i) => frame(i === 20 || i === 21 ? 240 : 40));
    expect(analyseFlashes(one, 30).ok).toBe(true);
    const fade = Array.from({ length: 90 }, (_, i) => frame(Math.round(20 + i * 2.5)));
    expect(analyseFlashes(fade, 30).ok).toBe(true);
  });
  it('fails a saturated red strobe', () => {
    const frames = Array.from({ length: 60 }, (_, i) => (Math.floor(i / 2) % 2 ? frame(0, 255, 0, 0) : frame(0, 20, 20, 20)));
    expect(analyseFlashes(frames, 30).ok).toBe(false);
  });
});

describe('reframe and sizes', () => {
  it('parses ratios and guards sizes', () => {
    expect(parseRatio('16:9')).toBeCloseTo(16 / 9);
    expect(sizeForRatio('9:16', 1920)).toEqual({ width: 1080, height: 1920 });
    expect(() => clampSize(10, 100)).toThrow();
    expect(() => clampSize(9000, 100)).toThrow();
  });
  it('keeps the subject inside a 9:16 crop of a 16:9 frame', () => {
    const p = planCrop({ width: 1920, height: 1080 }, { width: 1080, height: 1920 }, { x0: 1500, y0: 300, x1: 1700, y1: 900 });
    expect(p.subjectCut).toBe(0);
    expect(p.left + p.width).toBeGreaterThanOrEqual(1700);
    expect(p.upscale).toBeGreaterThan(1);
  });
});

describe('text passes', () => {
  it('humanises generic phrasing', () => {
    const r = humanise('Delve into a seamless world — leverage the power of time.');
    expect(r.text).not.toMatch(/delve|seamless|—|leverage/i);
  });
  it('redacts PII and secrets before text leaves the machine', () => {
    const r = sanitisePII('mail me at jo@example.com, key sk-abcdefghijklmnopqrstuvwx, wallet 7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU');
    expect(r.text).not.toMatch(/example\.com|sk-abc|7xKX/);
    expect(Object.keys(r.found)).toEqual(expect.arrayContaining(['email', 'secret', 'wallet']));
  });
  it('scores CHAGY-led short copy higher', () => {
    expect(scoreText('CHAGY strikes. His shadow follows.', { lead: 'CHAGY' }).score).toBeGreaterThan(scoreText('In a world where many things happen and there are lots of things to do across a really big map with tons of stuff, you will find a hero.', { lead: 'CHAGY' }).score);
  });
});
