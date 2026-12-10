import type { MissionDirector, MissionState } from '../../core/missions';
import type { Enemy } from '../enemies';
import { BossHuntRun } from './bossHuntRun';
import { DemolitionRun } from './demolitionRun';
import { EscortRun } from './escortRun';
import { HoldLineRun } from './holdLineRun';
import { PatrolRun } from './patrolRun';
import { RescueRun } from './rescueRun';
import { RiftDefenseRun } from './riftDefenseRun';
import { SalvageRun } from './salvageRun';
import { TrackerRun } from './trackerRun';
import type { KindRun, MissionWorld } from './world';

/**
 * Runs the world-side half of the navigation contracts. The director rolls a contract; when one of
 * these kinds comes up, this starts the matching run (spawning its enemies, convoy or beacons),
 * ticks it every frame, copies its progress to the contract, and tells the director when it is won
 * or lost. When the contract ends, it takes everything the run added back out of the world.
 */
export class MissionRuntime {
  private run: KindRun | null = null;
  private owner: MissionState | null = null;
  /** Contracts already started (or refused), so a failed start is not retried every frame. */
  private readonly seen = new WeakSet<MissionState>();

  get active(): boolean {
    return this.run !== null;
  }

  sync(director: MissionDirector, dt: number, w: MissionWorld): void {
    const m = director.current;
    if (this.owner && this.owner !== m) this.clear(w);
    if (!m) return;
    if (!this.run && !this.seen.has(m) && !m.complete && !m.failed && m.spec) {
      this.seen.add(m);
      const run = this.start(m, w);
      if (run) { this.run = run; this.owner = m; }
      else director.fail(); // no room or no route here: drop the contract quietly, a new one rolls after the break
    }
    if (!this.run || this.owner !== m || m.complete || m.failed) return;
    const verdict = this.run.update(dt, w);
    m.progress = this.run.progress();
    if (verdict === 'won') director.complete();
    else if (verdict === 'lost') director.fail();
  }

  private start(m: MissionState, w: MissionWorld): KindRun | null {
    const spec = m.spec!;
    switch (m.def.kind) {
      case 'holdLine': return HoldLineRun.start(w, spec);
      case 'escort': return EscortRun.start(w, spec);
      case 'trackerHunt': return TrackerRun.start(w, spec);
      case 'patrolBreaker': return PatrolRun.start(w, spec);
      case 'rescue': return RescueRun.start(w, spec);
      case 'riftDefense': return RiftDefenseRun.start(w, spec);
      case 'salvage': return SalvageRun.start(w, spec);
      case 'demolition': return DemolitionRun.start(w, spec);
      case 'bossHunt': return BossHuntRun.start(w, spec);
      default: return null;
    }
  }

  debug(): unknown {
    return this.run ? this.run.debug() : null;
  }

  onKill(e: Enemy): void {
    this.run?.onKill(e);
  }

  /** End the run and take its objects out of the world (a contract ended, or a new run began). */
  clear(w: MissionWorld): void {
    this.run?.dispose(w);
    this.run = null;
    this.owner = null;
  }
}
