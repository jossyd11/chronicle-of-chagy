/**
 * The five Squirrel variants: Prime (the original, hand-placed in the Cage Chamber) and the four
 * Paradox copies found in Rift Cages. Same model, same companion state machine; only the numbers
 * and the loadout differ. The data lives in `core/allies/allyDefinitions.ts` (the single source
 * of truth for every ally, PAKO included); this file is the squirrel-only view of it, kept so the
 * Spawn Director and Rift Cage code can roll variants without ever rolling PAKO.
 * See docs/blueprint-squirrel-arc.md Addendum A.2.
 */
import { ALLIES } from '../allies/allyDefinitions';
import type { AbilityId, AllyDefinition, AllyId } from '../allies/allyTypes';

export type { AbilityId };
export type SquirrelVariantId = Exclude<AllyId, 'pako'>;
export type SquirrelVariant = AllyDefinition;

export const SQUIRREL_VARIANTS: Record<SquirrelVariantId, SquirrelVariant> = {
  prime: ALLIES.prime,
  rookie: ALLIES.rookie,
  hacker: ALLIES.hacker,
  brawler: ALLIES.brawler,
  overclocked: ALLIES.overclocked,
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
    if (roll <= 0) return v.id as SquirrelVariantId;
  }
  return pool[pool.length - 1].id as SquirrelVariantId;
}
