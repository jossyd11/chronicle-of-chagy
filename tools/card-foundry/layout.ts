/**
 * Front and back templates as HTML. Pure string building: no fonts or art are read here, so the
 * layout can be tested without a browser. All sizes are print pixels at 600 dpi (see geometry.ts);
 * the page is rendered at 1 CSS px = 1 print px, and scaled by 0.16 for PDF.
 */
import { ART, BLEED, BORDER, FULL_H, FULL_W, TRIM_H, TRIM_W } from './geometry';
import type { Palette } from './palette';
import type { CardDef, CardRarity, CardType } from './schema';

/** Frame, gem and glow per rarity (blueprint 3.2), inside the game palette. */
export const RARITY: Record<CardRarity, { label: string; frame: string; glow: string; gem: string; treatment: string }> = {
  common: { label: 'COMMON', frame: '#7d8794', glow: '#aab3c0', gem: '#cfd6df', treatment: 'Matte, clean' },
  uncommon: { label: 'UNCOMMON', frame: '#12b5a0', glow: '#19e3c9', gem: '#7ff5e4', treatment: 'Fine line pattern in the frame' },
  rare: { label: 'RARE', frame: '#38c9e0', glow: '#6ff7ff', gem: '#c8fdff', treatment: 'Glow edge' },
  epic: { label: 'EPIC', frame: '#8e63e6', glow: '#b18cff', gem: '#e0d0ff', treatment: 'Layered glow and light flare' },
  legendary: { label: 'LEGENDARY', frame: '#e8a317', glow: '#ffc24d', gem: '#fff0b8', treatment: 'Radiant frame and ground light' },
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
}

const BASE_CSS = `
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${FULL_W}px;height:${FULL_H}px;background:#000;overflow:hidden}
.card{position:relative;width:${FULL_W}px;height:${FULL_H}px;overflow:hidden;font-family:'Rajdhani',sans-serif;color:#e9eef5}
.trim{position:absolute;left:${BLEED}px;top:${BLEED}px;width:${TRIM_W}px;height:${TRIM_H}px}
.abs{position:absolute}
.nowrap{white-space:nowrap}
`;

function frameLayers(frame: string): string {
  // the outer frame band is flat colour, full bleed, so border widths can be measured exactly
  return `<div class="abs" style="left:-${BLEED}px;top:-${BLEED}px;width:${FULL_W}px;height:${FULL_H}px;background:${frame}"></div>`;
}

function innerPanel(glow: string, rarity: CardRarity): string {
  const x = BORDER, y = BORDER, w = TRIM_W - BORDER * 2, h = TRIM_H - BORDER * 2;
  // the 36 px strip between the frame band and the content carries the rarity pattern
  const strip = rarity === 'uncommon'
    ? `repeating-linear-gradient(90deg, ${glow}55 0 2px, transparent 2px 9px)`
    : rarity === 'legendary'
      ? `repeating-conic-gradient(from 0deg at 50% 50%, ${glow}66 0deg 2deg, transparent 2deg 9deg)`
    : rarity === 'epic'
      ? `linear-gradient(135deg, ${glow}33, transparent 40%, ${glow}22 70%, transparent)`
      : 'none';
  const strips = strip === 'none' ? '' : ([[x, y, w, 36], [x, y + h - 36, w, 36], [x, y + 36, 36, h - 72], [x + w - 36, y + 36, 36, h - 72]] as const)
    .map(([sx, sy, sw, sh]) => `<div class="abs" style="left:${sx}px;top:${sy}px;width:${sw}px;height:${sh}px;background:${strip}"></div>`).join('');
  return `<div class="abs" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;background:#0a0d15;border-radius:6px"></div>${strips}`;
}

function backdrop(p: Palette, glow: string, rarity: CardRarity): string {
  const horizon = 58;
  const sky = `linear-gradient(180deg, ${p.zenith} 0%, ${p.horizon} ${horizon}%, ${p.fog} ${horizon + 2}%, ${p.ground} 100%)`;
  const sun = `radial-gradient(ellipse 42% 30% at 72% ${horizon - 4}%, ${p.sun}ee 0%, ${p.sun}55 38%, transparent 72%)`;
  const shafts = `repeating-conic-gradient(from 200deg at 72% ${horizon - 4}%, ${p.sun}22 0deg 4deg, transparent 4deg 13deg)`;
  const haze = `linear-gradient(180deg, transparent ${horizon - 8}%, ${p.fog}88 ${horizon}%, transparent ${horizon + 14}%)`;
  const groundLight = rarity === 'legendary' ? `radial-gradient(ellipse 60% 18% at 50% 88%, ${glow}99, transparent 70%)` : '';
  return [groundLight, haze, shafts, sun, sky].filter(Boolean).join(',');
}

