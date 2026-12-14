import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { normalisePdf, type FaceLayout } from '../tools/card-foundry/build';
import { BLEED, BORDER, FULL_H, FULL_W, TRIM_H, TRIM_W, pxToPt } from '../tools/card-foundry/geometry';
import { numberMark } from '../tools/card-foundry/layout';
import { decodePng, encodePng, fillRect, newImage, type Image } from '../tools/card-foundry/png';
import {
  artDpi, checkBleedAndCorners, checkCentering, checkColourRange, checkConsistency, checkPdf, checkResolution, checkRights, checkSafeArea, checkSize, decodeHeader, measureBorders,
} from '../tools/card-foundry/proof';
import type { CardDeck } from '../tools/card-foundry/schema';

const FRAME: [number, number, number, number] = [232, 163, 23, 255];
const PANEL: [number, number, number, number] = [10, 13, 21, 255];

/** A face with a flat frame band of `l, r, t, b` px inside the trim, frame colour through the bleed. */
function face(l = BORDER, r = BORDER, t = BORDER, b = BORDER): Image {
  const img = newImage(FULL_W, FULL_H, FRAME);
  fillRect(img, BLEED + l, BLEED + t, TRIM_W - l - r, TRIM_H - t - b, PANEL);
  return img;
}
const deck = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../cards/series1.json'), 'utf8')) as CardDeck;
const chagy = deck.cards[0];
const layoutFor = (boxes: FaceLayout['boxes'], fonts = ['Orbitron', 'Rajdhani']): FaceLayout => ({ face: 'front', id: 'x', boxes, fonts, qrPending: false, artSrc: null });
const box = (role: string, text: string, x = 200, y = 200, w = 300, h = 60) => ({ role, text, x, y, w, h, family: 'Orbitron', size: 40 });

describe('card proof: geometry', () => {
  it('accepts a face of exactly trim plus bleed', () => {
    expect(checkSize('c', face())).toEqual([]);
    expect(FULL_W / 600 * 72).toBe(198); // the face is a whole number of points, so the PDF needs no rounding
    expect(FULL_H / 600 * 72).toBe(270);
  });

  it('rejects a face of the wrong size', () => {
    expect(checkSize('c', newImage(1642, 2242))[0].message).toMatch(/expected 1650x2250/);
  });

  it('measures every border as 64 px on a symmetric face and passes centering', () => {
    const b = measureBorders(face());
    expect([b.left, b.right, b.top, b.bottom]).toEqual([BORDER, BORDER, BORDER, BORDER]);
    expect(checkCentering('c', face())).toEqual([]);
  });

  it('fails centering when the art is shifted off centre', () => {
    const out = checkCentering('c', face(BORDER + 12, BORDER - 12, BORDER, BORDER));
    expect(out.map((f) => f.message).join('\n')).toMatch(/left border is 76px/);
    expect(out.every((f) => f.severity === 'error')).toBe(true);
  });

  it('allows a one pixel difference inside the tolerance and fails three', () => {
    expect(checkCentering('c', face(BORDER + 1, BORDER, BORDER, BORDER))).toEqual([]);
    expect(checkCentering('c', face(BORDER, BORDER, BORDER, BORDER + 3)).length).toBeGreaterThan(0);
  });

  it('catches a speck in the bleed corner and one near the very edge, not just on the sampled middle line', () => {
    const corner = face();
    fillRect(corner, 2, 2, 5, 5, PANEL);
    expect(checkBleedAndCorners('c', corner).map((f) => f.check)).toContain('bleed');
    const edge = face();
    fillRect(edge, 700, 1, 6, 4, PANEL);
    expect(checkBleedAndCorners('c', edge).map((f) => f.check)).toContain('bleed');
  });

  it('judges centering in pixels on both axes, the same limit as the border width', () => {
    expect(checkCentering('c', face(BORDER + 2, BORDER - 2, BORDER, BORDER)).length).toBeGreaterThan(0); // 4 px apart
    expect(checkCentering('c', face(BORDER + 1, BORDER - 1, BORDER, BORDER))).toEqual([]);              // 2 px apart
  });

  it('passes bleed and corners on a clean face', () => {
    expect(checkBleedAndCorners('c', face())).toEqual([]);
  });

  it('fails when art spills into the bleed', () => {
    const img = face();
    fillRect(img, 0, 600, 40, 800, PANEL);
    expect(checkBleedAndCorners('c', img).map((f) => f.check)).toContain('bleed');
  });

  it('fails when something sits outside the die-cut corner arc', () => {
    const img = face();
    fillRect(img, BLEED + 2, BLEED + 2, 6, 6, PANEL); // the very corner, outside the radius
    expect(checkBleedAndCorners('c', img).map((f) => f.check)).toContain('corners');
  });
});

