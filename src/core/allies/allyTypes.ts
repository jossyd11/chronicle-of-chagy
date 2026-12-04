import type { Vec2 } from '../math';

/**
 * Data model for every ally. Allies, abilities and balance numbers are config, not logic: add
 * an ally by adding an entry to `ALLIES` (allyDefinitions.ts), with no logic change.
 */
export type AllyId = 'prime' | 'rookie' | 'hacker' | 'brawler' | 'overclocked' | 'pako';

export type AbilityId =
  | 'zapDrone'
  | 'hackPulse'
  | 'dashSlash'
  | 'snackBomb'
  | 'swarmDrone'
  | 'legionSync'
  | 'stasisShield'
  | 'mercBarrage'
  | 'tauntFire'
  | 'lastPresent'
  | 'absorbRelease';

export type AllyArchetype = 'striker' | 'support' | 'tank';

/** Which cinematic introduces the ally when it is freed. */
export type IntroSequence = 'unbinding' | 'thaw' | 'short';

/** Which model file the render layer loads for this ally (see `ALLY_MODELS`). */
export type AllyModelKey = 'squirrel' | 'pako';

export interface AllyDefinition {
  id: AllyId;
  label: string;
  model: AllyModelKey;
  archetype: AllyArchetype;
  /** Body tint, CSS hex string (`#rrggbb`). */
  tint: string;
  /** Emissive colour for glowing parts, CSS hex string (`#rrggbb`). */
  glow: string;
  /** 0 none, up to 3 fully cybernetic. Drives glow strength on the squirrel variants. */
  cyberLevel: 0 | 1 | 2 | 3;
  maxHealth: number;
  moveSpeed: number;
  /** Fixed formation offset in player-local space (x right, z back), or null for the squad's
   *  automatic arc slot. PAKO holds front-left, so z is negative (ahead of the player). */
  formationSlot: Vec2 | null;
  abilities: AbilityId[];
  introSequence: IntroSequence;
  /** Spawn Director weight. 0 means never rolled (Prime and PAKO are placed by the story). */
  spawnWeight: number;
  /** Damage per ranged hit (Zap Drone, or PAKO's Merc Barrage rounds). 0 if no ranged attack. */
  zapDamage: number;
  /** Damage per Dash Slash hit. 0 if no melee. */
  meleeDamage: number;
}

export const ALLY_IDS: readonly AllyId[] = ['prime', 'rookie', 'hacker', 'brawler', 'overclocked', 'pako'];
