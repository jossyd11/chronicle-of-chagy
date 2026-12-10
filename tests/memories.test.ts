import { readFileSync, readdirSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MEMORIES, SETS, memoryByFile, memoryFile, rollMemory, rollRarity } from '../src/core/market/memories';
import { RARITIES } from '../src/core/market/rules';

const bytes = (memoryWord: bigint, ticket: bigint): Uint8Array => {
  const out = new Uint8Array(32);
  const view = new DataView(out.buffer);
  view.setBigUint64(0, memoryWord, true);
  view.setBigUint64(8, ticket, true);
  return out;
};

describe('memories table', () => {
  it('has 19 Memories: three sets of 3 common, 2 rare and 1 epic, plus the Knot', () => {
    expect(MEMORIES).toHaveLength(19);
    for (const set of SETS) {
      const own = MEMORIES.filter((memory) => memory.set === set.slug);
      expect(own.map((memory) => memory.rarity).sort()).toEqual([0, 0, 0, 1, 1, 2]);
    }
    const loose = MEMORIES.filter((memory) => memory.set === '');
    expect(loose.map((memory) => `${memory.name}:${RARITIES[memory.rarity].slug}`)).toEqual(['The Knot:legendary']);
  });

  it('has unique names and unique metadata file stems', () => {
    expect(new Set(MEMORIES.map((memory) => memory.name)).size).toBe(19);
    expect(new Set(MEMORIES.map(memoryFile)).size).toBe(19);
  });
});

describe('art and metadata', () => {
  const setName = (slug: string): string | undefined => SETS.find((set) => set.slug === slug)?.name;

  it.each(MEMORIES.map((memory) => [memory.name, memory] as const))('%s has art and matching metadata', (_, memory) => {
    const file = memoryFile(memory);
    expect(readFileSync(`public/relics/${file}.svg`, 'utf8')).toContain('<svg');
    const meta = JSON.parse(readFileSync(`public/relics/${file}.json`, 'utf8')) as {
      name: string;
      description: string;
      image: string;
      attributes: { trait_type: string; value: string }[];
    };
    expect(meta.name).toBe(memory.name);
    expect(meta.image).toBe(`https://chronicle-of-chagy.netlify.app/relics/${file}.svg`);
    const trait = (type: string) => meta.attributes.find((a) => a.trait_type === type)?.value;
    expect(trait('Rarity')).toBe(RARITIES[memory.rarity].name);
    expect(trait('Set')).toBe(memory.set ? setName(memory.set) : undefined);
    // one present-tense line, at most 90 characters (DRAFT text: the owner approves it)
    expect(meta.description.length).toBeGreaterThan(0);
    expect(meta.description.length).toBeLessThanOrEqual(90);
  });

  it('leaves no stray files in public/relics', () => {
    const expected = MEMORIES.flatMap((memory) => [`${memoryFile(memory)}.json`, `${memoryFile(memory)}.svg`]).sort();
    expect(readdirSync('public/relics').sort()).toEqual(expected);
  });

  it('finds a Memory from its file stem', () => {
    expect(memoryByFile('garage-the-thaw')?.name).toBe('The Thaw');
    expect(memoryByFile('the-knot')?.rarity).toBe(3);
    expect(memoryByFile('echo-rare')).toBeUndefined();
  });
});

describe('memory roll', () => {
  it('rolls rarity at the published odds', () => {
    const seen = [0, 0, 0, 0];
    for (let ticket = 0n; ticket < 100n; ticket++) seen[rollRarity(bytes(0n, ticket))]++;
    expect(seen).toEqual(RARITIES.map((rarity) => rarity.chance));
  });

  it('gives every Memory of a rarity the same chance', () => {
    // 18 words is a multiple of every pool size (9, 6, 3, 1).
    const hits = new Array<number>(MEMORIES.length).fill(0);
    for (let ticket = 0n; ticket < 100n; ticket++) for (let w = 0n; w < 18n; w++) hits[rollMemory(bytes(w, ticket))]++;
    MEMORIES.forEach((memory, i) => {
      const pool = MEMORIES.filter((other) => other.rarity === memory.rarity).length;
      expect(hits[i], memory.name).toBe((RARITIES[memory.rarity].chance * 18) / pool);
    });
  });

  it('can reach every Memory', () => {
    const reached = new Set<number>();
    for (let ticket = 0n; ticket < 100n; ticket++) for (let w = 0n; w < 9n; w++) reached.add(rollMemory(bytes(w, ticket)));
    expect([...reached].sort((a, b) => a - b)).toEqual(MEMORIES.map((_, i) => i));
  });

  it('always returns a Memory of the rolled rarity', () => {
    fc.assert(
      fc.property(fc.uint8Array({ minLength: 32, maxLength: 32 }), (randomness) => {
        const memory = MEMORIES[rollMemory(randomness)];
        expect(memory.rarity).toBe(rollRarity(randomness));
      }),
      { numRuns: 500 },
    );
  });

  it('rejects the wrong byte length', () => {
    expect(() => rollMemory(new Uint8Array(16))).toThrow();
  });
});

/** The fixture is written by `cargo test` from the program's own table and roll. */
describe('TypeScript matches the program', () => {
  const fixture = JSON.parse(readFileSync('tests/fixtures/market-memories.json', 'utf8')) as {
    memories: { set: string; slug: string; name: string; rarity: number }[];
    rolls: [string, number][];
  };

  it('has the same table, in the same order', () => {
    expect(fixture.memories).toEqual(MEMORIES.map((memory) => ({ ...memory })));
  });

  it('rolls the same Memory for every Rust vector', () => {
    expect(fixture.rolls.length).toBeGreaterThanOrEqual(400);
    for (const [hex, expected] of fixture.rolls) {
      expect(rollMemory(Uint8Array.from(Buffer.from(hex, 'hex'))), hex).toBe(expected);
    }
  });

  it('covers every Memory in the Rust vectors', () => {
    expect(new Set(fixture.rolls.map(([, index]) => index)).size).toBe(MEMORIES.length);
  });
});
