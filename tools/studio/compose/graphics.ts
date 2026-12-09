/**
 * Graphics: encode with quality control and size targets, reframe real captures around the
 * subject, and build kit assets (icon, pfp, banner, card, still) from real frames plus brand
 * templates. Never upscales silently: an enlarged source is reported as `upscaled`.
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { planCrop, type Box } from '../core/reframe.ts';
import type { Brand, SpecAsset } from '../core/types.ts';
import { dataUri, esc, renderHtml } from './templates.ts';

export type ImageFormat = 'png' | 'jpg' | 'webp' | 'gif';

export interface EncodeOptions {
  format: ImageFormat;
  quality?: number;
  /** Fit under this many bytes by lowering quality (jpg/webp) or palette (png/gif). */
  maxBytes?: number | null;
  /** Fill transparency with this colour (for destinations that need an opaque image). */
  flatten?: string | null;
}

export interface Encoded { buffer: Buffer; format: ImageFormat; quality: number | null; bytes: number; fits: boolean }

async function encodeOnce(input: Buffer, format: ImageFormat, quality: number, flatten?: string | null, palette = false): Promise<Buffer> {
  let img = sharp(input);
  if (flatten) img = img.flatten({ background: flatten });
  switch (format) {
    case 'jpg': return img.jpeg({ quality, mozjpeg: true, chromaSubsampling: quality >= 90 ? '4:4:4' : '4:2:0' }).toBuffer();
    case 'webp': return img.webp({ quality, effort: 5 }).toBuffer();
    case 'gif': return img.gif({ colours: Math.max(16, Math.round(2.56 * quality)), effort: 7 }).toBuffer();
    default: return img.png({ compressionLevel: 9, palette, quality: palette ? quality : undefined, effort: 8 }).toBuffer();
  }
}

/** Encodes, and in size-target mode searches for the highest quality that fits. */
export async function encodeImage(input: Buffer, o: EncodeOptions): Promise<Encoded> {
  const q0 = o.quality ?? (o.format === 'png' ? 100 : 92);
  let buf = await encodeOnce(input, o.format, q0, o.flatten);
  if (!o.maxBytes || buf.length <= o.maxBytes) return { buffer: buf, format: o.format, quality: o.format === 'png' ? null : q0, bytes: buf.length, fits: !o.maxBytes || buf.length <= o.maxBytes };
  if (o.format === 'png') {
    // lossless did not fit: try a palette PNG at falling quality
    for (const q of [95, 85, 70, 55]) {
      buf = await encodeOnce(input, 'png', q, o.flatten, true);
      if (buf.length <= o.maxBytes) return { buffer: buf, format: 'png', quality: q, bytes: buf.length, fits: true };
    }
    return { buffer: buf, format: 'png', quality: 55, bytes: buf.length, fits: false };
  }
  let lo = 30, hi = q0, best: Buffer | null = null, bestQ = lo;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const b = await encodeOnce(input, o.format, mid, o.flatten);
    if (b.length <= o.maxBytes) { best = b; bestQ = mid; lo = mid + 1; } else hi = mid - 1;
  }
  if (best) return { buffer: best, format: o.format, quality: bestQ, bytes: best.length, fits: true };
  buf = await encodeOnce(input, o.format, 30, o.flatten);
  return { buffer: buf, format: o.format, quality: 30, bytes: buf.length, fits: buf.length <= o.maxBytes };
}

/** Rough size estimate shown before export (encodes a quarter-size proxy and scales). */
export async function estimateBytes(input: Buffer, width: number, height: number, o: EncodeOptions): Promise<number> {
  const proxy = await sharp(input).resize(Math.max(16, Math.round(width / 2)), Math.max(16, Math.round(height / 2)), { fit: 'cover' }).toBuffer();
  const enc = await encodeOnce(proxy, o.format, o.quality ?? 90, o.flatten);
  return Math.round(enc.length * 3.6);
}

export interface Reframed { buffer: Buffer; upscaled: boolean; upscale: number; subjectCut: number; safeAreaHit: boolean }

