/**
 * Front and back templates as HTML. Pure string building: no fonts or art are read here, so the
 * layout can be tested without a browser. All sizes are print pixels at 600 dpi (see geometry.ts);
 * the page is rendered at 1 CSS px = 1 print px.
 *
 * The outer frame band is always one flat colour, the same width on every side, so centering can
 * be measured exactly. All decoration lives inside it.
 */
import { ART, BLEED, BORDER, FULL_H, FULL_W, TRIM_H, TRIM_W } from './geometry';
import { HORIZON, bracketsSvg, chamfer, gemSvg, grainSvg, hashSeed, mixHex, motifSvg, mulberry, particlesSvg, riftEmblemSvg, sparklesSvg } from './decor';
import type { Palette } from './palette';
import type { CardDef, CardRarity, CardType } from './schema';

/** Frame, gem and glow per rarity (blueprint 3.2), inside the game palette. */
export const RARITY: Record<CardRarity, { label: string; frame: string; glow: string; gem: string; treatment: string; sparkles: number }> = {
  common: { label: 'COMMON', frame: '#7d8794', glow: '#aab3c0', gem: '#cfd6df', treatment: 'Matte, clean', sparkles: 0 },
  uncommon: { label: 'UNCOMMON', frame: '#12b5a0', glow: '#19e3c9', gem: '#7ff5e4', treatment: 'Fine line pattern in the frame', sparkles: 3 },
  rare: { label: 'RARE', frame: '#38c9e0', glow: '#6ff7ff', gem: '#c8fdff', treatment: 'Glow edge', sparkles: 6 },
  epic: { label: 'EPIC', frame: '#8e63e6', glow: '#b18cff', gem: '#e0d0ff', treatment: 'Layered glow and light flare', sparkles: 10 },
  legendary: { label: 'LEGENDARY', frame: '#e8a317', glow: '#ffc24d', gem: '#fff0b8', treatment: 'Radiant frame and ground light', sparkles: 16 },
};

export const TYPE_LABEL: Record<CardType, string> = {
  hero: 'HERO', ally: 'ALLY', enemy: 'ENEMY', weapon: 'WEAPON', vehicle: 'VEHICLE', region: 'REGION', moment: 'MOMENT', relic: 'RELIC',
};

export const SET_MARK = 'YAWA ZONE';
/** Families the layout uses. Must each have a row in docs/CARDS_RIGHTS.md (CS-R6). */
export const FONT_FAMILIES = ['Orbitron', 'Rajdhani'] as const;

export const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const pad3 = (n: number): string => String(n).padStart(3, '0');
export const numberMark = (c: Pick<CardDef, 'number' | 'setSize'>): string => `${SET_MARK} · ${pad3(c.number)}/${pad3(c.setSize)}`;

export interface LayoutContext {
  /** `@font-face` CSS with the fonts embedded as data URLs. */
  fontCss: string;
  /** Path or URL of the transparent subject PNG (relative to the HTML file). */
  artSrc: string;
  palette: Palette;
  /** The card's rim colour (`#rrggbb`), used for the aura behind the subject. */
  rim: string;
  /** Seed for scatter (particles, silhouettes); the card id hash. */
  seed: number;
}

const BASE_CSS = `
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${FULL_W}px;height:${FULL_H}px;background:#000;overflow:hidden}
.card{position:relative;width:${FULL_W}px;height:${FULL_H}px;overflow:hidden;font-family:'Rajdhani',sans-serif;color:#e9eef5}
.trim{position:absolute;left:${BLEED}px;top:${BLEED}px;width:${TRIM_W}px;height:${TRIM_H}px}
.abs{position:absolute}
.nowrap{white-space:nowrap}
`;

const ptsOf = (w: number, h: number, c: number): string => `${c},0 ${w - c},0 ${w},${c} ${w},${h - c} ${w - c},${h} ${c},${h} 0,${h - c} 0,${c}`;

/** A chamfered plate: a 3 px border colour behind a fill, both clipped to the same cut corners. */
function plate(x: number, y: number, w: number, h: number, c: number, border: string, fill: string, extra = ''): string {
  return `<div class="abs" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;clip-path:${chamfer(w, h, c)};background:${border}${extra}">` +
    `<div class="abs" style="left:3px;top:3px;width:${w - 6}px;height:${h - 6}px;clip-path:${chamfer(w - 6, h - 6, Math.max(c - 3, 1))};background:${fill}"></div></div>`;
}

