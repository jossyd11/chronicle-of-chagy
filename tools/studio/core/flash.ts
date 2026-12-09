/**
 * Photosensitivity check (brief 3.1c.4), after WCAG 2.2 "Three Flashes or Below Threshold".
 *
 * A general flash is a pair of opposing changes in relative luminance of at least 10% of the
 * maximum, where the darker state is below 0.80, over an area of at least 25% of the frame
 * (a conservative stand-in for the 10-degree visual field on a phone held at arm's length).
 * A red flash is a pair of opposing transitions into and out of saturated red over the same area.
 * More than 3 flashes of either kind in any one-second window fails.
 *
 * Input is small decoded frames (RGB, 0..255), so the analyser is pure and testable.
 */

export interface FlashFrame {
  width: number;
  height: number;
  /** RGB bytes, length width * height * 3. */
  rgb: Uint8Array;
}

export interface FlashReport {
  ok: boolean;
  fps: number;
  frames: number;
  maxFlashesPerSecond: number;
  maxRedFlashesPerSecond: number;
  failures: { startSec: number; endSec: number; kind: 'general' | 'red'; count: number }[];
}

const lin = (c: number): number => {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const LUT = Array.from({ length: 256 }, (_, i) => lin(i));

export function relativeLuminance(r: number, g: number, b: number): number {
  return 0.2126 * LUT[r] + 0.7152 * LUT[g] + 0.0722 * LUT[b];
}

/** Saturated red per WCAG: R / (R + G + B) >= 0.8 (on linear values). */
function redness(r: number, g: number, b: number): number {
  const R = LUT[r], G = LUT[g], B = LUT[b];
  const sum = R + G + B;
  if (sum <= 0) return 0;
  const ratio = R / sum;
  return ratio >= 0.8 ? Math.max(0, (R - G - B) * 320) : 0;
}

/**
 * Per frame, the signed direction of a large-area transition (+1 brighter, -1 darker, 0 none).
 * Transitions are measured against the last frame that started a transition (the "extreme"),
 * so a slow ramp still counts once it has moved 10%.
 */
function transitions(frames: FlashFrame[], areaThreshold: number, mode: 'general' | 'red'): number[] {
  const out: number[] = new Array(frames.length).fill(0);
  if (!frames.length) return out;
  const n = frames[0].width * frames[0].height;
  const value = (f: FlashFrame, i: number): number => {
    const r = f.rgb[i * 3], g = f.rgb[i * 3 + 1], b = f.rgb[i * 3 + 2];
    return mode === 'general' ? relativeLuminance(r, g, b) : redness(r, g, b);
  };
  const ref = new Float32Array(n);
  for (let i = 0; i < n; i++) ref[i] = value(frames[0], i);
  for (let k = 1; k < frames.length; k++) {
    let up = 0, down = 0;
    const cur = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const v = value(frames[k], i);
      cur[i] = v;
      const a = ref[i];
      if (mode === 'general') {
        const darker = Math.min(a, v);
        if (Math.abs(v - a) >= 0.1 && darker < 0.8) v > a ? up++ : down++;
      } else if (Math.abs(v - a) >= 20) v > a ? up++ : down++;
    }
    const need = areaThreshold * n;
    if (up >= need || down >= need) {
      out[k] = up >= down ? 1 : -1;
      ref.set(cur);
    } else {
      // pixels that did not take part keep tracking, so slow drifts do not accumulate into a fake flash
      for (let i = 0; i < n; i++) if (Math.abs(cur[i] - ref[i]) < 0.02) ref[i] = cur[i];
    }
  }
  return out;
}

function countFlashes(dirs: number[], fps: number): { max: number; windows: { start: number; end: number; count: number }[] } {
  // a flash = two opposing transitions; record the frame index of each completed pair
  const flashes: number[] = [];
  let last = 0;
  for (let k = 0; k < dirs.length; k++) {
    const d = dirs[k];
    if (!d) continue;
    if (last && d === -last) {
      flashes.push(k);
      last = 0;
    } else last = d;
  }
  const win = Math.max(1, Math.round(fps));
  let max = 0;
  const windows: { start: number; end: number; count: number }[] = [];
  let j = 0;
  for (let i = 0; i < flashes.length; i++) {
    while (flashes[i] - flashes[j] >= win) j++;
    const c = i - j + 1;
    if (c > max) max = c;
    if (c > 3) windows.push({ start: flashes[j], end: flashes[i], count: c });
  }
  return { max, windows };
}

export function analyseFlashes(frames: FlashFrame[], fps: number, areaThreshold = 0.25): FlashReport {
  const g = countFlashes(transitions(frames, areaThreshold, 'general'), fps);
  const r = countFlashes(transitions(frames, areaThreshold, 'red'), fps);
  const merge = (w: { start: number; end: number; count: number }[], kind: 'general' | 'red') => {
    const out: FlashReport['failures'] = [];
    for (const x of w) {
      const prev = out[out.length - 1];
      const s = x.start / fps, e = x.end / fps;
      if (prev && s <= prev.endSec + 1 / fps) {
        prev.endSec = e;
        prev.count = Math.max(prev.count, x.count);
      } else out.push({ startSec: +s.toFixed(3), endSec: +e.toFixed(3), kind, count: x.count });
    }
    return out;
  };
  const failures = [...merge(g.windows, 'general'), ...merge(r.windows, 'red')];
  return { ok: failures.length === 0, fps, frames: frames.length, maxFlashesPerSecond: g.max, maxRedFlashesPerSecond: r.max, failures };
}
