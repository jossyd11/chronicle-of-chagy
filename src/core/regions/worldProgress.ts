import { REGIONS } from './regionData';
import { MISSIONS } from './missionData';
import { GATE_LIBERATION, LIBERATION_TIERS, type MissionDefinition, type RegionState } from './regionTypes';

/**
 * The rules that act on region and mission data. Pure TypeScript, no rendering, and no
 * reference to Time Debt: shards, unlocks and liberation are the only things a mission can pay
 * (requirement G2).
 *
 *  - liberation is 0..100 per region and only ever goes up (W1)
 *  - a region opens when every region in its `unlockedBy` is liberated enough: 50 normally,
 *    100 for mixed-dominance regions (W4)
 *  - completing a mission pays once; completing it again pays nothing (W5)
 */
export interface ProgressSnapshot {
  regions: Record<string, RegionState>;
  shards: number;
  unlocks: string[];
  completed: string[];
}

export function liberationTier(liberation: number): number {
  let tier = 0;
  for (const t of LIBERATION_TIERS) if (liberation >= t) tier += 1;
  return tier;
}

export class WorldProgress {
  private readonly regions = new Map<string, RegionState>();
  private shards = 0;
  private readonly unlocks = new Set<string>();
  private readonly completed = new Set<string>();

  constructor(saved?: ProgressSnapshot) {
    for (const id of Object.keys(REGIONS)) this.regions.set(id, { id, liberation: 0, completedMissions: [], alliesFreed: 0 });
    if (saved) this.restore(saved);
  }

  /** Applies a saved snapshot, ignoring unknown regions and clamping every number. */
  private restore(s: ProgressSnapshot): void {
    for (const [id, st] of Object.entries(s.regions ?? {})) {
      const r = this.regions.get(id);
      if (!r) continue;
      r.liberation = clampLiberation(st.liberation);
      r.alliesFreed = Math.max(0, Math.floor(Number.isFinite(st.alliesFreed) ? st.alliesFreed : 0));
      r.completedMissions = [...new Set((st.completedMissions ?? []).filter((m) => typeof m === 'string'))];
    }
    this.shards = Math.max(0, Math.floor(Number.isFinite(s.shards) ? s.shards : 0));
    for (const u of s.unlocks ?? []) if (typeof u === 'string') this.unlocks.add(u);
    for (const c of s.completed ?? []) if (typeof c === 'string') this.completed.add(c);
  }

  get totalShards(): number {
    return this.shards;
  }

  liberation(regionId: string): number {
    return this.regions.get(regionId)?.liberation ?? 0;
  }

  state(regionId: string): RegionState | undefined {
    return this.regions.get(regionId);
  }

  hasUnlock(id: string): boolean {
    return this.unlocks.has(id);
  }

  isCompleted(missionId: string): boolean {
    return this.completed.has(missionId);
  }

  /** Total allies freed across every region. */
  get alliesFreed(): number {
    let n = 0;
    for (const r of this.regions.values()) n += r.alliesFreed;
    return n;
  }

  /** True when every region that gates `regionId` is liberated enough (mixed regions need 100). */
  isUnlocked(regionId: string): boolean {
    const def = REGIONS[regionId];
    if (!def) return false;
    const need = def.dominance === 'mixed' ? GATE_LIBERATION.mixed : GATE_LIBERATION.normal;
    return def.unlockedBy.every((id) => this.liberation(id) >= need);
  }

  /** Adds liberation, clamped to 100. Never decreases a region (negative or junk input is ignored). */
  addLiberation(regionId: string, points: number): void {
    const r = this.regions.get(regionId);
    if (!r || !Number.isFinite(points) || points <= 0) return;
    r.liberation = clampLiberation(r.liberation + points);
  }

  recordAllyFreed(regionId: string): void {
    const r = this.regions.get(regionId);
    if (r) r.alliesFreed += 1;
  }

  /** True if the mission exists, its region is open, and its prerequisites are done. */
  canStart(mission: MissionDefinition): boolean {
    if (this.completed.has(mission.id)) return false;
    if (!this.isUnlocked(mission.region)) return false;
    return mission.prerequisites.every((p) => this.completed.has(p));
  }

  /** Completes a mission and pays its rewards, once. Returns false and pays nothing if it was
   *  already completed or cannot be started yet. */
  completeMission(mission: MissionDefinition): boolean {
    if (!this.canStart(mission)) return false;
    this.completed.add(mission.id);
    this.regions.get(mission.region)?.completedMissions.push(mission.id);
    this.shards += Math.max(0, Math.floor(mission.rewards.shards));
    for (const u of mission.rewards.unlocks) this.unlocks.add(u);
    this.addLiberation(mission.region, mission.rewards.liberation);
    return true;
  }

  completeMissionById(id: string): boolean {
    const m = MISSIONS[id];
    return m ? this.completeMission(m) : false;
  }

  snapshot(): ProgressSnapshot {
    const regions: Record<string, RegionState> = {};
    for (const [id, r] of this.regions) regions[id] = { ...r, completedMissions: [...r.completedMissions] };
    return { regions, shards: this.shards, unlocks: [...this.unlocks], completed: [...this.completed] };
  }
}

function clampLiberation(v: number): number {
  return Number.isFinite(v) ? Math.min(100, Math.max(0, v)) : 0;
}
