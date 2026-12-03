/**
 * Decides when and where Rift Cages appear. Deterministic given a seed: picks only from a
 * fixed, hand-authored anchor list (never raycasts for a position), respects `maxActive` and
 * `minDistanceFromPlayer`, and never double-books an anchor. See
 * docs/blueprint-squirrel-arc.md Addendum A.4 and S1-S2.
 */
import { Rng } from '../rng';
import { dist, type Vec2 } from '../math';
import { pickRandomVariant, type SquirrelVariantId } from '../squad/squirrelVariants';

export interface Anchor {
  id: string;
  x: number;
  y: number;
  z: number;
}

export interface SpawnDirectorConfig {
  seed: number;
  maxActive: number;
  totalToSpawn: number;
  minDistanceFromPlayer: number;
  anchors: Anchor[];
  respawnDelaySeconds: number;
}

export interface SpawnedCage {
  anchorId: string;
  variantId: SquirrelVariantId;
}

/**
 * Tracks which anchors currently hold an active (not-yet-freed) cage, and how many cages have
 * been spawned in total so far, so `maybeSpawn` stays within the configured caps.
 */
export class SpawnDirector {
  private readonly rng: Rng;
  private readonly occupiedAnchors = new Set<string>();
  private spawnedCount = 0;
  private freedVariantCount = 0;
  private cooldown = 0;

  constructor(private readonly config: SpawnDirectorConfig) {
    this.rng = new Rng(config.seed);
  }

  get activeCount(): number {
    return this.occupiedAnchors.size;
  }

  get totalSpawned(): number {
    return this.spawnedCount;
  }

  /** Call once a cage at this anchor reaches FREED, so its slot can be reused later and the
   *  Overclocked-variant gate (needs >=1 prior free) can open. */
  markFreed(anchorId: string): void {
    this.occupiedAnchors.delete(anchorId);
    this.freedVariantCount++;
  }

  /** Call every frame with the elapsed time and the player's position. Returns a newly
   *  spawned cage if one was placed this call, or null if conditions were not met (cap
   *  reached, total exhausted, cooldown running, or no valid anchor available). */
  update(dt: number, playerPos: Vec2): SpawnedCage | null {
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.cooldown > 0) return null;
    if (this.activeCount >= this.config.maxActive) return null;
    if (this.spawnedCount >= this.config.totalToSpawn) return null;

    const candidates = this.config.anchors.filter(
      (a) => !this.occupiedAnchors.has(a.id) && dist(playerPos, a) >= this.config.minDistanceFromPlayer,
    );
    if (candidates.length === 0) return null;

    const anchor = this.rng.pick(candidates);
    const variantId = pickRandomVariant(() => this.rng.next(), this.freedVariantCount === 0);
    this.occupiedAnchors.add(anchor.id);
    this.spawnedCount++;
    this.cooldown = this.config.respawnDelaySeconds;
    return { anchorId: anchor.id, variantId };
  }
}
