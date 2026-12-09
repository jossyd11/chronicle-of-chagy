/** FFmpeg helpers: run, probe, loudness, flash analysis input, synthesised sound effects. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import ffmpegStatic from 'ffmpeg-static';
import { analyseFlashes, type FlashFrame, type FlashReport } from '../core/flash.ts';
import { DATA } from '../server/paths.ts';

export const FFMPEG = process.env.FFMPEG_PATH || (ffmpegStatic as unknown as string);

export function ffmpeg(args: string[], opts: { input?: Buffer; collect?: boolean; onLine?: (l: string) => void } = {}): Promise<{ stdout: Buffer; stderr: string }> {
  return new Promise((resolve, reject) => {
    const p = spawn(FFMPEG, ['-hide_banner', '-nostdin', ...args], { stdio: [opts.input ? 'pipe' : 'ignore', 'pipe', 'pipe'] });
    const out: Buffer[] = [];
    let err = '';
    p.stdout!.on('data', (d: Buffer) => { if (opts.collect) out.push(d); });
    p.stderr!.on('data', (d: Buffer) => {
      const s = d.toString();
      err += s;
      if (err.length > 400000) err = err.slice(-200000);
      if (opts.onLine) for (const l of s.split(/\r|\n/)) if (l.trim()) opts.onLine(l);
    });
    p.on('error', reject);
    p.on('close', (code) => {
      if (code === 0) resolve({ stdout: Buffer.concat(out), stderr: err });
      else reject(new Error(`ffmpeg exited with ${code}: ${err.split('\n').slice(-12).join('\n')}`));
    });
    if (opts.input) { p.stdin!.write(opts.input); p.stdin!.end(); }
  });
}

export interface Probe { durationSec: number; width: number; height: number; fps: number | null; hasAudio: boolean; videoCodec: string | null }

/** Reads duration, size and streams from ffmpeg's own report (no ffprobe needed). */
export async function probe(file: string): Promise<Probe> {
  const r = await new Promise<string>((resolve) => {
    const p = spawn(FFMPEG, ['-hide_banner', '-i', file], { stdio: ['ignore', 'ignore', 'pipe'] });
    let e = '';
    p.stderr.on('data', (d: Buffer) => (e += d.toString()));
    p.on('close', () => resolve(e));
  });
  const d = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(r);
  const v = /Stream #[^\n]*Video: (\w+)[^\n]*?, (\d{2,5})x(\d{2,5})[^\n]*?(?:, (\d+(?:\.\d+)?) fps)?/.exec(r);
  return {
    durationSec: d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0,
    width: v ? Number(v[2]) : 0,
    height: v ? Number(v[3]) : 0,
    fps: v?.[4] ? Number(v[4]) : null,
    hasAudio: /Stream #[^\n]*Audio:/.test(r),
    videoCodec: v ? v[1] : null,
  };
}

/** Integrated loudness (LUFS) and true peak (dBTP) via the ebur128 filter. */
export async function loudness(file: string): Promise<{ integrated: number; truePeak: number } | null> {
  const p = await probe(file);
  if (!p.hasAudio) return null;
  const { stderr } = await ffmpeg(['-i', file, '-map', '0:a:0', '-af', 'ebur128=peak=true', '-f', 'null', '-']);
  const summary = stderr.slice(stderr.lastIndexOf('Summary:'));
  const i = /I:\s+(-?\d+(?:\.\d+)?) LUFS/.exec(summary);
  const tp = /Peak:\s+(-?\d+(?:\.\d+)?) dBFS/.exec(summary);
  return i ? { integrated: Number(i[1]), truePeak: tp ? Number(tp[1]) : 0 } : null;
}

/** Decodes a video to small RGB frames and runs the photosensitivity analyser. */
export async function flashCheck(file: string): Promise<FlashReport> {
  const p = await probe(file);
  const fps = p.fps && p.fps > 0 ? p.fps : 30;
  const W = 64, H = Math.max(2, Math.round((64 * p.height) / Math.max(1, p.width)));
  const { stdout } = await ffmpeg(['-i', file, '-vf', `scale=${W}:${H}:flags=area,format=rgb24`, '-f', 'rawvideo', '-'], { collect: true });
  const size = W * H * 3;
  const frames: FlashFrame[] = [];
  for (let o = 0; o + size <= stdout.length; o += size) frames.push({ width: W, height: H, rgb: new Uint8Array(stdout.buffer, stdout.byteOffset + o, size) });
  return analyseFlashes(frames, fps);
}

const SFX_DIR = path.join(DATA, 'sfx');

/**
 * Original sound effects synthesised with FFmpeg (no third-party samples, so no rights issue):
 * impact (low thump + noise crack), whoosh (swept filtered noise), riser (rising tone + noise).
 */
export async function sfx(name: 'impact' | 'whoosh' | 'riser'): Promise<string> {
  fs.mkdirSync(SFX_DIR, { recursive: true });
  const out = path.join(SFX_DIR, `${name}.wav`);
  if (fs.existsSync(out)) return out;
  const graphs: Record<string, string[]> = {
    impact: ['-f', 'lavfi', '-i', "aevalsrc='0.9*sin(2*PI*(55+90*exp(-18*t))*t)*exp(-7*t)':s=48000:d=0.6",
      '-f', 'lavfi', '-i', 'anoisesrc=d=0.25:c=pink:a=0.6:r=48000',
      '-filter_complex', '[1]afade=t=out:st=0:d=0.22,highpass=f=900[n];[0][n]amix=inputs=2:weights=1 0.5,alimiter=limit=0.9[a]', '-map', '[a]'],
    whoosh: ['-f', 'lavfi', '-i', 'anoisesrc=d=0.55:c=pink:a=0.7:r=48000',
      '-af', "bandpass=f=1200:width_type=o:w=1.5,afade=t=in:st=0:d=0.3,afade=t=out:st=0.3:d=0.25,volume=1.6"],
    riser: ['-f', 'lavfi', '-i', "aevalsrc='0.35*sin(2*PI*(180+520*t*t)*t)':s=48000:d=1.2",
      '-f', 'lavfi', '-i', 'anoisesrc=d=1.2:c=white:a=0.2:r=48000',
      '-filter_complex', '[1]highpass=f=3000,afade=t=in:st=0:d=1.1[n];[0]afade=t=in:st=0:d=1.0[s];[s][n]amix=inputs=2,afade=t=out:st=1.1:d=0.1[a]', '-map', '[a]'],
  };
  await ffmpeg(['-y', ...graphs[name], '-ac', '2', out]);
  return out;
}
