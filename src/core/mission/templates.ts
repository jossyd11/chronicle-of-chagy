import type { MissionTemplate } from './types';

const ALL = ['campus', 'savanna', 'city', 'coast', 'dome', 'desert', 'industrial', 'winter'] as const;

/**
 * Every contract as data. The first three are the original rotation (open to every region and
 * tier). The rest are the navigation-based contracts of Pillar C; each names the simpler kind it
 * becomes when navigation is not available (MP-R8).
 *
 * Time Debt: none of these relieve it (requirement G2). They pay score only; `rewardRuleId` is the
 * hook the economy (P5) reads for shards and XP.
 */
export const TEMPLATES: readonly MissionTemplate[] = [
  { id: 'cull', kind: 'hunt', regions: ALL, difficulty: 1, objectives: [{ kind: 'kill', target: 4 }], rewardRuleId: 'reward.hunt' },
  { id: 'hold-the-camp', kind: 'defend', regions: ALL, difficulty: 1, objectives: [{ kind: 'clearCamp', target: 1 }], rewardRuleId: 'reward.defend' },
  { id: 'stand-your-ground', kind: 'survive', regions: ALL, difficulty: 1, objectives: [{ kind: 'surviveSeconds', target: 45 }], rewardRuleId: 'reward.survive' },
  {
    id: 'hold-the-line', kind: 'holdLine', regions: ['savanna', 'city', 'industrial', 'campus'], difficulty: 2,
    objectives: [{ kind: 'holdWaves', target: 3, params: { perWave: 3 } }], rewardRuleId: 'reward.holdLine', lightingCue: 'ring', needs: ['navmesh'], fallback: 'defend',
  },
  {
    id: 'escort-convoy', kind: 'escort', regions: ['savanna', 'coast', 'city'], difficulty: 2,
    objectives: [{ kind: 'escortMetres', target: 110 }], rewardRuleId: 'reward.escort', lightingCue: 'lamp', needs: ['navmesh'], fallback: 'hunt',
  },
  {
    id: 'tracker-hunt', kind: 'trackerHunt', regions: ['desert', 'winter', 'savanna', 'coast'], difficulty: 3,
    objectives: [{ kind: 'killMarked', target: 1, params: { kind: 'tracker' } }], rewardRuleId: 'reward.trackerHunt', lightingCue: 'ring', needs: ['navmesh'], fallback: 'hunt',
  },
  {
    id: 'patrol-breaker', kind: 'patrolBreaker', regions: ['industrial', 'campus', 'city'], difficulty: 2,
    objectives: [{ kind: 'disableBeacons', target: 3 }], rewardRuleId: 'reward.patrolBreaker', lightingCue: 'beacon', needs: ['navmesh'], fallback: 'survive',
  },
];

export function templatesOf(kind: string): MissionTemplate[] {
  return TEMPLATES.filter((t) => t.kind === kind);
}
