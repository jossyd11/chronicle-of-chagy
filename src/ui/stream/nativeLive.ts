import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';

/**
 * The Android app's direct Kick streamer (android/app/src/main/java/app/chronicleofchagy/live/):
 * captures the game screen, the game's own sound and the microphone, encodes H.264/AAC and
 * publishes over RTMPS with HaishinKit. Only present in the Android app.
 */

export type NativeLiveState = 'idle' | 'starting' | 'live' | 'reconnecting' | 'stopped' | 'error';

export interface NativeLiveStatus {
  state: NativeLiveState;
  message?: string;
  /** Measured send rate (kbps) over the last interval. */
  sendKbps: number;
  /** The encoder's current target (kbps): lowered on a weak connection, raised back when it recovers. */
  targetKbps: number;
  queuedBytes: number;
  durationMs: number;
  width: number;
  height: number;
  fps?: number;
  /** The encoder settings in use, e.g. "H.264 High 4.2 · CBR · 60 fps". */
  detail?: string;
  /** The YAWA ZONE overlay is drawn into the stream. */
  overlay?: boolean;
  /** The streamer is outside the game: viewers see the YAWA ZONE "be right back" card, sound muted. */
  privacy?: boolean;
}

export interface NativeLiveStart {
  /** rtmps://…/app/<stream key>, built from Kick's answer; never shown or stored. */
  uri: string;
  width: number;
  height: number;
  fps: number;
  videoKbps: number;
  audioKbps: number;
  keyframeSec: number;
  sampleRate: number;
  mic: boolean;
  gameAudio: boolean;
  /** The streamer's private overlay page (overlay.html?key=…&layout=phone), drawn into the video only. */
  overlayUrl?: string;
}

export interface KickLivePlugin {
  isSupported(): Promise<{ supported: boolean; reason?: string }>;
  start(options: NativeLiveStart): Promise<void>;
  stop(): Promise<void>;
  status(): Promise<NativeLiveStatus>;
  addListener(event: 'state', cb: (s: NativeLiveStatus) => void): Promise<PluginListenerHandle>;
}

export const KickLive = registerPlugin<KickLivePlugin>('KickLive');