/** Crops a real frame to the target aspect around the subject box and resizes (down only, unless allowed). */
export async function reframe(file: string, src: { width: number; height: number }, target: { width: number; height: number }, subject: Box | null, safe?: SpecAsset['safeArea']): Promise<Reframed> {
  const plan = planCrop(src, target, subject, safe);
  const buffer = await sharp(file).extract({ left: plan.left, top: plan.top, width: plan.width, height: plan.height }).resize(target.width, target.height, { kernel: 'lanczos3' }).png().toBuffer();
  return { buffer, upscaled: plan.upscale > 1.01, upscale: plan.upscale, subjectCut: plan.subjectCut, safeAreaHit: plan.safeAreaHit };
}

/** True if the image has any pixel that is not fully opaque. */
export async function hasTransparency(buf: Buffer): Promise<boolean> {
  const m = await sharp(buf).metadata();
  if (!m.hasAlpha) return false;
  const st = await sharp(buf).ensureAlpha().extractChannel(3).stats();
  return st.channels[0].min < 255;
}

/** A transparent cut-out of the subject from a colour frame and its mask. */
export async function cutout(frameFile: string, maskFile: string, trim = true): Promise<Buffer> {
  const { width, height } = await sharp(frameFile).metadata();
  // Build RGBA by hand: in sharp, removeAlpha() runs after joinChannel() in the same pipeline and
  // strips the joined alpha, so the "cut-out" came out opaque.
  const W = width!, H = height!;
  const alpha = await sharp(maskFile).resize(W, H).removeAlpha().greyscale().blur(0.6).linear(1.15, -10).extractChannel(0).raw().toBuffer();
  const rgb = await sharp(frameFile).removeAlpha().raw().toBuffer();
  const rgba = Buffer.alloc(W * H * 4);
  for (let i = 0, j = 0, k = 0; i < W * H; i++, j += 3, k += 4) { rgba[k] = rgb[j]; rgba[k + 1] = rgb[j + 1]; rgba[k + 2] = rgb[j + 2]; rgba[k + 3] = alpha[i]; }
  let img = sharp(await sharp(rgba, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer());
  if (trim) img = img.trim({ threshold: 1 });
  return img.png().toBuffer();
}

export interface KitSource {
  /** A real frame (file) and its size and subject box. */
  file: string;
  width: number;
  height: number;
  subject: Box | null;
  /** Optional cut-out of CHAGY (transparent PNG) for treatments. */
  cutoutFile?: string | null;
}

export interface KitAssetResult { buffer: Buffer; format: ImageFormat; width: number; height: number; upscaled: boolean; notes: string[] }

/** Builds one graphic for a spec asset from a real source frame. */
export async function buildGraphic(spec: SpecAsset, src: KitSource, brand: Brand, o: { width: number; height: number; logoMark?: string | null; lockup?: string | null; title?: string; sub?: string; theme?: 'dark' | 'light' }): Promise<KitAssetResult> {
  const { width, height } = o;
  const notes: string[] = [];
  const c = brand.colors;
  const dark = (o.theme ?? 'dark') === 'dark';
  const bg = dark ? c.void : '#eef7f6';
  const fg = dark ? '#ffffff' : c.void;
  const display = brand.fonts.wordmark ?? brand.fonts.display;
  const short = Math.min(width, height);
  let body = '';
  let upscaled = false;
  const tmp = async (b: Buffer): Promise<string> => `data:image/png;base64,${b.toString('base64')}`;

  if (spec.recipe === 'icon' || spec.recipe === 'pfp') {
    // CHAGY close-up: crop around the top of the subject box (head and shoulders)
    let face: string;
    if (src.cutoutFile && fs.existsSync(src.cutoutFile)) face = dataUri(src.cutoutFile);
    else {
      const s = src.subject;
      const head = s ? { x0: s.x0, y0: s.y0, x1: s.x1, y1: s.y0 + (s.y1 - s.y0) * 0.55 } : null;
      const r = await reframe(src.file, src, { width, height }, head);
      upscaled = r.upscaled;
      face = await tmp(r.buffer);
    }
    const mark = o.logoMark && spec.recipe === 'icon' && fs.existsSync(o.logoMark) ? dataUri(o.logoMark) : null;
    const inset = spec.safeArea ? Math.max(spec.safeArea.left, spec.safeArea.top) : 0.08;
    const img = mark ?? face;
    const cover = !mark && !src.cutoutFile;
    body = `<div style="position:absolute;inset:0;background:radial-gradient(circle at 50% 40%, #0f2a33 0%, ${bg} 72%)"></div>
      <img src="${img}" style="position:absolute;${cover ? 'inset:0;width:100%;height:100%;object-fit:cover' : `left:${inset * 100}%;top:${inset * 100}%;width:${(1 - 2 * inset) * 100}%;height:${(1 - 2 * inset) * 100}%;object-fit:contain;filter:drop-shadow(0 0 ${Math.round(short * 0.03)}px ${c.echo})`}">
      <div style="position:absolute;inset:0;box-shadow:inset 0 0 ${Math.round(short * 0.12)}px ${c.teal}55"></div>`;
  } else if (spec.recipe === 'banner' || spec.recipe === 'card') {
    // the real frame fills the canvas; CHAGY is kept in the right half, text sits left in the safe area
    const s = src.subject;
    const shifted = s ? { x0: s.x0 - (s.x1 - s.x0) * 0.9, y0: s.y0, x1: s.x1, y1: s.y1 } : null;
    const r = await reframe(src.file, src, { width, height }, shifted, spec.safeArea);
    upscaled = r.upscaled;
    if (r.subjectCut > 0.1) notes.push(`${(r.subjectCut * 100).toFixed(0)}% of CHAGY falls outside this crop.`);
    const sa = spec.safeArea ?? { top: 0.08, right: 0.06, bottom: 0.08, left: 0.06 };
    const lock = o.lockup && fs.existsSync(o.lockup) ? dataUri(o.lockup) : null;
    const title = o.title ?? brand.name;
    const sub = o.sub ?? brand.tagline;
    const tSize = Math.round(Math.min(height * 0.16, width * 0.06));
    body = `<img src="${await tmp(r.buffer)}" style="position:absolute;inset:0;width:100%;height:100%">
      <div style="position:absolute;inset:0;background:linear-gradient(90deg, ${bg}ee 0%, ${bg}99 38%, ${bg}00 62%)"></div>
      <div style="position:absolute;left:${sa.left * 100}%;top:${sa.top * 100}%;bottom:${sa.bottom * 100}%;width:${(0.55 - sa.left) * 100}%;display:flex;flex-direction:column;justify-content:center;gap:${Math.round(tSize * 0.25)}px">
        ${lock ? `<img src="${lock}" style="max-width:100%;max-height:${spec.recipe === 'banner' ? 60 : 45}%;object-fit:contain;object-position:left center">` : `<div style="font-family:'${display}';font-weight:900;font-size:${tSize}px;line-height:1.02;color:${fg};text-shadow:0 0 ${Math.round(tSize * 0.25)}px ${c.echo}aa;text-transform:uppercase">${esc(title)}</div>`}
        ${sub ? `<div style="font-family:'${brand.fonts.body}';font-weight:700;font-size:${Math.round(tSize * 0.36)}px;line-height:1.2;color:${dark ? c.ink : c.void}">${esc(sub)}</div>` : ''}
      </div>`;
  } else {
    // still: the real frame, reframed only
    const r = await reframe(src.file, src, { width, height }, src.subject, spec.safeArea);
    if (r.subjectCut > 0.1) notes.push(`${(r.subjectCut * 100).toFixed(0)}% of CHAGY falls outside this crop.`);
    return { buffer: r.buffer, format: 'png', width, height, upscaled: r.upscaled, notes };
  }
  const png = await renderHtml(body, width, height, { transparent: false });
  if (upscaled) notes.push('Source frame is smaller than this asset: re-render the shot at this size.');
  return { buffer: png, format: 'png', width, height, upscaled, notes };
}

export async function writeBuffer(file: string, buf: Buffer): Promise<number> {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buf);
  return buf.length;
}
