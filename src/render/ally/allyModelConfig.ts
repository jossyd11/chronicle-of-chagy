/**
 * Per-model render config: where the GLB lives and how big the ally stands next to CHAGY.
 * Data only. Changing a height or swapping a file never needs a logic change.
 *
 * Every model file is optional at build time: `import.meta.glob` resolves to nothing when the
 * file is absent, so the build never fails on a missing model and the loader falls back to a
 * procedural placeholder at runtime instead.
 */
export type AllyModelId = 'squirrel' | 'pako';

const squirrelUrls = import.meta.glob('../../assets/squirrel.glb', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const pakoUrls = import.meta.glob('../../assets/pako.glb', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

export interface AllyModelConfig {
  /** Asset URL, or null when the file is not in the repository. */
  url: string | null;
  /** Standing height as a multiple of CHAGY's height. */
  heightVsChagy: number;
  /** Extra width multiplier applied to the procedural fallback (PAKO is bulkier). */
  bulk: number;
}

export const ALLY_MODELS: Record<AllyModelId, AllyModelConfig> = {
  // The experiment grew the Squirrel to roughly CHAGY's size (see docs/story-bible.md).
  squirrel: { url: Object.values(squirrelUrls)[0] ?? null, heightVsChagy: 0.96, bulk: 1 },
  pako: { url: Object.values(pakoUrls)[0] ?? null, heightVsChagy: 1.05, bulk: 1.2 },
};
