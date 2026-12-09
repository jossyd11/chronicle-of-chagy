import type { ColliderGrid } from '../core/colliders';
import { GridNavigator } from '../core/nav/gridNavigator';
import type { Navigator } from '../core/nav/navigator';
import { NavBudget } from '../core/nav/navSteer';
import { WalkGridBaker } from '../core/nav/navWorld';
import { getTerrain } from '../core/terrain';
import { SAFE_MODE } from '../render/flags';

/** Milliseconds a frame may spend baking the walk grid at start-up. */
const BAKE_MS = 3;

/**
 * The game's navigation, in three stages that each fall back to the one before:
 *  1. nothing (the first moments of a run): walkers move exactly as they did before navigation;
 *  2. the grid navigator, baked a few rows per frame, no download;
 *  3. the baked navigation mesh (navcat), fetched lazily on high and medium tiers, never under `?safe`.
 * Whatever stage is reached, `navigator` is always a valid `Navigator` or null.
 */
export class NavService {
  readonly budget = new NavBudget(3);
  private baker: WalkGridBaker | null;
  private grid: GridNavigator | null = null;
  private current: Navigator | null = null;
  private meshWanted = false;
  private meshStarted = false;

  constructor(colliders: ColliderGrid) {
    this.baker = new WalkGridBaker(getTerrain(), colliders);
  }

  get navigator(): Navigator | null {
    return this.current;
  }

  /** The grid navigator on its own, for callers that want cheap point queries (null until baked). */
  get gridNavigator(): GridNavigator | null {
    return this.grid;
  }

  /** High and medium may use the navigation mesh; low keeps the grid and skips the download. */
  setTier(tier: 'high' | 'medium' | 'low'): void {
    this.meshWanted = tier !== 'low' && !SAFE_MODE;
    if (!this.meshWanted && this.current?.kind === 'navmesh' && this.grid) this.current = this.grid;
    this.maybeLoadMesh();
  }

  /** Call once per frame. */
  tick(): void {
    this.budget.refill();
    if (this.baker && this.baker.step(BAKE_MS)) {
      this.grid = new GridNavigator(this.baker.grid!);
      this.current = this.grid;
      this.baker = null;
      this.maybeLoadMesh();
    }
  }

  private maybeLoadMesh(): void {
    if (!this.meshWanted || this.meshStarted || !this.grid) return;
    this.meshStarted = true;
    const grid = this.grid;
    void (async () => {
      try {
        const [{ NavmeshNavigator }, url] = await Promise.all([import('../core/nav/navmeshNavigator'), import('../assets/nav/world.navmesh.json?url')]);
        const res = await fetch(url.default);
        const baked = (await res.json()) as { version: number; navMesh: ConstructorParameters<typeof NavmeshNavigator>[0] };
        if (baked.version !== 1) return;
        const hf = getTerrain();
        const mesh = new NavmeshNavigator(baked.navMesh, grid, (x, z) => hf.heightAt(x, z));
        // the tier may have dropped to low while it loaded
        if (this.meshWanted) this.current = mesh;
      } catch {
        // no mesh: the grid keeps working
        this.meshStarted = false;
        this.meshWanted = false;
      }
    })();
  }
}
