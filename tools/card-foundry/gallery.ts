/**
 * C6: digital assets and the Card Vault page. Reads the built faces (cards/out/png), writes
 * trimmed, rounded WebP cards at several sizes, the social image, the card-data JSON and the static
 * page into public/vault. Only small files ship: the 600 dpi faces stay in cards/out.
 */
import fs from 'node:fs';
import path from 'node:path';
import { BLEED, CORNER_R, TRIM_H, TRIM_W } from './geometry';
import { RARITY } from './layout';
import type { CardDeck } from './schema';
import { OUT, ROOT, launchBrowser, mkdirs, readFonts, serve } from './runtime';
import { GAME_SIZE, VAULT_CSS, VAULT_JS, VAULT_SIZES, gameDataTs, vaultData, vaultHtml } from './vault';

export const VAULT_DIR = path.join(ROOT, 'public', 'vault');
export const GAME_CARDS_DIR = path.join(ROOT, 'src', 'assets', 'cards');
export const GAME_DATA_FILE = path.join(ROOT, 'src', 'ui', 'economy', 'cardsData.ts');
/** The same weights the game itself loads (src/main.ts), self-hosted so the Vault matches the game's look with no external font request. */
export const VAULT_FONTS: readonly [pkg: string, file: string, out: string][] = [
  ['orbitron', 'orbitron-latin-700-normal.woff2', 'orbitron-700.woff2'],
  ['orbitron', 'orbitron-latin-900-normal.woff2', 'orbitron-900.woff2'],
  ['rajdhani', 'rajdhani-latin-500-normal.woff2', 'rajdhani-500.woff2'],
  ['rajdhani', 'rajdhani-latin-600-normal.woff2', 'rajdhani-600.woff2'],
];
/** The cards shown on the social image, in order. */
const FEATURED = ['hero-chagy', 'ally-prime', 'enemy-maru', 'ally-pako', 'weapon-horizon-rail'];

