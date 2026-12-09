import type { Rng } from '../../src/core/rng';
import type { EnemyKind } from '../../src/core/waves';
import type { Region } from '../../src/core/map';

export type MissionKind = 'hunt' | 'defend' | 'survive';

export interface MissionDef {
  id: string;
  kind: MissionKind;
  title: string;
  /** Short line shown under the title while the mission is active. */
  hint: (goal: number) => string;
  /** Target count or seconds, scaled lightly by tier. */
  goal: (tier: number) => number;
  scoreAward: number;
  debtRelief: number;
}

/** One enemy kind to hunt per mission, cycling so every kind gets a turn. */
const HUNT_KINDS: EnemyKind[] = ['scrapper', 'drone', 'brute'];

export const MISSION_DEFS: Record<MissionKind, MissionDef> = {
  hunt: {
    id: 'hunt', kind: 'hunt', title: 'CONTRACT: CULL',
    hint: (goal) => `Kill ${goal} marked hostiles`,
    goal: (tier) => 4 + Math.min(tier, 3) * 2,
    scoreAward: 400,
    debtRelief: 8,
  },
  defend: {
    id: 'defend', kind: 'defend', title: 'CONTRACT: HOLD THE CAMP',
    hint: () => 'Clear a camp and keep it clear',
    goal: () => 1,
    scoreAward: 600,
    debtRelief: 12,
  },
  survive: {
    id: 'survive', kind: 'survive', title: 'CONTRACT: STAND YOUR GROUND',
    hint: (goal) => `Survive ${goal}s without leaving this ground`,
    goal: () => 45,
    scoreAward: 500,
    debtRelief: 10,
  },
};

export interface MissionState {
  def: MissionDef;
  /** Which enemy kind this hunt wants, set only for `kind === 'hunt'`. */
  huntKind: EnemyKind | null;
  progress: number;
  goal: number;
  /** For `defend`: the camp being held, picked when the mission starts. */
  campIndex: number | null;
  /** For `survive`: the anchor point the player must stay near. */
  anchor: { x: number; z: number } | null;
  complete: boolean;
  failed: boolean;
}

/** Text the HUD shows for one mission in progress. */
export function missionLine(m: MissionState): string {
  if (m.def.kind === 'hunt') return `${m.def.title} · ${m.huntKind?.toUpperCase()} ${Math.min(m.progress, m.goal)}/${m.goal}`;
  if (m.def.kind === 'survive') return `${m.def.title} · ${Math.min(m.progress, m.goal)}/${m.goal}S`;
  return `${m.def.title} · ${m.progress >= m.goal ? 'CLEAR' : 'ENGAGED'}`;
}

/**
 * Rotates one optional side-objective at a time: kill a set number of a given enemy kind,
 * clear and hold a camp, or survive near a fixed spot without wandering off. Completing one
 * awards score and a little Time Debt relief, then offers a new one after a short break.
 * Pure and deterministic given the same rng stream, in the style of ThreatDirector/DropDirector.
 */
/** The contract rotation every normal run uses. */
export const DEFAULT_MISSION_ORDER: readonly MissionKind[] = ['hunt', 'defend', 'survive'];

export class MissionDirector {
  current: MissionState | null = null;
  private cooldown = 6;
  private cycle = 0;
  completedCount = 0;

  /** Contract rotation. A daily run sets its seeded order; normal runs use the default. */
  private order: readonly MissionKind[] = DEFAULT_MISSION_ORDER;

  constructor(private readonly rng: Rng) {}

  /** Sets the rotation (e.g. a daily challenge's seeded order). Unknown or empty input keeps the default. */
  setOrder(order: readonly string[]): void {
    const valid = order.filter((k): k is MissionKind => k === 'hunt' || k === 'defend' || k === 'survive');
    this.order = valid.length > 0 ? valid : DEFAULT_MISSION_ORDER;
  }

  reset(): void {
    this.current = null;
    this.cooldown = 6;
    this.cycle = 0;
    this.completedCount = 0;
  }

  /** Call once per frame. `campCount` lets `defend` missions pick a valid camp index. */
  update(dt: number, tier: number, region: Region, px: number, pz: number, campCount: number): void {
    if (this.current) return;
    this.cooldown -= dt;
    if (this.cooldown > 0) return;
    this.current = this.rollMission(tier, region, px, pz, campCount);
    this.cooldown = 8;
  }

  private rollMission(tier: number, region: Region, px: number, pz: number, campCount: number): MissionState {
    const order = this.order;
    // defend needs at least one camp to exist; otherwise skip to the next kind in rotation
    let kind = order[this.cycle % order.length];
    if (kind === 'defend' && campCount === 0) kind = 'hunt';
    this.cycle++;
    const def = MISSION_DEFS[kind];
    const goal = def.goal(tier);
    if (kind === 'hunt') {
      const huntKind = HUNT_KINDS[Math.min(tier, 2)] ?? 'scrapper';
      return { def, huntKind, progress: 0, goal, campIndex: null, anchor: null, complete: false, failed: false };
    }
    if (kind === 'defend') {
      return { def, huntKind: null, progress: 0, goal, campIndex: Math.floor(this.rng.next() * campCount), anchor: null, complete: false, failed: false };
    }
    void region;
    return { def, huntKind: null, progress: 0, goal, campIndex: null, anchor: { x: px, z: pz }, complete: false, failed: false };
  }

  /** A hostile died. Advances a matching `hunt` mission. */
  onKill(kind: EnemyKind): void {
    const m = this.current;
    if (!m || m.complete || m.def.kind !== 'hunt' || m.huntKind !== kind) return;
    m.progress = Math.min(m.goal, m.progress + 1);
    if (m.progress >= m.goal) m.complete = true;
  }

  /** A camp's garrison was just wiped out. Advances a matching `defend` mission. */
  onCampCleared(campIndex: number): void {
    const m = this.current;
    if (!m || m.complete || m.def.kind !== 'defend' || m.campIndex !== campIndex) return;
    m.progress = m.goal;
    m.complete = true;
  }

  /** Tracks `survive`: call every frame with how far the player is from the anchor. */
  tickSurvive(dt: number, distFromAnchor: number): void {
    const m = this.current;
    if (!m || m.complete || m.def.kind !== 'survive' || !m.anchor) return;
    if (distFromAnchor > 16) {
      // wandering off resets the clock rather than failing outright, so one bad dash does not
      // waste the whole contract
      m.progress = Math.max(0, m.progress - dt * 2);
      return;
    }
    m.progress = Math.min(m.goal, m.progress + dt);
    if (m.progress >= m.goal) m.complete = true;
  }

  /** Claim the completed mission's reward and clear it so a new one can roll. Returns null if nothing to claim. */
  claim(): { scoreAward: number; debtRelief: number } | null {
    const m = this.current;
    if (!m || !m.complete) return null;
    this.current = null;
    this.cooldown = 6;
    this.completedCount++;
    return { scoreAward: m.def.scoreAward, debtRelief: m.def.debtRelief };
  }
}
