import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { SpawnDirector, type Anchor, type SpawnDirectorConfig } from '../src/core/rift/spawnDirector';

const ANCHORS: Anchor[] = [
  { id: 'a1', x: 10, y: 0, z: 10 },
  { id: 'a2', x: -40, y: 0, z: 20 },
  { id: 'a3', x: 60, y: 0, z: -30 },
  { id: 'a4', x: -10, y: 0, z: -60 },
  { id: 'a5', x: 90, y: 0, z: 90 },
];

function makeConfig(overrides: Partial<SpawnDirectorConfig> = {}): SpawnDirectorConfig {
  return {
    seed: 42,
    maxActive: 2,
    totalToSpawn: 5,
    minDistanceFromPlayer: 25,
    anchors: ANCHORS,
    respawnDelaySeconds: 0,
    ...overrides,
  };
}

describe('SpawnDirector', () => {
  it('active cages never exceed maxActive, for any sequence of update calls', () => {
    fc.assert(
      fc.property(
        fc.array(fc.record({ dt: fc.double({ min: 0, max: 2, noNaN: true }) }), { maxLength: 200 }),
        (ticks) => {
          const director = new SpawnDirector(makeConfig());
          const player = { x: 0, z: 0 };
          for (const t of ticks) {
            director.update(t.dt, player);
            expect(director.activeCount).toBeLessThanOrEqual(2);
          }
        },
      ),
    );
  });

  it('never spawns a cage within minDistanceFromPlayer', () => {
    const director = new SpawnDirector(makeConfig({ minDistanceFromPlayer: 1000 })); // nothing qualifies
    const player = { x: 0, z: 0 };
    for (let i = 0; i < 50; i++) {
      const spawned = director.update(1, player);
      expect(spawned).toBeNull();
    }
  });

  it('never double-books an anchor with two simultaneously active cages', () => {
    const director = new SpawnDirector(makeConfig({ maxActive: 5, totalToSpawn: 20, respawnDelaySeconds: 0 }));
    const player = { x: 0, z: 0 };
    const seen = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const spawned = director.update(1, player);
      if (spawned) {
        expect(seen.has(spawned.anchorId)).toBe(false);
        seen.add(spawned.anchorId);
      }
    }
  });

  it('the same seed produces the same sequence of spawns (S2)', () => {
    const player = { x: 0, z: 0 };
    const runOnce = (): unknown[] => {
      const director = new SpawnDirector(makeConfig({ seed: 777, maxActive: 1, totalToSpawn: 5, respawnDelaySeconds: 0 }));
      const out: unknown[] = [];
      for (let i = 0; i < 20; i++) {
        const spawned = director.update(1, player);
        if (spawned) {
          director.markFreed(spawned.anchorId); // free it up so the next one can spawn
          out.push(spawned);
        }
      }
      return out;
    };
    expect(runOnce()).toEqual(runOnce());
  });

  it('never spawns more than totalToSpawn cages across the whole run', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 5 }), (totalToSpawn) => {
        const director = new SpawnDirector(makeConfig({ totalToSpawn, maxActive: 99, respawnDelaySeconds: 0 }));
        const player = { x: 0, z: 0 };
        for (let i = 0; i < 100; i++) {
          const spawned = director.update(1, player);
          if (spawned) director.markFreed(spawned.anchorId);
        }
        expect(director.totalSpawned).toBeLessThanOrEqual(totalToSpawn);
      }),
    );
  });
});
