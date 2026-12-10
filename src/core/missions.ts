import { Rng } from './rng';
import type { EnemyKind } from './waves';
import type { Region } from './map';
import { pickTemplate } from './mission/pick';
import { TEMPLATES } from './mission/templates';
import { NO_CAPABILITIES, type Capabilities, type MissionKind, type MissionTemplate } from './mission/types';

export type { MissionKind } from './mission/types';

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

export const MISSION_DEFS: Record<'hunt' | 'defend' | 'survive' | 'escort' | 'holdLine' | 'patrolBreaker' | 'trackerHunt' | 'riftDefense' | 'salvage' | 'demolition' | 'bossHunt' | 'rescue', MissionDef> = {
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
  // The navigation contracts (docs/MASTER_PLAN.md pillar C). None relieves Time Debt: they pay score
  // and the economy's reward rule (`MissionTemplate.rewardRuleId`), nothing else.
  holdLine: {
    id: 'holdLine', kind: 'holdLine', title: 'CONTRACT: HOLD THE LINE',
    hint: (goal) => `Hold the marked point through ${goal} waves`,
    goal: (tier) => 3 + (tier >= 3 ? 1 : 0),
    scoreAward: 700,
    debtRelief: 0,
  },
  escort: {
    id: 'escort', kind: 'escort', title: 'CONTRACT: ESCORT THE CONVOY',
    hint: () => 'Walk the convoy to its destination',
    goal: (tier) => 100 + Math.min(tier, 4) * 12,
    scoreAward: 800,
    debtRelief: 0,
  },
  trackerHunt: {
    id: 'trackerHunt', kind: 'trackerHunt', title: 'CONTRACT: RUN DOWN THE TRACKER',
    hint: () => 'Corner the marked tracker before it gets away',
    goal: () => 1,
    scoreAward: 750,
    debtRelief: 0,
  },
  patrolBreaker: {
    id: 'patrolBreaker', kind: 'patrolBreaker', title: 'CONTRACT: BREAK THE PATROL',
    hint: (goal) => `Switch off ${goal} beacons without being seen`,
    goal: (tier) => 3 + (tier >= 3 ? 1 : 0),
    scoreAward: 650,
    debtRelief: 0,
  },
  // The effect contracts (P6): they read in light and effects, and, like the navigation ones, never relieve Time Debt.
  riftDefense: {
    id: 'riftDefense', kind: 'riftDefense', title: 'CONTRACT: RIFT DEFENSE',
    hint: () => 'Stay by the stabilizer and keep the pulses off it',
    goal: () => 100,
    scoreAward: 850,
    debtRelief: 0,
  },
  salvage: {
    id: 'salvage', kind: 'salvage', title: 'CONTRACT: SALVAGE RUN',
    hint: (goal) => `Gather ${goal} crates before the clock runs out`,
    goal: (tier) => 4 + (tier >= 3 ? 1 : 0),
    scoreAward: 700,
    debtRelief: 0,
  },
  demolition: {
    id: 'demolition', kind: 'demolition', title: 'CONTRACT: DEMOLITION',
    hint: (goal) => `Bring down ${goal} marked siege rigs`,
    goal: () => 3,
    scoreAward: 900,
    debtRelief: 0,
  },
  rescue: {
    id: 'rescue', kind: 'rescue', title: 'CONTRACT: RESCUE',
    hint: () => 'Reach the marked Rift Cage and hold G to free the captive',
    goal: () => 1,
    scoreAward: 800,
    debtRelief: 0,
  },
  bossHunt: {
    id: 'bossHunt', kind: 'bossHunt', title: 'CONTRACT: BOSS HUNT',
    hint: () => 'Take down the marked colossus. Watch the ground for its slam',
    goal: () => 1,
    scoreAward: 1100,
    debtRelief: 0,
  },
};

/** Numbers a navigation contract needs, derived from the run's seed so the same seed always rolls the same contract. */
export interface MissionSpec {
  seed: number;
  waves?: number;
  perWave?: number;
  routeLength?: number;
  beacons?: number;
  /** Rift Defense: seconds of standing close that fill the charge, and enemies per pulse. */
  duration?: number;
  /** Salvage Run: crates. Demolition: rigs. */
  items?: number;
}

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
  /** The template this contract came from (null only for states built by hand in tests). */
  template: MissionTemplate | null;
  /** True when a navigation contract could not run here and this simpler one stands in for it. */
  degraded: boolean;
  /** Seeded parameters for the navigation contracts. */
  spec: MissionSpec | null;
}

