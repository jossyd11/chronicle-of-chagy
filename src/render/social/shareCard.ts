import type { RunSummary } from '../../core/social';
import { clockText, modName, scoreText, t, type StringKey } from '../../i18n/strings';

/**
 * The share card (S1-R10, S1-R12): the run's last frame, darkened, with the title, the score in
 * large type, the faction badge, three stat chips, the modifier tag, the date and the game URL.
 * No personal data. Drawn on an `OffscreenCanvas` where there is one (its PNG encoding runs off
 * the main thread), otherwise on a regular canvas. Plain 2D canvas: no Three.js.
 */

export type CardVariant = 'card' | 'story';
export const CARD_SIZE: Record<CardVariant, { w: number; h: number }> = { card: { w: 1200, h: 630 }, story: { w: 1080, h: 1920 } };

const C = { ink: '#ffffff', dim: '#b9c9cc', teal: '#19e3c9', amber: '#ffb347', maru: '#ff3b5c', void: '#05070d' };
const FACTION_COLOURS = { squirrel: ['#ff8a3d', '#9b5cff'], pako: ['#2ecc71', '#f1c40f'] } as const;
const DISPLAY = "'Orbitron', 'Segoe UI', system-ui, sans-serif";
const BODY = "'Rajdhani', 'Segoe UI', system-ui, sans-serif";

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface CardInput {
  summary: RunSummary;
  /** The captured frame, or null for a plain background. */
  frame: CanvasImageSource | null;
  /** Shown at the bottom, e.g. 'chronicleofchagy.netlify.app'. */
  site: string;
}

/** Waits (briefly) for the bundled fonts, so the first card does not fall back to system fonts. */
async function fontsReady(): Promise<void> {
  try {
    const load = Promise.all([document.fonts.load(`900 64px Orbitron`), document.fonts.load(`700 32px Orbitron`), document.fonts.load(`600 24px Rajdhani`)]);
    await Promise.race([load, new Promise((r) => setTimeout(r, 400))]);
  } catch {
    // no FontFaceSet: system fonts are fine
  }
}

function cover(g: Ctx, img: CanvasImageSource, w: number, h: number): void {
  const iw = (img as { width: number }).width || w;
  const ih = (img as { height: number }).height || h;
  const s = Math.max(w / iw, h / ih);
  g.drawImage(img, (w - iw * s) / 2, (h - ih * s) / 2, iw * s, ih * s);
}

function fitText(g: Ctx, text: string, font: (px: number) => string, px: number, maxW: number): number {
  let size = px;
  g.font = font(size);
  while (size > 10 && g.measureText(text).width > maxW) { size -= 2; g.font = font(size); }
  return size;
}

/** A boxed label with its top-left (or top-right) at (x, y). Returns its width. Leaves the context as it found it. */
function pill(g: Ctx, x: number, y: number, text: string, px: number, colour: string, align: 'left' | 'right' = 'left'): number {
  g.save();
  g.font = `700 ${px}px ${DISPLAY}`;
  const padX = px * 0.8;
  const w = g.measureText(text).width + padX * 2;
  const h = px * 2.1;
  const left = align === 'left' ? x : x - w;
  g.fillStyle = 'rgba(5,12,18,0.78)';
  g.fillRect(left, y, w, h);
  g.strokeStyle = colour;
  g.lineWidth = Math.max(2, px / 9);
  g.strokeRect(left, y, w, h);
  g.fillStyle = colour;
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.fillText(text, left + padX, y + h / 2 + 1);
  g.restore();
  return w;
}

