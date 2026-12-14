/**
 * C5: the print package. Turns the proofed card faces into press sheets with crop and registration
 * marks, and writes a manifest and checksums so a printer (and a later you) can check every file.
 * Refuses to run if the proof checks fail (CS-R5). `verifyPackage` re-checks a finished package
 * from its files alone.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DPI, FULL_H, FULL_W } from './geometry';
import { cropMarks, mmToPt, planSheets, registrationTargets, type PrintTemplate, type Sheet } from './impose';
import { SET_MARK } from './layout';
import { normalisePdf } from './build';
import { pdfMediaBox, runProof, type Finding } from './proof';
import { OUT, ROOT, launchBrowser, mkdirs, readFonts, serve } from './runtime';
import type { CardDeck } from './schema';

export const PRINT_DIR = path.join(OUT, 'print');

const mm = (v: number): string => `${Math.round(v * 1000) / 1000}mm`;
const num = (v: number): string => String(Math.round(v * 1000) / 1000);

/** One press sheet as HTML: the faces at exact positions, vector crop marks and registration targets, and a slug line. Pure. */
export function sheetHtml(sheet: Sheet, t: PrintTemplate, o: { fontCss: string; src: (cardId: string, face: 'front' | 'back') => string; slug: string }): string {
  const W = t.sheet.widthMm, H = t.sheet.heightMm;
  const imgs = sheet.placements.map((p) => `<img src="${o.src(p.cardId, sheet.face)}" style="position:absolute;left:${mm(p.slot.x)};top:${mm(p.slot.y)};width:${mm(p.slot.w)};height:${mm(p.slot.h)};display:block">`).join('\n');
  const stroke = (t.marks.weightPt * 25.4) / 72;
  const lines = cropMarks(t).map((l) => `<line x1="${num(l.x1)}" y1="${num(l.y1)}" x2="${num(l.x2)}" y2="${num(l.y2)}"/>`).join('');
  const targets = registrationTargets(t).map((g) => `<circle cx="${num(g.x)}" cy="${num(g.y)}" r="${num(g.r * 0.6)}"/><line x1="${num(g.x - g.r)}" y1="${num(g.y)}" x2="${num(g.x + g.r)}" y2="${num(g.y)}"/><line x1="${num(g.x)}" y1="${num(g.y - g.r)}" x2="${num(g.x)}" y2="${num(g.y + g.r)}"/>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${o.slug}</title><style>${o.fontCss}
@page{size:${mm(W)} ${mm(H)};margin:0}*{margin:0;padding:0}
html,body{width:${mm(W)};height:${mm(H)};background:#fff;overflow:hidden}
.slug{position:absolute;left:${mm(14)};top:${mm(5)};font:600 7pt/1 'Rajdhani',sans-serif;letter-spacing:.06em;color:#000;white-space:nowrap}
</style></head><body>
${imgs}
<svg style="position:absolute;left:0;top:0" width="${mm(W)}" height="${mm(H)}" viewBox="0 0 ${num(W)} ${num(H)}" fill="none" stroke="#000" stroke-width="${num(stroke)}">${lines}${targets}</svg>
<div class="slug">${o.slug}</div>
</body></html>`;
}

const sha256 = (file: string): string => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function walk(dir: string, base = dir, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, base, out);
    else out.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return out.sort();
}

export const csvCell = (v: string | number): string => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Reads CSV written by `csvCell`: quoted cells, doubled quotes, no embedded newlines needed. */
export function parseCsv(text: string): string[][] {
  return text.split('\n').filter((l) => l.length).map((line) => {
    const cells: string[] = [];
    let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
      else if (c === '"') q = true;
      else if (c === ',') { cells.push(cur); cur = ''; }
      else cur += c;
    }
    cells.push(cur);
    return cells;
  });
}

export const MANIFEST_COLUMNS = ['path', 'kind', 'face', 'sheet', 'card_id', 'number', 'name', 'rarity', 'copy', 'col', 'row', 'x_mm', 'y_mm', 'w_mm', 'h_mm', 'px_w', 'px_h', 'dpi', 'bytes', 'sha256'] as const;

export interface PackageOptions { deck: CardDeck; template: PrintTemplate; templateFile: string; copies: number; dataErrors: string[] }

