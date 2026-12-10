/**
 * The 19 Memories of the Debt Exchange, pure. The same table and roll as the program
 * (`onchain/programs/chagy-market/src/rules.rs`); change both together.
 * `tests/memories.test.ts` replays Rust-made roll vectors from `tests/fixtures/market-memories.json`.
 */
import { RARITIES } from './rules';

export const SETS = [
  { slug: 'lab', name: 'The Lab' },
  { slug: 'singularity', name: 'The Singularity' },
  { slug: 'garage', name: 'The Garage' },
] as const;

export type SetSlug = (typeof SETS)[number]['slug'];

export interface Memory {
  /** Empty for the Legendary, which sits outside the sets. */
  set: SetSlug | '';
  slug: string;
  name: string;
  /** Index into `RARITIES`. */
  rarity: number;
}

const COMMON = 0;
const RARE = 1;
const EPIC = 2;
const LEGENDARY = 3;

const m = (set: Memory['set'], slug: string, name: string, rarity: number): Memory => ({ set, slug, name, rarity });

/** Order matters: it is the index the roll returns and the order of the Rust table. */
export const MEMORIES: readonly Memory[] = [
  m('lab', 'the-reassembled-glass', 'The Reassembled Glass', COMMON),
  m('lab', 'eleven-seconds', 'Eleven Seconds', COMMON),
  m('lab', 'the-hairline-crack', 'The Hairline Crack', COMMON),
  m('lab', 'the-prototype-lens', 'The Prototype Lens', RARE),
  m('lab', 'lab-ablaze', 'Lab Ablaze', RARE),
  m('lab', 'maru-arrives', 'MARU Arrives', EPIC),
  m('singularity', 'bad-spa', 'Bad Spa', COMMON),
  m('singularity', 'day-one', 'Day One', COMMON),
  m('singularity', 'the-neural-port', 'The Neural Port', COMMON),
  m('singularity', 'the-reinforced-frame', 'The Reinforced Frame', RARE),
  m('singularity', 'the-open-cage', 'The Open Cage', RARE),
  m('singularity', 'prime', 'Prime', EPIC),
  m('garage', 'christmas-eve', 'Christmas Eve', COMMON),
  m('garage', 'the-switch', 'The Switch', COMMON),
  m('garage', 'what-was-in-the-garage', 'What Was In The Garage', COMMON),
  m('garage', 'stasis-shield', 'Stasis Shield', RARE),
  m('garage', 'mid-detonation', 'Mid-Detonation', RARE),
  m('garage', 'the-thaw', 'The Thaw', EPIC),
  m('', 'the-knot', 'The Knot', LEGENDARY),
];

/** Metadata and art file stem under `relics/`: `<set>-<slug>`, or `<slug>` outside the sets. */
export const memoryFile = (memory: Memory): string => (memory.set ? `${memory.set}-${memory.slug}` : memory.slug);

/** The Memory whose file stem (from a metadata address) is `file`. */
export const memoryByFile = (file: string): Memory | undefined => MEMORIES.find((memory) => memoryFile(memory) === file);

const word = (bytes: Uint8Array, at: number): bigint =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getBigUint64(at, true);

/** Rarity index from VRF bytes: bytes 8..16 pick a ticket from 0 to 99. */
export function rollRarity(randomness: Uint8Array): number {
  let ticket = Number(word(randomness, 8) % 100n);
  for (let rarity = 0; rarity < RARITIES.length; rarity++) {
    if (ticket < RARITIES[rarity].chance) return rarity;
    ticket -= RARITIES[rarity].chance;
  }
  return 0;
}

/** After this many Commons in a row the next bubble is Rare or better (TM-R3). */
export const PITY_AFTER = 20;

const pick = (randomness: Uint8Array, rarity: number): number => {
  const pool = MEMORIES.flatMap((memory, i) => (memory.rarity === rarity ? [i] : []));
  return pool[Number(word(randomness, 0) % BigInt(pool.length))];
};

/**
 * Rarity first, then one Memory of that rarity, uniformly: bytes 0..8 pick within the rarity.
 * Returns an index into `MEMORIES`. `randomness` is the 32 VRF bytes. `dry` is the Commons-in-a-row
 * counter: from `PITY_AFTER` on, the rarity is Rare or better, the ticket spread over the 28, 10 and 2 chances.
 */
export function rollMemory(randomness: Uint8Array, dry = 0): number {
  if (randomness.length !== 32) throw new Error('rollMemory needs 32 bytes.');
  if (dry < PITY_AFTER) return pick(randomness, rollRarity(randomness));
  const better = RARITIES.slice(1);
  let ticket = Number(word(randomness, 8) % BigInt(better.reduce((n, r) => n + r.chance, 0)));
  for (let i = 0; i < better.length; i++) {
    if (ticket < better[i].chance) return pick(randomness, i + 1);
    ticket -= better[i].chance;
  }
  return pick(randomness, 1);
}

/** The Commons-in-a-row counter after a crack of `rarity` (0 is Common). Saturates at 255 like the program's `u8`. */
export const nextDry = (dry: number, rarity: number): number => (rarity === 0 ? Math.min(255, dry + 1) : 0);
