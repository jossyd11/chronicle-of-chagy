import type { Region } from '../map';

/** Every kind of contract the game knows. The first three are the original rotation. */
export type MissionKind =
  | 'hunt' | 'defend' | 'survive'
  | 'escort' | 'holdLine' | 'patrolBreaker' | 'trackerHunt'
  | 'demolition' | 'riftDefense' | 'salvage' | 'rescue' | 'bossHunt';

/** Optional systems a template may lean on. A missing one swaps in the template's fallback kind. */
export type Capability = 'navmesh' | 'vfx' | 'cosmeticPhysics' | 'cages';

/** How a mission announces itself in the world (docs/MASTER_PLAN.md 5.2): a light shaft, a ground ring or a lamp. */
export type LightingCue = 'beacon' | 'ring' | 'lamp';

export interface MissionObjective {
  kind: string;
  target: number;
  params?: Record<string, unknown>;
}

/** A contract as data: what it asks, where it fits, what it pays. The director picks one by region, difficulty and seed. */
export interface MissionTemplate {
  id: string;
  kind: MissionKind;
  /** Map regions where this contract is offered. */
  regions: readonly Region[];
  /** 1 to 5: the lowest threat tier (plus one) at which it is offered. */
  difficulty: 1 | 2 | 3 | 4 | 5;
  objectives: readonly MissionObjective[];
  /** Key into the economy's reward rules (Pillar D). */
  rewardRuleId: string;
  lightingCue?: LightingCue;
  /** Optional systems it needs; without them it degrades to `fallback`. */
  needs?: readonly Capability[];
  /** The simpler kind that stands in when a need is missing or the region does not fit. */
  fallback?: MissionKind;
}

/** What the game can do right now. */
export interface Capabilities {
  navmesh: boolean;
  vfx: boolean;
  cosmeticPhysics: boolean;
  /** At least one Rift Cage is spawned and still shut (Rescue needs one). Optional so older callers need not name it. */
  cages?: boolean;
}

export const NO_CAPABILITIES: Capabilities = { navmesh: false, vfx: false, cosmeticPhysics: false };

/** A request for the game to spawn a group, made by a mission. The mission never spawns anything itself. */
export interface SpawnRequest {
  /** Enemies in the group; the game composes the kinds for the current tier and region. */
  count: number;
  /** Where, as an angle (radians, 0 = +x) and a distance from `around`. */
  angle: number;
  distance: number;
  around: { x: number; z: number };
  /** The point these enemies go for (instead of CHAGY) until CHAGY comes close. */
  target: { x: number; z: number } | null;
  tag: string;
}
