/**
 * Digital slab view: a neutral clear-case frame around a card face, for the Vault and for the game's
 * owned-slab display. It is deliberately NOT a copy of any grader's case or label: no grader name, logo,
 * colour scheme or label layout. The real grader and grade are shown as plain text, from a verified registry row.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { CardDef } from './schema';
import { BLEED, FULL_H, FULL_W, TRIM_H, TRIM_W } from './geometry';
import { OUT, ROOT, launchBrowser, mkdirs, readFonts, serve } from './runtime';

export const SLAB_W = 900;
export const SLAB_H = 1440;
export const SLAB_DIR = path.join(OUT, 'slab');
export const SLAB_PREVIEW = path.join(ROOT, 'docs', 'media', 'cards', 'slab-preview.jpg');

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export interface SlabGrade { grader: string; grade: string; certId: string }

/** The slab page for one card. `grade` stays empty until a verified registry row exists. */
export function slabHtml(card: Pick<CardDef, 'name' | 'number' | 'setSize'>, imageUri: string, fonts: string, grade?: SlabGrade): string {
  const num = `${String(card.number).padStart(3, '0')}/${String(card.setSize).padStart(3, '0')}`;
  const g = grade
    ? `<div class="g"><b>${esc(grade.grade)}</b><span>${esc(grade.grader)}<br>${esc(grade.certId)}</span></div>`
    : '<div class="g empty"><b>&ndash;</b><span>GRADE<br>PENDING</span></div>';
  return `<!doctype html><meta charset="utf-8"><style>${fonts}
*{box-sizing:border-box}html,body{margin:0;width:${SLAB_W}px;height:${SLAB_H}px;background:#0b0e16}
.slab{position:absolute;inset:30px;border-radius:44px;background:linear-gradient(155deg,#2a3346 0%,#141a28 45%,#222b3d 100%);box-shadow:0 0 0 2px #5b6b86 inset,0 0 0 8px #0e1320 inset,0 0 0 9px #3b4962 inset,0 24px 60px #000a}
.glass{position:absolute;inset:0;border-radius:44px;background:linear-gradient(115deg,#fff2 0%,#fff0 28%,#fff0 62%,#fff1 100%);pointer-events:none}
.label{position:absolute;left:46px;right:46px;top:46px;height:190px;border-radius:18px;background:#e9edf3;color:#10151f;display:grid;grid-template-columns:1fr 190px;gap:16px;padding:20px 24px;border:3px solid #9aa7bb}
.t{display:flex;flex-direction:column;justify-content:center;gap:8px;min-width:0}
.t h1{margin:0;font:900 38px/1.05 Orbitron,sans-serif;letter-spacing:.02em;text-transform:uppercase;overflow:hidden}
.t p{margin:0;font:600 26px Rajdhani,sans-serif;letter-spacing:.14em;color:#3a465c}
.g{border:3px solid #10151f;border-radius:12px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;text-align:center}
.g b{font:900 70px/1 Orbitron,sans-serif}.g span{font:600 20px/1.15 Rajdhani,sans-serif;letter-spacing:.1em}
.g.empty{border-style:dashed;color:#7b879b;border-color:#9aa7bb}
.win{position:absolute;left:62px;right:62px;top:262px;bottom:92px;border-radius:22px;background:#05070c;padding:26px;box-shadow:0 0 0 2px #46546e inset}
.win{display:flex;align-items:center;justify-content:center}
.face{position:relative;height:100%;aspect-ratio:1500/2100;overflow:hidden;border-radius:4.73%/3.38%;box-shadow:0 8px 24px #000c}
.face img{position:absolute;left:${(-BLEED / TRIM_W * 100).toFixed(4)}%;top:${(-BLEED / TRIM_H * 100).toFixed(4)}%;width:${(FULL_W / TRIM_W * 100).toFixed(4)}%;height:${(FULL_H / TRIM_H * 100).toFixed(4)}%;display:block}
.cap{position:absolute;left:0;right:0;bottom:36px;text-align:center;font:600 22px Rajdhani,sans-serif;letter-spacing:.32em;color:#8a97ad}
</style><div class="slab"><div class="label"><div class="t"><h1>${esc(card.name)}</h1><p>YAWA ZONE &middot; ${num}</p></div>${g}</div>
<div class="win"><div class="face"><img src="${imageUri}"></div></div><div class="cap">DIGITAL SLAB VIEW</div><div class="glass"></div></div>`;
}

export async function buildSlabs(cards: readonly CardDef[], log: (s: string) => void): Promise<void> {
  const png = path.join(OUT, 'png');
  for (const c of cards) if (!fs.existsSync(path.join(png, `${c.id}-front.png`))) throw new Error(`cards/out/png/${c.id}-front.png is missing. Run npm run cards:build first.`);
  mkdirs(SLAB_DIR, path.dirname(SLAB_PREVIEW));
  const fonts = readFonts();
  const browser = await launchBrowser();
  const server = await serve(SLAB_DIR);
  try {
    const page = await browser.newPage({ viewport: { width: SLAB_W, height: SLAB_H } });
    for (const c of cards) {
      const uri = `data:image/png;base64,${fs.readFileSync(path.join(png, `${c.id}-front.png`)).toString('base64')}`;
      fs.writeFileSync(path.join(SLAB_DIR, `${c.id}.html`), slabHtml(c, uri, fonts));
      await page.goto(`${server.url}${c.id}.html`);
      await page.evaluate(async () => { await document.fonts.ready; await Promise.all(Array.from(document.images).map((i) => i.decode())); });
      fs.writeFileSync(path.join(SLAB_DIR, `${c.id}.png`), await page.screenshot({ type: 'png' }));
      if (c === cards[0]) fs.writeFileSync(SLAB_PREVIEW, await page.screenshot({ type: 'jpeg', quality: 84 }));
    }
    log(`slabs: ${cards.length} written to cards/out/slab (preview: docs/media/cards/slab-preview.jpg)`);
  } finally {
    await browser.close();
    server.close();
  }
}
