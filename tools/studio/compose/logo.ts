/**
 * Logo system (brief 3.1c.1) built from a real in-game capture of CHAGY mid-action:
 *  - pose candidates: frames of the isolated logo shot, with a contact sheet for the owner
 *  - cut-out (colour frame + exact in-game mask), vector silhouette mark (potrace on the mask)
 *  - full lockups (horizontal, stacked) in three wordmark fonts, light and dark, one-colour
 *  - an animated stinger (the real pose frames arriving, impact, wordmark)
 *  - secondary marks for PAKO and the Hedonistic Squirrel from their isolated captures
 *  - a legibility check of the mark at 32 px and 512 px, and a usage sheet
 */
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import sharp from 'sharp';
import potrace from 'potrace';
import type { Brand } from '../core/types.ts';
import { loadCapture } from '../capture/director.ts';
import { APPROVED_LOGO, CAPTURES, DATA, writeJson } from '../server/paths.ts';
import { cutout } from './graphics.ts';
import { ffmpeg } from './ffmpeg.ts';
import { dataUri, esc, renderHtml } from './templates.ts';

export const LOGO_DIR = path.join(DATA, 'brand', 'logo');

const trace = promisify(potrace.trace) as unknown as (file: string | Buffer, opts: Record<string, unknown>) => Promise<string>;

/** Contact sheet of candidate frames from an isolated logo capture. */
export async function poseSheet(captureId: string): Promise<{ file: string; frames: number[] }> {
  const cap = loadCapture(captureId);
  const dir = path.join(CAPTURES, cap.id);
  const frames = cap.frames.filter((f) => f.mask?.chagy);
  const cell = 300;
  const cols = Math.min(4, frames.length);
  const rows = Math.ceil(frames.length / cols);
  const tiles = await Promise.all(frames.map(async (f) => ({
    input: await sharp(path.join(dir, f.file)).resize(cell, cell, { fit: 'cover' }).png().toBuffer(),
    left: (frames.indexOf(f) % cols) * cell,
    top: Math.floor(frames.indexOf(f) / cols) * cell,
  })));
  const sheet = await sharp({ create: { width: cols * cell, height: rows * cell, channels: 3, background: '#05070d' } }).composite(tiles).png().toBuffer();
  const file = path.join(dir, 'pose-sheet.png');
  fs.writeFileSync(file, sheet);
  return { file, frames: frames.map((f) => f.i) };
}

export interface Legibility { size: number; ink: number; components: number; ok: boolean }

/** Ink coverage and connected components of the mark rasterised at a size. */
export async function legibility(svg: string, size: number): Promise<Legibility> {
  const { data, info } = await sharp(Buffer.from(svg)).resize(size, size, { fit: 'contain', background: '#ffffff' }).flatten({ background: '#ffffff' }).greyscale().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height;
  const ink = new Uint8Array(W * H);
  let n = 0;
  for (let i = 0; i < W * H; i++) if (data[i] < 128) { ink[i] = 1; n++; }
  // count 4-connected components of ink, ignoring specks under 0.2% of the area
  const seen = new Uint8Array(W * H);
  let comps = 0;
  for (let i = 0; i < W * H; i++) {
    if (!ink[i] || seen[i]) continue;
    let size2 = 0;
    const st = [i];
    seen[i] = 1;
    while (st.length) {
      const p = st.pop()!;
      size2++;
      const x = p % W, y = (p / W) | 0;
      for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, y > 0 ? p - W : -1, y < H - 1 ? p + W : -1]) {
        if (q >= 0 && ink[q] && !seen[q]) { seen[q] = 1; st.push(q); }
      }
    }
    if (size2 >= W * H * 0.002) comps++;
  }
  const cover = n / (W * H);
  return { size, ink: +cover.toFixed(3), components: comps, ok: cover >= 0.08 && cover <= 0.8 && comps >= 1 && comps <= 4 };
}

