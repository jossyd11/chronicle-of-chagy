/**
 * Brand Asset Studio: renders a destination kit from a spec preset (all required assets, right
 * counts and names), measures every file, runs preflight, and zips the pack with a checklist and
 * provenance. Real frames are re-rendered at each asset's size (never upscaled). Also the
 * format engine's single-asset render: any ratio, any size, 1x to 4x, any format, size target.
 */
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import sharp from 'sharp';
import { preflight, type MeasuredFile, type PreflightResult } from '../core/preflight.ts';
import { clampSize, parseRatio } from '../core/reframe.ts';
import type { Brand, Provenance, Shot, SpecAsset, SpecPreset } from '../core/types.ts';
import { director, type CaptureMeta } from '../capture/director.ts';
import { encodeImage, buildGraphic, cutout, hasTransparency, type ImageFormat } from '../compose/graphics.ts';
import { flashCheck, probe } from '../compose/ffmpeg.ts';
import { currentLogo } from '../compose/logo.ts';
import { composeVideo } from '../compose/video.ts';
import { closeTemplates } from '../compose/templates.ts';
import { brand as loadBrand, facts, shot as loadShot, shots as allShots, spec as loadSpec, style as loadStyle } from '../content/context.ts';
import { storeListing } from '../content/offline.ts';
import { buildTimeline, DEFAULT_BRIEF } from '../content/planner.ts';
import { CAPTURES, EXPORTS, safeId, writeJson } from './paths.ts';

type Ctx = { progress: (p: number, m?: string) => void; log: (l: string) => void };

const fmtOf = (spec: SpecAsset, override?: string): ImageFormat => {
  const want = (override ?? spec.format.find((f) => f !== 'mp4') ?? 'png').toLowerCase();
  return (want === 'jpeg' ? 'jpg' : want) as ImageFormat;
};

/** Shots used per recipe: heroes for identity assets, a story-ordered set for previews. */
function pickShots(recipe: SpecAsset['recipe'], count: number, b: Brand): Shot[] {
  const ok = allShots().filter((s) => s.kind !== 'isolated' && !(s.requires ?? []).some((r) => r.startsWith('planned')) && s.cast.every((c) => b.cast.find((m) => m.id === c.id)?.status === 'available'));
  const by = (tag: string): Shot[] => ok.filter((s) => s.tags?.includes(tag));
  if (recipe === 'icon' || recipe === 'pfp') return [by('pfp')[0] ?? by('hero')[0] ?? ok[0]];
  if (recipe === 'banner' || recipe === 'card') return [by('key-art')[0] ?? ok[0]];
  const order = ['hook', 'combat', 'echo', 'ensemble', 'vehicle', 'storm', 'pako', 'scenery', 'fire', 'winter'];
  const seq: Shot[] = [];
  for (const t of order) for (const s of by(t)) if (!seq.includes(s)) seq.push(s);
  return seq.slice(0, count);
}

const heroT = (s: Shot): number => s.beats?.find((b) => b.hero)?.t ?? Math.min(1.5, s.durationSec / 2);

async function renderFrame(s: Shot, w: number, h: number, hud: boolean, masks: string[], ctx: Ctx, extra: { width: number; height: number }[] = []): Promise<CaptureMeta> {
  ctx.log(`capturing ${s.id} at ${w}x${h}${hud ? ' (HUD on)' : ''}`);
  return director().capture(s, { width: w, height: h, fps: 30, format: 'png', hud, masks, stillsAt: [heroT(s)], extraSizes: extra, label: 'kit' });
}

export interface KitOptions {
  specId: string;
  hud?: boolean;
  theme?: 'dark' | 'light';
  /** Number of preview items to render as video (rest are screenshots). */
  previewVideos?: number;
  formatOverride?: Record<string, string>;
  /** Text fields (store copy); default from the offline writer. */
  text?: Record<string, string>;
}

export interface KitResult {
  id: string;
  specId: string;
  dir: string;
  files: { kind: string; file: string; bytes: number; width: number; height: number; notes: string[] }[];
  preflight: PreflightResult;
  zip: string | null;
}