function rarityOverlay(glow: string, rarity: CardRarity): string {
  switch (rarity) {
    case 'rare':
      return `box-shadow:inset 0 0 70px 6px ${glow}88, 0 0 26px 2px ${glow}66`;
    case 'epic':
      return `box-shadow:inset 0 0 90px 10px ${glow}77, inset 0 0 28px 2px ${glow}aa, 0 0 40px 4px ${glow}55`;
    case 'legendary':
      return `box-shadow:inset 0 0 110px 14px ${glow}77, inset 0 0 30px 3px ${glow}cc, 0 0 54px 8px ${glow}66`;
    case 'uncommon':
      return `box-shadow:inset 0 0 0 3px ${glow}88`;
    default:
      return 'box-shadow:inset 0 0 0 3px #aab3c066';
  }
}

function flare(glow: string, rarity: CardRarity): string {
  if (rarity !== 'epic' && rarity !== 'legendary') return '';
  const a = rarity === 'legendary' ? 'cc' : '88';
  return `<div class="abs" style="left:${ART.x}px;top:${ART.y}px;width:${ART.w}px;height:${ART.h}px;border-radius:10px;overflow:hidden;pointer-events:none;mix-blend-mode:screen;background:radial-gradient(circle at 78% 18%, ${glow}${a} 0, ${glow}33 9%, transparent 22%),linear-gradient(115deg, transparent 40%, ${glow}22 48%, transparent 56%)"></div>`;
}

function statStrip(c: CardDef): string {
  if (!c.stats.length) return '';
  const y = 1712, h = 108, x = 100, w = 1300;
  const cell = w / c.stats.length;
  return `<div class="abs" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;background:#121826;border:2px solid #ffffff22;border-radius:8px"></div>` +
    c.stats.map((s, i) => `<div class="abs" style="left:${x + i * cell}px;top:${y}px;width:${cell}px;height:${h}px;text-align:center;border-left:${i ? '2px solid #ffffff18' : '0'}">
      <div data-text="stat-label" class="abs nowrap" style="left:0;right:0;top:8px;font:600 34px/36px 'Rajdhani';letter-spacing:3px;color:#9fb0c6;text-transform:uppercase">${esc(s.label)}</div>
      <div data-text="stat-value" class="abs nowrap" style="left:0;right:0;top:46px;font:700 50px/54px 'Orbitron';color:#f4f7fb">${esc(s.value)}</div></div>`).join('');
}

export function frontHtml(c: CardDef, ctx: LayoutContext): string {
  const r = RARITY[c.rarity];
  const subtitle = c.subtitle ? ` · ${c.subtitle.replace(/^the /i, 'THE ').toUpperCase()}` : '';
  const typeLine = `${TYPE_LABEL[c.type]}${subtitle}`;
  const flavour = c.flavour ? `“${c.flavour.text}”` : '';
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(c.id)} front</title><style>${ctx.fontCss}${BASE_CSS}</style></head><body>
<div class="card" data-face="front" data-card="${esc(c.id)}" data-rarity="${c.rarity}"><div class="trim">
  ${frameLayers(r.frame)}
  ${innerPanel(r.glow, c.rarity)}
  <!-- name plate -->
  <div class="abs" style="left:100px;top:94px;width:1300px;height:164px;background:linear-gradient(180deg,#1a2133,#0f1420);border:2px solid ${r.glow}66;border-radius:10px"></div>
  <div data-text="name" data-fit class="abs nowrap" style="left:130px;top:104px;width:1060px;height:84px;font:700 76px/84px 'Orbitron';color:#fff;overflow:hidden">${esc(c.name)}</div>
  <div data-text="type" class="abs nowrap" style="left:130px;top:190px;width:1060px;height:46px;font:600 40px/46px 'Rajdhani';letter-spacing:4px;color:${r.glow}">${esc(typeLine)} · ${r.label}</div>
  <!-- rarity gem -->
  <div class="abs" style="left:1236px;top:116px;width:120px;height:120px;filter:drop-shadow(0 0 16px ${r.glow})"><div class="abs" style="inset:0;background:radial-gradient(circle at 35% 30%, #fff, ${r.gem} 25%, ${r.glow} 60%, ${r.frame});clip-path:polygon(50% 0,100% 50%,50% 100%,0 50%)"></div></div>
  <!-- art window -->
  <div class="abs" style="left:${ART.x}px;top:${ART.y}px;width:${ART.w}px;height:${ART.h}px;border-radius:10px;overflow:hidden;background:${backdrop(ctx.palette, r.glow, c.rarity)}">
    <img data-art src="${esc(ctx.artSrc)}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 56%">
  </div>
  <div class="abs" style="left:${ART.x}px;top:${ART.y}px;width:${ART.w}px;height:${ART.h}px;border-radius:10px;pointer-events:none;${rarityOverlay(r.glow, c.rarity)}"></div>
  ${flare(r.glow, c.rarity)}
  ${statStrip(c)}
  <!-- flavour -->
  ${flavour ? `<div data-text="flavour" class="abs" style="left:130px;top:1838px;width:1240px;height:132px;display:flex;align-items:center;justify-content:center;text-align:center;font:500 italic 46px/54px 'Rajdhani';color:#d8e0ec">${esc(flavour)}</div>` : ''}
  <!-- set mark and number -->
  <div data-text="number" class="abs nowrap" style="left:100px;top:1982px;width:1300px;height:38px;text-align:center;font:700 32px/38px 'Orbitron';letter-spacing:5px;color:${r.glow}">${esc(numberMark(c))}</div>
