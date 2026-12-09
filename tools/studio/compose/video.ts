/**
 * Video composer (decision B: own pipeline). Takes a timeline of real captured clips and makes
 * an H.264 MP4: per-aspect reframing around the measured subject, grade and aura from the style
 * pack, impact moments, kinetic titles, burned-in captions, end card, synthesised SFX or cleared
 * music, and loudness normalisation. Then it measures the result (flash check, loudness, energy
 * report) and writes provenance next to the file.
 */
import fs from 'node:fs';
import path from 'node:path';
import { energyReport, type EnergyReport, type FrameMeasure } from '../core/energy.ts';
import { contrastRatio } from '../core/preflight.ts';
import { planCrop, unionBoxes } from '../core/reframe.ts';
import type { Brand, Provenance, StylePack, Timeline } from '../core/types.ts';
import { loadCapture, type CaptureMeta } from '../capture/director.ts';
import { CAPTURES, RENDERS, safeId, writeJson } from '../server/paths.ts';
import { ffmpeg, flashCheck, loudness, probe, sfx } from './ffmpeg.ts';
import { CAPTION_BOX, CAPTION_SCALE, CAPTION_TEXT, captionHtml, dataUri, overlayHtml, renderHtml } from './templates.ts';

export interface ComposeOptions {
  brand: Brand;
  style: StylePack;
  /** Cleared music (file path and licence), or null. */
  music?: { id: string; file: string; license: string } | null;
  /** Logo image for the end card, if the logo system exists. */
  logoFile?: string | null;
  /** Size cap for the output file, bytes. */
  maxBytes?: number | null;
  safe?: { top: number; right: number; bottom: number; left: number };
  /** Soften flashes automatically when the cut fails the flash check (default true). */
  photosafe?: boolean;
  outName?: string;
  onProgress?: (p: number, msg: string) => void;
}

export interface ComposeResult {
  file: string;
  dir: string;
  width: number;
  height: number;
  durationSec: number;
  bytes: number;
  energy: EnergyReport;
  flash: Awaited<ReturnType<typeof flashCheck>>;
  loudness: { integrated: number; truePeak: number } | null;
  captionContrast: number;
  captionHeightFraction: number;
  warnings: string[];
  provenanceFile: string;
}

const even = (n: number): number => Math.max(2, Math.round(n / 2) * 2);

