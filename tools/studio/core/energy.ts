/**
 * "Energy and polish" report for a composed video (brief 3.1c.5). Built from the timeline and
 * the capture measurements (where CHAGY is on screen per frame), plus the flash and loudness
 * results measured on the final file.
 */
import type { Timeline } from './types';

export interface FrameMeasure {
  t: number;
  cast: Record<string, { area: number; inFrame: boolean; maskArea?: number } | null>;
}

export interface EnergyInput {
  timeline: Timeline;
  /** Per clip, the measurements of the frames used (same order as timeline.clips). */
  clipFrames: FrameMeasure[][];
  flash?: { ok: boolean; maxFlashesPerSecond: number; failures: unknown[] } | null;
  loudness?: { integrated: number; truePeak: number } | null;
  minChagyShare?: number;
  supportingIds?: string[];
  leadId?: string;
}

export interface EnergyCheck {
  name: string;
  ok: boolean;
  value: string;
  target: string;
}

export interface EnergyReport {
  ok: boolean;
  durationSec: number;
  cuts: number;
  avgShotSec: number;
  chagyOnScreen: number;
  supportCoverage: Record<string, number>;
  checks: EnergyCheck[];
}

export function energyReport(input: EnergyInput): EnergyReport {
  const tl = input.timeline;
  const lead = input.leadId ?? 'chagy';
  const durations = tl.clips.map((c) => Math.max(0, c.out - c.in));
  const total = durations.reduce((a, b) => a + b, 0);
  const cuts = Math.max(0, tl.clips.length - 1);
  const avgShot = tl.clips.length ? total / tl.clips.length : 0;
  const all = input.clipFrames.flat();
  /** Visible in a frame: the exact mask share when measured, else the projected box. */
  const visible = (f: FrameMeasure, id: string): boolean => {
    const c = f.cast[id];
    if (!c?.inFrame) return false;
    return c.maskArea !== undefined ? c.maskArea > 0.002 : c.area > 0.002;
  };
  const share = (id: string): number => (all.length ? all.filter((f) => visible(f, id)).length / all.length : 0);
  const chagy = share(lead);
  const support: Record<string, number> = {};
  for (const id of input.supportingIds ?? []) support[id] = share(id);

  // hook: something happens in the first 2 s, an overlay starts and the lead is on screen
  let tAcc = 0;
  const firstTwo: FrameMeasure[] = [];
  tl.clips.forEach((c, i) => {
    const frames = input.clipFrames[i] ?? [];
    for (const f of frames) {
      const at = tAcc + (f.t - c.in);
      if (at <= 2 && f.t >= c.in && f.t <= c.out) firstTwo.push(f);
    }
    tAcc += c.out - c.in;
  });
  const leadInHook = firstTwo.some((f) => f.cast[lead]?.inFrame);
  const overlayInHook = tl.overlays.some((o) => o.start < 2) || tl.captions.some((c) => c.start < 2);
  const firstCutAt = durations[0] ?? 0;
  const hookOk = leadInHook && (overlayInHook || firstCutAt <= 2);
  const heroMoment = tl.clips.some((c) => c.hero);
  const short = total <= 35;
  const minCut = 0.4, maxCut = short ? 2.0 : 4.0;
  const minShare = input.minChagyShare ?? 0.6;

  const checks: EnergyCheck[] = [
    { name: 'Hook in first 2 s', ok: hookOk, value: `${leadInHook ? 'CHAGY on screen' : 'CHAGY not seen'}, ${overlayInHook ? 'text' : 'no text'}, first cut ${firstCutAt.toFixed(2)} s`, target: 'CHAGY on screen plus text or a cut before 2 s' },
    { name: 'Cut density', ok: tl.clips.length <= 1 ? total <= maxCut * 2 : avgShot >= minCut && avgShot <= maxCut, value: `${cuts} cuts, ${avgShot.toFixed(2)} s average shot`, target: `${minCut} to ${maxCut} s per shot` },
    { name: 'Hero moment', ok: heroMoment, value: heroMoment ? 'present' : 'none marked', target: 'one clip marked hero (finisher, pose held)' },
    { name: 'CHAGY on-screen share', ok: chagy >= minShare, value: `${(chagy * 100).toFixed(0)}% of frames`, target: `at least ${(minShare * 100).toFixed(0)}%` },
    { name: 'End card / CTA', ok: tl.overlays.some((o) => o.type === 'endCard'), value: tl.overlays.some((o) => o.type === 'endCard') ? 'present' : 'missing', target: 'end card with CTA' },
    { name: 'Resolution', ok: Math.min(tl.width, tl.height) >= 720, value: `${tl.width}x${tl.height}`, target: 'short edge at least 720 px (1080 recommended)' },
  ];
  if (input.flash) checks.push({ name: 'Flash check', ok: input.flash.ok, value: `max ${input.flash.maxFlashesPerSecond} flashes/s`, target: 'at most 3 per second' });
  if (input.loudness) {
    const ok = Math.abs(input.loudness.integrated - -14) <= 1.5 && input.loudness.truePeak <= -1;
    checks.push({ name: 'Loudness', ok, value: `${input.loudness.integrated.toFixed(1)} LUFS, peak ${input.loudness.truePeak.toFixed(1)} dBTP`, target: '-14 LUFS ±1.5, peak ≤ -1 dBTP' });
  }
  for (const [id, s] of Object.entries(support)) checks.push({ name: `${id} coverage`, ok: true, value: `${(s * 100).toFixed(0)}% of frames`, target: 'informational (campaign minimum is per asset)' });
  return { ok: checks.every((c) => c.ok), durationSec: +total.toFixed(2), cuts, avgShotSec: +avgShot.toFixed(2), chagyOnScreen: +chagy.toFixed(3), supportCoverage: support, checks };
}
