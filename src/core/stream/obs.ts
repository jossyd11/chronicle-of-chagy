import { KICK_LIMITS, clampToKick, type HealthSample, type StreamPreset } from './kickIngest';

/**
 * OBS Studio remote control (obs-websocket protocol v5, built into OBS 28 and later) for the
 * one-click Kick setup: pure pieces (authentication, the settings plan, parsing). The socket
 * itself lives in src/ui/stream/ObsClient.ts.
 */

export const OBS_DEFAULT_PORT = 4455;
export const OBS_RPC_VERSION = 1;
/** Event subscription bits: General (1) and Outputs (64). */
export const OBS_EVENTS = 1 | 64;

export const OP = { Hello: 0, Identify: 1, Identified: 2, Reidentify: 3, Event: 5, Request: 6, RequestResponse: 7 } as const;

export const PROFILE_NAME = 'YAWA ZONE GENESIS';
export const SCENE_NAME = 'YAWA ZONE GENESIS';
export const GAME_INPUT = 'YAWA ZONE · game';
export const OVERLAY_INPUT = 'YAWA ZONE · overlay';

async function sha256b64(text: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  let s = '';
  for (const b of d) s += String.fromCharCode(b);
  return btoa(s);
}

/** obs-websocket v5 authentication: base64(sha256(base64(sha256(password + salt)) + challenge)). */
export async function obsAuth(password: string, salt: string, challenge: string): Promise<string> {
  return sha256b64((await sha256b64(password + salt)) + challenge);
}

/** OBS "Simple" output mode encoder ids that produce H.264 (what Kick takes). */
const H264_SIMPLE_ENCODERS = ['x264', 'nvenc', 'obs_nvenc_h264', 'amd', 'qsv', 'apple_h264', 'obs_qsv11', 'jim_nvenc'];

/** Keeps the streamer's hardware H.264 encoder; anything else (HEVC, AV1, unknown) becomes x264. */
export function h264Encoder(current: unknown): string {
  return typeof current === 'string' && H264_SIMPLE_ENCODERS.includes(current) ? current : 'x264';
}

/**
 * Profile parameters for Kick (OBS basic.ini of our own profile). Simple output mode uses CBR
 * and a 2-second keyframe interval for streaming, which is what Kick asks for.
 */
export function profileParams(preset: StreamPreset, encoder: string): [category: string, name: string, value: string][] {
  const v = clampToKick(preset);
  return [
    ['Output', 'Mode', 'Simple'],
    ['SimpleOutput', 'StreamEncoder', h264Encoder(encoder)],
    ['SimpleOutput', 'VBitrate', String(v.videoKbps)],
    ['SimpleOutput', 'ABitrate', String(KICK_LIMITS.audioKbps)],
    ['SimpleOutput', 'UseAdvanced', 'false'],
    ['Audio', 'SampleRate', String(KICK_LIMITS.sampleRate)],
    ['Audio', 'ChannelSetup', 'Stereo'],
  ];
}

/** SetVideoSettings: a 1920 × 1080 canvas (the overlay's size), output scaled to the preset. */
export function videoSettings(preset: StreamPreset): Record<string, number> {
  const v = clampToKick(preset);
  return { baseWidth: 1920, baseHeight: 1080, outputWidth: v.width, outputHeight: v.height, fpsNumerator: v.fps, fpsDenominator: 1 };
}

/** The capture input kinds, best first, by platform (Windows, macOS, Linux). */
export const CAPTURE_KINDS = ['window_capture', 'screen_capture', 'pipewire-window-capture-source', 'xcomposite_input', 'monitor_capture', 'display_capture', 'pipewire-screen-capture-source', 'xshm_input'] as const;

export function pickCaptureKind(available: readonly string[]): string | null {
  return CAPTURE_KINDS.find((k) => available.includes(k)) ?? null;
}

/** Settings for a new capture input of `kind` (the window itself is chosen after listing windows). */
export function captureSettings(kind: string): Record<string, unknown> {
  if (kind === 'window_capture') return { method: 2, cursor: true, client_area: true }; // 2 = Windows Graphics Capture
  if (kind === 'screen_capture') return { type: 1, show_cursor: true }; // macOS: 1 = window capture
  return {};
}

/** The window-list property of a capture kind, if it has one. */
export function windowProperty(kind: string): string | null {
  if (kind === 'window_capture' || kind === 'screen_capture') return 'window';
  if (kind === 'xcomposite_input') return 'capture_window';
  return null;
}

/** Picks the browser window showing the game from OBS's window list, by its title. */
export function pickGameWindow(items: readonly { itemName?: unknown; itemValue?: unknown; itemEnabled?: unknown }[], titles: readonly string[]): unknown | null {
  const wanted = titles.map((t) => t.toLowerCase()).filter(Boolean);
  for (const it of items) {
    const name = typeof it.itemName === 'string' ? it.itemName.toLowerCase() : '';
    if (it.itemEnabled === false || !name) continue;
    if (wanted.some((t) => name.includes(t))) return it.itemValue ?? null;
  }
  return null;
}

/** Browser source settings for the YAWA ZONE overlay. */
export function overlaySettings(url: string): Record<string, unknown> {
  return { url, width: 1920, height: 1080, fps_custom: false, reroute_audio: false, shutdown: false, restart_when_active: false };
}

/** Fit the game capture to the 1920 × 1080 canvas, keeping its aspect. */
export const FIT_TRANSFORM = { positionX: 0, positionY: 0, alignment: 5, boundsType: 'OBS_BOUNDS_SCALE_INNER', boundsAlignment: 0, boundsWidth: 1920, boundsHeight: 1080 } as const;

/** GetStreamStatus → a health sample (bytes, frames, congestion). */
export function sampleFromStatus(s: Record<string, unknown>, at: number): HealthSample & { active: boolean; durationMs: number } {
  const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  return {
    at,
    active: s.outputActive === true,
    reconnecting: s.outputReconnecting === true,
    bytes: n(s.outputBytes),
    totalFrames: n(s.outputTotalFrames),
    skippedFrames: n(s.outputSkippedFrames),
    congestion: typeof s.outputCongestion === 'number' ? s.outputCongestion : null,
    durationMs: n(s.outputDuration),
  };
}

/** Plain-words messages for OBS request failures (obs-websocket RequestStatus codes). */
export function obsErrorText(code: number, comment?: string): string {
  if (code === 500) return 'OBS is streaming or recording right now. Stop it, then try again.';
  if (code === 600 || code === 601) return 'That item is missing in OBS.';
  if (code === 207) return 'OBS is not ready yet. Wait a second and try again.';
  return comment ? `OBS said: ${comment}` : `OBS refused the request (code ${code}).`;
}
