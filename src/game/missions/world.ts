import type { LightRequest } from '../../core/lights/lightPool';
import type { Region } from '../../core/map';
import type { Navigator } from '../../core/nav/navigator';
import type { Rng } from '../../core/rng';
import type { EnemyKind } from '../../core/waves';
import type { Enemy } from '../enemies';
import type { VfxPlayer } from '../../render/vfx/VfxPlayer';

/**
 * What a navigation contract may ask of the game. The runtimes in this folder see only this, so they
 * can be read, tested and replaced without touching `Game`. Everything here is read-only or
 * cosmetic except `spawn`: a mission never changes damage, Time Debt or the Daily Challenge.
 */
export interface MissionWorld {
  readonly player: { x: number; z: number };
  readonly nav: Navigator | null;
  readonly tier: number;
  readonly region: Region;
  readonly time: number;
  readonly rng: Rng;
  enemies(): readonly Enemy[];
  /** Spawn one enemy; `hpMul` scales its health (a marked tracker is tougher than a common one). */
  spawn(kind: EnemyKind, x: number, z: number, mode: 'patrol' | 'hunt', hpMul?: number): Enemy;
  /** The kinds for a group of `count`, as the threat tables would roll for this tier and region. */
  compose(count: number): EnemyKind[];
  groundY(x: number, z: number): number;
  /** The Rift Cages that are spawned and still shut (read-only; the unbinding is the game's own). */
  cages(): readonly { id: string; x: number; z: number }[];
  /** Can something at (ax, az) see (bx, bz): terrain and buildings. */
  sight(ax: number, az: number, bx: number, bz: number): boolean;
  fx: {
    ring(x: number, z: number, color: number, radius: number, dur: number): void;
    beam(ax: number, az: number, bx: number, bz: number, color: number, width: number, dur: number, y?: number, ay?: number, by?: number): void;
  };
  light(req: LightRequest): void;
  /** Cosmetic effects (render/vfx): built-in cues everywhere, authored Effekseer effects where the tier allows. */
  vfx: VfxPlayer;
  toast(text: string, ms?: number): void;
  banner(title: string, sub: string, ms?: number): void;
  /** Add and remove scene objects (the convoy). */
  scene: { add(o: import('three').Object3D): void; remove(o: import('three').Object3D): void };
}

/** One contract's world-side half. The director owns the contract; this owns what it does in the world. */
export interface KindRun {
  /** One frame; returns the verdict. */
  update(dt: number, w: MissionWorld): 'running' | 'won' | 'lost';
  /** What the director's progress counter should read. */
  progress(): number;
  /** An enemy died. */
  onKill(e: Enemy): void;
  /** Remove everything the run put in the world. */
  dispose(w: MissionWorld): void;
  /** A readout for the debug API and the mission probe. */
  debug(): unknown;
}

/** Spawn positions on walkable ground: tries the asked place, then nearby, and says null if there is none. */
export function walkableNear(w: MissionWorld, x: number, z: number, radius = 10): { x: number; z: number } | null {
  const nav = w.nav;
  if (!nav) return null;
  return nav.nearestWalkable(x, z, radius);
}

/** Mission enemies of a tag that are still alive. */
export function aliveTagged(w: MissionWorld, tag: string): Enemy[] {
  return w.enemies().filter((e) => !e.dead && e.tag === tag);
}