/** Runs in the page: crop the trim box, halve down to the target (no aliasing), round the corners, encode WebP. */
async function toWebp(a: { url: string; width: number; bleed: number; trimW: number; trimH: number; radius: number; quality: number }): Promise<string> {
  const img = new Image();
  img.src = a.url;
  await img.decode();
  const draw = (src: CanvasImageSource, sw: number, sh: number, dw: number, dh: number, sx = 0, sy = 0): HTMLCanvasElement => {
    const c = document.createElement('canvas');
    c.width = dw; c.height = dh;
    const g = c.getContext('2d')!;
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(src, sx, sy, sw, sh, 0, 0, dw, dh);
    return c;
  };
  let cur = draw(img, a.trimW, a.trimH, a.trimW, a.trimH, a.bleed, a.bleed);
  while (cur.width / 2 >= a.width) cur = draw(cur, cur.width, cur.height, Math.round(cur.width / 2), Math.round(cur.height / 2));
  const W = a.width, H = Math.round((a.width * a.trimH) / a.trimW);
  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const g = out.getContext('2d')!;
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.beginPath(); g.roundRect(0, 0, W, H, (a.radius * W) / a.trimW); g.clip();
  g.drawImage(cur, 0, 0, cur.width, cur.height, 0, 0, W, H);
  const blob: Blob = await new Promise((res, rej) => out.toBlob((b) => (b ? res(b) : rej(new Error('webp encode failed'))), 'image/webp', a.quality));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function socialHtml(deck: CardDeck, fontCss: string): string {
  const ids = FEATURED.filter((id) => deck.cards.some((c) => c.id === id));
  const n = ids.length;
  const cards = ids.map((id, i) => {
    const t = n > 1 ? i / (n - 1) : 0.5;
    const rot = (t - 0.5) * 24, x = 705 + t * 330, y = 96 + Math.abs(t - 0.5) * 56;
    const glow = RARITY[deck.cards.find((c) => c.id === id)!.rarity].glow;
    return `<img src="cards/${id}-800.webp" style="position:absolute;left:${x - 135}px;top:${y}px;width:270px;height:378px;transform:rotate(${rot.toFixed(1)}deg);filter:drop-shadow(0 18px 24px #000c) drop-shadow(0 0 22px ${glow}88);z-index:${i === Math.floor(n / 2) ? 9 : i}">`;
  }).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><style>${fontCss}
*{margin:0;padding:0;box-sizing:border-box}html,body{width:1200px;height:630px;overflow:hidden}
body{position:relative;background:radial-gradient(ellipse 70% 90% at 75% 50%,#1b3a5e 0%,#0a1220 55%,#05070d 100%);font-family:'Rajdhani',sans-serif;color:#d8f6f2}
.k{position:absolute;left:64px;top:92px;font:600 26px/1 'Rajdhani';letter-spacing:.34em;color:#19e3c9}
h1{position:absolute;left:64px;top:134px;font:900 84px/1.04 'Orbitron';letter-spacing:.04em;color:#fff;text-shadow:0 0 34px #6ff7ffaa}
h1 em{font-style:normal;color:#6ff7ff}
.s{position:absolute;left:64px;top:372px;width:420px;font:600 30px/1.25 'Rajdhani';letter-spacing:.08em;color:#b9c6d8}
.c{position:absolute;left:64px;top:500px;font:700 24px/1 'Orbitron';color:#ffb347;letter-spacing:.06em}
</style></head><body><div class="k">YAWA ZONE · CHRONICLES</div><h1>CARD<br><em>VAULT</em></h1>
<div class="s">${deck.series.replace(/^YAWA ZONE: Chronicles, /, '').toUpperCase()}: ${deck.title.toUpperCase()}</div><div class="c">${deck.cards.length} OF ${deck.setSize} CARDS</div>${cards}</body></html>`;
}

export async function buildGallery(deck: CardDeck, log: (s: string) => void): Promise<void> {
  const data = vaultData(deck);
  const stage = path.join(OUT, 'vault');
  mkdirs(path.join(stage, 'cards'), path.join(OUT, 'game-cards'));
  const server = await serve(OUT);
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
    await page.goto(`${server.url}html/back.html`); // any page on the origin
    const faces = [...deck.cards.map((c) => ({ key: c.id, src: `png/${c.id}-front.png` })), { key: 'back', src: 'png/back.png' }];
    for (const f of faces) {
      if (!fs.existsSync(path.join(OUT, f.src))) throw new Error(`${f.src} is missing; run cards:build first`);
      for (const width of VAULT_SIZES) {
        const b64 = await page.evaluate(toWebp, { url: `${server.url}${f.src}`, width, bleed: BLEED, trimW: TRIM_W, trimH: TRIM_H, radius: CORNER_R, quality: 0.84 });
        fs.writeFileSync(path.join(stage, 'cards', `${f.key}-${width}.webp`), Buffer.from(b64, 'base64'));
      }
      const g64 = await page.evaluate(toWebp, { url: `${server.url}${f.src}`, width: GAME_SIZE, bleed: BLEED, trimW: TRIM_W, trimH: TRIM_H, radius: CORNER_R, quality: 0.8 });
      fs.writeFileSync(path.join(OUT, 'game-cards', `${f.key}.webp`), Buffer.from(g64, 'base64'));
      log(`webp ${f.key}`);
    }
    fs.writeFileSync(path.join(stage, 'social.html'), socialHtml(deck, readFonts()));
    await page.goto(`${server.url}vault/social.html`);
    await page.evaluate(async () => { await document.fonts.ready; await Promise.all(Array.from(document.images).map((i) => i.decode())); });
    fs.writeFileSync(path.join(stage, 'og.jpg'), await page.screenshot({ type: 'jpeg', quality: 88 }));
    fs.rmSync(path.join(stage, 'social.html'));
  } finally {
    await browser.close();
    server.close();
  }
  fs.writeFileSync(path.join(stage, 'cards.json'), JSON.stringify(data, null, 1) + '\n');
  fs.writeFileSync(path.join(stage, 'vault.css'), VAULT_CSS.trimStart());
  fs.writeFileSync(path.join(stage, 'vault.js'), VAULT_JS.trimStart());
  fs.writeFileSync(path.join(stage, 'index.html'), vaultHtml(data));
  mkdirs(path.join(stage, 'fonts'));
  for (const [pkg, file, out] of VAULT_FONTS) fs.copyFileSync(path.join(ROOT, 'node_modules', '@fontsource', pkg, 'files', file), path.join(stage, 'fonts', out));
  fs.rmSync(VAULT_DIR, { recursive: true, force: true });
  fs.cpSync(stage, VAULT_DIR, { recursive: true });
  // the game's own copy: one size, every build
  fs.rmSync(GAME_CARDS_DIR, { recursive: true, force: true });
  fs.cpSync(path.join(OUT, 'game-cards'), GAME_CARDS_DIR, { recursive: true });
  fs.writeFileSync(GAME_DATA_FILE, gameDataTs(data));
  const bytes = fs.readdirSync(path.join(VAULT_DIR, 'cards')).reduce((n, f) => n + fs.statSync(path.join(VAULT_DIR, 'cards', f)).size, 0);
  log(`vault: public/vault (${data.cards.length} cards, ${(bytes / 1048576).toFixed(1)} MB of WebP)`);
}
