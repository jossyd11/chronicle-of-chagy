import type { EnemyWeight, RegionAnchor, RegionBudget, RegionDefinition } from './regionTypes';

/**
 * Every region as data. Seven are marked `playable`; the other eight are stubs that carry a
 * correct profile and graph position but no content yet. Dominance follows the story: squirrel
 * regions hold Rift Cages, PAKO regions hold Stasis Bubbles, mixed regions hold both.
 *
 * NOTE on naming: the brief calls the glass-skyline region "Limp City". The id is kept as
 * `limp-city`, but the project is moving away from limp framing in lore, so the display name
 * needs the owner's decision; change `name` here only.
 */
const ENEMIES: EnemyWeight[] = [
  { kind: 'scrapper', weight: 5 },
  { kind: 'drone', weight: 3 },
  { kind: 'brute', weight: 1 },
];
const BUDGET: RegionBudget = { maxEnemies: 14, maxDrawCalls: 190 };
const gate = (id: string, x: number, z: number): RegionAnchor => ({ id, x, y: 0, z, kind: 'gate' });

function region(r: Omit<RegionDefinition, 'anchors' | 'allyPool' | 'enemyTable' | 'budget' | 'playable'> & Partial<RegionDefinition>): RegionDefinition {
  return { anchors: [], allyPool: [], enemyTable: ENEMIES, budget: BUDGET, playable: false, ...r };
}

export const REGIONS: Record<string, RegionDefinition> = {
  // ---- hub and start ----
  'mend-dome': region({ id: 'mend-dome', name: 'Mend Dome District', dominance: 'hub', profileId: 'golden-savanna', neighbours: ['biochemical-campus', 'golden-savanna', 'limp-city'], unlockedBy: [], playable: true, anchors: [gate('dome-gate-campus', -20, 0), gate('dome-gate-savanna', 20, 0), gate('dome-gate-city', 0, 20)] }),
  'biochemical-campus': region({ id: 'biochemical-campus', name: 'Biochemical Campus', dominance: 'neutral', profileId: 'campus-lab', neighbours: ['mend-dome'], unlockedBy: [], playable: true, allyPool: ['prime'], anchors: [{ id: 'cage-chamber', x: 0, y: 0, z: -30, kind: 'cage' }] }),
  'golden-savanna': region({ id: 'golden-savanna', name: 'Golden Savanna', dominance: 'neutral', profileId: 'golden-savanna', neighbours: ['mend-dome', 'burrow-labs', 'mercenary-row'], unlockedBy: [], playable: true, allyPool: ['rookie', 'hacker', 'brawler'], anchors: [{ id: 'savanna-cage-a', x: 50, y: 0, z: 20, kind: 'cage' }, { id: 'savanna-cage-b', x: -40, y: 0, z: 35, kind: 'cage' }] }),
  // ---- squirrel side ----
  'burrow-labs': region({ id: 'burrow-labs', name: 'Burrow Labs', dominance: 'squirrel', profileId: 'violet-burrow', neighbours: ['golden-savanna', 'acorn-spire'], unlockedBy: ['golden-savanna'], playable: true, allyPool: ['rookie', 'hacker', 'brawler'], anchors: [{ id: 'burrow-cage-row-1', x: 0, y: 6, z: 0, kind: 'cage' }, { id: 'burrow-terminal-a', x: 12, y: 0, z: 8, kind: 'terminal' }] }),
  'acorn-spire': region({ id: 'acorn-spire', name: 'Acorn Spire', dominance: 'squirrel', profileId: 'violet-burrow', neighbours: ['burrow-labs'], unlockedBy: ['burrow-labs'] }),
  // ---- PAKO side ----
  'mercenary-row': region({ id: 'mercenary-row', name: 'Mercenary Row', dominance: 'pako', profileId: 'golden-savanna', neighbours: ['golden-savanna', 'yawa-zone'], unlockedBy: ['golden-savanna'], playable: true, anchors: [{ id: 'row-cache-a', x: 15, y: 0, z: 10, kind: 'cache' }] }),
  'yawa-zone': region({ id: 'yawa-zone', name: 'Yawa Zone', dominance: 'pako', profileId: 'golden-savanna', neighbours: ['mercenary-row', 'singularity-fields'], unlockedBy: ['mercenary-row'], playable: true, allyPool: ['pako'], anchors: [{ id: 'yawa-bubble', x: 0, y: 0, z: 0, kind: 'bubble' }] }),
  // ---- mixed ----
  'limp-city': region({ id: 'limp-city', name: 'Limp City', dominance: 'mixed', profileId: 'campus-lab', neighbours: ['mend-dome', 'paradox-market', 'glass-highway'], unlockedBy: ['burrow-labs', 'mercenary-row'], playable: true, allyPool: ['rookie', 'hacker', 'brawler', 'overclocked'], anchors: [{ id: 'city-cage-a', x: -20, y: 0, z: 10, kind: 'cage' }, { id: 'city-bubble-a', x: 25, y: 0, z: -15, kind: 'bubble' }] }),
  'paradox-market': region({ id: 'paradox-market', name: 'Paradox Market', dominance: 'mixed', profileId: 'violet-burrow', neighbours: ['limp-city'], unlockedBy: ['limp-city', 'acorn-spire'] }),
  'singularity-fields': region({ id: 'singularity-fields', name: 'Singularity Fields', dominance: 'mixed', profileId: 'violet-burrow', neighbours: ['yawa-zone', 'the-knot'], unlockedBy: ['yawa-zone', 'acorn-spire'] }),
  // ---- stubs on the road to the finale ----
  'fractured-coast': region({ id: 'fractured-coast', name: 'Fractured Coast', dominance: 'neutral', profileId: 'campus-lab', neighbours: ['glass-highway'], unlockedBy: ['glass-highway'] }),
  'glass-highway': region({ id: 'glass-highway', name: 'Glass Highway', dominance: 'neutral', profileId: 'campus-lab', neighbours: ['limp-city', 'fractured-coast', 'maru-foundry'], unlockedBy: ['limp-city'] }),
  'maru-foundry': region({ id: 'maru-foundry', name: 'MARU Foundry', dominance: 'neutral', profileId: 'violet-burrow', neighbours: ['glass-highway', 'ancient-ruins', 'the-knot'], unlockedBy: ['glass-highway'] }),
  'ancient-ruins': region({ id: 'ancient-ruins', name: 'Ancient Ruins', dominance: 'neutral', profileId: 'golden-savanna', neighbours: ['maru-foundry'], unlockedBy: ['maru-foundry'] }),
  'the-knot': region({ id: 'the-knot', name: 'The Knot', dominance: 'finale', profileId: 'violet-burrow', neighbours: ['singularity-fields', 'maru-foundry'], unlockedBy: ['singularity-fields', 'maru-foundry'] }),
};

export const START_REGION = 'biochemical-campus';
export const HUB_REGION = 'mend-dome';
export const PLAYABLE_REGIONS = Object.values(REGIONS).filter((r) => r.playable).map((r) => r.id);
