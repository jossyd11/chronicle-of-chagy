/**
 * C4: proof checks. Each check is a pure function over decoded pixels, layout metadata or the deck,
 * so every one can be tested with a passing and a failing case. `runProof` wires them to files.
 */
import fs from 'node:fs';
import path from 'node:path';
import { BLEED, BORDER, CENTERING_TOLERANCE_PX, CORNER_R, FULL_H, FULL_W, MIN_ART_DPI, SAFE_RECT, TRIM_H, TRIM_W, ART, ART_PX, DPI, pxToPt } from './geometry';
import { decodePng, type Image } from './png';
import { FONT_FAMILIES, numberMark } from './layout';
import type { CardDef, CardDeck } from './schema';
import type { FaceLayout } from './build';

export type Severity = 'error' | 'warn';
export interface Finding { severity: Severity; check: string; id: string; message: string }

const f = (severity: Severity, check: string, id: string, message: string): Finding => ({ severity, check, id, message });
const px = (img: Image, x: number, y: number): [number, number, number] => { const o = (y * img.width + x) * 4; return [img.data[o], img.data[o + 1], img.data[o + 2]]; };
const near = (a: readonly number[], b: readonly number[], tol = 6): boolean => Math.abs(a[0] - b[0]) <= tol && Math.abs(a[1] - b[1]) <= tol && Math.abs(a[2] - b[2]) <= tol;

/** Exact size of the face with bleed: 1650 x 2250 px (69.85 x 95.25 mm at 600 dpi: trim plus 3.175 mm bleed each side). */
export function checkSize(id: string, img: Image): Finding[] {
  return img.width === FULL_W && img.height === FULL_H ? [] : [f('error', 'size', id, `face is ${img.width}x${img.height}px, expected ${FULL_W}x${FULL_H}px (trim plus ${BLEED}px bleed)`)];
}

export interface Borders { left: number; right: number; top: number; bottom: number; frame: [number, number, number] }

/**
 * Measures the frame band on each side of the trim box. From the trim edge, along the middle of
 * each side (and two more probe lines either side, so a notch or art overlap cannot hide), walk
 * inward while the pixel still equals the frame colour. The frame is the colour at the trim edge.
 */
export function measureBorders(img: Image): Borders {
  const x0 = BLEED, y0 = BLEED;
  const frame = px(img, x0 + 4, y0 + TRIM_H / 2);
  const walk = (get: (d: number) => [number, number, number], max: number): number => { let d = 0; while (d < max && near(get(d), frame)) d++; return d; };
  const probes = [-200, 0, 200];
  const med = (a: number[]): number => a.slice().sort((p, q) => p - q)[Math.floor(a.length / 2)];
  const left = med(probes.map((p) => walk((d) => px(img, x0 + d, y0 + TRIM_H / 2 + p), 400)));
  const right = med(probes.map((p) => walk((d) => px(img, x0 + TRIM_W - 1 - d, y0 + TRIM_H / 2 + p), 400)));
  const top = med(probes.map((p) => walk((d) => px(img, x0 + TRIM_W / 2 + p, y0 + d), 400)));
  const bottom = med(probes.map((p) => walk((d) => px(img, x0 + TRIM_W / 2 + p, y0 + TRIM_H - 1 - d), 400)));
  return { left, right, top, bottom, frame };
}

/** CS-R4: every border must match the target width within the tolerance, so left/right and top/bottom are 50/50. */
export function checkCentering(id: string, img: Image, tol = CENTERING_TOLERANCE_PX): Finding[] {
  const b = measureBorders(img);
  const out: Finding[] = [];
  for (const side of ['left', 'right', 'top', 'bottom'] as const) {
    if (Math.abs(b[side] - BORDER) > tol) out.push(f('error', 'centering', id, `${side} border is ${b[side]}px, target ${BORDER}px (tolerance ${tol}px)`));
  }
  if (!out.length && (Math.abs(b.left - b.right) > tol || Math.abs(b.top - b.bottom) > tol)) {
    const lr = b.left / (b.left + b.right), tb = b.top / (b.top + b.bottom);
    out.push(f('error', 'centering', id, `centering ${(lr * 100).toFixed(1)}/${((1 - lr) * 100).toFixed(1)} left/right, ${(tb * 100).toFixed(1)}/${((1 - tb) * 100).toFixed(1)} top/bottom`));
  }
  return out;
}

