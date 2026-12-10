/**
 * The chase: CHAGY runs on the left, MARU's silhouette closes in from the right, and the distance
 * between them is the gap. The price line is the ground they run on. The Echo Shadow trails CHAGY by
 * half a second, the same lag as in the game. A win makes CHAGY surge, a loss makes MARU lunge, and
 * the last seconds of a call have a heartbeat. Under `prefers-reduced-motion` nothing bobs, lunges or
 * pulses: positions change at once and the effects fade.
 */
import { ECHO_DELAY } from '../core/echoEvents';
import { GAP_START, maruDistance } from '../core/market/chase';

export type Beat = 'surge' | 'lunge' | 'escaped' | 'caught';

/** Price samples shown, and how often a new one arrives (`feed.ts` polls every 600 ms). */
const WINDOW = 36;
const SAMPLE_MS = 600;
const GROUND = '#19e3c9';
const MARU_RED = '#ff3b5c';

function sprite(src: string): HTMLImageElement {
  const img = new Image();
  img.src = src;
  return img;
}

const ready = (img: HTMLImageElement): boolean => img.complete && img.naturalWidth > 0;

/** A flat cyan copy of a sprite: the Echo Shadow. */
function tinted(img: HTMLImageElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const g = c.getContext('2d');
  if (g) {
    g.drawImage(img, 0, 0);
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = '#6ff7ff';
    g.fillRect(0, 0, c.width, c.height);
  }
  return c;
}

