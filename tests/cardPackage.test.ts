import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { mmToPt, planSheets, validateTemplate, type PrintTemplate } from '../tools/card-foundry/impose';
import { MANIFEST_COLUMNS, buildPackage, parseCsv, verifyPackage, writeChecksums, writeManifest, csvCell, type PackageOptions } from '../tools/card-foundry/package';
import type { CardDeck } from '../tools/card-foundry/schema';

const root = path.resolve(__dirname, '..');
const deck = JSON.parse(fs.readFileSync(path.join(root, 'cards/series1.json'), 'utf8')) as CardDeck;
const template = validateTemplate(JSON.parse(fs.readFileSync(path.join(root, 'tools/card-foundry/printer.generic.json'), 'utf8'))).template as PrintTemplate;
const opts = (copies = 1): PackageOptions => ({ deck, template, templateFile: 'tools/card-foundry/printer.generic.json', copies, dataErrors: [] });

const pdf = (w: number, h: number, extra = ''): string => `%PDF-1.4\n1 0 obj\n<< /Type /Page /MediaBox [0 0 ${w} ${h}] >>\nendobj\n${extra}`;
let dir = '';

/** A small but complete package: fake PDFs of the right page size, real manifest and checksums. */
function makePackage(copies = 1): void {
  const sheets = planSheets(deck.cards.map((c) => c.id), copies, template);
  const W = mmToPt(template.sheet.widthMm), H = mmToPt(template.sheet.heightMm);
  fs.mkdirSync(path.join(dir, 'sheets'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'cards'), { recursive: true });
  for (const s of [...sheets.front, ...sheets.back]) fs.writeFileSync(path.join(dir, 'sheets', `sheet-${s.face}-${String(s.index).padStart(2, '0')}.pdf`), pdf(W, H, `% ${s.face} ${s.index}`));
  for (const c of deck.cards) fs.writeFileSync(path.join(dir, 'cards', `${c.id}-front.pdf`), pdf(198, 270, `% ${c.id}`));
  fs.writeFileSync(path.join(dir, 'cards', 'back.pdf'), pdf(198, 270, '% back'));
  fs.writeFileSync(path.join(dir, 'PRINT-SPEC.txt'), 'spec');
  writeManifest(dir, opts(copies), sheets);
  writeChecksums(dir);
}
const verify = (copies = 1): string[] => verifyPackage(dir, { cards: deck.cards.length, copies, template }).filter((f) => f.severity === 'error').map((f) => `${f.check} ${f.id}: ${f.message}`);

/** Edit the manifest, then refresh the checksums, so only the manifest's own content is wrong. */
function editManifest(fn: (rows: string[][]) => string[][]): void {
  const file = path.join(dir, 'manifest.csv');
  const [head, ...rows] = parseCsv(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, [head, ...fn(rows)].map((r) => r.map(csvCell).join(',')).join('\n') + '\n');
  writeChecksums(dir);
}
const col = (name: (typeof MANIFEST_COLUMNS)[number]): number => MANIFEST_COLUMNS.indexOf(name);

beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pkg-')); });
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