/** Blend of the caption box over a white background (worst case) vs the caption text. */
export function captionContrastWorstCase(): number {
  const m = /rgba\((\d+),(\d+),(\d+),([\d.]+)\)/.exec(CAPTION_BOX)!;
  const a = Number(m[4]);
  const mix = [1, 2, 3].map((i) => Math.round(Number(m[i]) * a + 255 * (1 - a)));
  const hex = `#${mix.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  return contrastRatio(CAPTION_TEXT, hex);
}

async function renderClip(cap: CaptureMeta, clip: Timeline['clips'][number], tl: Timeline, style: StylePack, flashesLeft: { n: number }, out: string, warnings: string[], photosafe: boolean): Promise<FrameMeasure[]> {
  const dir = path.join(CAPTURES, cap.id);
  const fps = tl.fps;
  const startIdx = Math.max(0, Math.round(clip.in * cap.fps));
  const endIdx = Math.min(cap.frames.length - 1, Math.round(clip.out * cap.fps) - 1);
  const frames = cap.frames.filter((f) => f.i >= startIdx && f.i <= endIdx);
  if (!frames.length) throw new Error(`Clip ${cap.id} ${clip.in}-${clip.out}s has no frames.`);
  const n = frames.length;
  const W = tl.width, H = tl.height;
  // reframe: keep the lead's box (over the whole clip) in the crop; never upscale silently
  // the lead's box over the clip, clipped to the captured frame: only what the crop removes counts
  const clip01 = (b: { x0: number; y0: number; x1: number; y1: number } | null | undefined) => (b && (b as { inFrame?: boolean }).inFrame !== false
    ? { x0: Math.max(0, b.x0), y0: Math.max(0, b.y0), x1: Math.min(cap.width, b.x1), y1: Math.min(cap.height, b.y1) } : null);
  const subject = unionBoxes(frames.map((f) => clip01(f.cast.chagy)));
  const onScreen = frames.filter((f) => f.cast.chagy?.inFrame).length / frames.length;
  if (onScreen < 0.5) warnings.push(`Clip "${clip.label ?? cap.shotId}": CHAGY is on screen in only ${Math.round(onScreen * 100)}% of its frames.`);
  const crop = planCrop({ width: cap.width, height: cap.height }, { width: W, height: H }, subject);
  if (crop.upscale > 1.01) warnings.push(`Clip "${clip.label ?? cap.shotId}" is enlarged ${crop.upscale.toFixed(2)}x (captured ${cap.width}x${cap.height}, crop ${crop.width}x${crop.height} for ${W}x${H}). Re-capture at ${W}x${H} for full quality.`);
  if (crop.subjectCut > 0.05) warnings.push(`Clip "${clip.label ?? cap.shotId}": ${(crop.subjectCut * 100).toFixed(0)}% of CHAGY's box falls outside the ${W}x${H} crop.`);

  const g = style.grade;
  const I = style.intensity;
  const ext = cap.format;
  const args = ['-y', '-framerate', String(cap.fps), '-start_number', String(frames[0].i), '-i', path.join(dir, `frame_%05d.${ext}`)];
  const hasMask = I.glow > 0 && frames.every((f) => f.mask?.chagy);
  if (hasMask) args.push('-framerate', String(cap.fps), '-start_number', String(frames[0].i), '-i', path.join(dir, 'mask_chagy_%05d.png'));
  const cropF = `crop=${crop.width}:${crop.height}:${crop.left}:${crop.top},scale=${W}:${H}:flags=lanczos`;
  const warm = g.warmth;
  let v = `[0:v]${cropF},format=yuv420p,eq=contrast=${g.contrast}:saturation=${g.saturation}:brightness=${g.brightness}:gamma=${g.gamma}`;
  if (Math.abs(warm) > 0.001) v += `,colorbalance=rs=${warm.toFixed(3)}:bs=${(-warm).toFixed(3)}:rm=${(warm / 2).toFixed(3)}:bm=${(-warm / 2).toFixed(3)}`;
  if (g.vignette > 0) v += `,vignette=angle=${(0.15 + 0.6 * g.vignette).toFixed(3)}`;
  v += '[g]';
  const parts = [v];
  let last = '[g]';
  if (hasMask) {
    // aura: the real character mask, blurred into a halo outside the silhouette, tinted echo cyan
    const sigma = Math.max(2, Math.round(Math.min(W, H) * 0.012 * (0.5 + I.glow)));
    parts.push(`[1:v]${cropF},format=gray,split[m1][m2]`);
    parts.push(`[m1]gblur=sigma=${sigma}[mb]`);
    parts.push(`[mb][m2]blend=all_mode=subtract,curves=all='0/0 0.5/1 1/1'[halo]`);
    parts.push(`color=c=0x6ff7ff:s=${W}x${H}:r=${cap.fps}:d=${(n / cap.fps + 1).toFixed(3)},format=rgba[col]`);
    parts.push(`[col][halo]alphamerge,colorchannelmixer=aa=${Math.min(1, 0.35 + 0.65 * I.glow).toFixed(2)}[aura]`);
    parts.push(`${last}[aura]overlay=shortest=1:format=auto[ga]`);
    last = '[ga]';
  }
  // impact moments inside this clip: shake (capped) and at most `maxImpactFlashes` white frames
  const impacts = (cap.shot.beats ?? []).filter((b) => b.hero && b.t >= clip.in && b.t < clip.out).map((b) => b.t - clip.in);
  if (I.shake > 0 && impacts.length) {
    const P = Math.round(Math.min(W, H) * 0.012 * I.shake) + 2;
    const terms = impacts.map((t) => `${P * 0.8}*sin(t*73)*max(0\\,1-(t-${t.toFixed(3)})/0.35)*between(t\\,${t.toFixed(3)}\\,${(t + 0.35).toFixed(3)})`).join('+');
    const termsY = impacts.map((t) => `${P * 0.6}*cos(t*61)*max(0\\,1-(t-${t.toFixed(3)})/0.35)*between(t\\,${t.toFixed(3)}\\,${(t + 0.35).toFixed(3)})`).join('+');
    parts.push(`${last}crop=${W - 2 * P}:${H - 2 * P}:x='${P}+${terms}':y='${P}+${termsY}',scale=${W}:${H}[sh]`);
    last = '[sh]';
  }
  if (I.impact > 0 && impacts.length && flashesLeft.n > 0) {
    const t = impacts[0];
    flashesLeft.n--;
    parts.push(`${last}drawbox=x=0:y=0:w=iw:h=ih:color=white@${(0.25 + 0.3 * I.impact).toFixed(2)}:t=fill:enable='between(t,${t.toFixed(3)},${(t + 1.5 / fps).toFixed(3)})'[fl]`);
    last = '[fl]';
  }
  if (I.grain > 0) {
    parts.push(`${last}noise=alls=${Math.round(I.grain * 18)}:allf=t[gr]`);
    last = '[gr]';
  }
  parts.push(`${last}fps=${fps},format=yuv420p[out]`);
  args.push('-frames:v', String(n), '-filter_complex', parts.join(';'), '-map', '[out]', '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-pix_fmt', 'yuv420p', out);
  await ffmpeg(args);
  // photosensitivity smoothing per clip, before any text goes on: blend neighbouring frames and
  // stabilise brightness, stronger each pass, only for clips that fail. Content is unchanged.
  if (photosafe) {
    let fc = await flashCheck(out);
    const raw = fc;
    const passes = ['tmix=frames=3:weights=1 2 1,deflicker=size=7:mode=pm', 'tmix=frames=5:weights=1 2 3 2 1,deflicker=size=11:mode=pm'];
    let used = 0;
    for (const vfp of passes) {
      if (fc.ok) break;
      const tmp = out.replace(/\.mp4$/, '.ps.mp4');
      await ffmpeg(['-y', '-i', out, '-vf', `${vfp},format=yuv420p`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-pix_fmt', 'yuv420p', tmp]);
      fs.renameSync(tmp, out);
      fc = await flashCheck(out);
      used++;
    }
    if (used) warnings.push(`Clip "${clip.label ?? cap.shotId}": photosensitivity smoothing (${used} pass${used > 1 ? 'es' : ''}), ${raw.maxFlashesPerSecond} to ${fc.maxFlashesPerSecond} flashes/s${fc.ok ? '' : ' (still failing)'}.`);
  }
  return frames.map((f) => ({ t: f.t, cast: f.cast }));
}

export async function composeVideo(tl: Timeline, opts: ComposeOptions): Promise<ComposeResult> {
  const progress = opts.onProgress ?? (() => undefined);
  const id = safeId(opts.outName ?? `${tl.id}-${tl.width}x${tl.height}-${Date.now().toString(36)}`);
  const dir = path.join(RENDERS, id);
  const work = path.join(dir, 'work');
  fs.mkdirSync(work, { recursive: true });
  tl = { ...tl, width: even(tl.width), height: even(tl.height) };
  const W = tl.width, H = tl.height;
  const warnings: string[] = [];
  const safe = opts.safe ?? (H > W ? { top: 0.12, right: 0.06, bottom: 0.2, left: 0.06 } : { top: 0.08, right: 0.06, bottom: 0.1, left: 0.06 });

  // 1. clips
  const caps = new Map<string, CaptureMeta>();
  const clipFrames: FrameMeasure[][] = [];
  const clipFiles: string[] = [];
  const flashes = { n: opts.style.maxImpactFlashes };
  for (let i = 0; i < tl.clips.length; i++) {
    const c = tl.clips[i];
    if (!caps.has(c.captureId)) caps.set(c.captureId, loadCapture(c.captureId));
    const f = path.join(work, `clip_${i}.mp4`);
    progress(0.05 + 0.5 * (i / tl.clips.length), `clip ${i + 1} of ${tl.clips.length}`);
    clipFrames.push(await renderClip(caps.get(c.captureId)!, c, tl, opts.style, flashes, f, warnings, opts.photosafe !== false));
    clipFiles.push(f);
  }
  const durations = tl.clips.map((c, i) => Math.min(c.out - c.in, clipFrames[i].length / caps.get(c.captureId)!.fps));
  const total = durations.reduce((a, b) => a + b, 0);

  // captions that name a supporting character must sit over footage that shows them: rewrite
  // the caption to name only who is visible (exact masks when measured), and report it
  {
    let acc = 0;
    const spans = tl.clips.map((c, i) => { const s0 = acc; acc += durations[i]; return { s0, s1: acc, frames: clipFrames[i] }; });
    const names: [string, RegExp, string][] = [['pako', /\bPAKO\b/, 'PAKO'], ['hedonistic-squirrel', /\b(?:the Hedonistic Squirrel|the Squirrel|Squirrel)\b/i, 'the Squirrel']];
    tl = { ...tl, captions: tl.captions.map((cap) => {
      const under = spans.filter((sp) => sp.s1 > cap.start && sp.s0 < cap.end).flatMap((sp) => sp.frames);
      let text = cap.text;
      for (const [id, re, label] of names) {
        if (!re.test(text)) continue;
        const seen = under.length ? under.filter((f) => { const c = f.cast[id]; return !!c?.inFrame && (c.maskArea !== undefined ? c.maskArea > 0.004 : c.area > 0.01); }).length / under.length : 0;
        if (seen >= 0.3) continue;
        const before = text;
        text = text.replace(new RegExp(`,?\\s*(?:and\\s+)?${re.source}`, re.flags), '').replace(/,\s*([^,]+)$/, ' and $1').replace(/\s{2,}/g, ' ').trim();
        warnings.push(`Caption "${before}" named ${label}, who is on screen in only ${Math.round(seen * 100)}% of the frames under it; changed to "${text}".`);
      }
      return { ...cap, text };
    }) };
  }

  // 2. overlay and caption images
  progress(0.6, 'titles and captions');
  const logoUri = opts.logoFile && fs.existsSync(opts.logoFile) ? dataUri(opts.logoFile) : null;
  const layers: { file: string; start: number; end: number; entry: string; kind: string }[] = [];
  for (const [k, o] of tl.overlays.entries()) {
    const png = await renderHtml(overlayHtml(o, W, H, opts.brand, opts.style, logoUri), W, H);
    const f = path.join(work, `ov_${k}.png`);
    fs.writeFileSync(f, png);
    layers.push({ file: f, start: o.start, end: Math.min(o.end, total), entry: o.type === 'endCard' || o.type === 'stinger' ? 'fade' : opts.style.text.entry, kind: o.type });
  }
  for (const [k, c] of tl.captions.entries()) {
    const png = await renderHtml(captionHtml(c.text, W, H, opts.brand, opts.style, safe), W, H);
    const f = path.join(work, `cap_${k}.png`);
    fs.writeFileSync(f, png);
    layers.push({ file: f, start: c.start, end: Math.min(c.end, total), entry: 'fade', kind: 'caption' });
  }

  // 3. audio: whoosh on cuts, impact on hero beats, riser into the end card, optional cleared music
  const audioIn: string[] = [];
  const audioF: string[] = [];
  let ai = 0;
  const cue = async (name: 'impact' | 'whoosh' | 'riser', at: number, gain: number): Promise<void> => {
    if (at < 0 || at >= total) return;
    audioIn.push('-i', await sfx(name));
    audioF.push(`[${ai}:a]adelay=${Math.round(at * 1000)}|${Math.round(at * 1000)},volume=${gain}[s${ai}]`);
    ai++;
  };
  if (opts.style.sfx) {
    let acc = 0;
    for (let i = 0; i < tl.clips.length; i++) {
      if (i > 0) await cue('whoosh', Math.max(0, acc - 0.18), 0.55);
      const cap = caps.get(tl.clips[i].captureId)!;
      for (const b of cap.shot.beats ?? []) if (b.hero && b.t >= tl.clips[i].in && b.t < tl.clips[i].out) await cue('impact', acc + b.t - tl.clips[i].in, 0.9);
      acc += durations[i];
    }
    const end = tl.overlays.find((o) => o.type === 'endCard');
    if (end) await cue('riser', Math.max(0, end.start - 1.1), 0.5);
  }
  const audioSources: { id: string; license: string }[] = [];
  if (opts.music) {
    audioIn.push('-i', opts.music.file);
    audioF.push(`[${ai}:a]atrim=0:${total.toFixed(3)},afade=t=out:st=${Math.max(0, total - 1).toFixed(3)}:d=1,volume=0.8[s${ai}]`);
    ai++;
    audioSources.push({ id: opts.music.id, license: opts.music.license });
  }
  if (opts.style.sfx) audioSources.push({ id: 'studio-sfx', license: 'original, synthesised by CHAGY Studio (FFmpeg lavfi)' });

  // 4. final pass
  progress(0.7, 'final encode');
  const listFile = path.join(work, 'clips.txt');
  fs.writeFileSync(listFile, clipFiles.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join('\n'));
  const outFile = path.join(dir, `${id}.mp4`);
  const vArgs: string[] = ['-f', 'concat', '-safe', '0', '-i', listFile];
  let idx = 1;
  const vf: string[] = [];
  let lastV = '[0:v]';
  for (const [k, l] of layers.entries()) {
    vArgs.push('-loop', '1', '-framerate', String(tl.fps), '-t', total.toFixed(3), '-i', l.file);
    const fin = l.entry === 'slam' ? 0.08 : l.entry === 'slide' ? 0.25 : l.kind === 'endCard' ? 0.25 : 0.18;
    const outD = Math.min(0.2, Math.max(0.05, (l.end - l.start) / 4));
    vf.push(`[${idx}:v]format=rgba,fade=t=in:st=${l.start.toFixed(3)}:d=${fin}:alpha=1,fade=t=out:st=${Math.max(l.start, l.end - outD).toFixed(3)}:d=${outD.toFixed(3)}:alpha=1[l${k}]`);
    const x = l.entry === 'slide' ? `'if(lt(t,${l.start + 0.25}),-W*0.06*(1-(t-${l.start})/0.25),0)'` : '0';
    const y = l.entry === 'slam' ? `'if(lt(t,${l.start + 0.12}),-H*0.05*(1-(t-${l.start})/0.12),0)'` : '0';
    vf.push(`${lastV}[l${k}]overlay=x=${x}:y=${y}:enable='between(t,${l.start.toFixed(3)},${l.end.toFixed(3)})':eof_action=pass[v${k}]`);
    lastV = `[v${k}]`;
    idx++;
  }
  vf.push(`${lastV}format=yuv420p[vout]`);
  const aBase = idx;
  const aArgs: string[] = [];
  if (ai) {
    for (let k = 0; k < audioIn.length; k += 2) aArgs.push(audioIn[k], audioIn[k + 1]);
    const shifted = audioF.map((f) => f.replace(/\[(\d+):a\]/, (_m, n: string) => `[${Number(n) + aBase}:a]`));
    vf.push(...shifted);
    vf.push(`${Array.from({ length: ai }, (_, k) => `[s${k}]`).join('')}amix=inputs=${ai}:normalize=0:duration=longest,apad=whole_dur=${total.toFixed(3)},atrim=0:${total.toFixed(3)},acompressor=threshold=-26dB:ratio=6:attack=4:release=140:makeup=6dB,alimiter=limit=0.84:level=false,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[aout]`);
  } else {
    aArgs.push('-f', 'lavfi', '-t', total.toFixed(3), '-i', 'anullsrc=r=48000:cl=stereo');
  }
  const audioMap = ai ? ['-map', '[aout]'] : ['-map', `${aBase}:a`];
  const encode = async (bitrate: number | null): Promise<void> => {
    const rate = bitrate ? ['-b:v', `${Math.floor(bitrate / 1000)}k`, '-maxrate', `${Math.floor((bitrate * 1.2) / 1000)}k`, '-bufsize', `${Math.floor((bitrate * 2) / 1000)}k`] : ['-crf', '20'];
    await ffmpeg(['-y', ...vArgs, ...aArgs, '-filter_complex', vf.join(';'), '-map', '[vout]', ...audioMap,
      '-t', total.toFixed(3), '-r', String(tl.fps), '-c:v', 'libx264', '-preset', 'medium', '-profile:v', 'high', '-pix_fmt', 'yuv420p', ...rate,
      '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-movflags', '+faststart', outFile]);
  };
  await encode(null);
  if (opts.maxBytes && fs.statSync(outFile).size > opts.maxBytes) {
    // size target: fit the cap with an explicit bitrate, tightening until it fits
    let br = ((opts.maxBytes * 8) / total) * 0.9 - 160000;
    for (let tries = 0; tries < 4 && fs.statSync(outFile).size > opts.maxBytes; tries++) {
      progress(0.8, `fitting ${(opts.maxBytes / 1e6).toFixed(0)} MB (try ${tries + 1})`);
      await encode(Math.max(300000, br));
      br *= 0.85;
    }
    if (fs.statSync(outFile).size > opts.maxBytes) warnings.push(`Could not fit ${(opts.maxBytes / 1e6).toFixed(1)} MB.`);
  }

  // 5. measure
  progress(0.9, 'checking flashes and loudness');
  const pr = await probe(outFile);
  let flash = await flashCheck(outFile);
  if (!flash.ok && opts.photosafe !== false) {
    // photosensitivity smoothing: blend neighbouring frames and stabilise brightness, then re-check,
    // stronger each pass. Content is unchanged; only frame-to-frame luminance jumps are softened.
    const raw = flash;
    const passes = ['tmix=frames=3:weights=1 2 1,deflicker=size=7:mode=pm', 'tmix=frames=5:weights=1 2 3 2 1,deflicker=size=11:mode=pm'];
    let used = 0;
    for (const vfp of passes) {
      if (flash.ok) break;
      const tmp = path.join(dir, `${id}.photosafe.mp4`);
      await ffmpeg(['-y', '-i', outFile, '-vf', `${vfp},format=yuv420p`, '-c:v', 'libx264', '-preset', 'medium', '-profile:v', 'high', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'copy', '-movflags', '+faststart', tmp]);
      fs.renameSync(tmp, outFile);
      flash = await flashCheck(outFile);
      used++;
    }
    warnings.push(`Photosensitivity smoothing applied (${used} pass${used > 1 ? 'es' : ''}): the raw cut had up to ${raw.maxFlashesPerSecond} flashes/s (${raw.failures.map((f) => `${f.startSec.toFixed(2)}-${f.endSec.toFixed(2)}s`).join(', ')}); now ${flash.maxFlashesPerSecond}/s${flash.ok ? '' : ', still failing: replace the flashing clip'}.`);
  }
  const loud = ai ? await loudness(outFile) : null;
  const energy = energyReport({ timeline: tl, clipFrames, flash, loudness: loud, supportingIds: opts.brand.cast.filter((c) => c.billing === 'supporting').map((c) => c.id), leadId: opts.brand.cast.find((c) => c.billing === 'lead')?.id });
  const captionHeightFraction = (Math.min(W, H) * CAPTION_SCALE) / H;
  const bytes = fs.statSync(outFile).size;
  const capList = [...caps.values()];
  const prov: Provenance = {
    tool: 'chagy-studio', toolVersion: '1.0.0', file: path.basename(outFile), kind: 'video', createdAt: new Date().toISOString(), capturedFromGame: true,
    game: { repo: 'jossyd11/chronicle-of-chagy', commit: capList[0]?.game.commit ?? null, build: capList[0]?.game.builtAt ?? null },
    shots: capList.map((c) => ({ id: c.shotId, seed: c.shot.seed, captureId: c.id, scene: c.shot.locationName ?? JSON.stringify(c.shot.location ?? null), settings: { width: c.width, height: c.height, fps: c.fps, hud: c.hud, deterministic: c.deterministic } })),
    assets: [], text: null, style: opts.style.id, audio: audioSources, approval: null,
    notes: [...warnings, `timeline ${tl.id}`, `flash ${flash.ok ? 'pass' : 'FAIL'}`],
  };
  const provenanceFile = path.join(dir, `${id}.provenance.json`);
  writeJson(provenanceFile, prov);
  writeJson(path.join(dir, `${id}.report.json`), { energy, flash, loudness: loud, warnings, timeline: tl });
  fs.rmSync(work, { recursive: true, force: true });
  progress(1, 'done');
  return { file: outFile, dir, width: pr.width, height: pr.height, durationSec: pr.durationSec, bytes, energy, flash, loudness: loud, captionContrast: captionContrastWorstCase(), captionHeightFraction, warnings, provenanceFile };
}
