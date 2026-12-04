import { REGIONS } from './regionData';

/**
 * Decides which region scenes are resident (requirement W2): the current region plus, while a
 * transition is under way, the one it is moving to. Never more than two. The caller supplies
 * `load` and `unload`, which build and dispose a region's scene; this module only guarantees
 * the order and the cap: a region is unloaded exactly once for each time it was loaded.
 */
export const MAX_RESIDENT_REGIONS = 2;

export class RegionResidency {
  private readonly resident = new Set<string>();
  private current: string | null = null;

  constructor(
    private readonly load: (regionId: string) => void,
    private readonly unload: (regionId: string) => void,
  ) {}

  get loaded(): readonly string[] {
    return [...this.resident];
  }

  get currentRegion(): string | null {
    return this.current;
  }

  private ensure(id: string): void {
    if (!this.resident.has(id)) {
      this.resident.add(id);
      this.load(id);
    }
  }

  private drop(id: string): void {
    if (this.resident.delete(id)) this.unload(id);
  }

  /** Makes `id` the current region from a cold start. Returns false for an unknown region. */
  enter(id: string): boolean {
    if (!REGIONS[id]) return false;
    for (const r of [...this.resident]) if (r !== id) this.drop(r);
    this.ensure(id);
    this.current = id;
    return true;
  }

  /**
   * Starts a transition through a rift gate to a neighbour: both scenes are resident while the
   * cross-fade runs. Returns false if `id` is not a neighbour of the current region.
   */
  beginTransition(id: string): boolean {
    if (!this.current || !REGIONS[this.current].neighbours.includes(id)) return false;
    // a transition is already under way to another neighbour: refuse rather than exceed the cap
    if (!this.resident.has(id) && this.resident.size >= MAX_RESIDENT_REGIONS) return false;
    this.ensure(id);
    return true;
  }

  /** Finishes the transition: `id` becomes current and everything else is unloaded. */
  completeTransition(id: string): boolean {
    if (!this.resident.has(id) || !this.current) return false;
    for (const r of [...this.resident]) if (r !== id) this.drop(r);
    this.current = id;
    return true;
  }

  /** Releases everything (leaving the game or a hard reset). */
  clear(): void {
    for (const r of [...this.resident]) this.drop(r);
    this.current = null;
  }
}
