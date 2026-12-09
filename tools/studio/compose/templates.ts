/**
 * HTML/CSS templates rendered to PNG by headless Chromium (no WebGL needed). Used for titles,
 * captions, lower-thirds, callouts, end cards, banners, cards, lockups and the logo usage sheet.
 * Brand tokens come from brand.json; fonts are embedded from the bundled @fontsource packages.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { chromium, type Browser } from 'playwright';
import type { Brand, StylePack, TimelineOverlay } from '../core/types.ts';

const require = createRequire(import.meta.url);

const FONT_FILES: Record<string, { pkg: string; weights: number[] }> = {
  Orbitron: { pkg: '@fontsource/orbitron', weights: [500, 700, 900] },
  Rajdhani: { pkg: '@fontsource/rajdhani', weights: [500, 700] },
  'Russo One': { pkg: '@fontsource/russo-one', weights: [400] },
  Audiowide: { pkg: '@fontsource/audiowide', weights: [400] },
};

let fontCss: string | null = null;
export function fontFaces(): string {
  if (fontCss) return fontCss;
  const parts: string[] = [];
  for (const [family, { pkg, weights }] of Object.entries(FONT_FILES)) {
    const dir = path.join(path.dirname(require.resolve(`${pkg}/package.json`)), 'files');
    const slug = pkg.split('/')[1];
    for (const w of weights) {
      const f = path.join(dir, `${slug}-latin-${w}-normal.woff2`);
      if (!fs.existsSync(f)) continue;
      parts.push(`@font-face{font-family:'${family}';font-weight:${w};font-style:normal;src:url(data:font/woff2;base64,${fs.readFileSync(f).toString('base64')}) format('woff2');}`);
    }
  }
  return (fontCss = parts.join('\n'));
}

export const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const dataUri = (file: string): string => {
  const ext = path.extname(file).slice(1).toLowerCase();
  const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'svg' ? 'image/svg+xml' : `image/${ext}`;
  return `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`;
};

let browser: Browser | null = null;
async function getBrowser(): Promise<Browser> {
  if (browser?.isConnected()) return browser;
  browser = await chromium.launch({ args: ['--no-sandbox'] });
  return browser;
}
export async function closeTemplates(): Promise<void> {
  await browser?.close().catch(() => undefined);
  browser = null;
}

/** Renders an HTML body to a PNG of exactly width x height. Transparent unless the page paints a background. */
export async function renderHtml(body: string, width: number, height: number, opts: { transparent?: boolean; css?: string } = {}): Promise<Buffer> {
  const b = await getBrowser();
  const page = await b.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  try {
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>${fontFaces()}
      *{box-sizing:border-box;margin:0;padding:0}
      html,body{width:${width}px;height:${height}px;overflow:hidden;background:${opts.transparent === false ? '#000' : 'transparent'}}
      ${opts.css ?? ''}</style></head><body>${body}</body></html>`;
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    return await page.screenshot({ type: 'png', omitBackground: opts.transparent !== false, clip: { x: 0, y: 0, width, height } });
  } finally {
    await page.close();
  }
}

/** Font size used for captions, as a fraction of the frame's short edge. */
export const CAPTION_SCALE = 0.052;
export const CAPTION_BOX = 'rgba(5,7,13,0.82)';
export const CAPTION_TEXT = '#ffffff';

export function captionHtml(text: string, w: number, h: number, brand: Brand, style: StylePack, safe: { bottom: number }): string {
  const short = Math.min(w, h);
  const size = Math.round(short * CAPTION_SCALE);
  const bold = style.text.captionStyle === 'bold';
  return `<div style="position:absolute;left:0;right:0;bottom:${Math.round(h * safe.bottom)}px;display:flex;justify-content:center;padding:0 ${Math.round(w * 0.07)}px">
    <div style="background:${CAPTION_BOX};color:${CAPTION_TEXT};font-family:'${brand.fonts.body}';font-weight:700;font-size:${size}px;line-height:1.18;
      padding:${Math.round(size * 0.28)}px ${Math.round(size * 0.55)}px;border-radius:${Math.round(size * 0.25)}px;text-align:center;
      ${bold ? `text-transform:uppercase;letter-spacing:0.02em;border-bottom:${Math.max(2, Math.round(size * 0.08))}px solid ${brand.colors.echo};` : ''}">${esc(text)}</div></div>`;
}

export function overlayHtml(o: TimelineOverlay, w: number, h: number, brand: Brand, style: StylePack, logoUri: string | null): string {
  const short = Math.min(w, h);
  const c = brand.colors;
  const display = brand.fonts.wordmark ?? brand.fonts.display;
  const glow = `0 0 ${Math.round(short * 0.02)}px ${c.echo}, 0 0 ${Math.round(short * 0.05)}px ${c.teal}`;
  switch (o.type) {
    case 'title':
      return `<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:0 8%">
        <div style="font-family:'${display}';font-weight:900;font-size:${Math.round(short * 0.11)}px;line-height:1;color:#fff;letter-spacing:0.04em;text-shadow:${glow};text-transform:uppercase">${esc(o.text)}</div>
        ${o.sub ? `<div style="margin-top:${Math.round(short * 0.025)}px;font-family:'${brand.fonts.body}';font-weight:700;font-size:${Math.round(short * 0.045)}px;color:${c.ink};text-shadow:0 2px 10px #000;letter-spacing:0.08em;text-transform:uppercase">${esc(o.sub)}</div>` : ''}</div>`;
    case 'callout':
      return `<div style="position:absolute;top:${Math.round(h * 0.16)}px;left:0;right:0;display:flex;justify-content:center">
        <div style="font-family:'${display}';font-weight:900;font-size:${Math.round(short * 0.085)}px;color:${c.amber};letter-spacing:0.06em;text-transform:uppercase;
        text-shadow:0 0 ${Math.round(short * 0.03)}px ${c.amber},0 4px 0 #000;transform:rotate(-3deg)">${esc(o.text)}</div></div>`;
    case 'lowerThird':
      return `<div style="position:absolute;left:${Math.round(w * 0.06)}px;bottom:${Math.round(h * (h > w ? 0.36 : 0.2))}px;border-left:${Math.round(short * 0.012)}px solid ${c.echo};
        background:linear-gradient(90deg,rgba(5,7,13,0.85),rgba(5,7,13,0));padding:${Math.round(short * 0.015)}px ${Math.round(short * 0.04)}px ${Math.round(short * 0.015)}px ${Math.round(short * 0.02)}px">
        <div style="font-family:'${display}';font-weight:700;font-size:${Math.round(short * 0.05)}px;color:#fff;letter-spacing:0.05em">${esc(o.text)}</div>
        ${o.sub ? `<div style="font-family:'${brand.fonts.body}';font-weight:700;font-size:${Math.round(short * 0.034)}px;color:${c.teal};letter-spacing:0.1em;text-transform:uppercase">${esc(o.sub)}</div>` : ''}</div>`;
    case 'endCard':
    case 'stinger':
      return `<div style="position:absolute;inset:0;background:radial-gradient(ellipse at 50% 42%, #0c1a22 0%, ${c.void} 70%);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${Math.round(short * 0.03)}px;text-align:center;padding:0 8%">
        ${logoUri ? `<img src="${logoUri}" style="max-width:${w > h ? 46 : 78}%;max-height:${w > h ? 52 : 38}%;object-fit:contain;filter:drop-shadow(0 0 ${Math.round(short * 0.03)}px ${c.echo}66)">` : `<div style="font-family:'${display}';font-weight:900;font-size:${Math.round(short * 0.1)}px;color:#fff;text-shadow:${glow}">${esc(brand.name.toUpperCase())}</div>`}
        <div style="font-family:'${display}';font-weight:700;font-size:${Math.round(short * 0.05)}px;color:${c.echo};letter-spacing:0.06em;text-transform:uppercase">${esc(o.text)}</div>
        ${o.sub ? `<div style="font-family:'${brand.fonts.body}';font-weight:700;font-size:${Math.round(short * 0.038)}px;color:${c.ink};letter-spacing:0.05em">${esc(o.sub)}</div>` : ''}</div>`;
    default:
      return '';
  }
}