function specText(o: PackageOptions, sheets: { front: Sheet[]; back: Sheet[] }): string {
  const t = o.template;
  return `PRINT PACKAGE · ${o.deck.series} · ${o.deck.title}

Cards in the pilot set: ${o.deck.cards.length} of ${o.deck.setSize}. Copies of each: ${o.copies}. Sheets: ${sheets.front.length} front, ${sheets.back.length} back.

Card:     trim ${t.trim.widthMm} x ${t.trim.heightMm} mm (2.5 x 3.5 in), bleed ${t.bleedMm} mm on every side (${(t.trim.widthMm + 2 * t.bleedMm).toFixed(2)} x ${(t.trim.heightMm + 2 * t.bleedMm).toFixed(2)} mm with bleed), corner radius about 3 mm, cut by the printer's die
Artwork:  ${FULL_W} x ${FULL_H} px per face = ${DPI} dpi at final size, sRGB, no ICC profile embedded yet (ask the printer for theirs and run a colour proof before the pilot)
Frame:    one flat band of the same width on every side of every card, so centering can be measured
Stock:    premium trading-card stock, one uniform matte or gloss varnish. No foil, acetate, metal, die-cut shapes or odd thickness until a grader has approved it
Sheets:   ${t.sheet.widthMm} x ${t.sheet.heightMm} mm, ${t.cols} x ${t.rows} cards, vector crop marks outside the grid (never over a bleed), registration targets in the corners
Backs:    one shared symmetric back; back sheets use the same grid, mirrored ${t.backMirror}ly so a turned sheet lines up
Template: ${t.name} (${o.templateFile}). ${t.approved ? 'Confirmed by the printer.' : 'NOT CONFIRMED BY A PRINTER: this is a generic layout. Send it to the printer, adjust to their template, then set approved to true.'}

Files: sheets/ (press sheets, one page each), cards/ (one face per PDF with bleed, for printers that impose their own), manifest.csv (every file and every placement), checksums.sha256 (SHA-256 of every other file).
Not final: the back's QR slot is empty until a digital-twin page has a URL.
`;
}

/** Builds the package. Throws if the proof fails; returns what it wrote. */
export async function buildPackage(o: PackageOptions, log: (s: string) => void): Promise<{ findings: Finding[]; sheets: number }> {
  const proof = runProof({ deck: o.deck, root: ROOT, out: OUT, dataErrors: o.dataErrors });
  const errors = proof.filter((f) => f.severity === 'error');
  if (errors.length) throw new Error(`the proof has ${errors.length} error(s); no package is made until it is clean:\n${errors.slice(0, 8).map((f) => ` - ${f.check} ${f.id}: ${f.message}`).join('\n')}`);
  const ids = o.deck.cards.map((c) => c.id);
  const sheets = planSheets(ids, o.copies, o.template);

  fs.rmSync(PRINT_DIR, { recursive: true, force: true });
  mkdirs(path.join(PRINT_DIR, 'sheets'), path.join(PRINT_DIR, 'cards'), path.join(PRINT_DIR, 'preview'), path.join(OUT, 'html'));
  for (const id of ids) fs.copyFileSync(path.join(OUT, 'pdf', `${id}-front.pdf`), path.join(PRINT_DIR, 'cards', `${id}-front.pdf`));
  fs.copyFileSync(path.join(OUT, 'pdf', 'back.pdf'), path.join(PRINT_DIR, 'cards', 'back.pdf'));

  const fontCss = readFonts();
  const server = await serve(OUT);
  const browser = await launchBrowser();
  const W = o.template.sheet.widthMm, H = o.template.sheet.heightMm;
  try {
    const page = await browser.newPage({ viewport: { width: Math.ceil((W / 25.4) * 96), height: Math.ceil((H / 25.4) * 96) } });
    for (const sheet of [...sheets.front, ...sheets.back]) {
      const name = `sheet-${sheet.face}-${String(sheet.index).padStart(2, '0')}`;
      const slug = `${SET_MARK} · ${o.deck.series.replace(/^YAWA ZONE: Chronicles, /, '').toUpperCase()} · ${sheet.face.toUpperCase()} · SHEET ${sheet.index}/${sheets.front.length} · ${sheet.placements.length} CARDS · ${o.template.approved ? 'TEMPLATE CONFIRMED' : 'GENERIC TEMPLATE, NOT CONFIRMED'}`;
      const html = sheetHtml(sheet, o.template, { fontCss, slug, src: (id, face) => `../png/${face === 'front' ? `${id}-front` : 'back'}.png` });
      fs.writeFileSync(path.join(OUT, 'html', `${name}.html`), html);
      await page.goto(`${server.url}html/${name}.html`);
      await page.evaluate(async () => { await document.fonts.ready; await Promise.all(Array.from(document.images).map((i) => i.decode())); });
      fs.writeFileSync(path.join(PRINT_DIR, 'sheets', `${name}.pdf`), normalisePdf(await page.pdf({
        width: `${W / 25.4}in`, height: `${H / 25.4}in`, printBackground: true, margin: { top: 0, right: 0, bottom: 0, left: 0 }, pageRanges: '1',
      })));
      fs.writeFileSync(path.join(PRINT_DIR, 'preview', `${name}.png`), await page.screenshot({ type: 'png' }));
      log(`sheet ${name}`);
    }
  } finally {
    await browser.close();
    server.close();
  }

  fs.writeFileSync(path.join(PRINT_DIR, 'PRINT-SPEC.txt'), specText(o, sheets));
  fs.copyFileSync(path.join(ROOT, o.templateFile), path.join(PRINT_DIR, 'template.json'));
  writeManifest(PRINT_DIR, o, sheets);
  writeChecksums(PRINT_DIR);
  return { findings: proof, sheets: sheets.front.length + sheets.back.length };
}

