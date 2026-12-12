/**
 * Card studio contract: the capture tool (tools/card-foundry) sends one `StudioSpec` per card to
 * the `?cardstudio` page and gets a transparent PNG back. Pure types and data, no Three.js.
 * This folder is lazy-loaded by the `?cardstudio` route only and is never part of normal play.
 */
export type SubjectKind = 'chagy' | 'echo' | 'ally' | 'enemy' | 'weapon' | 'vehicle' | 'scene';

export interface StudioSpec {
  /** Card id, for logs only. */
  id: string;
  subject: SubjectKind;
  /** ally id, enemy kind, weapon id, `crab`, or scene id (`mend-dome`, `yawa-zone`, `unbinding`, `thaw`, `bigbang`). */
  ref: string;
  /** Weapon CHAGY holds (`chagy` and `echo` subjects). */
  weapon?: string;
  /** Key of `POSES` (camera and turn). */
  pose: string;
  /** What the subject is doing: `idle`, `strike`, `zap`, `hack`, `guard`, `frozen`, `thaw`. */
  action?: string;
  width: number;
  height: number;
  /** Rim light colour, 0xRRGGBB. */
  rim: number;
  /** Ground bounce colour, 0xRRGGBB (the region's hemisphere ground). */
  bounce: number;
}

export interface PoseDef {
  /** Camera azimuth around the subject, degrees (0 = in front, positive = to the subject's left). */
  yaw: number;
  /** Camera elevation, degrees (negative = low angle, looking up). */
  pitch: number;
  /** Camera distance as a multiple of the framing size, the larger of the subject's height and its width divided by the frame's aspect. */
  dist: number;
  fov: number;
  /** Look-at height as a fraction of the subject's height. */
  target: number;
  /** Subject turn about the vertical axis, degrees. */
  turn: number;
}

/** One lens, one grade, one frame system (blueprint 3.5): the fov stays in a narrow band. */
export const POSES: Record<string, PoseDef> = {
  // heroes and allies: low three-quarter angle
  'hero-aim': { yaw: 14, pitch: -6, dist: 2.6, fov: 30, target: 0.5, turn: -62 },
  'hero-idle': { yaw: 22, pitch: -5, dist: 2.6, fov: 30, target: 0.5, turn: -14 },
  'ally-idle': { yaw: 20, pitch: -5, dist: 2.6, fov: 30, target: 0.5, turn: -12 },
  'ally-strike': { yaw: 26, pitch: -6, dist: 2.65, fov: 30, target: 0.5, turn: -22 },
  'ally-guard': { yaw: 18, pitch: -4, dist: 2.65, fov: 30, target: 0.5, turn: -10 },
  'echo-ghosts': { yaw: 14, pitch: -5, dist: 2.8, fov: 30, target: 0.5, turn: -62 },
  // enemies and bosses: low angle, looming
  'boss-loom': { yaw: 18, pitch: -12, dist: 2.5, fov: 30, target: 0.52, turn: -12 },
  'enemy-hover': { yaw: 24, pitch: -4, dist: 2.7, fov: 30, target: 0.5, turn: -20 },
  // hardware
  'product-hero': { yaw: 36, pitch: 8, dist: 1.75, fov: 28, target: 0.5, turn: 0 },
  'vehicle-hero': { yaw: 32, pitch: 2, dist: 2.5, fov: 30, target: 0.46, turn: 0 },
  // scenes and moments
  'scene-wide': { yaw: 14, pitch: 0, dist: 2.6, fov: 32, target: 0.5, turn: 0 },
  'scene-low': { yaw: 12, pitch: -8, dist: 2.6, fov: 32, target: 0.52, turn: 0 },
};

/** The art is captured portrait and cropped by the layout; this is the blueprint's capture size. */
export const CAPTURE_SIZE = { width: 3000, height: 4200 } as const;
