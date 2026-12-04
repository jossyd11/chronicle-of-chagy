import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { HUB_REGION, PLAYABLE_REGIONS, REGIONS, START_REGION } from '../src/core/regions/regionData';
import { CONTRACT_TEMPLATES, MISSIONS, generateContracts } from '../src/core/regions/missionData';
import { WorldProgress, liberationTier } from '../src/core/regions/worldProgress';
import { SAVE_KEY, SAVE_VERSION, freshSave, loadSave, parseSave, serializeSave, writeSave, type SaveStorage } from '../src/core/regions/saveGame';
import { MAX_RESIDENT_REGIONS, RegionResidency } from '../src/core/regions/regionResidency';
import { GATE_LIBERATION } from '../src/core/regions/regionTypes';
import { PROFILES } from '../src/core/environment/profiles';

const ids = Object.keys(REGIONS);

describe('region graph (requirement W3)', () => {
  it('has the seven playable regions and eight stubs', () => {
    expect(ids).toHaveLength(15);
    expect([...PLAYABLE_REGIONS].sort()).toEqual(['biochemical-campus', 'burrow-labs', 'golden-savanna', 'limp-city', 'mend-dome', 'mercenary-row', 'yawa-zone'].sort());
  });

  it('has no dangling neighbour or gate ids, and neighbours are symmetric', () => {
    for (const r of Object.values(REGIONS)) {
      expect(r.id).toBe(ids.find((k) => REGIONS[k] === r));
      for (const n of r.neighbours) {
        expect(REGIONS[n], `${r.id} -> ${n}`).toBeDefined();
        expect(REGIONS[n].neighbours, `${n} should link back to ${r.id}`).toContain(r.id);
      }
      for (const u of r.unlockedBy) expect(REGIONS[u], `${r.id} unlockedBy ${u}`).toBeDefined();
    }
  });

  it('every region is reachable from the hub, and from the start region', () => {
    for (const from of [HUB_REGION, START_REGION]) {
      const seen = new Set<string>([from]);
      const q = [from];
      while (q.length) for (const n of REGIONS[q.shift()!].neighbours) if (!seen.has(n)) { seen.add(n); q.push(n); }
      expect([...seen].sort()).toEqual([...ids].sort());
    }
  });

  it('every region can eventually be unlocked: the gating has no cycle', () => {
    const liberated = new Set<string>();
    let grew = true;
    while (grew) {
      grew = false;
      for (const r of Object.values(REGIONS)) {
        if (!liberated.has(r.id) && r.unlockedBy.every((u) => liberated.has(u))) { liberated.add(r.id); grew = true; }
      }
    }
    expect([...liberated].sort()).toEqual([...ids].sort());
  });

  it('every region names a real environment profile', () => {
    for (const r of Object.values(REGIONS)) expect(PROFILES[r.profileId], r.id).toBeDefined();
  });

  it('dominance matches the story: PAKO regions hold bubbles, squirrel regions hold cages, mixed hold both', () => {
    const kinds = (id: string): Set<string> => new Set(REGIONS[id].anchors.map((a) => a.kind));
    expect(kinds('yawa-zone').has('bubble')).toBe(true);
    expect(kinds('burrow-labs').has('cage')).toBe(true);
    expect(kinds('limp-city').has('cage') && kinds('limp-city').has('bubble')).toBe(true);
  });
});

describe('missions (requirement W5)', () => {
  it('every playable region has at least two main missions with valid references', () => {
    for (const id of PLAYABLE_REGIONS) expect(Object.values(MISSIONS).filter((m) => m.region === id).length, id).toBeGreaterThanOrEqual(2);
    for (const m of Object.values(MISSIONS)) {
      expect(REGIONS[m.region], m.id).toBeDefined();
      for (const p of m.prerequisites) expect(MISSIONS[p], `${m.id} needs ${p}`).toBeDefined();
      expect(m.rewards.shards).toBeGreaterThanOrEqual(0);
      expect(m.rewards.liberation).toBeGreaterThanOrEqual(0);
      expect(m.difficulty).toBeGreaterThanOrEqual(1);
      expect(m.difficulty).toBeLessThanOrEqual(5);
    }
  });

  it('prerequisites have no cycle', () => {
    const state = new Map<string, number>();
    const visit = (id: string): void => {
      if (state.get(id) === 2) return;
      expect(state.get(id), `cycle through ${id}`).not.toBe(1);
      state.set(id, 1);
      for (const p of MISSIONS[id].prerequisites) visit(p);
      state.set(id, 2);
    };
    Object.keys(MISSIONS).forEach(visit);
  });

  it('a mission pays once; completing it again pays nothing', () => {
    const w = new WorldProgress();
    expect(w.completeMissionById('campus-cage-chamber')).toBe(true);
    const shards = w.totalShards;
    const lib = w.liberation('biochemical-campus');
    expect(shards).toBe(MISSIONS['campus-cage-chamber'].rewards.shards);
    for (let i = 0; i < 5; i++) expect(w.completeMissionById('campus-cage-chamber')).toBe(false);
    expect(w.totalShards).toBe(shards);
    expect(w.liberation('biochemical-campus')).toBe(lib);
  });

  it('cannot be completed before its prerequisites or while its region is locked', () => {
    const w = new WorldProgress();
    expect(w.completeMissionById('campus-sweep')).toBe(false); // needs the Cage Chamber first
    expect(w.completeMissionById('burrow-warden')).toBe(false); // region locked and prereq missing
    expect(w.totalShards).toBe(0);
  });
});