/**
 * Bleed and corners: the frame colour must run through the whole bleed (nothing but frame colour
 * sits within the die's corner radius or beyond the trim), so a slightly off cut shows no seam.
 */
export function checkBleedAndCorners(id: string, img: Image): Finding[] {
  if (img.width !== FULL_W || img.height !== FULL_H) return [];
  const frame = px(img, BLEED + 4, BLEED + TRIM_H / 2);
  const out: Finding[] = [];
  const bad = (x: number, y: number): boolean => !near(px(img, x, y), frame);
  // the whole bleed ring, near the trim, midway and near the edge, corners included
  for (const depth of [3, Math.floor(BLEED / 2), BLEED - 3]) {
    let hit = false;
    for (let t = 0; t < FULL_W && !hit; t += 3) hit = bad(t, depth) || bad(t, FULL_H - 1 - depth);
    for (let t = 0; t < FULL_H && !hit; t += 3) hit = bad(depth, t) || bad(FULL_W - 1 - depth, t);
    if (hit) { out.push(f('error', 'bleed', id, `bleed is not solid frame colour (found something ${depth}px from the edge)`)); break; }
  }
  // The die rounds each corner with radius CORNER_R. Everything outside that arc is cut away or
  // sits in the white corner, so it must be frame colour: no art or panel may reach past the arc.
  const corners: [number, number, number, number][] = [[BLEED, BLEED, 1, 1], [FULL_W - BLEED - 1, BLEED, -1, 1], [BLEED, FULL_H - BLEED - 1, 1, -1], [FULL_W - BLEED - 1, FULL_H - BLEED - 1, -1, -1]];
  for (const [ox, oy, sx, sy] of corners) {
    for (let dy = 0; dy < CORNER_R; dy += 3) for (let dx = 0; dx < CORNER_R; dx += 3) {
      if (Math.hypot(dx - CORNER_R, dy - CORNER_R) <= CORNER_R + 1) continue; // inside the arc: kept
      const x = ox + sx * dx, y = oy + sy * dy;
      if (bad(x, y)) { out.push(f('error', 'corners', id, `non-frame pixels outside the ${CORNER_R}px corner arc at ${x - BLEED},${y - BLEED}`)); return out; }
    }
  }
  return out;
}

/** Text must stay inside the safe area (3 mm in from trim). */
export function checkSafeArea(id: string, layout: FaceLayout): Finding[] {
  const s = SAFE_RECT;
  return layout.boxes.filter((b) => b.x < s.x - 0.5 || b.y < s.y - 0.5 || b.x + b.w > s.x + s.w + 0.5 || b.y + b.h > s.y + s.h + 0.5)
    .map((b) => f('error', 'safe-area', id, `text "${b.text.slice(0, 40)}" (${b.role}) spans ${b.x},${b.y} to ${Math.round(b.x + b.w)},${Math.round(b.y + b.h)}, outside the safe area ${s.x},${s.y} to ${s.x + s.w},${s.y + s.h}`));
}

/** CS-R5: art must print at no less than 600 dpi. Effective dpi = source pixels used / inches they cover. */
export function artDpi(artWidthPx: number, artHeightPx: number): number {
  // object-fit: cover scales by the larger ratio; the printed width is the window's
  const scale = Math.max(ART.w / artWidthPx, ART.h / artHeightPx);
  return DPI / scale;
}
export function checkResolution(id: string, art: { width: number; height: number } | null): Finding[] {
  if (!art) return [f('error', 'resolution', id, 'art image is missing')];
  const dpi = artDpi(art.width, art.height);
  return dpi < MIN_ART_DPI ? [f('error', 'resolution', id, `art is ${art.width}x${art.height}px, only ${Math.round(dpi)} dpi on the card (minimum ${MIN_ART_DPI})`)] : [];
}