async function silhouette(maskFile: string, color: string): Promise<string> {
  // square, padded mask so the traced mark is centred
  // (alpha must stay out of this: negate() inverts alpha by default, leaving potrace an empty image)
  const trimmed = await sharp(maskFile).removeAlpha().greyscale().threshold(128).trim({ threshold: 10 }).png().toBuffer({ resolveWithObject: true });
  const side = Math.round(Math.max(trimmed.info.width, trimmed.info.height) * 1.12);
  const sq = await sharp({ create: { width: side, height: side, channels: 3, background: '#000000' } })
    .composite([{ input: trimmed.data, left: Math.round((side - trimmed.info.width) / 2), top: Math.round((side - trimmed.info.height) / 2) }])
    .flatten().removeAlpha().negate({ alpha: false }).png().toBuffer();
  const svg = await trace(sq, { threshold: 128, color, background: 'transparent', turdSize: Math.round(side * side * 0.00004), optTolerance: 0.4 });
  return svg;
}

export interface LogoBuild {
  dir: string;
  files: Record<string, string>;
  legibility: Legibility[];
  font: string;
  captureId: string;
  frame: number;
}

/**
 * Builds the full logo system from one chosen frame of an isolated CHAGY capture, in one
 * wordmark font. Call once per font option; the owner picks one in brand.json.
 */