describe('print package: verification from the files alone', () => {
  it('passes a complete package, and warns that the template is not confirmed', () => {
    makePackage();
    expect(verify()).toEqual([]);
    expect(verifyPackage(dir, { cards: 18, copies: 1, template }).some((f) => f.severity === 'warn' && f.check === 'template')).toBe(true);
    expect(verifyPackage(dir, { cards: 18, copies: 1, template: { ...template, approved: true } }).some((f) => f.check === 'template')).toBe(false);
  });

  it('lists every file in the checksums, in sha256sum format, sorted, and not itself', () => {
    makePackage();
    const lines = fs.readFileSync(path.join(dir, 'checksums.sha256'), 'utf8').trim().split('\n');
    expect(lines.every((l) => /^[0-9a-f]{64} {2}\S/.test(l))).toBe(true);
    const names = lines.map((l) => l.slice(66));
    expect(names).toEqual([...names].sort());
    expect(names).not.toContain('checksums.sha256');
    expect(names).toContain('manifest.csv');
  });

  it('describes every card and every placement in the manifest', () => {
    makePackage();
    const rows = parseCsv(fs.readFileSync(path.join(dir, 'manifest.csv'), 'utf8')).slice(1);
    expect(rows.filter((r) => r[col('kind')] === 'sheet')).toHaveLength(2);
    expect(rows.filter((r) => r[col('kind')] === 'placement')).toHaveLength(36);
    expect(rows.filter((r) => r[col('kind')] === 'card')).toHaveLength(19);
    const prime = rows.find((r) => r[col('card_id')] === 'ally-prime' && r[col('kind')] === 'placement' && r[col('face')] === 'front')!;
    expect(prime[col('name')]).toBe('The Hedonistic Squirrel (Prime)');
    expect(Number(prime[col('dpi')])).toBe(600);
  });

  it('counts the copies: three copies need three front and three back sheets', () => {
    makePackage(3);
    expect(verify(3)).toEqual([]);
    expect(verify(1).join()).toMatch(/54 front placements, expected 18 cards x 1 copies/);
  });

  it('catches a changed file, a deleted file and an extra file', () => {
    makePackage();
    fs.appendFileSync(path.join(dir, 'cards', 'back.pdf'), 'x');
    expect(verify().join('\n')).toMatch(/cards\/back\.pdf: content differs from its checksum/);
    makePackage();
    fs.rmSync(path.join(dir, 'sheets', 'sheet-back-01.pdf'));
    expect(verify().join('\n')).toMatch(/sheets\/sheet-back-01\.pdf: listed but missing/);
    makePackage();
    fs.writeFileSync(path.join(dir, 'extra.txt'), 'hi');
    expect(verify().join('\n')).toMatch(/extra\.txt: file is not in checksums/);
  });

  it('catches a sheet of the wrong size and one with more than one page', () => {
    makePackage();
    fs.writeFileSync(path.join(dir, 'sheets', 'sheet-front-01.pdf'), pdf(936, 1368));
    writeManifestAndSums();
    expect(verify().join('\n')).toMatch(/sheet-front-01\.pdf: page is 936\.0 x 1368\.0 pt, the template says 1368\.0 x 936\.0 pt/);
    makePackage();
    fs.appendFileSync(path.join(dir, 'sheets', 'sheet-back-01.pdf'), '2 0 obj\n<< /Type /Page /MediaBox [0 0 1 1] >>\nendobj\n');
    writeManifestAndSums();
    expect(verify().join('\n')).toMatch(/sheet-back-01\.pdf: a sheet must be exactly one page/);
  });

  it('catches two cards in one slot, a card off the sheet and a placement below 600 dpi', () => {
    makePackage();
    editManifest((rows) => {
      const p = rows.filter((r) => r[col('kind')] === 'placement' && r[col('face')] === 'front');
      p[1][col('col')] = p[0][col('col')]; p[1][col('row')] = p[0][col('row')];
      p[2][col('x_mm')] = '470';
      p[3][col('dpi')] = '300';
      return rows;
    });
    const out = verify().join('\n');
    expect(out).toMatch(/two cards in the same slot/);
    expect(out).toMatch(/outside the sheet/);
    expect(out).toMatch(/below 600 dpi/);
  });

  it('catches a manifest that disagrees with a file', () => {
    makePackage();
    editManifest((rows) => { rows.find((r) => r[col('kind')] === 'card')![col('sha256')] = 'a'.repeat(64); return rows; });
    expect(verify().join('\n')).toMatch(/manifest sha256 differs from the file/);
  });

  it('reports missing checksums and a missing manifest', () => {
    makePackage();
    fs.rmSync(path.join(dir, 'manifest.csv'));
    writeChecksums(dir);
    expect(verify().join()).toMatch(/manifest\.csv is missing/);
    fs.rmSync(path.join(dir, 'checksums.sha256'));
    expect(verify().join()).toMatch(/checksums\.sha256 is missing/);
  });
});

function writeManifestAndSums(): void {
  writeManifest(dir, opts(), planSheets(deck.cards.map((c) => c.id), 1, template));
  writeChecksums(dir);
}

describe('print package: it is only made from a clean proof (CS-R5)', () => {
  it('refuses to build while the proof has errors, before touching anything', async () => {
    await expect(buildPackage({ ...opts(), dataErrors: ['hero-chagy: stat says 101 but the game has 100'] }, () => undefined)).rejects.toThrow(/no package is made until it is clean/);
  });
});