/** The faction disc and name, top-left at (x, y). Leaves the context as it found it. */
function badge(g: Ctx, x: number, y: number, s: RunSummary, px: number): void {
  g.save();
  const [a, b] = FACTION_COLOURS[s.faction];
  const r = px * 1.05;
  const grad = g.createLinearGradient(x, y, x + r * 2, y + r * 2);
  grad.addColorStop(0, a);
  grad.addColorStop(1, b);
  g.fillStyle = grad;
  g.beginPath();
  g.arc(x + r, y + r, r, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = C.void;
  g.font = `900 ${px * 1.1}px ${DISPLAY}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(s.faction === 'pako' ? 'P' : 'S', x + r, y + r + 2);
  g.textAlign = 'left';
  g.fillStyle = C.ink;
  g.font = `700 ${px}px ${DISPLAY}`;
  g.fillText(t(`faction.${s.faction}` as StringKey), x + r * 2 + px * 0.6, y + r + 1);
  g.restore();
}

function draw(g: Ctx, v: CardVariant, input: CardInput): void {
  const { w, h } = CARD_SIZE[v];
  const s = input.summary;
  const story = v === 'story';
  const u = story ? w / 1080 : h / 630; // layout unit
  // background: the frame, darkened for contrast (white text on it stays well above 4.5:1)
  g.fillStyle = C.void;
  g.fillRect(0, 0, w, h);
  if (input.frame) cover(g, input.frame, w, h);
  g.fillStyle = 'rgba(3,6,12,0.62)';
  g.fillRect(0, 0, w, h);
  const shade = g.createLinearGradient(0, 0, 0, h);
  shade.addColorStop(0, 'rgba(3,6,12,0.55)');
  shade.addColorStop(0.45, 'rgba(3,6,12,0.1)');
  shade.addColorStop(1, 'rgba(3,6,12,0.85)');
  g.fillStyle = shade;
  g.fillRect(0, 0, w, h);

  const pad = (story ? 80 : 56) * u;
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  // title and the challenge line
  const titleSize = fitText(g, t('card.title'), (px) => `900 ${px}px ${DISPLAY}`, (story ? 64 : 40) * u, w - pad * 2 - (story ? 0 : 330 * u));
  g.fillStyle = C.teal;
  g.shadowColor = 'rgba(25,227,201,0.6)';
  g.shadowBlur = 18 * u;
  g.fillText(t('card.title'), pad, pad + titleSize * (story ? 1.6 : 1));
  g.shadowBlur = 0;
  g.fillStyle = C.amber;
  g.font = `700 ${(story ? 30 : 20) * u}px ${DISPLAY}`;
  const lineY = pad + titleSize * (story ? 1.6 : 1) + (story ? 64 : 40) * u;
  g.fillText(`${t('card.daily')} · ${s.date}`, pad, lineY);
  // the modifier tag
  const tag = modName(s.modifierId);
  if (story) pill(g, pad, lineY + 40 * u, tag, 30 * u, C.amber);
  else pill(g, w - pad, pad - 6 * u, tag, 17 * u, C.amber, 'right');

  // the score, in large type: label baseline, then the score baseline under it
  g.textBaseline = 'alphabetic';
  const score = scoreText(s.score);
  const scoreSize = fitText(g, score, (px) => `900 ${px}px ${DISPLAY}`, (story ? 220 : 150) * u, w - pad * 2);
  const labelY = story ? h * 0.38 : 250 * u;
  const scoreY = labelY + scoreSize * 0.92 + (story ? 24 : 12) * u;
  g.fillStyle = C.dim;
  g.font = `700 ${(story ? 30 : 20) * u}px ${DISPLAY}`;
  g.fillText(`${t('end.dailyScore')} · ${t(`outcome.${s.outcome}` as StringKey)}`, pad, labelY);
  g.fillStyle = C.ink;
  g.font = `900 ${scoreSize}px ${DISPLAY}`;
  g.shadowColor = 'rgba(0,0,0,0.6)';
  g.shadowBlur = 24 * u;
  g.fillText(score, pad - 4 * u, scoreY);
  g.shadowBlur = 0;

  // faction badge and the three stat chips
  const chipPx = (story ? 30 : 18) * u;
  const badgePx = (story ? 34 : 22) * u;
  const rowY = scoreY + (story ? 56 : 26) * u;
  badge(g, pad, rowY, s, badgePx);
  const chips: [StringKey, string][] = [['stat.allies', String(s.alliesFreed)], ['stat.defeated', String(s.enemiesDefeated)], ['stat.time', clockText(s.durationSec)]];
  const chipY = rowY + badgePx * 2.1 + (story ? 40 : 20) * u;
  if (story) {
    // a column on the tall card (three chips do not fit across it at this size)
    chips.forEach(([k, val], i) => pill(g, pad, chipY + i * (chipPx * 2.1 + 18 * u), `${t(k)} ${val}`, chipPx, C.ink));
  } else {
    let cx = pad;
    for (const [k, val] of chips) cx += pill(g, cx, chipY, `${t(k)} ${val}`, chipPx, C.ink) + 14 * u;
  }

  // the site at the bottom, and the honest limit
  g.textBaseline = 'alphabetic';
  g.fillStyle = C.teal;
  g.font = `700 ${(story ? 34 : 22) * u}px ${DISPLAY}`;
  g.fillText(input.site, pad, h - pad);
  g.fillStyle = C.dim;
  g.font = `600 ${(story ? 26 : 16) * u}px ${BODY}`;
  g.textAlign = 'right';
  g.fillText(t('card.unverified'), w - pad, h - pad);
  g.textAlign = 'left';
}

/** Renders the card and encodes it as a PNG. */
export async function renderShareCard(v: CardVariant, input: CardInput): Promise<Blob> {
  await fontsReady();
  const { w, h } = CARD_SIZE[v];
  if (typeof OffscreenCanvas !== 'undefined') {
    const oc = new OffscreenCanvas(w, h);
    const g = oc.getContext('2d');
    if (g) {
      draw(g, v, input);
      return oc.convertToBlob({ type: 'image/png' });
    }
  }
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) throw new Error('no 2d canvas');
  draw(g, v, input);
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('encode failed'))), 'image/png'));
}
