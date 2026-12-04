/**
 * Region and mission data model. Pure data: a region's look, neighbours, anchors and enemy mix,
 * and a mission's objectives and rewards, are config in `regionData.ts` and `missionData.ts`,
 * never logic. The rules that act on them live in `worldProgress.ts`.
 */
export type Dominance = 'squirrel' | 'pako' | 'mixed' | 'neutral' | 'hub' | 'finale';

export type ObjectiveKind =
  | 'rescueAlly' | 'destroyNodes' | 'hackTerminals' | 'holdLine' | 'escort'
  | 'reachPoint' | 'collect' | 'defeatBoss' | 'survive' | 'timeScrubPuzzle' | 'contractRun';

export interface RegionAnchor {
  id: string;
  x: number;
  y: number;
  z: number;
  kind: 'cage' | 'bubble' | 'gate' | 'terminal' | 'spawn' | 'cache';
}

export interface EnemyWeight {
  kind: 'scrapper' | 'drone' | 'brute' | 'maru';
  weight: number;
}

export interface RegionBudget {
  /** Rough ceilings used to review each region against the performance budget. */
  maxEnemies: number;
  maxDrawCalls: number;
}

export interface RegionDefinition {
  id: string;
  name: string;
  dominance: Dominance;
  /** Key into `PROFILES` (core/environment/profiles.ts). */
  profileId: string;
  neighbours: string[];
  /** Regions that must all be liberated to the gate threshold before this one opens. Empty for
   *  the start region and the hub. */
  unlockedBy: string[];
  anchors: RegionAnchor[];
  /** Allies that can be freed here (rift cages or bubbles). */
  allyPool: string[];
  enemyTable: EnemyWeight[];
  budget: RegionBudget;
  /** True once the region has real content; false for data stubs with a profile only. */
  playable: boolean;
}

export interface MissionObjective {
  kind: ObjectiveKind;
  target: string;
  params: Record<string, number | string>;
}

export interface MissionRewards {
  shards: number;
  unlocks: string[];
  /** Liberation points added to the mission's region (0..100 total, never decreasing). */
  liberation: number;
}

export interface MissionDefinition {
  id: string;
  title: string;
  region: string;
  type: 'main' | 'contract';
  act?: number;
  objectives: MissionObjective[];
  /** Mission ids that must be completed first. */
  prerequisites: string[];
  rewards: MissionRewards;
  /** 1 (easy) to 5 (hard). */
  difficulty: number;
}

export interface RegionState {
  id: string;
  /** 0..100, monotonic. */
  liberation: number;
  completedMissions: string[];
  alliesFreed: number;
}

/** Liberation at which the region's visible changes kick in. */
export const LIBERATION_TIERS = [25, 50, 75, 100] as const;

/** Liberation each kind of gate requires of the regions that unlock it. */
export const GATE_LIBERATION = { normal: 50, mixed: 100 } as const;