function frameLayers(frame: string): string {
  // the outer frame band is flat colour, full bleed, so border widths can be measured exactly
  return `<div class="abs" style="left:-${BLEED}px;top:-${BLEED}px;width:${FULL_W}px;height:${FULL_H}px;background:${frame}"></div>`;
}

function innerPanel(glow: string, frame: string, rarity: CardRarity): string {
  const x = BORDER, y = BORDER, w = TRIM_W - BORDER * 2, h = TRIM_H - BORDER * 2;
  const strip = rarity === 'uncommon'
    ? `repeating-linear-gradient(90deg, ${glow}66 0 2px, transparent 2px 9px)`
    : rarity === 'legendary'
      ? `repeating-linear-gradient(45deg, ${glow}55 0 2px, transparent 2px 12px)`
      : rarity === 'epic'
        ? `linear-gradient(135deg, ${glow}44, transparent 40%, ${glow}33 70%, transparent)`
        : rarity === 'rare'
          ? `linear-gradient(90deg, ${glow}33, transparent 30%, transparent 70%, ${glow}33)`
          : 'none';
  const strips = strip === 'none' ? '' : ([[x, y, w, 36], [x, y + h - 36, w, 36], [x, y + 36, 36, h - 72], [x + w - 36, y + 36, 36, h - 72]] as const)
    .map(([sx, sy, sw, sh]) => `<div class="abs" style="left:${sx}px;top:${sy}px;width:${sw}px;height:${sh}px;background:${strip}"></div>`).join('');
  const ix = x + 14, iy = y + 14, iw = w - 28, ih = h - 28;
  const tick = (cx: number, cy: number, dx: number, dy: number): string => `<polygon points="${cx},${cy} ${cx + dx * 34},${cy} ${cx},${cy + dy * 34}" fill="${glow}"/>`;
  return `<div class="abs" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;background:radial-gradient(ellipse 90% 60% at 50% 18%, #18203a 0%, #0a0d15 62%, #06080d 100%);border-radius:6px"></div>${strips}
  <div class="abs" style="left:${ix}px;top:${iy}px;width:${iw}px;height:${ih}px;border:2px solid ${glow}66;border-radius:4px"></div>
  <div class="abs" style="left:${ix + 8}px;top:${iy + 8}px;width:${iw - 16}px;height:${ih - 16}px;border:1px solid ${mixHex(frame, '#000000', 0.4)}88;border-radius:2px"></div>
  <svg class="abs" style="left:0;top:0" width="${TRIM_W}" height="${TRIM_H}">${tick(ix, iy, 1, 1)}${tick(ix + iw, iy, -1, 1)}${tick(ix, iy + ih, 1, -1)}${tick(ix + iw, iy + ih, -1, -1)}</svg>`;
}

function backdrop(p: Palette, glow: string, rim: string, rarity: CardRarity, seed: number): string {
  const sunX = 28 + (seed % 46);
  const sky = `linear-gradient(180deg, ${p.zenith} 0%, ${mixHex(p.zenith, p.horizon, 0.45)} 30%, ${p.horizon} ${(HORIZON / ART.h) * 100}%, ${p.fog} ${(HORIZON / ART.h) * 100 + 2}%, ${p.ground} 100%)`;
  const sun = `radial-gradient(ellipse 40% 26% at ${sunX}% ${(HORIZON / ART.h) * 100 - 3}%, ${p.sun}f2 0%, ${p.sun}66 34%, transparent 70%)`;
  const aura = `radial-gradient(ellipse 52% 40% at 50% 56%, ${rim}70 0%, ${rim}22 45%, transparent 72%)`;
  const ground = rarity === 'legendary' ? `radial-gradient(ellipse 62% 16% at 50% 90%, ${glow}aa, transparent 72%)` : '';
  return [ground, aura, sun, sky].filter(Boolean).join(',');
}

function rarityOverlay(glow: string, rarity: CardRarity): string {
  switch (rarity) {
    case 'rare': return `inset 0 0 70px 6px ${glow}77`;
    case 'epic': return `inset 0 0 90px 10px ${glow}77, inset 0 0 28px 2px ${glow}99`;
    case 'legendary': return `inset 0 0 110px 14px ${glow}77, inset 0 0 30px 3px ${glow}cc`;
    default: return `inset 0 0 60px 0 #00000055`;
  }
}

