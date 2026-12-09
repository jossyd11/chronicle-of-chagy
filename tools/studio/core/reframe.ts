/** Aspect ratios, frame-size guards and focus-point reframing (brief 3.1b format engine). */

export const RATIO_PRESETS = ['1:1', '4:5', '3:4', '9:16', '16:9', '21:9', '3:1', '2:1'] as const;

export const SIZE_LIMITS = { min: 16, max: 8192 };

export function parseRatio(r: string): number {
  const m = /^\s*(\d+(?:\.\d+)?)\s*[:x/]\s*(\d+(?:\.\d+)?)\s*$/.exec(r);
  if (!m) throw new Error(`Bad aspect ratio "${r}". Use W:H, e.g. 16:9.`);
  const w = Number(m[1]), h = Number(m[2]);
  if (!(w > 0 && h > 0)) throw new Error(`Bad aspect ratio "${r}".`);
  return w / h;
}

/** Validates a frame size against the guards; returns integers. */
export function clampSize(w: number, h: number, limits = SIZE_LIMITS): { width: number; height: number } {
  const width = Math.round(w), height = Math.round(h);
  for (const [k, v] of [['width', width], ['height', height]] as const) {
    if (!Number.isFinite(v) || v < limits.min || v > limits.max) throw new Error(`${k} ${v}px is outside ${limits.min} to ${limits.max}px.`);
  }
  return { width, height };
}

/** A size for a ratio from a long edge, rounded to even pixels (H.264 needs even sizes). */
export function sizeForRatio(ratio: string, longEdge: number): { width: number; height: number } {
  const r = parseRatio(ratio);
  const even = (n: number): number => Math.max(2, Math.round(n / 2) * 2);
  return r >= 1 ? { width: even(longEdge), height: even(longEdge / r) } : { width: even(longEdge * r), height: even(longEdge) };
}

export interface Box { x0: number; y0: number; x1: number; y1: number }

export interface CropPlan {
  left: number;
  top: number;
  width: number;
  height: number;
  /** The output would need more pixels than the source has (an upscale). Never done silently. */
  upscale: number;
  /** Part of the subject box cut off by the crop, 0..1. */
  subjectCut: number;
  /** Subject box clashes with the safe area of the target. */
  safeAreaHit: boolean;
}

/**
 * Picks the largest crop of `src` with the target aspect that keeps the subject box centred as
 * far as the frame allows. `safe` insets are fractions of the target frame.
 */
export function planCrop(
  src: { width: number; height: number },
  target: { width: number; height: number },
  subject: Box | null,
  safe?: { top: number; right: number; bottom: number; left: number } | null,
): CropPlan {
  const ar = target.width / target.height;
  let cw = src.width, ch = Math.round(src.width / ar);
  if (ch > src.height) { ch = src.height; cw = Math.round(src.height * ar); }
  const cx = subject ? (subject.x0 + subject.x1) / 2 : src.width / 2;
  const cy = subject ? (subject.y0 + subject.y1) / 2 : src.height / 2;
  const left = Math.round(Math.min(Math.max(0, cx - cw / 2), src.width - cw));
  const top = Math.round(Math.min(Math.max(0, cy - ch / 2), src.height - ch));
  let subjectCut = 0;
  let safeAreaHit = false;
  if (subject) {
    const sw = Math.max(1, subject.x1 - subject.x0), sh = Math.max(1, subject.y1 - subject.y0);
    const ix = Math.max(0, Math.min(subject.x1, left + cw) - Math.max(subject.x0, left));
    const iy = Math.max(0, Math.min(subject.y1, top + ch) - Math.max(subject.y0, top));
    subjectCut = 1 - (ix * iy) / (sw * sh);
    if (safe) {
      const sx0 = left + safe.left * cw, sx1 = left + cw - safe.right * cw;
      const sy0 = top + safe.top * ch, sy1 = top + ch - safe.bottom * ch;
      safeAreaHit = subject.x0 < sx0 || subject.x1 > sx1 || subject.y0 < sy0 || subject.y1 > sy1;
    }
  }
  const upscale = Math.max(target.width / cw, target.height / ch);
  return { left, top, width: cw, height: ch, upscale: +upscale.toFixed(3), subjectCut: +subjectCut.toFixed(3), safeAreaHit };
}

/** Merges per-frame subject boxes into one box that holds the subject for a whole clip. */
export function unionBoxes(boxes: (Box | null | undefined)[]): Box | null {
  let out: Box | null = null;
  for (const b of boxes) {
    if (!b) continue;
    out = out ? { x0: Math.min(out.x0, b.x0), y0: Math.min(out.y0, b.y0), x1: Math.max(out.x1, b.x1), y1: Math.max(out.y1, b.y1) } : { ...b };
  }
  return out;
}
