/**
 * Sets, pure: how far along each set is, when a Memory completes one, and which copies are spare.
 * A set counts each Memory once however many copies the player holds. Rewards are cosmetics and
 * titles only (docs/MASTER_PLAN.md): nothing here touches stats, combat, Time Debt or the Daily Challenge.
 */
import { MEMORIES, SETS, memoryFile, type SetSlug } from './memories';

export interface Slot {
  /** File stem under `relics/`. */
  file: string;
  name: string;
  rarity: number;
  owned: boolean;
}

export interface SetProgress {
  set: SetSlug;
  name: string;
  /** In table order: the Commons, then the Rares, then the Epic. */
  slots: Slot[];
  have: number;
  total: number;
  complete: boolean;
}

export function setProgress(owned: ReadonlySet<string>): SetProgress[] {
  return SETS.map(({ slug, name }) => {
    const slots = MEMORIES.filter((m) => m.set === slug).map((m) => ({ file: memoryFile(m), name: m.name, rarity: m.rarity, owned: owned.has(memoryFile(m)) }));
    const have = slots.filter((s) => s.owned).length;
    return { set: slug, name, slots, have, total: slots.length, complete: have === slots.length };
  });
}

/** The set that gaining `file` completes, or null (it was already owned, not in a set, or the set still has gaps). */
export function completedBy(before: ReadonlySet<string>, file: string): SetSlug | null {
  if (before.has(file)) return null;
  const memory = MEMORIES.find((m) => memoryFile(m) === file);
  if (!memory || !memory.set) return null;
  const after = new Set(before).add(file);
  return setProgress(after).find((p) => p.set === memory.set)?.complete ? memory.set : null;
}

export type RewardKind = 'visor' | 'echo';

/** What finishing a set earns: a colour and a title. Wearing them in the game comes with the game link (TM-T12). */
export const SET_REWARDS: Readonly<Record<SetSlug, { title: string; kind: RewardKind }>> = {
  lab: { title: 'MAD SCIENTIST', kind: 'visor' },
  singularity: { title: 'CAGE BREAKER', kind: 'echo' },
  garage: { title: 'EXPENSIVE CHRISTMAS', kind: 'echo' },
};

/** The Knot sits outside the sets and has a title of its own. */
export const KNOT_TITLE = 'OWED AND PAID';

/** One-tap "sell spare" prices in SOL on devnet, by rarity index (common, rare, epic, legendary). */
export const SPARE_PRICE_SOL: readonly number[] = [0.01, 0.03, 0.1, 0.5];

/**
 * The ids of the spare copies: for every Memory held more than once, all but one. The kept copy is the
 * one with the lowest id, so the same copy is kept each time.
 */
export function spareIds(copies: readonly { id: string; file: string }[]): Set<string> {
  const byFile = new Map<string, string[]>();
  for (const c of copies) byFile.set(c.file, [...(byFile.get(c.file) ?? []), c.id]);
  const spare = new Set<string>();
  for (const ids of byFile.values()) for (const id of [...ids].sort().slice(1)) spare.add(id);
  return spare;
}

/** The key the market page writes the Memories the player owns to, and the game reads them from. */
export const MEMORIES_KEY = 'chagy.memories';

/** What the market page stores: `{ v: 1, files: [...] }`. Anything else, or anything not a known Memory, is ignored. */
export function parseMemories(raw: string | null | undefined): Set<string> {
  if (!raw) return new Set();
  try {
    const j = JSON.parse(raw) as unknown;
    const list = Array.isArray(j) ? j : (j as { files?: unknown } | null)?.files;
    if (!Array.isArray(list)) return new Set();
    const known = new Set(MEMORIES.map(memoryFile));
    return new Set(list.filter((f): f is string => typeof f === 'string' && known.has(f)));
  } catch {
    return new Set();
  }
}

export const serializeMemories = (owned: Iterable<string>): string => JSON.stringify({ v: 1, files: [...owned] });

/** The sets finished (`lab`, `singularity`, `garage`) plus `knot` when the Knot is owned: what the game grants rewards for. */
export function finishedSets(owned: ReadonlySet<string>): string[] {
  const done: string[] = setProgress(owned).filter((p) => p.complete).map((p) => p.set);
  if (owned.has('the-knot')) done.push('knot');
  return done;
}