function artWindow(c: CardDef, ctx: LayoutContext): string {
  const r = RARITY[c.rarity];
  const { w, h } = { w: ART.w, h: ART.h };
  const cut = 34;
  const colours = [ctx.palette.sun, '#ffffff', ctx.rim, r.glow];
  const sunX = 28 + (ctx.seed % 46);
  const shafts = `repeating-conic-gradient(from 195deg at ${sunX}% ${(HORIZON / h) * 100 - 3}%, ${ctx.palette.sun}30 0deg 3deg, transparent 3deg 11deg)`;
  const flare = c.rarity === 'epic' || c.rarity === 'legendary'
    ? `<div class="abs" style="inset:0;mix-blend-mode:screen;background:radial-gradient(circle at ${sunX}% 22%, ${r.glow}${c.rarity === 'legendary' ? 'dd' : '99'} 0, ${r.glow}33 9%, transparent 22%),linear-gradient(115deg, transparent 40%, ${r.glow}26 48%, transparent 56%)"></div>` : '';
  return `<div class="abs" style="left:${ART.x}px;top:${ART.y}px;width:${w}px;height:${h}px;clip-path:${chamfer(w, h, cut)};overflow:hidden;background:${backdrop(ctx.palette, r.glow, ctx.rim, c.rarity, ctx.seed)}">
    <div class="abs" style="inset:0;background:${shafts};filter:blur(7px);opacity:.8"></div>
    ${motifSvg(ctx.palette.region, ctx.palette, ctx.seed)}
    ${particlesSvg(ctx.seed, colours)}
    <div class="abs" style="inset:0;background:radial-gradient(ellipse 34% 6% at 50% 84%, ${ctx.rim}88, transparent 72%);mix-blend-mode:screen"></div>
    <img data-art-bloom src="${esc(ctx.artSrc)}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 56%;filter:blur(36px) brightness(1.6) saturate(1.5);mix-blend-mode:screen;opacity:.55">
    <img data-art src="${esc(ctx.artSrc)}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 56%">
    <div class="abs" style="inset:0;background:linear-gradient(180deg, transparent 72%, ${ctx.palette.ground}99 100%)"></div>
    ${sparklesSvg(ctx.seed, r.glow, r.sparkles)}
    ${flare}
    ${grainSvg(w, h, ctx.seed)}
    <div class="abs" style="inset:0;background:radial-gradient(ellipse 75% 70% at 50% 50%, transparent 55%, #000000aa 100%);box-shadow:${rarityOverlay(r.glow, c.rarity)}"></div>
  </div>
  <div class="abs" style="left:${ART.x}px;top:${ART.y}px;width:${w}px;height:${h}px;filter:drop-shadow(0 0 20px ${r.glow}aa);pointer-events:none">
    <svg class="abs" style="left:0;top:0" width="${w}" height="${h}"><polygon points="${ptsOf(w, h, cut)}" fill="none" stroke="${r.glow}" stroke-width="7"/><polygon points="${ptsOf(w - 24, h - 24, cut - 8).split(' ').map((pt) => pt.split(",").map((v) => Number(v) + 12).join(',')).join(' ')}" fill="none" stroke="${r.glow}" stroke-width="2" opacity=".55"/></svg>
    ${bracketsSvg(w, h, r.gem, 26, 84)}
  </div>`;
}

