/**
 * Decorative SVG for the card faces: region silhouettes, dust and embers, sparkles, corner
 * ornaments, the rarity gem and the rift emblem on the back. Everything is generated from a seed
 * (the card id), so a card always looks the same and builds are byte-identical.
 */
import { ART } from './geometry';
import type { Palette } from './palette';

export function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function mulberry(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const n = (v: number): string => (Math.round(v * 10) / 10).toString();

/** Mixes two `#rrggbb` colours. */
export function mixHex(a: string, b: string, t: number): string {
  const p = (h: string, i: number): number => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return '#' + [0, 1, 2].map((i) => Math.round(p(a, i) + (p(b, i) - p(a, i)) * t).toString(16).padStart(2, '0')).join('');
}

const W = ART.w;
const H = ART.h;
/** Horizon line inside the art window, matching the layout's sky gradient. */
export const HORIZON = Math.round(H * 0.58);

type Rng = () => number;

function towers(r: Rng, count: number, minH: number, maxH: number, base: number, fill: string, edge: string, opacity: number): string {
  let s = '';
  for (let i = 0; i < count; i++) {
    const x = r() * (W + 80) - 40, w = 26 + r() * 52, h = minH + r() * (maxH - minH), top = base - h;
    s += `<polygon points="${n(x)},${n(base)} ${n(x)},${n(top + h * 0.2)} ${n(x + w / 2)},${n(top)} ${n(x + w)},${n(top + h * 0.2)} ${n(x + w)},${n(base)}" fill="${fill}" opacity="${opacity}"/>`;
    s += `<polygon points="${n(x + w / 2)},${n(top)} ${n(x + w)},${n(top + h * 0.2)} ${n(x + w)},${n(base)} ${n(x + w / 2)},${n(base)}" fill="${edge}" opacity="${n(opacity * 0.4)}"/>`;
    if (r() > 0.6) s += `<rect x="${n(x + w * 0.4)}" y="${n(top + h * 0.35)}" width="${n(w * 0.2)}" height="${n(h * 0.25)}" fill="${edge}" opacity="${n(opacity * 0.8)}"/>`;
  }
  return s;
}

function acacias(r: Rng, count: number, base: number, fill: string, scale: number): string {
  let s = '';
  for (let i = 0; i < count; i++) {
    const x = r() * W, h = (90 + r() * 120) * scale, cw = (110 + r() * 110) * scale;
    s += `<path d="M${n(x - 5 * scale)},${n(base)} Q${n(x)},${n(base - h * 0.6)} ${n(x - 18 * scale)},${n(base - h)} L${n(x + 6 * scale)},${n(base - h * 0.9)} Q${n(x + 6 * scale)},${n(base - h * 0.5)} ${n(x + 5 * scale)},${n(base)} Z" fill="${fill}"/>`;
    s += `<ellipse cx="${n(x - 6 * scale)}" cy="${n(base - h - 6 * scale)}" rx="${n(cw / 2)}" ry="${n(cw / 9)}" fill="${fill}"/>`;
    s += `<ellipse cx="${n(x + cw / 5)}" cy="${n(base - h + 6 * scale)}" rx="${n(cw / 3.4)}" ry="${n(cw / 14)}" fill="${fill}"/>`;
  }
  return s;
}

function grass(r: Rng, count: number, fill: string, maxH: number): string {
  let s = '';
  for (let i = 0; i < count; i++) {
    const x = r() * (W + 40) - 20, h = maxH * (0.25 + r() * 0.75), lean = (r() - 0.5) * 60, w = 4 + r() * 8;
    s += `<polygon points="${n(x)},${H} ${n(x + w)},${H} ${n(x + lean)},${n(H - h)}" fill="${fill}"/>`;
  }
  return s;
}

function stalactites(r: Rng, count: number, fill: string, glow: string): string {
  let s = '';
  for (let i = 0; i < count; i++) {
    const x = r() * W, w = 26 + r() * 70, l = 90 + r() * 300;
    s += `<polygon points="${n(x - w / 2)},0 ${n(x + w / 2)},0 ${n(x + (r() - 0.5) * 10)},${n(l)}" fill="${fill}"/>`;
    if (r() > 0.55) s += `<circle cx="${n(x)}" cy="${n(l - 6)}" r="${n(3 + r() * 4)}" fill="${glow}" opacity="0.9"/>`;
  }
  return s;
}

function chimneys(r: Rng, count: number, base: number, fill: string, glow: string): string {
  let s = '';
  for (let i = 0; i < count; i++) {
    const x = r() * W, w = 36 + r() * 50, h = 160 + r() * 340;
    s += `<rect x="${n(x)}" y="${n(base - h)}" width="${n(w)}" height="${n(h)}" fill="${fill}"/><rect x="${n(x - 6)}" y="${n(base - h - 12)}" width="${n(w + 12)}" height="14" fill="${fill}"/>`;
    s += `<rect x="${n(x + w * 0.2)}" y="${n(base - h - 4)}" width="${n(w * 0.6)}" height="6" fill="${glow}" opacity="0.95"/>`;
    for (let k = 0; k < 3; k++) s += `<rect x="${n(x + w * 0.25)}" y="${n(base - h * (0.3 + k * 0.2))}" width="${n(w * 0.5)}" height="5" fill="${glow}" opacity="0.5"/>`;
  }
  return s;
}

function pillars(r: Rng, count: number, base: number, fill: string, edge: string): string {
  let s = '';
  for (let i = 0; i < count; i++) {
    const x = r() * W, w = 30 + r() * 40, h = 140 + r() * 260, cut = r() * 40;
    s += `<polygon points="${n(x)},${n(base)} ${n(x)},${n(base - h)} ${n(x + w)},${n(base - h + cut)} ${n(x + w)},${n(base)}" fill="${fill}"/>`;
    s += `<line x1="${n(x)}" y1="${n(base - h)}" x2="${n(x + w)}" y2="${n(base - h + cut)}" stroke="${edge}" stroke-width="3" opacity="0.7"/>`;
  }
  for (let i = 0; i < 4; i++) {
    const x = r() * W, h = 260 + r() * 200;
    s += `<line x1="${n(x)}" y1="${n(base)}" x2="${n(x + (r() - 0.5) * 30)}" y2="${n(base - h)}" stroke="${fill}" stroke-width="4"/>`;
    for (let k = 1; k < 5; k++) s += `<line x1="${n(x - 22)}" y1="${n(base - (h * k) / 5)}" x2="${n(x + 22)}" y2="${n(base - (h * k) / 5)}" stroke="${fill}" stroke-width="3"/>`;
  }
  return s;
}

function domeSilhouette(cx: number, base: number, rad: number, fill: string, rib: string): string {
  let s = `<path d="M${n(cx - rad)},${n(base)} A${n(rad)},${n(rad)} 0 0 1 ${n(cx + rad)},${n(base)} Z" fill="${fill}"/>`;
  for (let i = 1; i < 7; i++) s += `<path d="M${n(cx - rad + (rad * 2 * i) / 7)},${n(base)} Q${n(cx)},${n(base - rad * 1.3)} ${n(cx - rad + (rad * 2 * i) / 7)},${n(base)}" fill="none" stroke="${rib}" stroke-width="2" opacity="0.5"/>`;
  s += `<circle cx="${n(cx)}" cy="${n(base - rad - 6)}" r="9" fill="${rib}"/>`;
  return s;
}

/** Layered silhouettes for a region: far haze, mid shapes, near foreground, with fog between. */
export function motifSvg(region: string, p: Palette, seed: number): string {
  const r = mulberry(seed);
  const far = mixHex(p.horizon, p.zenith, 0.4);
  const mid = mixHex(p.fog, p.ground, 0.55);
  const near = mixHex(p.ground, '#000000', 0.62);
  const edge = mixHex(p.sun, '#ffffff', 0.35);
  const fogBand = (y: number, o: number): string => `<rect x="0" y="${y}" width="${W}" height="${n(H * 0.16)}" fill="url(#fog)" opacity="${o}"/>`;
  let body = '';
  switch (region) {
    case 'biochemical-campus':
      body = towers(r, 14, 120, 320, HORIZON + 10, far, edge, 0.5) + fogBand(HORIZON - 80, 0.7) + towers(r, 8, 220, 520, HORIZON + 40, mid, edge, 0.85) + fogBand(HORIZON + 10, 0.5) + grass(r, 90, near, 150);
      break;
    case 'golden-savanna':
      body = `<path d="M0,${HORIZON + 10} Q${W * 0.3},${HORIZON - 70} ${W * 0.6},${HORIZON} T${W},${HORIZON - 20} L${W},${H} L0,${H} Z" fill="${far}" opacity="0.5"/>` + fogBand(HORIZON - 40, 0.6) + acacias(r, 4, HORIZON + 40, mid, 1) + fogBand(HORIZON + 20, 0.5) + acacias(r, 2, HORIZON + 160, near, 1.7) + grass(r, 150, near, 190);
      break;
    case 'burrow-labs':
      body = stalactites(r, 14, far, '#ff9ae8') + fogBand(HORIZON - 60, 0.6) + towers(r, 7, 160, 360, HORIZON + 30, mid, '#c78bff', 0.8) + stalactites(r, 8, near, '#b24ae0') + grass(r, 70, near, 120);
      break;
    case 'maru-foundry':
      body = chimneys(r, 10, HORIZON + 20, far, '#ff3b5c') + fogBand(HORIZON - 70, 0.7) + chimneys(r, 5, HORIZON + 50, mid, '#ff6a80') + fogBand(HORIZON + 10, 0.5) + pillars(r, 4, H, near, '#ff3b5c');
      break;
    case 'mend-dome':
      body = towers(r, 12, 110, 280, HORIZON + 10, far, edge, 0.45) + fogBand(HORIZON - 70, 0.7) + domeSilhouette(W * 0.3, HORIZON + 30, 200, mid, edge) + towers(r, 5, 180, 420, HORIZON + 50, mid, edge, 0.7) + fogBand(HORIZON + 20, 0.5) + grass(r, 90, near, 140);
      break;
    case 'yawa-zone':
      body = towers(r, 10, 150, 340, HORIZON + 10, far, edge, 0.5) + `<circle cx="${W * 0.72}" cy="${HORIZON - 30}" r="190" fill="none" stroke="#ffc857" stroke-width="5" opacity="0.5"/><circle cx="${W * 0.72}" cy="${HORIZON - 30}" r="186" fill="#ffc85722"/>` + fogBand(HORIZON - 70, 0.65) + pillars(r, 7, HORIZON + 50, mid, edge) + fogBand(HORIZON + 20, 0.5) + pillars(r, 3, H, near, '#ffc857') + grass(r, 60, near, 110);
      break;
    default:
      body = fogBand(HORIZON - 40, 0.6);
  }
  return `<svg class="abs" style="left:0;top:0" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs><linearGradient id="fog" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.fog}" stop-opacity="0"/><stop offset="0.5" stop-color="${p.fog}" stop-opacity="0.85"/><stop offset="1" stop-color="${p.fog}" stop-opacity="0"/></linearGradient></defs>${body}</svg>`;
}

/** Floating motes and bokeh in the card's colours. */
export function particlesSvg(seed: number, colours: string[], count = 90): string {
  const r = mulberry(seed ^ 0x9e3779b9);
  let dots = '', bokeh = '';
  for (let i = 0; i < count; i++) {
    const x = r() * W, y = r() * H, c = colours[Math.floor(r() * colours.length)];
    if (i % 9 === 0) bokeh += `<circle cx="${n(x)}" cy="${n(y)}" r="${n(10 + r() * 22)}" fill="${c}" opacity="${n(0.1 + r() * 0.2)}"/>`;
    else dots += `<circle cx="${n(x)}" cy="${n(y)}" r="${n(1.6 + r() * 4.4)}" fill="${c}" opacity="${n(0.25 + r() * 0.65)}"/>`;
  }
  return `<svg class="abs" style="left:0;top:0" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs><filter id="bk"><feGaussianBlur stdDeviation="5"/></filter><filter id="mt"><feGaussianBlur stdDeviation="1.1"/></filter></defs><g filter="url(#bk)">${bokeh}</g><g filter="url(#mt)">${dots}</g></svg>`;
}

/** Four-point sparkles, more of them on higher rarities. */
export function sparklesSvg(seed: number, colour: string, count: number): string {
  if (count <= 0) return '';
  const r = mulberry(seed ^ 0x51ed270b);
  let s = '';
  for (let i = 0; i < count; i++) {
    const x = 80 + r() * (W - 160), y = 60 + r() * (H * 0.75), k = 14 + r() * 38;
    s += `<path d="M${n(x)},${n(y - k)} Q${n(x)},${n(y)} ${n(x + k)},${n(y)} Q${n(x)},${n(y)} ${n(x)},${n(y + k)} Q${n(x)},${n(y)} ${n(x - k)},${n(y)} Q${n(x)},${n(y)} ${n(x)},${n(y - k)} Z" fill="#fff" opacity="${n(0.55 + r() * 0.4)}"/>`;
    s += `<circle cx="${n(x)}" cy="${n(y)}" r="${n(k * 0.7)}" fill="${colour}" opacity="0.18"/>`;
  }
  return `<svg class="abs" style="left:0;top:0" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${s}</svg>`;
}

/** Corner brackets and edge diamonds for a rectangle of the given size. */
export function bracketsSvg(w: number, h: number, colour: string, inset = 16, len = 96): string {
  const L = (x: number, y: number, dx: number, dy: number): string => `<path d="M${x},${y + dy * len} L${x},${y} L${x + dx * len},${y}" fill="none" stroke="${colour}" stroke-width="6" stroke-linecap="square"/><path d="M${x + dx * 14},${y + dy * 14} l${dx * 22},0" stroke="${colour}" stroke-width="3" opacity="0.7"/>`;
  const dia = (x: number, y: number): string => `<polygon points="${x},${y - 12} ${x + 12},${y} ${x},${y + 12} ${x - 12},${y}" fill="${colour}"/>`;
  return `<svg class="abs" style="left:0;top:0" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${L(inset, inset, 1, 1)}${L(w - inset, inset, -1, 1)}${L(inset, h - inset, 1, -1)}${L(w - inset, h - inset, -1, -1)}${dia(w / 2, inset)}${dia(w / 2, h - inset)}${dia(inset, h / 2)}${dia(w - inset, h / 2)}</svg>`;
}

/** Faceted rarity gem, 120 x 120. */
export function gemSvg(colours: { frame: string; glow: string; gem: string }): string {
  const { frame, glow, gem } = colours;
  const dark = mixHex(frame, '#000000', 0.35);
  return `<svg width="120" height="120" viewBox="0 0 120 120"><polygon points="60,4 112,44 60,116 8,44" fill="${frame}"/>
<polygon points="60,4 112,44 60,52" fill="${gem}"/><polygon points="60,4 8,44 60,52" fill="${glow}"/>
<polygon points="8,44 60,52 60,116" fill="${dark}"/><polygon points="112,44 60,52 60,116" fill="${mixHex(frame, '#000000', 0.15)}"/>
<polygon points="34,30 60,22 60,36 40,40" fill="#ffffff" opacity="0.75"/><polygon points="60,4 112,44 60,116 8,44" fill="none" stroke="${gem}" stroke-width="3"/></svg>`;
}

/** The time-rift emblem for the back: tick ring, spiral arms and jagged cracks. */
export function riftEmblemSvg(size: number, seed: number): string {
  const r = mulberry(seed);
  const c = size / 2;
  let ticks = '';
  for (let i = 0; i < 120; i++) {
    const a = (i / 120) * Math.PI * 2, long = i % 10 === 0, r1 = c - 6, r2 = c - (long ? 46 : 22);
    ticks += `<line x1="${n(c + Math.cos(a) * r1)}" y1="${n(c + Math.sin(a) * r1)}" x2="${n(c + Math.cos(a) * r2)}" y2="${n(c + Math.sin(a) * r2)}" stroke="#6ff7ff" stroke-width="${long ? 5 : 2}" opacity="${long ? 0.9 : 0.5}"/>`;
  }
  let arms = '';
  for (let k = 0; k < 3; k++) {
    let d = '';
    for (let i = 0; i <= 90; i++) {
      const t = i / 90, a = t * 5.2 + (k * Math.PI * 2) / 3, rr = (c - 70) * (0.08 + t * 0.92);
      d += `${i ? 'L' : 'M'}${n(c + Math.cos(a) * rr)},${n(c + Math.sin(a) * rr)} `;
    }
    arms += `<path d="${d}" fill="none" stroke="#b18cff" stroke-width="${3 + k}" opacity="${n(0.7 - k * 0.15)}"/>`;
  }
  let cracks = '';
  for (let k = 0; k < 9; k++) {
    let a = r() * Math.PI * 2, rr = c * 0.18, d = `M${n(c + Math.cos(a) * rr)},${n(c + Math.sin(a) * rr)} `;
    while (rr < c - 90) { rr += 30 + r() * 40; a += (r() - 0.5) * 0.4; d += `L${n(c + Math.cos(a) * rr)},${n(c + Math.sin(a) * rr)} `; }
    cracks += `<path d="${d}" fill="none" stroke="#fff" stroke-width="2.5" opacity="0.55"/>`;
  }
  return `<svg class="abs" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><defs><radialGradient id="core"><stop offset="0" stop-color="#6ff7ff" stop-opacity="0.55"/><stop offset="1" stop-color="#6ff7ff" stop-opacity="0"/></radialGradient></defs>
<circle cx="${c}" cy="${c}" r="${c - 60}" fill="url(#core)"/>${arms}${cracks}${ticks}<circle cx="${c}" cy="${c}" r="${c - 8}" fill="none" stroke="#6ff7ff" stroke-width="6" opacity="0.8"/><circle cx="${c}" cy="${c}" r="${c - 52}" fill="none" stroke="#b18cff" stroke-width="3" opacity="0.8"/></svg>`;
}

/** Fine film grain, deterministic. */
export function grainSvg(w: number, h: number, seed: number): string {
  return `<svg class="abs" style="left:0;top:0;mix-blend-mode:overlay;opacity:0.22;pointer-events:none" width="${w}" height="${h}"><filter id="gr"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="${seed % 1000}"/><feColorMatrix type="saturate" values="0"/></filter><rect width="100%" height="100%" filter="url(#gr)"/></svg>`;
}

/** Polygon points for a rectangle with chamfered corners, for `clip-path: polygon()`. */
export function chamfer(w: number, h: number, c: number, cBottom = c): string {
  return `polygon(${c}px 0, ${w - c}px 0, ${w}px ${c}px, ${w}px ${h - cBottom}px, ${w - cBottom}px ${h}px, ${cBottom}px ${h}px, 0 ${h - cBottom}px, 0 ${c}px)`;
}