export async function buildLogo(brand: Brand, captureId: string, frame: number, font: string): Promise<LogoBuild> {
  const cap = loadCapture(captureId);
  const f = cap.frames.find((x) => x.i === frame);
  if (!f?.mask?.chagy) throw new Error(`Frame ${frame} of ${captureId} has no CHAGY mask. Capture the logo shot with masks.`);
  if (cap.shot.isolate !== 'chagy') throw new Error('The logo must come from an isolated CHAGY capture (shot "isolate": "chagy").');
  const dir = path.join(LOGO_DIR, font.replace(/\W+/g, '-').toLowerCase());
  fs.mkdirSync(dir, { recursive: true });
  const cdir = path.join(CAPTURES, cap.id);
  const files: Record<string, string> = {};
  const put = (name: string, buf: Buffer | string): string => {
    const p = path.join(dir, name);
    fs.writeFileSync(p, buf);
    files[name.replace(/\.\w+$/, '')] = p;
    return p;
  };
  const c = brand.colors;
  const word = brand.name.toUpperCase();
  const [w1, ...rest] = word.split(' ');
  const pose = await cutout(path.join(cdir, f.file), path.join(cdir, f.mask.chagy));
  const poseFile = put('pose-cutout.png', pose);
  const poseUri = dataUri(poseFile);

  // vector silhouette mark in three colours
  const markEcho = await silhouette(path.join(cdir, f.mask.chagy), c.echo);
  put('mark-silhouette.svg', markEcho);
  put('mark-silhouette-dark.svg', markEcho.replace(new RegExp(c.echo, 'gi'), c.void));
  put('mark-silhouette-white.svg', markEcho.replace(new RegExp(c.echo, 'gi'), '#ffffff'));
  for (const s of [32, 64, 512]) put(`mark-${s}.png`, await sharp(Buffer.from(markEcho)).resize(s, s, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer());
  // app-icon style mark: silhouette on the void background (opaque)
  put('mark-icon-512.png', await sharp({ create: { width: 512, height: 512, channels: 4, background: c.void } })
    .composite([{ input: await sharp(Buffer.from(markEcho)).resize(400, 400, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer(), gravity: 'center' }]).png().toBuffer());
  const leg = [await legibility(markEcho.replace(new RegExp(c.echo, 'gi'), '#000000'), 32), await legibility(markEcho.replace(new RegExp(c.echo, 'gi'), '#000000'), 512)];

  const weight = font === 'Orbitron' ? 900 : 400; // single-weight display faces: no synthetic bold
  const wordmark = (size: number, color: string, glow: boolean): string => `<div style="font-family:'${font}';font-weight:${weight};font-size:${size}px;line-height:0.95;color:${color};letter-spacing:0.03em;${glow ? `text-shadow:0 0 ${Math.round(size * 0.18)}px ${c.echo}aa;` : ''}">
      <div style="font-size:${Math.round(size * 0.42)}px;letter-spacing:0.32em;color:${glow ? c.teal : color}">${esc(rest.length ? w1 + ' ' + rest.slice(0, -1).join(' ') : '')}</div>${esc(rest.length ? rest[rest.length - 1] : w1)}</div>`;

  const lockups: [string, number, number, (bg: string, fg: string, glow: boolean, img: string) => string][] = [
    ['lockup-horizontal', 2400, 900, (bg, fg, glow, img) => `<div style="position:absolute;inset:0;background:${bg};display:flex;align-items:center;justify-content:center;gap:60px;padding:60px">
        <img src="${img}" style="height:780px;object-fit:contain;${glow ? `filter:drop-shadow(0 0 30px ${c.echo}88)` : ''}">${wordmark(250, fg, glow)}</div>`],
    ['lockup-stacked', 1600, 1800, (bg, fg, glow, img) => `<div style="position:absolute;inset:0;background:${bg};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:40px;text-align:center;padding:60px">
        <img src="${img}" style="height:1100px;object-fit:contain;${glow ? `filter:drop-shadow(0 0 30px ${c.echo}88)` : ''}">${wordmark(210, fg, glow)}</div>`],
  ];
  const markWhite = `data:image/svg+xml;base64,${Buffer.from(markEcho.replace(new RegExp(c.echo, 'gi'), '#ffffff')).toString('base64')}`;
  const markDark = `data:image/svg+xml;base64,${Buffer.from(markEcho.replace(new RegExp(c.echo, 'gi'), c.void)).toString('base64')}`;
  for (const [name, w, h, tpl] of lockups) {
    put(`${name}-dark.png`, await renderHtml(tpl(c.void, '#ffffff', true, poseUri), w, h, { transparent: false }));
    put(`${name}-light.png`, await renderHtml(tpl('#eef7f6', c.void, false, poseUri), w, h, { transparent: false }));
    put(`${name}-transparent.png`, await renderHtml(tpl('transparent', '#ffffff', true, poseUri), w, h));
    put(`${name}-onecolor-white.png`, await renderHtml(tpl('transparent', '#ffffff', false, markWhite), w, h));
    put(`${name}-onecolor-dark.png`, await renderHtml(tpl('transparent', c.void, false, markDark), w, h));
  }

  // stinger: the real frames leading into the pose, a hit, then the lockup holding (1.6 s)
  const sdir = path.join(dir, 'stinger-work');
  fs.mkdirSync(sdir, { recursive: true });
  const lead = cap.frames.filter((x) => x.i <= frame && x.mask?.chagy).slice(-10);
  let k = 0;
  for (const x of lead) {
    const co = await cutout(path.join(cdir, x.file), path.join(cdir, x.mask!.chagy), false);
    const frameImg = await sharp({ create: { width: 1920, height: 1080, channels: 4, background: c.void } })
      .composite([{ input: await sharp(co).resize(900, 900, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer(), gravity: 'center' }]).png().toBuffer();
    fs.writeFileSync(path.join(sdir, `s_${String(k++).padStart(4, '0')}.png`), frameImg);
  }
  const hold = await renderHtml(lockups[0][3](c.void, '#ffffff', true, poseUri).replace('height:780px', 'height:720px'), 1920, 1080, { transparent: false });
  for (let i = 0; i < 38; i++) fs.writeFileSync(path.join(sdir, `s_${String(k++).padStart(4, '0')}.png`), hold);
  const impactAt = lead.length / 24;
  await ffmpeg(['-y', '-framerate', '24', '-i', path.join(sdir, 's_%04d.png'),
    '-vf', `drawbox=x=0:y=0:w=iw:h=ih:color=white@0.5:t=fill:enable='between(t,${impactAt.toFixed(3)},${(impactAt + 0.05).toFixed(3)})',zoompan=z='if(lt(on,${lead.length}),1,1.06-0.06*min(1,(on-${lead.length})/12))':d=1:s=1920x1080:fps=24,format=yuv420p`,
    '-c:v', 'libx264', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.join(dir, 'stinger.mp4')]);
  files.stinger = path.join(dir, 'stinger.mp4');
  fs.rmSync(sdir, { recursive: true, force: true });

  // usage sheet
  const sheet = await renderHtml(`<div style="position:absolute;inset:0;background:#0b1016;color:#d8f6f2;font-family:'Rajdhani';padding:60px">
    <div style="font-family:'Orbitron';font-weight:900;font-size:54px;color:#fff">${esc(brand.name)}: logo usage</div>
    <div style="font-size:26px;margin:10px 0 30px">Wordmark: ${esc(font)}. Pose: real in-game capture ${esc(cap.id)}, frame ${frame} (game ${esc(String(cap.game.commit ?? 'unknown').slice(0, 10))}).</div>
    <div style="display:flex;gap:40px;align-items:flex-end">
      <div style="background:${c.void};padding:${Math.round(brand.logo.clearSpace * 200)}px;outline:3px dashed ${c.amber}"><img src="${dataUri(files['lockup-horizontal-transparent'])}" style="width:640px"></div>
      <div><img src="${dataUri(path.join(dir, 'mark-512.png'))}" style="width:200px;background:${c.void}"><div style="font-size:22px">mark at 200 px</div></div>
      <div><img src="${dataUri(path.join(dir, 'mark-32.png'))}" style="width:32px;background:${c.void}"><div style="font-size:22px">32 px</div></div>
    </div>
    <ul style="font-size:28px;margin-top:40px;line-height:1.5">
      <li>Clear space: ${Math.round(brand.logo.clearSpace * 100)}% of the lockup height on every side (dashed box).</li>
      <li>Minimum size: lockup ${brand.logo.minSizePx.lockup} px wide, mark ${brand.logo.minSizePx.mark} px.</li>
      <li>CHAGY leads the logo. PAKO and the Squirrel have secondary marks and never replace CHAGY.</li>
      <li>Do not recolour the pose, add effects, rotate or stretch. Use the one-colour versions on busy backgrounds.</li>
      <li>Legibility: 32 px ${leg[0].ok ? 'pass' : 'FAIL'} (ink ${(leg[0].ink * 100).toFixed(0)}%, ${leg[0].components} shapes); 512 px ${leg[1].ok ? 'pass' : 'FAIL'}.</li>
    </ul></div>`, 1800, 1200, { transparent: false });
  put('usage-sheet.png', sheet);
  writeJson(path.join(dir, 'logo.json'), { font, captureId, frame, game: cap.game, legibility: leg, files: Object.keys(files), builtAt: new Date().toISOString() });
  return { dir, files, legibility: leg, font, captureId, frame };
}

/** A secondary mark for a supporting character, from its isolated capture. */
export async function buildSecondaryMark(brand: Brand, captureId: string, who: 'pako' | 'hedonistic-squirrel'): Promise<Record<string, string>> {
  const cap = loadCapture(captureId);
  const f = [...cap.frames].reverse().find((x) => x.mask?.[who]);
  if (!f) throw new Error(`No ${who} mask in ${captureId}.`);
  const dir = path.join(LOGO_DIR, 'secondary', who);
  fs.mkdirSync(dir, { recursive: true });
  const cdir = path.join(CAPTURES, cap.id);
  const color = who === 'pako' ? brand.colors.amber : brand.colors.squirrelGold;
  const svg = await silhouette(path.join(cdir, f.mask![who]), color);
  const out: Record<string, string> = {};
  fs.writeFileSync((out.svg = path.join(dir, 'mark.svg')), svg);
  fs.writeFileSync((out.cutout = path.join(dir, 'cutout.png')), await cutout(path.join(cdir, f.file), path.join(cdir, f.mask![who])));
  fs.writeFileSync((out.png = path.join(dir, 'mark-512.png')), await sharp(Buffer.from(svg)).resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer());
  return out;
}

/** The chosen lockup and mark for end cards and kits, if the logo exists. */
export function currentLogo(brand: Brand): { lockup: string | null; mark: string | null; markIcon: string | null } {
  const font = brand.fonts.wordmark ?? brand.fonts.wordmarkOptions[0];
  // an approved logo comes from the committed folder, so every checkout uses the same files;
  // otherwise the latest local build of the chosen (or first) font
  const committed = path.join(APPROVED_LOGO, 'primary');
  const dir = brand.logo.approved && fs.existsSync(path.join(committed, 'logo.json')) ? committed : path.join(LOGO_DIR, font.replace(/\W+/g, '-').toLowerCase());
  const f = (n: string): string | null => (fs.existsSync(path.join(dir, n)) ? path.join(dir, n) : null);
  return { lockup: f('lockup-stacked-transparent.png'), mark: f('mark-512.png'), markIcon: f('mark-icon-512.png') };
}