</div></div>
<script>
for (const el of document.querySelectorAll('[data-fit]')) { let s = parseFloat(getComputedStyle(el).fontSize); while (el.scrollWidth > el.clientWidth && s > 28) { s -= 2; el.style.fontSize = s + 'px'; } }
</script>
</body></html>`;
}

/** One shared back for every card: symmetric, so centering is measurable and consistent. */
export function backHtml(deck: { series: string; title: string }, ctx: Pick<LayoutContext, 'fontCss'>): string {
  const cx = TRIM_W / 2;
  const CY = 840;
  const rings = `repeating-radial-gradient(circle at 50% ${CY - BORDER}px, #6ff7ff22 0 3px, transparent 3px 54px)`;
  const rift = `conic-gradient(from 0deg at 50% ${CY - BORDER}px, transparent 0deg 80deg, #b18cff22 80deg 100deg, transparent 100deg 260deg, #b18cff22 260deg 280deg, transparent 280deg 360deg)`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>back</title><style>${ctx.fontCss}${BASE_CSS}</style></head><body>
<div class="card" data-face="back"><div class="trim">
  <div class="abs" style="left:-${BLEED}px;top:-${BLEED}px;width:${FULL_W}px;height:${FULL_H}px;background:#2c3445"></div>
  <div class="abs" style="left:${BORDER}px;top:${BORDER}px;width:${TRIM_W - BORDER * 2}px;height:${TRIM_H - BORDER * 2}px;background:#080b12;border-radius:6px;overflow:hidden">
    <div class="abs" style="inset:0;background:${rings}"></div>
    <div class="abs" style="inset:0;background:${rift}"></div>
    <div class="abs" style="inset:0;background:radial-gradient(circle at 50% ${CY - BORDER}px, #6ff7ff44 0, transparent 38%)"></div>
  </div>
  <div class="abs" style="left:${cx - 330}px;top:${CY - 330}px;width:660px;height:660px;border:6px solid #6ff7ff88;border-radius:50%"></div>
  <div class="abs" style="left:${cx - 270}px;top:${CY - 270}px;width:540px;height:540px;border:3px solid #b18cffaa;border-radius:50%"></div>
  <div data-text="logo" class="abs nowrap" style="left:100px;top:${CY - 90}px;width:1300px;height:130px;text-align:center;font:900 124px/130px 'Orbitron';letter-spacing:10px;color:#fff;text-shadow:0 0 30px #6ff7ffaa">YAWA ZONE</div>
  <div data-text="subtitle" class="abs nowrap" style="left:100px;top:${CY + 50}px;width:1300px;height:50px;text-align:center;font:600 40px/50px 'Rajdhani';letter-spacing:14px;color:#6ff7ff">CHRONICLES</div>
  <div data-text="set" class="abs nowrap" style="left:100px;top:1330px;width:1300px;height:44px;text-align:center;font:600 34px/44px 'Rajdhani';letter-spacing:6px;color:#b9c6d8">${esc(deck.series.replace(/^YAWA ZONE: Chronicles, /, '').toUpperCase())}</div>
  <div data-text="title" class="abs nowrap" style="left:100px;top:1384px;width:1300px;height:52px;text-align:center;font:700 40px/52px 'Orbitron';letter-spacing:4px;color:#fff">${esc(deck.title.toUpperCase())}</div>
  <!-- reserved for the QR to the card's digital twin; empty until that page has a URL -->
  <div data-qr="pending" class="abs" style="left:${cx - 150}px;top:1500px;width:300px;height:300px;border:3px dashed #ffffff44;border-radius:8px"></div>
  <div data-text="qr-caption" class="abs nowrap" style="left:100px;top:1830px;width:1300px;height:40px;text-align:center;font:600 30px/40px 'Rajdhani';letter-spacing:6px;color:#8fa0b8">DIGITAL TWIN</div>
</div></div>
<script>
for (const el of document.querySelectorAll('[data-fit]')) { let s = parseFloat(getComputedStyle(el).fontSize); while (el.scrollWidth > el.clientWidth && s > 28) { s -= 2; el.style.fontSize = s + 'px'; } }
</script>
</body></html>`;
}