export class ChaseView {
  private readonly g: CanvasRenderingContext2D | null;
  private readonly chagy = sprite('market/chagy.webp');
  private readonly maru = sprite('market/maru.svg');
  private ghost: HTMLCanvasElement | null = null;
  private shown = GAP_START;
  private target = GAP_START;
  private fx: Record<Beat, number> = { surge: 0, lunge: 0, escaped: 0, caught: 0 };
  private beating = false;
  private lastSample = performance.now();
  private last = 0;
  private raf = 0;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly prices: () => readonly number[]) {
    this.g = canvas.getContext('2d');
  }

  private get reduced(): boolean {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /** The gap to run to. It eases there, or jumps under reduced motion. */
  setGap(gap: number): void {
    this.target = gap;
    if (this.reduced) this.shown = gap;
  }

  play(beat: Beat): void {
    this.fx[beat] = 1;
  }

  setHeartbeat(on: boolean): void {
    this.beating = on;
  }

  /** A new price sample arrived: the ground steps one notch to the left. */
  pushed(): void {
    this.lastSample = performance.now();
  }

  start(): void {
    if (this.raf) return;
    const frame = (now: number): void => {
      this.raf = requestAnimationFrame(frame);
      if (document.hidden) {
        this.last = 0;
        return;
      }
      const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0.016;
      this.last = now;
      this.draw(now, dt);
    };
    this.raf = requestAnimationFrame(frame);
  }

  private fit(): { w: number; h: number } {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    return { w, h };
  }

  private draw(now: number, dt: number): void {
    const g = this.g;
    if (!g) return;
    const reduced = this.reduced;
    const { w, h } = this.fit();
    this.shown = reduced ? this.target : this.shown + (this.target - this.shown) * Math.min(1, dt * 6);
    for (const k of Object.keys(this.fx) as Beat[]) this.fx[k] = Math.max(0, this.fx[k] - dt * (k === 'surge' || k === 'lunge' ? 1.6 : 1));

    // the ground: the price line, sliding left between samples
    const p = this.prices().slice(-WINDOW);
    const n = p.length;
    const dx = w / Math.max(1, WINDOW - 1);
    const slide = Math.min(1, (now - this.lastSample) / SAMPLE_MS) * dx;
    const lo = n ? Math.min(...p) : 0;
    const span = n ? Math.max(...p) - lo || 1 : 1;
    const xs = p.map((_, i) => w - (n - 1 - i) * dx - slide);
    const ys = p.map((v) => h * 0.8 - ((v - lo) / span) * h * 0.34);
    const groundY = (x: number): number => {
      if (n < 2) return h * 0.7;
      for (let i = 0; i < n - 1; i++) if (x <= xs[i + 1]) return ys[i] + ((ys[i + 1] - ys[i]) * Math.max(0, x - xs[i])) / (xs[i + 1] - xs[i]);
      return ys[n - 1];
    };

    g.clearRect(0, 0, w, h);
    g.beginPath();
    g.moveTo(0, groundY(0));
    for (let x = 0; x <= w; x += Math.max(2, w / 160)) g.lineTo(x, groundY(x));
    g.lineTo(w, h);
    g.lineTo(0, h);
    g.closePath();
    const fill = g.createLinearGradient(0, h * 0.4, 0, h);
    fill.addColorStop(0, 'rgba(25, 227, 201, 0.16)');
    fill.addColorStop(1, 'rgba(25, 227, 201, 0)');
    g.fillStyle = fill;
    g.fill();
    g.beginPath();
    g.moveTo(0, groundY(0));
    for (let x = 0; x <= w; x += Math.max(2, w / 160)) g.lineTo(x, groundY(x));
    g.strokeStyle = GROUND;
    g.lineWidth = Math.max(2, h / 70);
    g.shadowColor = GROUND;
    g.shadowBlur = h / 22;
    g.stroke();
    g.shadowBlur = 0;

    // the runners
    const chagyX = w * 0.2 - this.fx.surge * w * 0.04;
    let maruX = chagyX + w * 0.16 + maruDistance(this.shown) * w * 0.5 - this.fx.lunge * w * 0.1;
    maruX += (chagyX + w * 0.05 - maruX) * this.fx.caught;
    const bob = reduced ? 0 : -Math.abs(Math.sin(now / 110)) * h * 0.015;

    const maruH = h * 0.62;
    const maruW = maruH * (ready(this.maru) ? this.maru.naturalWidth / this.maru.naturalHeight : 0.75);
    g.save();
    g.globalAlpha = 1 - this.fx.escaped * 0.5;
    if (ready(this.maru)) g.drawImage(this.maru, maruX - maruW / 2, groundY(maruX) - maruH * 0.96, maruW, maruH);
    else {
      g.fillStyle = '#02030a';
      g.fillRect(maruX - maruW / 2, groundY(maruX) - maruH * 0.9, maruW, maruH * 0.9);
      g.fillStyle = MARU_RED;
      g.fillRect(maruX - maruW * 0.2, groundY(maruX) - maruH * 0.7, maruW * 0.4, 4);
    }
    g.restore();

    const chagyH = h * 0.5;
    const chagyW = chagyH * (ready(this.chagy) ? this.chagy.naturalWidth / this.chagy.naturalHeight : 0.3);
    if (ready(this.chagy) && !this.ghost) this.ghost = tinted(this.chagy);
    // the Echo Shadow: half a second behind, which on a ground that slides one notch per sample is this far to the right
    const shadowX = chagyX + (dx / (SAMPLE_MS / 1000)) * ECHO_DELAY;
    const feet = (x: number): number => groundY(x) + bob;
    if (this.ghost) {
      g.globalAlpha = 0.38;
      g.drawImage(this.ghost, shadowX - chagyW / 2, feet(shadowX) - chagyH, chagyW, chagyH);
      g.globalAlpha = 1;
    }
    if (ready(this.chagy)) g.drawImage(this.chagy, chagyX - chagyW / 2, feet(chagyX) - chagyH, chagyW, chagyH);
    else {
      g.fillStyle = '#6ff7ff';
      g.fillRect(chagyX - chagyW / 2, feet(chagyX) - chagyH, chagyW, chagyH);
    }

    // effects: the escape glow, the catch tint, the heartbeat
    if (this.fx.escaped > 0) {
      const glow = g.createRadialGradient(chagyX, h * 0.55, 0, chagyX, h * 0.55, w * 0.3);
      glow.addColorStop(0, `rgba(111, 247, 255, ${0.4 * this.fx.escaped})`);
      glow.addColorStop(1, 'rgba(111, 247, 255, 0)');
      g.fillStyle = glow;
      g.fillRect(0, 0, w, h);
    }
    if (this.fx.caught > 0) {
      g.fillStyle = `rgba(255, 59, 92, ${(reduced ? 0.14 : 0.3) * this.fx.caught})`;
      g.fillRect(0, 0, w, h);
    }
    if (this.beating) {
      const pulse = reduced ? 0.1 + 0.08 * Math.sin((now / 1000) * Math.PI) : 0.1 + 0.2 * Math.max(0, Math.sin((now / 1000) * Math.PI * 2 * 1.2)) ** 4;
      const v = g.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, w * 0.62);
      v.addColorStop(0, 'rgba(255, 59, 92, 0)');
      v.addColorStop(1, `rgba(255, 59, 92, ${pulse})`);
      g.fillStyle = v;
      g.fillRect(0, 0, w, h);
    }
  }
}
