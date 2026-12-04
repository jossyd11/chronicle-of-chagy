import { Rng } from '../rng';
import type { MissionDefinition, MissionObjective, ObjectiveKind } from './regionTypes';

/**
 * Main missions as data: two for each of the seven playable regions. These describe WHAT a
 * mission asks; whether the game can run each objective kind yet is tracked in docs/STATUS.md.
 * Rewards are shards, unlocks and liberation only. They never touch Time Debt (requirement G2).
 */
const obj = (kind: ObjectiveKind, target: string, params: Record<string, number | string> = {}): MissionObjective => ({ kind, target, params });
const reward = (shards: number, liberation: number, unlocks: string[] = []) => ({ shards, liberation, unlocks });

const MAIN: MissionDefinition[] = [
  // Biochemical Campus: the Cage Chamber frees Prime
  { id: 'campus-cage-chamber', title: 'The Cage Chamber', region: 'biochemical-campus', type: 'main', act: 1, objectives: [obj('destroyNodes', 'power-nodes', { count: 3 }), obj('rescueAlly', 'prime')], prerequisites: [], rewards: reward(120, 60, ['mend-dome-board']), difficulty: 2 },
  { id: 'campus-sweep', title: 'Sweep the Lab', region: 'biochemical-campus', type: 'main', act: 1, objectives: [obj('survive', 'campus', { seconds: 90 })], prerequisites: ['campus-cage-chamber'], rewards: reward(80, 40), difficulty: 2 },
  // Mend Dome District: the hub's own board
  { id: 'dome-first-light', title: 'First Light at the Dome', region: 'mend-dome', type: 'main', act: 1, objectives: [obj('reachPoint', 'dome-heart')], prerequisites: ['campus-cage-chamber'], rewards: reward(60, 50), difficulty: 1 },
  { id: 'dome-supply-run', title: 'Supply Run', region: 'mend-dome', type: 'main', act: 1, objectives: [obj('collect', 'shards', { count: 12 })], prerequisites: ['dome-first-light'], rewards: reward(90, 50), difficulty: 2 },
  // Golden Savanna: roaming cages and an escort
  { id: 'savanna-roaming-cages', title: 'Roaming Cages', region: 'golden-savanna', type: 'main', act: 2, objectives: [obj('rescueAlly', 'any', { count: 2 })], prerequisites: ['dome-first-light'], rewards: reward(110, 50), difficulty: 2 },
  { id: 'savanna-escort', title: 'Escort the Caravan', region: 'golden-savanna', type: 'main', act: 2, objectives: [obj('escort', 'caravan', { distance: 160 })], prerequisites: ['savanna-roaming-cages'], rewards: reward(130, 50, ['burrow-gate', 'row-gate']), difficulty: 3 },
  // Burrow Labs (squirrel): heist, rescue two Rookies, the Warden
  { id: 'burrow-hack-heist', title: 'The Hack Heist', region: 'burrow-labs', type: 'main', act: 3, objectives: [obj('hackTerminals', 'burrow-terminals', { count: 3 })], prerequisites: ['savanna-escort'], rewards: reward(140, 35), difficulty: 3 },
  { id: 'burrow-warden', title: 'The Warden', region: 'burrow-labs', type: 'main', act: 3, objectives: [obj('rescueAlly', 'rookie', { count: 2 }), obj('defeatBoss', 'the-warden')], prerequisites: ['burrow-hack-heist'], rewards: reward(220, 65), difficulty: 4 },
  // Mercenary Row (PAKO): hold the line with PAKO's shield, then an ammo run
  { id: 'row-hold-the-line', title: 'Hold the Line', region: 'mercenary-row', type: 'main', act: 3, objectives: [obj('holdLine', 'row-gate', { waves: 4 })], prerequisites: ['savanna-escort'], rewards: reward(150, 40), difficulty: 3 },
  { id: 'row-ammo-run', title: 'Ammo Run', region: 'mercenary-row', type: 'main', act: 3, objectives: [obj('contractRun', 'ammo-cache', { stops: 3 })], prerequisites: ['row-hold-the-line'], rewards: reward(160, 60, ['yawa-gate']), difficulty: 3 },
  // Yawa Zone (PAKO): the thaw and BIGBANG
  { id: 'yawa-thaw', title: 'Thaw the Night', region: 'yawa-zone', type: 'main', act: 4, objectives: [obj('destroyNodes', 'temporal-anchors', { count: 4 })], prerequisites: ['row-ammo-run'], rewards: reward(180, 40), difficulty: 4 },
  { id: 'yawa-bigbang', title: 'BIGBANG', region: 'yawa-zone', type: 'main', act: 4, objectives: [obj('defeatBoss', 'bigbang'), obj('rescueAlly', 'pako')], prerequisites: ['yawa-thaw'], rewards: reward(300, 60), difficulty: 5 },
  // Limp City (mixed): defend the Dome, rooftop gunship set piece
  { id: 'city-defend-dome', title: 'Defend the Mend Dome', region: 'limp-city', type: 'main', act: 5, objectives: [obj('survive', 'mend-dome', { seconds: 120 })], prerequisites: ['burrow-warden', 'yawa-bigbang'], rewards: reward(200, 50), difficulty: 4 },
  { id: 'city-rooftop-gunship', title: 'Rooftop Gunship', region: 'limp-city', type: 'main', act: 5, objectives: [obj('defeatBoss', 'gunship')], prerequisites: ['city-defend-dome'], rewards: reward(260, 50), difficulty: 5 },
];

