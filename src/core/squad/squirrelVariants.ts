/**
 * Config table for every Squirrel variant: Prime (the original, hand-placed in the Cage
 * Chamber) and the four Paradox copies found in Rift Cages. Same model, same companion state
 * machine; only the numbers and the loadout differ. See docs/blueprint-squirrel-arc.md
 * Addendum A.2.
 */
export type SquirrelVariantId = 'prime' | 'rookie' | 'hacker' | 'brawler' | 'overclocked';
export type AbilityId = 'zapDrone' | 'hackPulse' | 'dashSlash' | 'snackBomb' | 'swarmDrone' | 'legionSync';

export interface SquirrelVariant {
  id: SquirrelVariantId;
  label: string;
  cyberLevel: 0 | 1 | 2 | 3;
  /** Fur tint, CSS hex string. */
  tint: string;
  /** Emissive colour for cybernetic parts (port, eye, tail spine), CSS hex string. */
  glow: string;
  maxHealth: number;
  moveSpeed: number;
  abilities: AbilityId[];
  /** Relative weight used by the Spawn Director. 0 for prime, which is hand-placed, never
   *  rolled randomly. */
  spawnWeight: number;
  /** Ranged (Zap Drone) damage per hit; only variants with `zapDrone` in `abilities` fire it. */
  zapDamage: number;
  /** Melee (Dash Slash) damage per hit; only variants with `dashSlash` in `abilities` use it. */
  meleeDamage: number;
}

export const SQUIRREL_VARIANTS: Record<SquirrelVariantId, SquirrelVariant> = {
  prime: {
    id: 'prime',
    label: 'Prime',
    cyberLevel: 2,
    tint: '#d98a3d',
    glow: '#b24ae0',
    maxHealth: 80,
    moveSpeed: 5.4,
    abilities: ['zapDrone', 'hackPulse', 'dashSlash', 'legionSync'],
    spawnWeight: 0,
    zapDamage: 16,
    meleeDamage: 20,
  },
  rookie: {
    id: 'rookie',
    label: 'Rookie (Day 1)',
    cyberLevel: 0,
    tint: '#e0a855',
    glow: '#000000', // no cybernetics at cyberLevel 0, so this is never rendered
    maxHealth: 40,
    moveSpeed: 5.8,
    abilities: ['dashSlash', 'snackBomb'],
    spawnWeight: 5,
    zapDamage: 0,
    meleeDamage: 14,
  },
  hacker: {
    id: 'hacker',
    label: 'Hacker (Day 40)',
    cyberLevel: 1,
    tint: '#d1944a',
    glow: '#9a5be0',
    maxHealth: 50,
    moveSpeed: 5.2,
    abilities: ['zapDrone', 'hackPulse'],
    spawnWeight: 4,
    zapDamage: 13,
    meleeDamage: 0,
  },
  brawler: {
    id: 'brawler',
    label: 'Brawler (Day 90)',
    cyberLevel: 2,
    tint: '#c6813d',
    glow: '#e04ab2',
    maxHealth: 70,
    moveSpeed: 5.0,
    abilities: ['dashSlash', 'zapDrone'],
    spawnWeight: 2,
    zapDamage: 12,
    meleeDamage: 24,
  },
  overclocked: {
    id: 'overclocked',
    label: 'Overclocked (Day 150)',
    cyberLevel: 3,
    tint: '#b8742f',
    glow: '#ffffff',
    maxHealth: 65,
    moveSpeed: 5.6,
    abilities: ['zapDrone', 'hackPulse', 'swarmDrone'],
    spawnWeight: 1,
    zapDamage: 18,
    meleeDamage: 0,
  },
};

/** Weighted pick among variants with spawnWeight > 0 (excludes prime, which is never rolled).
 *  `rand` is a 0..1 generator so callers can pass a seeded RNG for determinism. */
export function pickRandomVariant(rand: () => number, excludeOverclocked: boolean): SquirrelVariantId {
  const pool = Object.values(SQUIRREL_VARIANTS).filter(
    (v) => v.spawnWeight > 0 && !(excludeOverclocked && v.id === 'overclocked'),
  );
  const total = pool.reduce((sum, v) => sum + v.spawnWeight, 0);
  let roll = rand() * total;
  for (const v of pool) {
    roll -= v.spawnWeight;
    if (roll <= 0) return v.id;
  }
  return pool[pool.length - 1].id;
}