export async function renderKit(o: KitOptions, ctx: Ctx): Promise<KitResult> {
  const preset: SpecPreset = loadSpec(o.specId);
  const b = loadBrand();
  const id = safeId(`kit-${preset.id}-${Date.now().toString(36)}`);
  const dir = path.join(EXPORTS, id);
  fs.mkdirSync(dir, { recursive: true });
  const logo = currentLogo(b);
  const measured: MeasuredFile[] = [];
  const files: KitResult['files'] = [];
  const provs: Provenance[] = [];
  const texts = { ...storeListing(b, facts()), ...(o.text ?? {}) };
  const assets = preset.assets;
  let step = 0;
  const total = assets.reduce((a, s) => a + (s.recipe === 'text' ? 0 : s.countMin ?? 1), 0) || 1;

  for (const spec of assets) {
    if (spec.recipe === 'text') {
      const t = texts[spec.kind] ?? '';
      fs.writeFileSync(path.join(dir, `${spec.kind}.txt`), t);
      measured.push({ file: `${spec.kind}.txt`, kind: spec.kind, format: 'txt', width: 0, height: 0, bytes: Buffer.byteLength(t), text: t });
      continue;
    }
    const count = spec.countMin ?? 1;
    const list = pickShots(spec.recipe, count, b);
    const w = spec.width ?? 1920, h = spec.height ?? 1080;
    const videos = spec.format.includes('mp4') ? Math.min(o.previewVideos ?? 0, count) : 0;
    for (let k = 0; k < count; k++) {
      const s = list[k % Math.max(1, list.length)];
      if (!s) break;
      ctx.progress(step++ / total, `${spec.name} ${k + 1}/${count}`);
      const name = `${spec.kind}${count > 1 ? `-${String(k + 1).padStart(2, '0')}` : ''}`;
      const notes: string[] = [];
      if (k < videos) {
        // a short real-gameplay preview video at the gallery's size
        const cap = await director().capture(s, { width: spec.videoWidth ?? w, height: spec.videoHeight ?? h, fps: 30, format: 'jpg', masks: ['chagy'], label: 'kit-video' });
        const style = loadStyle('ad-safe');
        const tl = buildTimeline({ key: name, name, aspect: w >= h ? '16:9' : '9:16', lengthSec: Math.min(8, s.durationSec + 2), kind: 'ad', shotIds: [s.id], hook: s.name }, () => ({ id: cap.id, durationSec: cap.frames.length / cap.fps, shot: s }), { ...DEFAULT_BRIEF, landscape: { width: w, height: h }, portrait: { width: w, height: h } }, style, b);
        const r = await composeVideo(tl, { brand: b, style, logoFile: logo.lockup, maxBytes: spec.maxBytesVideo ?? spec.maxBytes ?? null, outName: `${id}-${name}` });
        const dst = path.join(dir, `${name}.mp4`);
        fs.copyFileSync(r.file, dst);
        measured.push({ file: `${name}.mp4`, kind: spec.kind, format: 'mp4', width: r.width, height: r.height, bytes: r.bytes, durationSec: r.durationSec, flashOk: r.flash.ok, captionContrast: r.captionContrast, captionHeightFraction: r.captionHeightFraction });
        files.push({ kind: spec.kind, file: dst, bytes: r.bytes, width: r.width, height: r.height, notes: r.warnings });
        provs.push({ ...JSON.parse(fs.readFileSync(r.provenanceFile, 'utf8')), file: `${name}.mp4` });
        continue;
      }
      const hud = spec.recipe === 'still' ? o.hud ?? false : false;
      const cap = await renderFrame(s, w, h, hud, ['chagy'], ctx);
      const f = cap.frames[0];
      const frameFile = path.join(CAPTURES, cap.id, f.file);
      let cut: string | null = null;
      if ((spec.recipe === 'icon' || spec.recipe === 'pfp') && f.mask?.chagy) {
        cut = path.join(CAPTURES, cap.id, 'cutout.png');
        fs.writeFileSync(cut, await cutout(frameFile, path.join(CAPTURES, cap.id, f.mask.chagy)));
      }
      const g = await buildGraphic(spec, { file: frameFile, width: cap.width, height: cap.height, subject: f.cast.chagy, cutoutFile: cut }, b, { width: w, height: h, logoMark: logo.markIcon, lockup: logo.lockup, theme: o.theme });
      notes.push(...g.notes);
      const fmt = fmtOf(spec, o.formatOverride?.[spec.kind]);
      const enc = await encodeImage(g.buffer, { format: fmt, maxBytes: spec.maxBytes ?? null, flatten: spec.opaque ? b.colors.void : null });
      if (!enc.fits) notes.push(`Could not fit ${(spec.maxBytes! / 1e6).toFixed(1)} MB.`);
      const dst = path.join(dir, `${name}.${fmt}`);
      fs.writeFileSync(dst, enc.buffer);
      const meta = await sharp(enc.buffer).metadata();
      measured.push({ file: `${name}.${fmt}`, kind: spec.kind, format: fmt, width: meta.width ?? 0, height: meta.height ?? 0, bytes: enc.bytes, hasTransparency: await hasTransparency(enc.buffer), upscaled: g.upscaled, blackShare: spec.recipe === 'still' ? await blackShare(enc.buffer) : null });
      files.push({ kind: spec.kind, file: dst, bytes: enc.bytes, width: meta.width ?? 0, height: meta.height ?? 0, notes });
      provs.push({
        tool: 'chagy-studio', toolVersion: '1.0.0', file: `${name}.${fmt}`, kind: spec.recipe, createdAt: new Date().toISOString(), capturedFromGame: true,
        game: { repo: 'jossyd11/chronicle-of-chagy', commit: cap.game.commit, build: cap.game.builtAt },
        shots: [{ id: s.id, seed: s.seed, captureId: cap.id, scene: s.locationName ?? JSON.stringify(s.location ?? null), settings: { width: cap.width, height: cap.height, hud: cap.hud, t: f.t } }],
        assets: [], text: null, style: null, approval: null, notes: [`preset ${preset.id} (${preset.status}${preset.verifiedOn ? `, verified ${preset.verifiedOn}` : ''})`, ...notes],
      });
    }
  }
  await closeTemplates();
  const pf = preflight(preset, measured);
  writeJson(path.join(dir, 'preflight.json'), pf);
  writeJson(path.join(dir, 'provenance.json'), provs);
  const checklist = [`# ${preset.name}`, `Preset status: ${preset.status}${preset.verifiedOn ? `, verified ${preset.verifiedOn}` : ' (limits not verified)'}${preset.sourceUrl ? `, source ${preset.sourceUrl}` : ''}`, '',
    ...pf.checklist.map((c) => `- [${c.ok ? 'x' : ' '}] ${c.name}: ${c.have} of ${c.required}${c.max > c.required ? ` to ${c.max}` : ''}`), '',
    pf.ok ? 'Preflight: PASS' : `Preflight: FAIL\n${pf.issues.map((i) => `- ${i.message}`).join('\n')}`, '', preset.notes ?? ''].join('\n');
  fs.writeFileSync(path.join(dir, 'CHECKLIST.md'), checklist);
  let zip: string | null = null;
  if (pf.ok) {
    const z = new JSZip();
    for (const f of fs.readdirSync(dir)) z.file(f, fs.readFileSync(path.join(dir, f)));
    zip = path.join(EXPORTS, `${id}.zip`);
    fs.writeFileSync(zip, await z.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
  }
  ctx.progress(1, pf.ok ? 'preflight passed' : 'preflight failed: export blocked');
  return { id, specId: preset.id, dir, files, preflight: pf, zip };
}

/** Share of pure-black pixels (luma < 4), measured on a small greyscale copy. */
async function blackShare(buf: Buffer): Promise<number> {
  const { data } = await sharp(buf).flatten({ background: '#ffffff' }).greyscale().resize(256, 256, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
  let n = 0;
  for (const v of data) if (v < 4) n++;
  return n / data.length;
}

export interface CustomRender {
  shotId: string;
  t?: number;
  ratio?: string;
  width?: number;
  height?: number;
  scale?: 1 | 2 | 3 | 4;
  format: ImageFormat;
  quality?: number;
  maxBytes?: number | null;
  hud?: boolean;
  opaque?: boolean;
}

/** Format engine: one shot re-rendered at any ratio and size, 1x to 4x (rendered, not upscaled). */
export async function renderCustom(r: CustomRender, ctx: Ctx): Promise<{ file: string; width: number; height: number; bytes: number; quality: number | null; fits: boolean; subjectInFrame: boolean; subjectCut: number }> {
  const s = loadShot(r.shotId);
  let w = r.width ?? 1920, h = r.height ?? 1080;
  if (r.ratio && !(r.width && r.height)) {
    const ar = parseRatio(r.ratio);
    if (r.width) h = Math.round(r.width / ar);
    else if (r.height) w = Math.round(r.height * ar);
    else if (ar >= 1) { w = 1920; h = Math.round(1920 / ar); } else { h = 1920; w = Math.round(1920 * ar); }
  }
  const scale = r.scale ?? 1;
  const size = clampSize(w * scale, h * scale);
  const cap = await director().capture(s, { width: size.width, height: size.height, fps: 30, format: 'png', hud: r.hud ?? false, masks: ['chagy'], stillsAt: [r.t ?? heroT(s)], label: 'custom', onProgress: (p, m) => ctx.progress(p * 0.9, m) });
  const f = cap.frames[0];
  const buf = fs.readFileSync(path.join(CAPTURES, cap.id, f.file));
  const b = loadBrand();
  const enc = await encodeImage(buf, { format: r.format, quality: r.quality, maxBytes: r.maxBytes ?? null, flatten: r.opaque ? b.colors.void : null });
  const out = path.join(EXPORTS, 'custom', `${s.id}-${size.width}x${size.height}.${r.format}`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, enc.buffer);
  const box = f.cast.chagy;
  const cutFrac = box ? 1 - (Math.max(0, Math.min(box.x1, size.width) - Math.max(box.x0, 0)) * Math.max(0, Math.min(box.y1, size.height) - Math.max(box.y0, 0))) / Math.max(1, (box.x1 - box.x0) * (box.y1 - box.y0)) : 1;
  writeJson(`${out}.provenance.json`, { tool: 'chagy-studio', file: path.basename(out), capturedFromGame: true, game: cap.game, shots: [{ id: s.id, seed: s.seed, captureId: cap.id, settings: { ...size, scale, hud: cap.hud, t: f.t } }] });
  return { file: out, width: size.width, height: size.height, bytes: enc.bytes, quality: enc.quality, fits: enc.fits, subjectInFrame: !!box?.inFrame, subjectCut: +cutFrac.toFixed(3) };
}

/** Preflight files the owner uploads or picks (measures them first). */
export async function preflightFiles(specId: string, items: { kind: string; file: string }[]): Promise<PreflightResult> {
  const preset = loadSpec(specId);
  const measured: MeasuredFile[] = [];
  for (const it of items) {
    const ext = path.extname(it.file).slice(1).toLowerCase();
    const bytes = fs.statSync(it.file).size;
    if (ext === 'mp4' || ext === 'mov' || ext === 'webm') {
      const p = await probe(it.file);
      const fl = await flashCheck(it.file);
      measured.push({ file: path.basename(it.file), kind: it.kind, format: ext, width: p.width, height: p.height, bytes, durationSec: p.durationSec, flashOk: fl.ok, flashDetail: fl.failures.map((x) => `${x.count} flashes ${x.startSec}s to ${x.endSec}s`).join('; ') });
    } else if (ext === 'txt') {
      const t = fs.readFileSync(it.file, 'utf8');
      measured.push({ file: path.basename(it.file), kind: it.kind, format: 'txt', width: 0, height: 0, bytes, text: t });
    } else {
      const buf = fs.readFileSync(it.file);
      const m = await sharp(buf).metadata();
      measured.push({ file: path.basename(it.file), kind: it.kind, format: ext, width: m.width ?? 0, height: m.height ?? 0, bytes, hasTransparency: await hasTransparency(buf) });
    }
  }
  return preflight(preset, measured);
}