describe('liberation (requirement W1) and gating (W4)', () => {
  it('stays within 0..100 and never decreases, for any sequence of inputs', () => {
    fc.assert(fc.property(
      fc.array(fc.tuple(fc.constantFrom(...ids), fc.oneof(fc.double({ min: -50, max: 200 }), fc.constant(NaN), fc.constant(Infinity))), { maxLength: 80 }),
      (ops) => {
        const w = new WorldProgress();
        const last = new Map<string, number>();
        for (const [id, pts] of ops) {
          w.addLiberation(id, pts);
          for (const r of ids) {
            const v = w.liberation(r);
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThanOrEqual(100);
            expect(v).toBeGreaterThanOrEqual(last.get(r) ?? 0);
            last.set(r, v);
          }
        }
      },
    ));
  });

  it('tiers step at 25/50/75/100', () => {
    expect([0, 24.9, 25, 49, 50, 75, 99, 100].map(liberationTier)).toEqual([0, 0, 1, 1, 2, 3, 3, 4]);
  });

  it('a mixed region needs BOTH linked regions fully liberated', () => {
    const w = new WorldProgress();
    expect(w.isUnlocked('limp-city')).toBe(false);
    w.addLiberation('burrow-labs', 100);
    expect(w.isUnlocked('limp-city')).toBe(false); // only the squirrel side
    w.addLiberation('mercenary-row', GATE_LIBERATION.mixed - 1);
    expect(w.isUnlocked('limp-city')).toBe(false); // PAKO side not fully liberated
    w.addLiberation('mercenary-row', 1);
    expect(w.isUnlocked('limp-city')).toBe(true);
  });

  it('an ordinary region needs half of its gate region', () => {
    const w = new WorldProgress();
    expect(w.isUnlocked('burrow-labs')).toBe(false);
    w.addLiberation('golden-savanna', GATE_LIBERATION.normal - 1);
    expect(w.isUnlocked('burrow-labs')).toBe(false);
    w.addLiberation('golden-savanna', 1);
    expect(w.isUnlocked('burrow-labs')).toBe(true);
  });

  it('the start region and the hub are open from the beginning', () => {
    const w = new WorldProgress();
    expect(w.isUnlocked(START_REGION)).toBe(true);
    expect(w.isUnlocked(HUB_REGION)).toBe(true);
  });
});

describe('contracts (requirement W6)', () => {
  it('are deterministic per seed, region and difficulty', () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: 1e6 }), fc.constantFrom(...ids), fc.integer({ min: 1, max: 5 }), fc.integer({ min: 0, max: 8 }), (seed, region, diff, n) => {
      expect(generateContracts(region, seed, diff, n)).toEqual(generateContracts(region, seed, diff, n));
    }));
  });

  it('differ across seeds, scale with difficulty, and use unique ids', () => {
    const a = generateContracts('golden-savanna', 1, 1, 6);
    const b = generateContracts('golden-savanna', 2, 1, 6);
    expect(a.map((c) => c.id)).not.toEqual(b.map((c) => c.id));
    expect(new Set(a.map((c) => c.id)).size).toBe(a.length);
    const easy = generateContracts('golden-savanna', 7, 1, 4);
    const hard = generateContracts('golden-savanna', 7, 5, 4);
    easy.forEach((c, i) => {
      expect(hard[i].rewards.shards).toBeGreaterThan(c.rewards.shards);
      expect(c.type).toBe('contract');
      expect(CONTRACT_TEMPLATES.some((t) => c.id.endsWith(t.slug))).toBe(true);
    });
  });

  it('tolerate junk difficulty and counts, and a given contract pays only once', () => {
    expect(generateContracts('mend-dome', 1, NaN, -3)).toEqual([]);
    expect(generateContracts('mend-dome', 1, 99, 2).every((c) => c.difficulty === 5)).toBe(true);
    const w = new WorldProgress();
    const [c] = generateContracts('mend-dome', 3, 2, 1);
    expect(w.completeMission(c)).toBe(true);
    const shards = w.totalShards;
    expect(w.completeMission(c)).toBe(false);
    expect(w.totalShards).toBe(shards);
  });
});