export const MISSIONS: Record<string, MissionDefinition> = Object.fromEntries(MAIN.map((m) => [m.id, m]));

interface ContractTemplate {
  slug: string;
  title: string;
  kind: ObjectiveKind;
  target: string;
  /** Parameter that scales with difficulty, and its value at difficulty 1. */
  scaleParam: string;
  base: number;
  shards: number;
  liberation: number;
}

/** Repeatable contracts are generated from these. Add a template to add a contract type. */
export const CONTRACT_TEMPLATES: readonly ContractTemplate[] = [
  { slug: 'purge', title: 'Purge the Patrols', kind: 'survive', target: 'patrols', scaleParam: 'seconds', base: 45, shards: 40, liberation: 3 },
  { slug: 'salvage', title: 'Salvage Run', kind: 'collect', target: 'shards', scaleParam: 'count', base: 6, shards: 35, liberation: 2 },
  { slug: 'terminals', title: 'Terminal Sweep', kind: 'hackTerminals', target: 'terminals', scaleParam: 'count', base: 2, shards: 50, liberation: 4 },
  { slug: 'courier', title: 'Courier Dash', kind: 'contractRun', target: 'courier', scaleParam: 'stops', base: 2, shards: 45, liberation: 3 },
];

/**
 * Deterministic contracts for a region: the same (region, seed, difficulty, count) always yields
 * the same list, so the board a player sees is reproducible and testable. Ids embed the seed, so a
 * new seed is a new set of contracts that can pay out again; the same id never pays twice.
 */
export function generateContracts(region: string, seed: number, difficulty: number, count: number): MissionDefinition[] {
  const d = Math.min(5, Math.max(1, Math.round(Number.isFinite(difficulty) ? difficulty : 1)));
  const rng = new Rng((seed ^ hashString(region)) >>> 0);
  const out: MissionDefinition[] = [];
  const n = Math.max(0, Math.floor(count));
  for (let i = 0; i < n; i++) {
    const t = CONTRACT_TEMPLATES[Math.floor(rng.next() * CONTRACT_TEMPLATES.length)];
    out.push({
      id: `contract:${region}:${seed}:${i}:${t.slug}`,
      title: t.title,
      region,
      type: 'contract',
      objectives: [{ kind: t.kind, target: t.target, params: { [t.scaleParam]: Math.round(t.base * (1 + (d - 1) * 0.5)) } }],
      prerequisites: [],
      rewards: { shards: Math.round(t.shards * (1 + (d - 1) * 0.4)), liberation: t.liberation, unlocks: [] },
      difficulty: d,
    });
  }
  return out;
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