function statStrip(c: CardDef, glow: string, gem: string): string {
  if (!c.stats.length) return '';
  const y = 1712, h = 112, x = 100, w = 1300;
  const cell = w / c.stats.length;
  const dividers = c.stats.slice(1).map((_, i) => `<div class="abs" style="left:${x + (i + 1) * cell - 7}px;top:${y + h / 2 - 7}px;width:14px;height:14px;background:${glow};transform:rotate(45deg)"></div><div class="abs" style="left:${x + (i + 1) * cell - 1}px;top:${y + 14}px;width:2px;height:${h - 28}px;background:linear-gradient(180deg,transparent,${glow}55,transparent)"></div>`).join('');
  return plate(x, y, w, h, 20, `${glow}aa`, 'linear-gradient(180deg,#161d30,#0c101b)') + dividers +
    c.stats.map((s, i) => `<div class="abs" style="left:${x + i * cell}px;top:${y}px;width:${cell}px;height:${h}px;text-align:center">
      <div data-text="stat-label" class="abs nowrap" style="left:0;right:0;top:9px;font:600 34px/36px 'Rajdhani';letter-spacing:3px;color:#9fb0c6;text-transform:uppercase">${esc(s.label)}</div>
      <div data-text="stat-value" class="abs nowrap" style="left:0;right:0;top:48px;font:700 50px/54px 'Orbitron';color:${gem};text-shadow:0 0 18px ${glow}88">${esc(s.value)}</div></div>`).join('');
}

const FIT_SCRIPT = `<script>
for (const el of document.querySelectorAll('[data-fit]')) { let s = parseFloat(getComputedStyle(el).fontSize); while (el.scrollWidth > el.clientWidth && s > 28) { s -= 2; el.style.fontSize = s + 'px'; } }
</script>`;

export function frontHtml(c: CardDef, ctx: LayoutContext): string {
  const r = RARITY[c.rarity];
  const subtitle = c.subtitle ? ` · ${c.subtitle.replace(/^the /i, 'THE ').toUpperCase()}` : '';
  const typeLine = `${TYPE_LABEL[c.type]}${subtitle}`;
  const flavour = c.flavour ? `“${c.flavour.text}”` : '';
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(c.id)} front</title><style>${ctx.fontCss}${BASE_CSS}</style></head><body>
<div class="card" data-face="front" data-card="${esc(c.id)}" data-rarity="${c.rarity}"><div class="trim">
  ${frameLayers(r.frame)}
  ${innerPanel(r.glow, r.frame, c.rarity)}
  <!-- name plate -->
  ${plate(100, 94, 1300, 164, 24, `${r.glow}cc`, 'linear-gradient(180deg,#1d2640,#0e1322)')}
  <div class="abs" style="left:112px;top:106px;width:6px;height:140px;background:linear-gradient(180deg,${r.glow},${r.frame});clip-path:polygon(0 0,100% 12%,100% 88%,0 100%)"></div>
  <div data-text="name" data-fit class="abs nowrap" style="left:140px;top:104px;width:1050px;height:84px;font:700 76px/84px 'Orbitron';color:#fff;overflow:hidden;text-shadow:0 0 22px ${r.glow}55">${esc(c.name)}</div>
  <div data-text="type" class="abs nowrap" style="left:140px;top:190px;width:1050px;height:46px;font:600 40px/46px 'Rajdhani';letter-spacing:4px;color:${r.glow}">${esc(typeLine)} · ${r.label}</div>
  <div class="abs" style="left:1236px;top:116px;width:120px;height:120px;filter:drop-shadow(0 0 18px ${r.glow})">${gemSvg(r)}</div>
  ${artWindow(c, ctx)}
  ${statStrip(c, r.glow, r.gem)}
  <!-- flavour -->
  ${flavour ? `<div aria-hidden="true" class="abs" style="left:112px;top:1830px;width:80px;height:100px;font:900 150px/150px 'Orbitron';color:${r.glow};opacity:.28">“</div>
  <div data-text="flavour" class="abs" style="left:160px;top:1838px;width:1180px;height:128px;display:flex;align-items:center;justify-content:center;text-align:center;font:500 italic 46px/54px 'Rajdhani';color:#dde5f0">${esc(flavour)}</div>` : ''}
  <!-- set mark and number -->
  ${plate(430, 1980, 640, 46, 14, `${r.glow}99`, '#0b0f1a')}
  <div data-text="number" class="abs nowrap" style="left:430px;top:1984px;width:640px;height:38px;text-align:center;font:700 32px/38px 'Orbitron';letter-spacing:5px;color:${r.glow}">${esc(numberMark(c))}</div>
