/**
 * Preflight validator (brief 3.1b.7). Checks rendered files against a destination preset before
 * export. Any failure blocks that destination's pack. Pure: the server measures the files and
 * passes the measurements in.
 */
import type { SpecAsset, SpecPreset } from './types';

export interface MeasuredFile {
  file: string;
  /** Spec asset kind this file is for. */
  kind: string;
  format: string;
  width: number;
  height: number;
  bytes: number;
  durationSec?: number | null;
  /** True when the file has an alpha channel with any pixel below fully opaque. */
  hasTransparency?: boolean;
  /** Flash analyser result for videos. */
  flashOk?: boolean | null;
  flashDetail?: string;
  /** Caption checks for videos with captions. */
  captionContrast?: number | null;
  captionHeightFraction?: number | null;
  upscaled?: boolean;
  text?: string;
  /** Share of pixels that are pure black (luma < 4). A real game frame is never mostly pure black. */
  blackShare?: number | null;
}

/** Above this share of pure-black pixels a still is treated as a blank or broken capture. */
export const MAX_BLACK_SHARE = 0.6;

export interface PreflightIssue {
  file?: string;
  kind: string;
  rule: string;
  message: string;
}

export interface PreflightResult {
  presetId: string;
  ok: boolean;
  issues: PreflightIssue[];
  checklist: { kind: string; name: string; required: number; max: number; have: number; ok: boolean }[];
}

const normFormat = (f: string): string => {
  const x = f.toLowerCase().replace(/^\./, '');
  return x === 'jpeg' ? 'jpg' : x;
};

const MIN_CAPTION_CONTRAST = 4.5;
const MIN_CAPTION_HEIGHT = 0.03;

export function preflight(preset: SpecPreset, files: MeasuredFile[]): PreflightResult {
  const issues: PreflightIssue[] = [];
  const checklist: PreflightResult['checklist'] = [];
  for (const spec of preset.assets) {
    const mine = files.filter((f) => f.kind === spec.kind);
    const min = spec.countMin ?? 1;
    const max = spec.countMax ?? Math.max(1, min);
    checklist.push({ kind: spec.kind, name: spec.name, required: min, max, have: mine.length, ok: mine.length >= min && mine.length <= max });
    if (mine.length < min) issues.push({ kind: spec.kind, rule: 'count', message: `${spec.name}: ${mine.length} of at least ${min} required.` });
    if (mine.length > max) issues.push({ kind: spec.kind, rule: 'count', message: `${spec.name}: ${mine.length}, at most ${max} allowed.` });
    mine.forEach((f) => issues.push(...checkFile(spec, f)));
    if (spec.matchFirst && mine.length > 1) {
      const first = mine[0];
      const fr = first.width / first.height;
      const okFirst = Math.abs(fr - 9 / 16) < 0.01 || Math.abs(fr - 16 / 9) < 0.01;
      if (!okFirst) issues.push({ file: first.file, kind: spec.kind, rule: 'orientation', message: `${spec.name}: the first item must be 9:16 or 16:9 (is ${first.width}x${first.height}).` });
      for (const f of mine.slice(1)) {
        if (f.width !== first.width || f.height !== first.height) {
          issues.push({ file: f.file, kind: spec.kind, rule: 'match-first', message: `${f.file} is ${f.width}x${f.height}; every preview must match the first (${first.width}x${first.height}).` });
        }
      }
    }
  }
  return { presetId: preset.id, ok: issues.length === 0, issues, checklist };
}

export function checkFile(spec: SpecAsset, f: MeasuredFile): PreflightIssue[] {
  const out: PreflightIssue[] = [];
  const add = (rule: string, message: string): void => { out.push({ file: f.file, kind: spec.kind, rule, message }); };
  const fmt = normFormat(f.format);
  if (spec.recipe === 'text') {
    if (spec.textLimit && (f.text ?? '').length > spec.textLimit) add('text-length', `${spec.name}: ${(f.text ?? '').length} characters, the limit is ${spec.textLimit}.`);
    if (!(f.text ?? '').trim()) add('text-empty', `${spec.name} is empty.`);
    return out;
  }
  if (spec.format.length && !spec.format.map(normFormat).includes(fmt)) add('format', `${f.file}: format ${fmt}, allowed ${spec.format.join(', ')}.`);
  if (spec.width && spec.height && (f.width !== spec.width || f.height !== spec.height)) add('dimensions', `${f.file}: ${f.width}x${f.height}, required ${spec.width}x${spec.height}.`);
  if (spec.aspect && !(spec.width && spec.height)) {
    const [a, b] = spec.aspect.split(':').map(Number);
    if (a && b && Math.abs(f.width / f.height - a / b) > 0.01) add('aspect', `${f.file}: aspect ${(f.width / f.height).toFixed(3)}, required ${spec.aspect}.`);
  }
  if (spec.minWidth && f.width < spec.minWidth) add('min-size', `${f.file}: width ${f.width} is under the recommended ${spec.minWidth}.`);
  if (spec.minHeight && f.height < spec.minHeight) add('min-size', `${f.file}: height ${f.height} is under the recommended ${spec.minHeight}.`);
  const limit = fmt === 'mp4' && spec.maxBytesVideo ? spec.maxBytesVideo : spec.maxBytes;
  if (limit && f.bytes > limit) add('file-size', `${f.file}: ${(f.bytes / 1e6).toFixed(2)} MB, the limit is ${(limit / 1e6).toFixed(2)} MB.`);
  if (spec.maxDurationSec && (f.durationSec ?? 0) > spec.maxDurationSec) add('duration', `${f.file}: ${f.durationSec?.toFixed(1)} s, the limit is ${spec.maxDurationSec} s.`);
  if (spec.opaque && f.hasTransparency) add('transparency', `${f.file} has transparent pixels; this destination needs a solid background.`);
  if (f.blackShare != null && f.blackShare > MAX_BLACK_SHARE) add('blank-frame', `${f.file}: ${(f.blackShare * 100).toFixed(0)}% of the image is pure black, which looks like a blank or broken capture.`);
  if (f.upscaled) add('upscale', `${f.file} was enlarged from a smaller source. Re-render at the target size instead.`);
  if (f.flashOk === false) add('flash', `${f.file} fails the photosensitivity check${f.flashDetail ? `: ${f.flashDetail}` : ''}.`);
  if (f.captionContrast !== undefined && f.captionContrast !== null && f.captionContrast < MIN_CAPTION_CONTRAST) add('caption-contrast', `${f.file}: caption contrast ${f.captionContrast.toFixed(1)}:1, needs ${MIN_CAPTION_CONTRAST}:1.`);
  if (f.captionHeightFraction !== undefined && f.captionHeightFraction !== null && f.captionHeightFraction < MIN_CAPTION_HEIGHT) add('caption-size', `${f.file}: caption text is ${(f.captionHeightFraction * 100).toFixed(1)}% of the frame height, needs ${MIN_CAPTION_HEIGHT * 100}%.`);
  return out;
}

/** WCAG contrast ratio of two hex colours. */
export function contrastRatio(a: string, b: string): number {
  const L = (hex: string): number => {
    const h = hex.replace('#', '');
    const v = h.length === 3 ? h.split('').map((c) => parseInt(c + c, 16)) : [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    const lin = (c: number): number => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * lin(v[0]) + 0.7152 * lin(v[1]) + 0.0722 * lin(v[2]);
  };
  const x = L(a), y = L(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