/** Colour-range warnings: large areas clipped to pure white or crushed to black lose detail in print. */
export function checkColourRange(id: string, img: Image): Finding[] {
  let white = 0, black = 0, n = 0;
  for (let y = BLEED; y < FULL_H - BLEED; y += 5) for (let x = BLEED; x < FULL_W - BLEED; x += 5) {
    const [r, g, b] = px(img, x, y);
    n++;
    if (r > 250 && g > 250 && b > 250) white++;
    if (r < 3 && g < 3 && b < 3) black++;
  }
  const out: Finding[] = [];
  if (white / n > 0.03) out.push(f('warn', 'colour', id, `${(white / n * 100).toFixed(1)}% of the face is clipped white; check bloom and glow in a colour proof`));
  if (black / n > 0.08) out.push(f('warn', 'colour', id, `${(black / n * 100).toFixed(1)}% of the face is pure black; shadow detail may print as one block`));
  return out;
}

/** CS-R1: text on the face must equal what the game data says: every box of a role, no extra lines, labels as well as values. */
export function checkConsistency(card: CardDef, layout: FaceLayout): Finding[] {
  const out: Finding[] = [];
  const norm = (t: string): string => t.replace(/\s+/g, ' ');
  const want: [string, string[]][] = [
    ['name', [card.name]],
    ['number', [numberMark(card)]],
    ['flavour', card.flavour ? [`“${card.flavour.text}”`] : []],
    ['stat-label', card.stats.map((x) => x.label)],
    ['stat-value', card.stats.map((x) => x.value)],
  ];
  for (const [role, texts] of want) {
    const got = layout.boxes.filter((b) => b.role === role).map((b) => norm(b.text));
    if (got.join('\u0001') !== texts.join('\u0001')) out.push(f('error', 'consistency', card.id, `"${role}" on the face reads [${got.join(' | ')}], data says [${texts.join(' | ')}]`));
  }
  return out;
}

/** CS-R6: only fonts and models listed in the rights ledger may be used. */
export function checkRights(deck: CardDeck, ledger: string, layouts: FaceLayout[]): Finding[] {
  const out: Finding[] = [];
  // a ledger row is a table line; a mention in prose does not count
  const rows = ledger.split('\n').map((l) => l.trim()).filter((l) => l.startsWith('|') && !/^\|[\s|:-]*$/.test(l)).map((l) => l.toLowerCase());
  const listed = (needle: string): boolean => rows.some((r) => r.includes(needle.toLowerCase()));
  for (const c of deck.cards) {
    if (c.source.kind === 'model' && !listed(path.basename(c.source.ref))) out.push(f('error', 'rights', c.id, `model ${c.source.ref} has no row in docs/CARDS_RIGHTS.md`));
  }
  for (const fam of new Set(layouts.flatMap((l) => l.fonts))) {
    if (!(FONT_FAMILIES as readonly string[]).includes(fam)) out.push(f('error', 'rights', fam, `font "${fam}" is not in the allowed font list`));
    else if (!listed(fam)) out.push(f('error', 'rights', fam, `font "${fam}" has no row in docs/CARDS_RIGHTS.md`));
  }
  return out;
}