</div></div>
${FIT_SCRIPT}
</body></html>`;
}

/** One shared back for every card: symmetric, so centering is measurable and consistent. */
export function backHtml(deck: { series: string; title: string }, ctx: Pick<LayoutContext, 'fontCss'>): string {
  const cx = TRIM_W / 2;
  const CY = 840;
  const E = 900;
  const r = mulberry(hashSeed('back'));
  const PW = TRIM_W - BORDER * 2, PH = TRIM_H - BORDER * 2;
  let stars = '';
  for (let i = 0; i < 170; i++) stars += `<circle cx="${(r() * PW).toFixed(1)}" cy="${(r() * PH).toFixed(1)}" r="${(0.8 + r() * 2.6).toFixed(1)}" fill="${i % 5 ? '#ffffff' : '#6ff7ff'}" opacity="${(0.2 + r() * 0.7).toFixed(2)}"/>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>back</title><style>${ctx.fontCss}${BASE_CSS}</style></head><body>
<div class="card" data-face="back"><div class="trim">
  <div class="abs" style="left:-${BLEED}px;top:-${BLEED}px;width:${FULL_W}px;height:${FULL_H}px;background:#2c3445"></div>
  <div class="abs" style="left:${BORDER}px;top:${BORDER}px;width:${PW}px;height:${PH}px;background:radial-gradient(ellipse 80% 55% at 50% ${((CY - BORDER) / PH) * 100}%, #14213a 0%, #090c16 60%, #05070c 100%);border-radius:6px;overflow:hidden">
    <svg class="abs" style="left:0;top:0" width="${PW}" height="${PH}">${stars}</svg>
    <div class="abs" style="inset:0;background:repeating-radial-gradient(circle at 50% ${CY - BORDER}px, #6ff7ff14 0 2px, transparent 2px 60px)"></div>
  </div>
  <div class="abs" style="left:${BORDER + 14}px;top:${BORDER + 14}px;width:${PW - 28}px;height:${PH - 28}px;border:2px solid #6ff7ff55;border-radius:4px"></div>
  <div class="abs" style="left:${BORDER + 22}px;top:${BORDER + 22}px;width:${PW - 44}px;height:${PH - 44}px;border:1px solid #b18cff55;border-radius:2px"></div>
  <div class="abs" style="left:${cx - E / 2}px;top:${CY - E / 2}px;width:${E}px;height:${E}px;filter:drop-shadow(0 0 26px #6ff7ff88)">${riftEmblemSvg(E, 7)}</div>
  <div class="abs" style="left:${cx - 360}px;top:${CY - 120}px;width:720px;height:240px;background:radial-gradient(ellipse at center, #05070cdd 0%, #05070c99 55%, transparent 80%)"></div>
  <div data-text="logo" class="abs nowrap" style="left:100px;top:${CY - 90}px;width:1300px;height:130px;text-align:center;font:900 124px/130px 'Orbitron';letter-spacing:10px;color:#fff;text-shadow:0 0 34px #6ff7ffcc, 0 0 8px #6ff7ff">YAWA ZONE</div>
  <div data-text="subtitle" class="abs nowrap" style="left:100px;top:${CY + 50}px;width:1300px;height:50px;text-align:center;font:600 40px/50px 'Rajdhani';letter-spacing:14px;color:#6ff7ff">CHRONICLES</div>
  <div data-text="set" class="abs nowrap" style="left:100px;top:1370px;width:1300px;height:44px;text-align:center;font:600 34px/44px 'Rajdhani';letter-spacing:6px;color:#b9c6d8">${esc(deck.series.replace(/^YAWA ZONE: Chronicles, /, '').toUpperCase())}</div>
  <div data-text="title" class="abs nowrap" style="left:100px;top:1424px;width:1300px;height:52px;text-align:center;font:700 40px/52px 'Orbitron';letter-spacing:4px;color:#fff;text-shadow:0 0 18px #b18cff99">${esc(deck.title.toUpperCase())}</div>
  <!-- reserved for the QR to the card's digital twin; empty until that page has a URL -->
  <div data-qr="pending" class="abs" style="left:${cx - 150}px;top:1530px;width:300px;height:300px;background:#ffffff08;border-radius:6px">${bracketsSvg(300, 300, '#6ff7ff', 8, 54)}</div>
  <div data-text="qr-caption" class="abs nowrap" style="left:100px;top:1850px;width:1300px;height:40px;text-align:center;font:600 30px/40px 'Rajdhani';letter-spacing:6px;color:#8fa0b8">DIGITAL TWIN</div>
</div></div>
${FIT_SCRIPT}
</body></html>`;
}