/** manifest.csv: one row per file and one per placement, in a fixed order. */
export function writeManifest(dir: string, o: PackageOptions, sheets: { front: Sheet[]; back: Sheet[] }): void {
  const byId = new Map(o.deck.cards.map((c) => [c.id, c]));
  const rows: (string | number)[][] = [];
  const file = (rel: string): { bytes: number; hash: string } => ({ bytes: fs.statSync(path.join(dir, rel)).size, hash: sha256(path.join(dir, rel)) });
  const sheetRows = (s: Sheet): void => {
    const rel = `sheets/sheet-${s.face}-${String(s.index).padStart(2, '0')}.pdf`;
    const f = file(rel);
    rows.push([rel, 'sheet', s.face, s.index, '', '', '', '', '', '', '', '', '', o.template.sheet.widthMm, o.template.sheet.heightMm, '', '', '', f.bytes, f.hash]);
    for (const p of s.placements) {
      const c = byId.get(p.cardId)!;
      rows.push([rel, 'placement', s.face, s.index, c.id, s.face === 'front' ? c.number : '', s.face === 'front' ? c.name : 'shared back', s.face === 'front' ? c.rarity : '', p.copy, p.slot.col, p.slot.row, +p.slot.x.toFixed(3), +p.slot.y.toFixed(3), +p.slot.w.toFixed(3), +p.slot.h.toFixed(3), FULL_W, FULL_H, DPI, '', '']);
    }
  };
  for (const s of sheets.front) sheetRows(s);
  for (const s of sheets.back) sheetRows(s);
  for (const c of o.deck.cards) {
    const rel = `cards/${c.id}-front.pdf`;
    const f = file(rel);
    rows.push([rel, 'card', 'front', '', c.id, c.number, c.name, c.rarity, '', '', '', '', '', '', '', FULL_W, FULL_H, DPI, f.bytes, f.hash]);
  }
  const back = file('cards/back.pdf');
  rows.push(['cards/back.pdf', 'card', 'back', '', 'back', '', 'shared back', '', '', '', '', '', '', '', '', FULL_W, FULL_H, DPI, back.bytes, back.hash]);
  fs.writeFileSync(path.join(dir, 'manifest.csv'), [MANIFEST_COLUMNS.join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\n') + '\n');
}

/** checksums.sha256: `sha256sum` format, every file except itself, sorted. */
export function writeChecksums(dir: string): void {
  const lines = walk(dir).filter((f) => f !== 'checksums.sha256').map((f) => `${sha256(path.join(dir, f))}  ${f}`);
  fs.writeFileSync(path.join(dir, 'checksums.sha256'), lines.join('\n') + '\n');
}

/** Re-checks a package from its files alone: checksums, manifest, page sizes, counts. */
export function verifyPackage(dir: string, expect: { cards: number; copies: number; template: PrintTemplate }): Finding[] {
  const out: Finding[] = [];
  const f = (check: string, id: string, message: string, severity: 'error' | 'warn' = 'error'): void => { out.push({ severity, check, id, message }); };
  const sumFile = path.join(dir, 'checksums.sha256');
  if (!fs.existsSync(sumFile)) return [{ severity: 'error', check: 'package', id: 'checksums', message: 'checksums.sha256 is missing' }];
  const listed = new Map<string, string>();
  for (const line of fs.readFileSync(sumFile, 'utf8').split('\n').filter(Boolean)) {
    const m = /^([0-9a-f]{64}) {2}(.+)$/.exec(line);
    if (!m) { f('checksums', line.slice(0, 40), 'malformed line'); continue; }
    listed.set(m[2], m[1]);
  }
  const files = walk(dir).filter((x) => x !== 'checksums.sha256');
  for (const rel of files) {
    if (!listed.has(rel)) f('checksums', rel, 'file is not in checksums.sha256');
    else if (listed.get(rel) !== sha256(path.join(dir, rel))) f('checksums', rel, 'content differs from its checksum');
  }
  for (const rel of listed.keys()) if (!files.includes(rel)) f('checksums', rel, 'listed but missing');

  const manifestFile = path.join(dir, 'manifest.csv');
  if (!fs.existsSync(manifestFile)) return [...out, { severity: 'error', check: 'package', id: 'manifest', message: 'manifest.csv is missing' }];
  const [head, ...rows] = parseCsv(fs.readFileSync(manifestFile, 'utf8'));
  if (head.join(',') !== MANIFEST_COLUMNS.join(',')) f('manifest', 'header', 'columns differ from the expected ones');
  const col = (r: string[], name: (typeof MANIFEST_COLUMNS)[number]): string => r[MANIFEST_COLUMNS.indexOf(name)];
  const t = expect.template;
  for (const r of rows.filter((x) => col(x, 'kind') !== 'placement')) {
    const rel = col(r, 'path');
    if (!fs.existsSync(path.join(dir, rel))) { f('manifest', rel, 'listed in the manifest but missing'); continue; }
    if (col(r, 'sha256') !== sha256(path.join(dir, rel))) f('manifest', rel, 'manifest sha256 differs from the file');
    if (Number(col(r, 'bytes')) !== fs.statSync(path.join(dir, rel)).size) f('manifest', rel, 'manifest byte count differs from the file');
    if (col(r, 'kind') === 'sheet') {
      const box = pdfMediaBox(fs.readFileSync(path.join(dir, rel)));
      if (!box) f('sheet', rel, 'no MediaBox found');
      else if (Math.abs(box[0] - mmToPt(t.sheet.widthMm)) > 0.6 || Math.abs(box[1] - mmToPt(t.sheet.heightMm)) > 0.6) f('sheet', rel, `page is ${box[0].toFixed(1)} x ${box[1].toFixed(1)} pt, the template says ${mmToPt(t.sheet.widthMm).toFixed(1)} x ${mmToPt(t.sheet.heightMm).toFixed(1)} pt`);
      const text = fs.readFileSync(path.join(dir, rel)).toString('latin1');
      if ((text.match(/\/Type\s*\/Page[^s]/g) ?? []).length !== 1) f('sheet', rel, 'a sheet must be exactly one page');
    }
  }
  const placed = rows.filter((x) => col(x, 'kind') === 'placement');
  const front = placed.filter((x) => col(x, 'face') === 'front');
  if (front.length !== expect.cards * expect.copies) f('count', 'placements', `${front.length} front placements, expected ${expect.cards} cards x ${expect.copies} copies`);
  if (placed.filter((x) => col(x, 'face') === 'back').length !== front.length) f('count', 'placements', 'front and back placements differ in number');
  // no two placements may share a spot on a sheet, and every one must sit inside the sheet
  const seen = new Set<string>();
  for (const p of placed) {
    const key = `${col(p, 'face')}|${col(p, 'sheet')}|${col(p, 'col')}|${col(p, 'row')}`;
    if (seen.has(key)) f('placement', key, 'two cards in the same slot');
    seen.add(key);
    const x = Number(col(p, 'x_mm')), y = Number(col(p, 'y_mm')), w = Number(col(p, 'w_mm')), h = Number(col(p, 'h_mm'));
    if (x < 0 || y < 0 || x + w > t.sheet.widthMm + 0.01 || y + h > t.sheet.heightMm + 0.01) f('placement', key, 'outside the sheet');
    if (Number(col(p, 'dpi')) < DPI) f('placement', key, `below ${DPI} dpi`);
  }
  if (!t.approved) f('template', t.name, 'the template is generic and has not been confirmed by a printer', 'warn');
  return out;
}
