/**
 * Kick's ingest limits and the YAWA ZONE GENESIS streaming presets. Shared by the OBS setup
 * (desktop), the Android direct streamer and the server. Pure, no DOM.
 *
 * Kick accepts H.264 video at a constant bitrate (CBR) of up to 8,000 kbps, up to 1920 × 1080
 * and 60 fps, with a 2-second keyframe interval and AAC stereo audio at 48 kHz
 * (help.kick.com: "Why is my stream lagging or buffering on KICK?", Go Live app quality guide).
 */

export const KICK_LIMITS = {
  maxVideoKbps: 8000,
  maxWidth: 1920,
  maxHeight: 1080,
  maxFps: 60,
  keyframeSec: 2,
  audioKbps: 160,
  sampleRate: 48_000,
  channels: 2,
  codec: 'H.264',
  rateControl: 'CBR',
} as const;

export type PresetId = 'max' | 'high' | 'balanced' | 'light' | 'saver';

export interface StreamPreset {
  id: PresetId;
  label: string;
  width: number;
  height: number;
  fps: 30 | 60;
  videoKbps: number;
  /** Upload speed this preset needs, with headroom (Mbps). */
  needsMbps: number;
}

/** From Kick's ceiling down. Every preset stays inside KICK_LIMITS. */
export const PRESETS: readonly StreamPreset[] = [
  { id: 'max', label: 'MAX · 1080p60 · 8000 kbps', width: 1920, height: 1080, fps: 60, videoKbps: 8000, needsMbps: 12 },
  { id: 'high', label: 'HIGH · 1080p60 · 6000 kbps', width: 1920, height: 1080, fps: 60, videoKbps: 6000, needsMbps: 9 },
  { id: 'balanced', label: 'BALANCED · 720p60 · 4500 kbps', width: 1280, height: 720, fps: 60, videoKbps: 4500, needsMbps: 7 },
  { id: 'light', label: 'LIGHT · 720p30 · 3000 kbps', width: 1280, height: 720, fps: 30, videoKbps: 3000, needsMbps: 5 },
  { id: 'saver', label: 'SAVER · 480p30 · 1500 kbps', width: 854, height: 480, fps: 30, videoKbps: 1500, needsMbps: 3 },
];

export const DEFAULT_PRESET: PresetId = 'high';

export function presetById(id: unknown): StreamPreset {
  return PRESETS.find((p) => p.id === id) ?? PRESETS.find((p) => p.id === DEFAULT_PRESET)!;
}

/** The best preset an upload speed (Mbps) can carry; the lightest when it is too slow or unknown. */
export function presetForUpload(mbps: number | null): StreamPreset {
  if (mbps === null || !Number.isFinite(mbps)) return presetById(DEFAULT_PRESET);
  return PRESETS.find((p) => mbps >= p.needsMbps) ?? PRESETS[PRESETS.length - 1];
}

/** Any requested settings, forced inside Kick's limits (even and positive sizes, CBR caps). */
export function clampToKick(s: { width: number; height: number; fps: number; videoKbps: number }): { width: number; height: number; fps: number; videoKbps: number } {
  const even = (n: number): number => Math.max(2, Math.floor(n / 2) * 2);
  let { width, height } = s;
  if (!(width > 0) || !(height > 0)) ({ width, height } = { width: 1920, height: 1080 });
  const scale = Math.min(1, KICK_LIMITS.maxWidth / width, KICK_LIMITS.maxHeight / height);
  return {
    width: even(width * scale),
    height: even(height * scale),
    fps: Math.max(1, Math.min(KICK_LIMITS.maxFps, Math.round(s.fps) || 30)),
    videoKbps: Math.max(500, Math.min(KICK_LIMITS.maxVideoKbps, Math.round(s.videoKbps) || 3000)),
  };
}

/** An RTMP(S) ingest address as Kick returns it; the game only ever sends a key to one of these. */
export function isIngestUrl(url: unknown): url is string {
  if (typeof url !== 'string' || url.length > 300) return false;
  try {
    const u = new URL(url);
    return (u.protocol === 'rtmps:' || u.protocol === 'rtmp:') && !!u.hostname && !u.username && !u.password;
  } catch {
    return false;
  }
}

/** A stream key as Kick issues it: printable, no spaces, bounded. */
export function isStreamKey(key: unknown): key is string {
  return typeof key === 'string' && /^[A-Za-z0-9_\-.:~]{8,200}$/.test(key);
}

/** The full publish URI the Android streamer connects to: ingest URL + "/" + key. */
export function publishUri(url: string, key: string): string {
  return `${url.replace(/\/+$/, '')}/${key}`;
}

// ---------- live stream health ----------

export interface HealthSample {
  /** ms since epoch */
  at: number;
  /** cumulative bytes sent */
  bytes: number;
  /** cumulative frames */
  totalFrames: number;
  /** cumulative frames the encoder or network dropped */
  skippedFrames: number;
  /** 0-1 when known (OBS), else null */
  congestion: number | null;
  reconnecting: boolean;
}

export type HealthVerdict = 'excellent' | 'good' | 'struggling' | 'reconnecting';

export interface Health {
  kbps: number;
  dropPct: number;
  verdict: HealthVerdict;
  advice: string;
}

/** Health between two samples of the same stream, with advice in plain words. */
export function streamHealth(prev: HealthSample, cur: HealthSample, preset: StreamPreset): Health {
  const secs = Math.max(0.001, (cur.at - prev.at) / 1000);
  const kbps = Math.max(0, Math.round(((cur.bytes - prev.bytes) * 8) / 1000 / secs));
  const frames = Math.max(0, cur.totalFrames - prev.totalFrames);
  const dropped = Math.max(0, cur.skippedFrames - prev.skippedFrames);
  const dropPct = frames > 0 ? Math.round((dropped / frames) * 1000) / 10 : 0;
  if (cur.reconnecting) return { kbps, dropPct, verdict: 'reconnecting', advice: 'Reconnecting to Kick. Check your internet connection.' };
  const congested = cur.congestion !== null && cur.congestion > 0.4;
  if (dropPct >= 5 || congested) {
    const lower = PRESETS[Math.min(PRESETS.length - 1, PRESETS.findIndex((p) => p.id === preset.id) + 1)];
    const advice = lower.id === preset.id ? 'Your connection is struggling. Close downloads and other streams.' : `Frames are dropping. Next stream, try ${lower.label.split(' · ')[0]} quality.`;
    return { kbps, dropPct, verdict: 'struggling', advice };
  }
  if (dropPct >= 1) return { kbps, dropPct, verdict: 'good', advice: 'A few dropped frames. Fine for now.' };
  return { kbps, dropPct, verdict: 'excellent', advice: 'Stream is healthy.' };
}