/** Text the HUD shows for one mission in progress. */
export function missionLine(m: MissionState): string {
  if (m.def.kind === 'hunt') return `${m.def.title} · ${m.huntKind?.toUpperCase()} ${Math.min(m.progress, m.goal)}/${m.goal}`;
  if (m.def.kind === 'survive') return `${m.def.title} · ${Math.min(m.progress, m.goal)}/${m.goal}S`;
  if (m.def.kind === 'holdLine') return `${m.def.title} · WAVE ${Math.min(m.progress + 1, m.goal)}/${m.goal}`;
  if (m.def.kind === 'escort') return `${m.def.title} · ${Math.min(Math.floor(m.progress), m.goal)}/${m.goal}M`;
  if (m.def.kind === 'patrolBreaker') return `${m.def.title} · BEACONS ${Math.min(m.progress, m.goal)}/${m.goal}`;
  if (m.def.kind === 'trackerHunt') return `${m.def.title} · ${m.complete ? 'DOWN' : 'HUNTING'}`;
  if (m.def.kind === 'riftDefense') return `${m.def.title} · CHARGE ${Math.min(Math.floor(m.progress), m.goal)}%`;
  if (m.def.kind === 'salvage') return `${m.def.title} · CRATES ${Math.min(m.progress, m.goal)}/${m.goal}`;
  if (m.def.kind === 'demolition') return `${m.def.title} · RIGS ${Math.min(m.progress, m.goal)}/${m.goal}`;
  if (m.def.kind === 'rescue') return `${m.def.title} · ${m.complete ? 'FREE' : 'FIND THE CAGE'}`;
  if (m.def.kind === 'bossHunt') return `${m.def.title} · ${m.complete ? 'DOWN' : 'HUNTING'}`;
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

/**
 * The rotation a normal run uses once navigation is available: the original three woven with the
 * navigation contracts. The Daily Challenge never uses it (it keeps its seeded order of the
 * original three, so its scoring cannot change).
 */
export const EXTENDED_MISSION_ORDER: readonly MissionKind[] = ['hunt', 'holdLine', 'defend', 'riftDefense', 'trackerHunt', 'survive', 'salvage', 'escort', 'rescue', 'patrolBreaker', 'demolition', 'bossHunt'];

const KNOWN_KINDS: ReadonlySet<string> = new Set(TEMPLATES.map((t) => t.kind));

export class MissionDirector {
  current: MissionState | null = null;
  private cooldown = 6;
  private cycle = 0;
  completedCount = 0;
  /** The reward rule of the contract last claimed (read by the economy; not part of what `claim` returns). */
  lastRuleId = '';

  /** Contract rotation. A daily run sets its seeded order; normal runs use the default. */
  private order: readonly MissionKind[] = DEFAULT_MISSION_ORDER;
  private caps: Capabilities = NO_CAPABILITIES;
  private seed = 0x9e3779b9;

  constructor(private readonly rng: Rng) {}

  /** What the game can do now. Contracts that need a missing system roll as their simpler fallback. */
  setCapabilities(caps: Capabilities): void {
    this.caps = caps;
  }

  /** The run's seed: the navigation contracts' parameters come from it, not from the shared random stream. */
  setSeed(seed: number): void {
    this.seed = seed >>> 0;
  }

  /**
   * Roll a contract of this kind now (a debug tool and a test hook; the rotation is `update`'s job).
   * It resolves like any roll: a kind that cannot run here becomes its fallback.
   */
  start(kind: MissionKind, tier: number, region: Region, px: number, pz: number, campCount: number): void {
    this.current = null;
    const keepOrder = this.order;
    const keepCycle = this.cycle;
    this.order = [kind];
    this.cycle = 0;
    this.current = this.rollMission(tier, region, px, pz, campCount);
    this.order = keepOrder;
    this.cycle = keepCycle + 1;
  }

  /** The current contract could not be finished (the convoy was lost, the line broke): drop it. */
  fail(): void {
    if (this.current && !this.current.complete) this.current.failed = true;
  }

  /** The current contract was completed by game-side logic (a navigation contract). */
  complete(): void {
    if (this.current && !this.current.failed) { this.current.complete = true; this.current.progress = this.current.goal; }
  }

  /** Sets the rotation (e.g. a daily challenge's seeded order). Unknown or empty input keeps the default. */
  setOrder(order: readonly string[]): void {
    const valid = order.filter((k): k is MissionKind => KNOWN_KINDS.has(k));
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
    if (this.current?.failed) { this.current = null; this.cooldown = 10; return; }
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
    const cycle = this.cycle++;
    // a contract that does not fit here (region, tier, or a system that is missing) becomes its simpler fallback
    const pick = pickTemplate(kind, region, tier, this.caps);
    kind = pick.kind;
    const def = MISSION_DEFS[kind as keyof typeof MISSION_DEFS];
    const goal = def.goal(tier);
    const base = { template: pick.template, degraded: pick.degraded, spec: null as MissionSpec | null };
    if (kind === 'hunt') {
      const huntKind = HUNT_KINDS[Math.min(tier, 2)] ?? 'scrapper';
      return { def, huntKind, progress: 0, goal, campIndex: null, anchor: null, complete: false, failed: false, ...base };
    }
    if (kind === 'defend') {
      return { def, huntKind: null, progress: 0, goal, campIndex: Math.floor(this.rng.next() * campCount), anchor: null, complete: false, failed: false, ...base };
    }
    if (kind === 'survive') {
      return { def, huntKind: null, progress: 0, goal, campIndex: null, anchor: { x: px, z: pz }, complete: false, failed: false, ...base };
    }
    // navigation contracts: parameters from the run's seed and this contract's place in the rotation
    const r = new Rng((this.seed ^ Math.imul(cycle + 1, 0x9e3779b1)) >>> 0);
    const spec: MissionSpec = { seed: r.uint32() };
    if (kind === 'holdLine') { spec.waves = goal; spec.perWave = 3 + Math.min(tier, 3) + (r.next() < 0.5 ? 0 : 1); }
    if (kind === 'escort') spec.routeLength = goal;
    if (kind === 'patrolBreaker') spec.beacons = goal;
    if (kind === 'riftDefense') { spec.duration = 38 + Math.min(tier, 3) * 4; spec.perWave = 3 + Math.min(tier, 3); }
    if (kind === 'salvage' || kind === 'demolition') spec.items = goal;
    return { def, huntKind: null, progress: 0, goal, campIndex: null, anchor: { x: px, z: pz }, complete: false, failed: false, ...base, spec };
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
    this.lastRuleId = m.template?.rewardRuleId ?? `reward.${m.def.kind}`;
    this.current = null;
    this.cooldown = 6;
    this.completedCount++;
    return { scoreAward: m.def.scoreAward, debtRelief: m.def.debtRelief };
  }
}