describe('card proof: text, art, rights and data', () => {
  it('passes text inside the safe area and fails text outside it', () => {
    expect(checkSafeArea('c', layoutFor([box('name', 'CHAGY', 130, 104)]))).toEqual([]);
    const bad = checkSafeArea('c', layoutFor([box('name', 'CHAGY', 40, 104), box('number', 'n', 400, 2040)]));
    expect(bad).toHaveLength(2);
    expect(bad[0].message).toMatch(/outside the safe area/);
  });

  it('computes effective dpi and blocks art under 600 dpi', () => {
    expect(artDpi(3000, 4200)).toBeGreaterThan(1000);
    expect(checkResolution('c', { width: 3000, height: 4200 })).toEqual([]);
    const low = checkResolution('c', { width: 700, height: 980 });
    expect(low[0].message).toMatch(/only \d+ dpi/);
    expect(checkResolution('c', null)[0].message).toMatch(/missing/);
  });

  it('warns, not fails, on clipped whites', () => {
    const img = face();
    fillRect(img, BLEED + 100, BLEED + 100, 1300, 1000, [255, 255, 255, 255]);
    const out = checkColourRange('c', img);
    expect(out).toHaveLength(1);
    expect(out[0].severity).toBe('warn');
    expect(checkColourRange('c', face())).toEqual([]);
  });

  const good = layoutFor([
    box('name', chagy.name), box('number', numberMark(chagy)), box('flavour', `“${chagy.flavour!.text}”`),
    ...chagy.stats.map((s) => box('stat-label', s.label)),
    ...chagy.stats.map((s) => box('stat-value', s.value)),
  ]);

  it('passes when the face text equals the card data', () => {
    expect(checkConsistency(chagy, good)).toEqual([]);
  });

  it('fails on extra text, a swapped stat label or a duplicate line', () => {
    const noLine = { ...chagy, flavour: undefined };
    expect(checkConsistency(noLine, good).map((f) => f.message).join()).toMatch(/"flavour" on the face reads/);
    const labels = chagy.stats.map((s) => box('stat-label', s.label));
    const base = good.boxes.filter((b) => b.role !== 'stat-label');
    const full = layoutFor([...base, ...labels]);
    expect(checkConsistency(chagy, full)).toEqual([]);
    const swapped = layoutFor(full.boxes.map((b, i) => (b.role === 'stat-label' && i === full.boxes.length - 1 ? { ...b, text: 'Wrong' } : b)));
    expect(checkConsistency(chagy, swapped).map((f) => f.message).join()).toMatch(/"stat-label"/);
    expect(checkConsistency(chagy, layoutFor([...full.boxes, box('name', chagy.name)])).map((f) => f.message).join()).toMatch(/"name" on the face reads/);
  });

  it('fails when the name, number, line or a stat differs from the data', () => {
    const wrong = layoutFor(good.boxes.map((b) => (b.role === 'name' ? { ...b, text: 'CHAGI' } : b.role === 'stat-value' && b.text === '100' ? { ...b, text: '101' } : b)));
    const msg = checkConsistency(chagy, wrong).map((f) => f.message).join('\n');
    expect(msg).toMatch(/"name" on the face reads \[CHAGI\], data says \[CHAGY\]/);
    expect(msg).toMatch(/"stat-value" on the face reads \[101/);
  });

  const ledger = fs.readFileSync(path.resolve(__dirname, '../docs/CARDS_RIGHTS.md'), 'utf8');

  it('counts only table rows in the ledger, not a mention in prose', () => {
    const prose = 'The file chagy.glb is not licensed. Orbitron and Rajdhani are discussed here.\n\n| Asset | Status |\n|---|---|\n| other.glb | TODO |';
    const msgs = checkRights(deck, prose, [good]).map((f) => f.message).join('\n');
    expect(msgs).toMatch(/chagy.glb has no row/);
    expect(msgs).toMatch(/font "Orbitron" has no row/);
  });

  it('passes with the real ledger and fails on an unlisted model or font', () => {
    expect(checkRights(deck, ledger, [good])).toEqual([]);
    const sneaky = structuredClone(deck);
    sneaky.cards[0].source = { kind: 'model', ref: 'src/assets/mystery.glb' };
    expect(checkRights(sneaky, ledger, [good]).map((f) => f.message).join('\n')).toMatch(/mystery.glb has no row/);
    expect(checkRights(deck, ledger, [layoutFor([], ['Comic Sans'])])[0].message).toMatch(/not in the allowed font list/);
  });
});

describe('card proof: PDF and PNG', () => {
  const pdf = (w: number, h: number, image: [number, number] | null = [1650, 2250], pages = 1): Buffer =>
    Buffer.from(`%PDF-1.4\n${('1 0 obj\n<< /Type /Page /MediaBox [0 0 ' + w + ' ' + h + '] >>\nendobj\n').repeat(pages)}${image ? `5 0 obj\n<< /Type /XObject /Subtype /Image /Width ${image[0]} /Height ${image[1]} /ColorSpace /DeviceRGB >>\n` : ''}`);

  it('accepts a 198 x 270 pt page that carries the full-resolution face', () => {
    expect(pxToPt(FULL_W)).toBe(198);
    expect(checkPdf('c', pdf(198, 270))).toEqual([]);
  });

  it('rejects the wrong page size, a missing or low-resolution image and extra pages', () => {
    expect(checkPdf('c', pdf(180, 252))[0].message).toMatch(/expected 198.00x270.00 pt/);
    expect(checkPdf('c', pdf(198, 270, null)).map((f) => f.message).join()).toMatch(/no image found/);
    expect(checkPdf('c', pdf(198, 270, [825, 1125])).map((f) => f.message).join()).toMatch(/under 600 dpi/);
    expect(checkPdf('c', pdf(198, 270, [1650, 2250], 2)).map((f) => f.message).join()).toMatch(/exactly one page/);
  });

  it('judges the largest image in the PDF, not the first', () => {
    const two = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Page /MediaBox [0 0 198 270] >>\nendobj\n5 0 obj\n<< /Type /XObject /Subtype /Image /Width 40 /Height 40 >>\n6 0 obj\n<< /Type /XObject /Subtype /Image /Width 1650 /Height 2250 >>\n');
    expect(checkPdf('c', two)).toEqual([]);
    const small = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Page /MediaBox [0 0 198 270] >>\n5 0 obj\n<< /Subtype /Image /Width 40 /Height 40 >>\n');
    expect(checkPdf('c', small).map((f) => f.message).join()).toMatch(/largest PDF image is 40x40/);
  });

  it('refuses to change the file length when pinning dates', () => {
    expect(() => normalisePdf(Buffer.from('/CreationDate (D:2026)'))).toThrow(/shorter than the fixed one/);
  });

  it('reads only real PNG headers', () => {
    expect(decodeHeader(encodePng(newImage(7, 9)))).toEqual({ width: 7, height: 9 });
    expect(decodeHeader(Buffer.from('not a png at all, just text of some length'))).toBeNull();
    expect(decodeHeader(Buffer.alloc(8))).toBeNull();
  });

  it('pins PDF dates without changing the file length', () => {
    const src = Buffer.from("%PDF-1.4\n<</CreationDate (D:20261212151900+00'00')/ModDate (D:20261212151901+00'00')>>");
    const out = normalisePdf(src);
    expect(out.length).toBe(src.length);
    expect(out.toString()).toContain('D:20260101000000');
  });

  it('round-trips a PNG exactly', () => {
    const img = face();
    const back = decodePng(encodePng(img));
    expect(back.width).toBe(FULL_W);
    expect(Buffer.compare(Buffer.from(back.data), Buffer.from(img.data))).toBe(0);
  });
});

describe('card proof: output sizes', () => {
  it('keeps the trim at 2.5 x 3.5 in at 600 dpi and the bleed at least 3 mm', () => {
    expect(TRIM_W / 600).toBe(2.5);
    expect(TRIM_H / 600).toBe(3.5);
    expect((BLEED / 600) * 25.4).toBeGreaterThanOrEqual(3);
  });
});