/** The PDF page must be the face size with bleed. Chromium writes the page dictionary in plain text. */
export function pdfMediaBox(pdf: Uint8Array): [number, number] | null {
  const s = Buffer.from(pdf).toString('latin1');
  const m = /\/MediaBox\s*\[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(s);
  return m ? [parseFloat(m[3]) - parseFloat(m[1]), parseFloat(m[4]) - parseFloat(m[2])] : null;
}
export function checkPdf(id: string, pdf: Uint8Array): Finding[] {
  const box = pdfMediaBox(pdf);
  if (!box) return [f('error', 'pdf', id, 'no MediaBox found in the PDF')];
  const [w, h] = [pxToPt(FULL_W), pxToPt(FULL_H)];
  const out: Finding[] = [];
  if (Math.abs(box[0] - w) > 0.6 || Math.abs(box[1] - h) > 0.6) out.push(f('error', 'pdf', id, `PDF page is ${box[0].toFixed(2)}x${box[1].toFixed(2)} pt, expected ${w.toFixed(2)}x${h.toFixed(2)} pt`));
  const text = Buffer.from(pdf).toString('latin1');
  if ((text.match(/\/Type\s*\/Page[^s]/g) ?? []).length !== 1) out.push(f('error', 'pdf', id, 'PDF must have exactly one page'));
  // the print PDF carries the 600 dpi face as an image, so no effect is rasterised at screen resolution
  let iw = 0, ih = 0, images = 0;
  for (const m of text.matchAll(/\/Subtype\s*\/Image[^>]*?\/Width\s+(\d+)[^>]*?\/Height\s+(\d+)|\/Width\s+(\d+)[^>]*?\/Height\s+(\d+)[^>]*?\/Subtype\s*\/Image/g)) {
    images++;
    const w = Number(m[1] ?? m[3]), h = Number(m[2] ?? m[4]);
    if (w * h > iw * ih) { iw = w; ih = h; }
  }
  if (!images) out.push(f('error', 'pdf', id, 'no image found in the PDF; the print PDF must carry the 600 dpi face'));
  else if (iw < FULL_W || ih < FULL_H) out.push(f('error', 'pdf', id, `largest PDF image is ${iw}x${ih}px, below the ${FULL_W}x${FULL_H}px face (under 600 dpi)`));
  return out;
}

/** `dataErrors` are the results of `validateDeck` (names, stats, ids against the game). The CLI bundle cannot load the game's modules, so the npm script runs that check under vitest first. */
export interface ProofInput { deck: CardDeck; root: string; out: string; dataErrors?: string[] }

/** Runs every check over the files in `out`. Errors fail the build; warnings are reported. */
export function runProof({ deck, root, out, dataErrors = [] }: ProofInput): Finding[] {
  const findings: Finding[] = dataErrors.map((m) => f('error', 'data', m.split(':')[0], m));
  const layouts: FaceLayout[] = [];
  const read = (rel: string): Buffer | null => { const p = path.join(out, rel); return fs.existsSync(p) ? fs.readFileSync(p) : null; };
  for (const c of deck.cards) {
    const png = read(`png/${c.id}-front.png`), layoutBuf = read(`layout/${c.id}-front.json`), pdf = read(`pdf/${c.id}-front.pdf`), art = read(`art/${c.id}.png`);
    if (!png || !layoutBuf || !pdf) { findings.push(f('error', 'files', c.id, 'front PNG, layout or PDF is missing; run cards:build')); continue; }
    const img = decodePng(png);
    const layout = JSON.parse(layoutBuf.toString()) as FaceLayout;
    layouts.push(layout);
    findings.push(...checkSize(c.id, img), ...checkCentering(c.id, img), ...checkBleedAndCorners(c.id, img), ...checkSafeArea(c.id, layout),
      ...checkColourRange(c.id, img), ...checkConsistency(c, layout), ...checkPdf(c.id, pdf));
    const header = art ? decodeHeader(art) : null;
    if (art && !header) findings.push(f('error', 'resolution', c.id, 'art file is not a valid PNG'));
    else findings.push(...checkResolution(c.id, header));
  }
  const backPng = read('png/back.png'), backLayout = read('layout/back.json'), backPdf = read('pdf/back.pdf');
  if (backPng && backLayout && backPdf) {
    const img = decodePng(backPng);
    const layout = JSON.parse(backLayout.toString()) as FaceLayout;
    layouts.push(layout);
    findings.push(...checkSize('back', img), ...checkCentering('back', img), ...checkBleedAndCorners('back', img), ...checkSafeArea('back', layout), ...checkPdf('back', backPdf));
    if (layout.qrPending) findings.push(f('warn', 'qr', 'back', 'the QR slot is empty: no digital-twin URL exists yet, so this back is not final'));
  } else findings.push(f('error', 'files', 'back', 'back PNG, layout or PDF is missing'));
  const ledgerPath = path.join(root, 'docs', 'CARDS_RIGHTS.md');
  findings.push(...checkRights(deck, fs.existsSync(ledgerPath) ? fs.readFileSync(ledgerPath, 'utf8') : '', layouts));
  return findings;
}

/** Reads width and height from a PNG header without decoding the pixels (art files are 3000 x 4200). Null if it is not a PNG. */
export function decodeHeader(buf: Uint8Array): { width: number; height: number } | null {
  const b = Buffer.from(buf);
  if (b.length < 24 || b.readUInt32BE(0) !== 0x89504e47 || b.toString('latin1', 12, 16) !== 'IHDR') return null;
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

export const ART_CAPTURE = ART_PX;