describe('save and load (requirement W7)', () => {
  const memory = (): SaveStorage & { data: Map<string, string> } => {
    const data = new Map<string, string>();
    return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); } };
  };

  it('round-trips progress exactly', () => {
    const w = new WorldProgress();
    w.completeMissionById('campus-cage-chamber');
    w.completeMissionById('dome-first-light');
    w.recordAllyFreed('biochemical-campus');
    const save = { ...freshSave(START_REGION), progress: w.snapshot(), contractSeed: 42, currentRegion: HUB_REGION };
    const store = memory();
    expect(writeSave(store, save)).toBe(true);
    const back = loadSave(store, START_REGION);
    expect(back).toEqual(save);
    const w2 = new WorldProgress(back.progress);
    expect(w2.snapshot()).toEqual(w.snapshot());
    expect(w2.completeMissionById('campus-cage-chamber')).toBe(false); // restored as already paid
  });

  it('falls back to a fresh save on missing, corrupt, wrong-shaped or wrong-version data', () => {
    const fresh = freshSave(START_REGION);
    for (const raw of [null, '', 'not json', '{', '[]', '123', 'null', '{"version":999,"progress":{"regions":{}}}', '{"version":1}', '{"version":1,"progress":{"regions":[]}}']) {
      expect(parseSave(raw, START_REGION), String(raw)).toEqual(fresh);
    }
  });

  it('never throws on arbitrary text, and always yields the current version', () => {
    fc.assert(fc.property(fc.string(), (raw) => {
      const s = parseSave(raw, START_REGION);
      expect(s.version).toBe(SAVE_VERSION);
      expect(typeof s.currentRegion).toBe('string');
    }));
  });

  it('survives storage that throws on read or write', () => {
    const broken: SaveStorage = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('quota'); } };
    expect(loadSave(broken, START_REGION)).toEqual(freshSave(START_REGION));
    expect(writeSave(broken, freshSave(START_REGION))).toBe(false);
  });

  it('sanitises a tampered save: liberation is clamped and junk entries are dropped', () => {
    const tampered = serializeSave({
      ...freshSave(START_REGION),
      progress: { regions: { 'golden-savanna': { id: 'golden-savanna', liberation: 9999, completedMissions: [], alliesFreed: -4 }, 'no-such-region': { id: 'x', liberation: 50, completedMissions: [], alliesFreed: 0 } }, shards: -10, unlocks: [], completed: [] },
    });
    const w = new WorldProgress(parseSave(tampered, START_REGION).progress);
    expect(w.liberation('golden-savanna')).toBe(100);
    expect(w.state('golden-savanna')?.alliesFreed).toBe(0);
    expect(w.totalShards).toBe(0);
    expect(w.state('no-such-region')).toBeUndefined();
    expect(SAVE_KEY).toBe('chagy.save');
  });
});

describe('region streaming (requirement W2)', () => {
  type Op = { k: 'enter'; id: string } | { k: 'begin'; id: string } | { k: 'complete'; id: string };
  const opArb: fc.Arbitrary<Op> = fc.oneof(
    fc.record({ k: fc.constant('enter' as const), id: fc.constantFrom(...ids) }),
    fc.record({ k: fc.constant('begin' as const), id: fc.constantFrom(...ids) }),
    fc.record({ k: fc.constant('complete' as const), id: fc.constantFrom(...ids) }),
  );

  it('never has more than two regions loaded, and unloads exactly once per load', () => {
    fc.assert(fc.property(fc.array(opArb, { maxLength: 120 }), (ops) => {
      const loads = new Map<string, number>();
      const unloads = new Map<string, number>();
      const r = new RegionResidency(
        (id) => loads.set(id, (loads.get(id) ?? 0) + 1),
        (id) => unloads.set(id, (unloads.get(id) ?? 0) + 1),
      );
      for (const op of ops) {
        if (op.k === 'enter') r.enter(op.id);
        else if (op.k === 'begin') r.beginTransition(op.id);
        else r.completeTransition(op.id);
        expect(r.loaded.length).toBeLessThanOrEqual(MAX_RESIDENT_REGIONS);
        if (r.currentRegion) expect(r.loaded).toContain(r.currentRegion);
      }
      r.clear();
      expect(r.loaded).toHaveLength(0);
      // everything loaded was unloaded exactly as many times (nothing leaked, nothing disposed twice)
      for (const [id, n] of loads) expect(unloads.get(id) ?? 0, id).toBe(n);
    }));
  });

  it('only allows a transition to a neighbour, and a second one is refused mid-fade', () => {
    const r = new RegionResidency(() => undefined, () => undefined);
    r.enter(HUB_REGION);
    expect(r.beginTransition('yawa-zone')).toBe(false); // not adjacent
    expect(r.beginTransition('golden-savanna')).toBe(true);
    expect(r.beginTransition('biochemical-campus')).toBe(false); // would be a third scene
    expect([...r.loaded].sort()).toEqual([HUB_REGION, 'golden-savanna'].sort());
    expect(r.completeTransition('golden-savanna')).toBe(true);
    expect(r.loaded).toEqual(['golden-savanna']);
  });
});
