/** C3: compose fronts and backs from the card data and the captured art. Output under cards/out. */
import fs from 'node:fs';
import path from 'node:path';
import { BLEED, DPI, FULL_H, FULL_W } from './geometry';
import { hashSeed } from './decor';
import { backHtml, frontHtml } from './layout';
import { regionPalette } from './palette';
import type { CardDeck } from './schema';
import { OUT, launchBrowser, mkdirs, readFonts, serve, type PwPage } from './runtime';

export interface TextBox { role: string; text: string; x: number; y: number; w: number; h: number; family: string; size: number }
export interface FaceLayout { face: 'front' | 'back'; id: string; boxes: TextBox[]; fonts: string[]; qrPending: boolean; artSrc: string | null }

/** Runs in the page: where the text really landed, in trim coordinates. */
const MEASURE = (bleed: number) => {
  const boxes: unknown[] = [];
  for (const el of Array.from(document.querySelectorAll<HTMLElement>('[data-text]'))) {
    const range = document.createRange();
    range.selectNodeContents(el);
    const r = range.getBoundingClientRect();
    const cs = getComputedStyle(el);
    boxes.push({
      role: el.dataset.text, text: (el.textContent ?? '').trim(),
      x: Math.round((r.left - bleed) * 10) / 10, y: Math.round((r.top - bleed) * 10) / 10,
      w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10,
      family: cs.fontFamily.split(',')[0].replace(/['"]/g, '').trim(), size: parseFloat(cs.fontSize),
    });
  }
  const art = document.querySelector<HTMLImageElement>('[data-art]');
  return { boxes, qrPending: !!document.querySelector('[data-qr="pending"]'), artSrc: art ? art.getAttribute('src') : null, artReady: art ? art.complete && art.naturalWidth > 0 : true };
};

/** Pins the PDF's creation and modification dates (same length, so the file offsets stay valid), so two builds are byte-identical. */
export function normalisePdf(pdf: Buffer): Buffer {
  const text = pdf.toString('latin1');
  const out = text.replace(/\/(CreationDate|ModDate) \(D:[^)]*\)/g, (m, k: string) => {
    const fixed = `/${k} (D:20260101000000+00'00')`;
    if (fixed.length > m.length) throw new Error(`PDF date field is shorter than the fixed one (${m}); cannot pin it without breaking the file offsets`);
    return fixed.padEnd(m.length, ' ');
  });
  if (out.length !== text.length) throw new Error('normalisePdf changed the file length');
  return Buffer.from(out, 'latin1');
}

async function renderFace(page: PwPage, base: string, name: string, html: string, face: 'front' | 'back', id: string, log: (s: string) => void): Promise<void> {
  const htmlDir = path.join(OUT, 'html');
  fs.writeFileSync(path.join(htmlDir, `${name}.html`), html);
  await page.goto(`${base}html/${name}.html`);
  await page.evaluate(async () => { await document.fonts.ready; });
  const m = await page.evaluate(MEASURE, BLEED);
  if (!m.artReady) throw new Error(`${name}: art did not load (run cards:capture first)`);
  const layout: FaceLayout = { face, id, boxes: m.boxes as TextBox[], fonts: [...new Set((m.boxes as TextBox[]).map((b) => b.family))].sort(), qrPending: m.qrPending, artSrc: m.artSrc };
  fs.writeFileSync(path.join(OUT, 'layout', `${name}.json`), JSON.stringify(layout, null, 1));
  fs.writeFileSync(path.join(OUT, 'png', `${name}.png`), await page.screenshot({ clip: { x: 0, y: 0, width: FULL_W, height: FULL_H }, type: 'png' }));
  // The print PDF carries the 600 dpi face as one image. Filters and blend modes in the layout would
  // otherwise be rasterised at screen resolution when Chromium prints the page.
  fs.writeFileSync(path.join(htmlDir, `${name}-print.html`), `<!doctype html><meta charset="utf-8"><style>@page{size:${FULL_W / DPI}in ${FULL_H / DPI}in;margin:0}*{margin:0;padding:0}html,body{width:${FULL_W}px;height:${FULL_H}px}img{display:block;width:${FULL_W}px;height:${FULL_H}px}</style><img src="../png/${name}.png">`);
  await page.goto(`${base}html/${name}-print.html`);
  await page.evaluate(async () => { await Promise.all(Array.from(document.images).map((i) => i.decode())); });
  fs.writeFileSync(path.join(OUT, 'pdf', `${name}.pdf`), normalisePdf(await page.pdf({
    width: `${FULL_W / DPI}in`, height: `${FULL_H / DPI}in`, scale: 96 / DPI, printBackground: true, margin: { top: 0, right: 0, bottom: 0, left: 0 }, pageRanges: '1',
  })));
  log(`face ${name}`);
}

export async function buildFaces(deck: CardDeck, log: (s: string) => void): Promise<void> {
  mkdirs(path.join(OUT, 'html'), path.join(OUT, 'png'), path.join(OUT, 'pdf'), path.join(OUT, 'layout'));
  const fontCss = readFonts();
  const server = await serve(OUT);
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: FULL_W, height: FULL_H }, deviceScaleFactor: 1 });
    for (const c of deck.cards) {
      const palette = regionPalette(c.background ?? 'biochemical-campus');
      await renderFace(page, server.url, `${c.id}-front`, frontHtml(c, { fontCss, artSrc: `../art/${c.id}.png`, palette, rim: c.studio.rim, seed: hashSeed(c.id) }), 'front', c.id, log);
    }
    await renderFace(page, server.url, 'back', backHtml(deck, { fontCss }), 'back', 'back', log);
  } finally {
    await browser.close();
    server.close();
  }
}
