import type { AllyDefinition, AllyId } from './allyTypes';

/**
 * Every ally as data. Loadouts follow the design brief:
 *  - Rookie (Day 1, no cyber): dashSlash, snackBomb
 *  - Hacker (Day 40): zapDrone, hackPulse
 *  - Brawler (Day 90): dashSlash, zapDrone
 *  - Overclocked (Day 150, rare): zapDrone, hackPulse, swarmDrone
 *  - Prime (the original): every squirrel ability plus legionSync
 *  - PAKO (ex-mercenary tank, front-left): stasisShield, mercBarrage, tauntFire, lastPresent,
 *    absorbRelease
 * Palette: squirrels violet-orange, PAKO emerald-gold with red accents.
 */
export const ALLIES: Record<AllyId, AllyDefinition> = {
  prime: {
    id: 'prime', label: 'Prime', model: 'squirrel', archetype: 'striker',
    tint: '#d98a3d', glow: '#b24ae0', cyberLevel: 2, maxHealth: 80, moveSpeed: 5.4,
    formationSlot: null, abilities: ['zapDrone', 'hackPulse', 'dashSlash', 'snackBomb', 'swarmDrone', 'legionSync'],
    introSequence: 'unbinding', spawnWeight: 0, zapDamage: 16, meleeDamage: 20,
  },
  rookie: {
    id: 'rookie', label: 'Rookie (Day 1)', model: 'squirrel', archetype: 'striker',
    tint: '#e0a855', glow: '#000000', cyberLevel: 0, maxHealth: 40, moveSpeed: 5.8,
    formationSlot: null, abilities: ['dashSlash', 'snackBomb'],
    introSequence: 'short', spawnWeight: 5, zapDamage: 0, meleeDamage: 14,
  },
  hacker: {
    id: 'hacker', label: 'Hacker (Day 40)', model: 'squirrel', archetype: 'support',
    tint: '#d1944a', glow: '#9a5be0', cyberLevel: 1, maxHealth: 50, moveSpeed: 5.2,
    formationSlot: null, abilities: ['zapDrone', 'hackPulse'],
    introSequence: 'short', spawnWeight: 4, zapDamage: 13, meleeDamage: 0,
  },
  brawler: {
    id: 'brawler', label: 'Brawler (Day 90)', model: 'squirrel', archetype: 'striker',
    tint: '#c6813d', glow: '#e04ab2', cyberLevel: 2, maxHealth: 70, moveSpeed: 5.0,
    formationSlot: null, abilities: ['dashSlash', 'zapDrone'],
    introSequence: 'short', spawnWeight: 2, zapDamage: 12, meleeDamage: 24,
  },
  overclocked: {
    id: 'overclocked', label: 'Overclocked (Day 150)', model: 'squirrel', archetype: 'support',
    tint: '#b8742f', glow: '#ffffff', cyberLevel: 3, maxHealth: 65, moveSpeed: 5.6,
    formationSlot: null, abilities: ['zapDrone', 'hackPulse', 'swarmDrone'],
    introSequence: 'short', spawnWeight: 1, zapDamage: 18, meleeDamage: 0,
  },
  pako: {
    id: 'pako', label: 'PAKO', model: 'pako', archetype: 'tank',
    tint: '#1f8f5f', glow: '#3ee08a', cyberLevel: 0, maxHealth: 140, moveSpeed: 4.2,
    // front-left of the player: negative z is ahead (formation z measures distance behind)
    formationSlot: { x: -2.3, z: -1.6 },
    abilities: ['stasisShield', 'mercBarrage', 'tauntFire', 'lastPresent', 'absorbRelease'],
    introSequence: 'thaw', spawnWeight: 0, zapDamage: 9, meleeDamage: 0,
  },
};

/** Abilities that give an ally a ranged attack in the companion state machine. */
export const RANGED_ABILITIES = ['zapDrone', 'mercBarrage'] as const;
/** Abilities that give an ally a melee attack. */
export const MELEE_ABILITIES = ['dashSlash'] as const;

export function hasRanged(def: AllyDefinition): boolean {
  return def.abilities.some((a) => (RANGED_ABILITIES as readonly string[]).includes(a));
}

export function hasMelee(def: AllyDefinition): boolean {
  return def.abilities.some((a) => (MELEE_ABILITIES as readonly string[]).includes(a));
}
