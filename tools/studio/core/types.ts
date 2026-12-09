/** Shared data shapes for CHAGY Studio. Pure types, used by the server, the UI and the tests. */

export type Billing = 'lead' | 'supporting';
/** available: real in-game model and behaviour; planned: not in the game yet; internal-only: drafts only. */
export type CastStatus = 'available' | 'planned' | 'internal-only';

export interface CastMember {
  id: string;
  name: string;
  billing: Billing;
  status: CastStatus;
  /** Abilities or behaviours still planned (cannot be shown as gameplay). */
  plannedActions?: string[];
  notes?: string;
}

export interface Brand {
  name: string;
  shortName: string;
  tagline: string;
  colors: Record<string, string>;
  fonts: { display: string; body: string; wordmark: string | null; wordmarkOptions: string[] };
  logo: {
    poseCaptureId: string | null;
    poseFrame: number | null;
    clearSpace: number;
    minSizePx: { mark: number; lockup: number };
    approved: boolean;
  };
  cast: CastMember[];
  coverage: { chagyEveryAsset: boolean; supportingMinShare: number };
  hashtags: string[];
  links: Record<string, string>;
  voice: string[];
  doNotSay: string[];
}

export interface Fact {
  id: string;
  kind: 'region' | 'weather' | 'vehicle' | 'character' | 'enemy' | 'ability' | 'weapon' | 'powerup' | 'control' | 'platform' | 'feature' | 'number' | 'location' | 'event';
  name: string;
  /** Other names the copy may use for the same thing. */
  aliases?: string[];
  status: 'available' | 'planned';
  value?: string | number;
  detail?: string;
  source: { file: string; line: number };
}

export interface FactsFile {
  game: string;
  commit: string;
  extractedAt: string;
  facts: Fact[];
}

export interface ShotCastEntry {
  id: string;
  role: 'hero' | 'support' | 'background';
}

export interface Shot {
  id: string;
  name: string;
  description?: string;
  tags?: string[];
  kind: 'gameplay' | 'cinematic' | 'isolated';
  /** Fact ids this shot relies on; a planned fact blocks gameplay use. */
  requires?: string[];
  cast: ShotCastEntry[];
  location?: { x: number; z: number };
  locationName?: string;
  seed?: number;
  timeOfDay?: number;
  weather?: { rain: number; dust: number; wet?: number } | null;
  storm?: string | null;
  quality?: 'low' | 'medium' | 'high';
  hud?: boolean;
  warmupSec?: number;
  durationSec: number;
  /** Real in-game slow motion: game-time scale keyframes over the shot (1 = real time). */
  timeScale?: { t: number; s: number }[];
  setup?: { do: string; [k: string]: unknown }[];
  actions?: { at: number; do: string; [k: string]: unknown }[];
  camera?: { mode: 'follow' | 'closeup' | 'orbit' | 'path'; [k: string]: unknown };
  isolate?: false | 'chagy' | 'pako' | 'squirrel';
  background?: string;
  /** Moments worth cutting to, in shot seconds (used by the planner and the hook check). */
  beats?: { t: number; label: string; hero?: boolean }[];
  verifiedOn?: string | null;
  gameCommit?: string | null;
}

export interface SpecAsset {
  kind: string;
  name: string;
  width: number | null;
  height: number | null;
  aspect?: string | null;
  format: string[];
  maxBytes?: number | null;
  /** Separate size limit for video files in a mixed gallery. */
  maxBytesVideo?: number | null;
  /** Recommended size for video items in a mixed gallery. */
  videoWidth?: number;
  videoHeight?: number;
  maxDurationSec?: number | null;
  countMin?: number;
  countMax?: number;
  safeArea?: { top: number; right: number; bottom: number; left: number; shape?: 'rect' | 'circle' | 'rounded' } | null;
  opaque?: boolean;
  /** For preview galleries: every item must match the first item's dimensions. */
  matchFirst?: boolean;
  minWidth?: number;
  minHeight?: number;
  recipe: 'icon' | 'banner' | 'still' | 'video' | 'pfp' | 'card' | 'logo' | 'text';
  textLimit?: number;
  notes?: string;
}

export interface SpecPreset {
  id: string;
  name: string;
  status: 'verified' | 'unverified';
  sourceUrl: string | null;
  verifiedOn: string | null;
  notes?: string;
  assets: SpecAsset[];
}

export interface StylePack {
  id: string;
  name: string;
  description: string;
  adSafe: boolean;
  intensity: { impact: number; glow: number; speedRamp: number; shake: number; grain: number };
  grade: { contrast: number; saturation: number; brightness: number; gamma: number; warmth: number; vignette: number };
  pacing: { minCutSec: number; maxCutSec: number; preset: 'hype' | 'epic' | 'chill-cool' };
  text: { entry: 'slam' | 'slide' | 'fade'; captionStyle: 'bold' | 'clean' };
  sfx: boolean;
  /** Cap on flashes the composer itself may add (impact frames). The analyser still checks the output. */
  maxImpactFlashes: number;
}

export type FlagKind =
  | 'unverified-number'
  | 'superlative'
  | 'unknown-feature'
  | 'planned-feature'
  | 'financial'
  | 'banned-term'
  | 'sensitive'
  | 'unknown-name'
  | 'cast-billing'
  | 'length';

export interface ClaimFlag {
  id: string;
  kind: FlagKind;
  severity: 'block' | 'warn';
  text: string;
  index: number;
  message: string;
  resolved?: { by: string; at: string; note: string } | null;
}

export interface TimelineClip {
  captureId: string;
  /** Seconds within the capture. */
  in: number;
  out: number;
  label?: string;
  hero?: boolean;
}

export interface TimelineOverlay {
  type: 'title' | 'callout' | 'lowerThird' | 'endCard' | 'stinger';
  start: number;
  end: number;
  text: string;
  sub?: string;
}

export interface Timeline {
  id: string;
  name: string;
  width: number;
  height: number;
  fps: number;
  styleId: string;
  clips: TimelineClip[];
  overlays: TimelineOverlay[];
  captions: { start: number; end: number; text: string }[];
  musicAssetId?: string | null;
  cta?: string;
}

export interface Provenance {
  tool: 'chagy-studio';
  toolVersion: string;
  file: string;
  kind: string;
  createdAt: string;
  capturedFromGame: boolean;
  game: { repo: string; commit: string | null; build: string | null };
  shots: { id: string; seed?: number; captureId?: string; scene?: string; settings?: Record<string, unknown> }[];
  assets: { id: string; path: string; rights: string }[];
  text?: { skill?: string; skillVersion?: string; promptVersion?: string; model?: string; provider?: string } | null;
  style?: string | null;
  audio?: { id: string; license: string }[];
  approval?: { by: string; at: string } | null;
  notes?: string[];
}
