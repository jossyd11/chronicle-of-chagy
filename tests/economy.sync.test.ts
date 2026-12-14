import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import fs from 'node:fs';
import path from 'node:path';
import { ECONOMY, boundStats, importLocal, newEconomy, unlockedCardIds, type EconomyState } from '../src/core/economy';

const T0 = Date.UTC(2026, 11, 9, 12);
const local = (stats: EconomyState['stats'], xp = 0): EconomyState => ({ ...newEconomy(T0), xp, stats });
const ceilings = ECONOMY.sync.importStatsMax;

describe('importing old progress: the counters', () => {
  it('keeps every honest save exactly as it was (property)', () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: ceilings.runs }), fc.nat(ceilings.kills), fc.nat(1000), fc.nat(1000), fc.nat(1000), (runs, kills, a, b, c) => {
      const st = {
        runs, kills,
        contracts: Math.min(a, ceilings.contracts, runs * ECONOMY.sync.contractsPerRun),
        dailies: Math.min(b, ceilings.dailies, runs),
        rescues: Math.min(c, ceilings.rescues, runs * ECONOMY.rescue.maxPerRun),
      };
      expect(boundStats(st)).toEqual(st);
    }));
  });

  it('brings nonsense down to what the runs could have produced', () => {
    const b = boundStats({ runs: 1e15, kills: 1e15, contracts: 1e15, dailies: 1e15, rescues: 1e15 });
    expect(b).toEqual({ runs: ceilings.runs, kills: ceilings.kills, contracts: ceilings.contracts, dailies: ceilings.dailies, rescues: ceilings.rescues });
    // a Daily is a run; a run frees at most 5 cages and finishes at most 12 contracts
    expect(boundStats({ runs: 2, kills: 10, contracts: 500, dailies: 300, rescues: 9999 })).toEqual({ runs: 2, kills: 10, contracts: 24, dailies: 2, rescues: 10 });
  });

  it('turns junk into zeros', () => {
    expect(boundStats({ runs: NaN, kills: -5, contracts: Infinity, dailies: 'x' as unknown as number, rescues: undefined as unknown as number })).toEqual({ runs: 0, kills: 0, contracts: 0, dailies: 0, rescues: 0 });
    expect(boundStats(undefined)).toEqual({ runs: 0, kills: 0, contracts: 0, dailies: 0, rescues: 0 });
  });

  it('cannot unlock the rescue and Daily cards from counts the runs could not have produced', () => {
    const imp = importLocal(local({ runs: 1, kills: 0, contracts: 0, dailies: 400, rescues: 9999 }), T0);
    expect(imp.stats.rescues).toBe(5);
    expect(imp.stats.dailies).toBe(1);
    const cards = unlockedCardIds(imp);
    expect(cards).toContain('ally-prime');
    expect(cards).not.toContain('ally-hacker');
    expect(cards).not.toContain('ally-pako');
  });

  it('still carries an honest, busy player over in full', () => {
    const st = { runs: 300, kills: 22000, contracts: 180, dailies: 90, rescues: 700 };
    expect(importLocal(local(st, 15000), T0).stats).toEqual(st);
  });
});

describe('shots and effects: what must not move', () => {
  const game = fs.readFileSync(path.resolve(__dirname, '../src/game/Game.ts'), 'utf8');

  it('keeps the simulation origin of a shot where it always was (range, hits and the Daily Challenge depend on it)', () => {
    expect(game).toMatch(/const ox = eye \? eye\.x : x \+ Math\.sin\(dir\) \* 0\.95;/);
    expect(game).toMatch(/const oz = eye \? eye\.z : z \+ Math\.cos\(dir\) \* 0\.95;/);
    expect(game).toMatch(/mesh\.position\.set\(ox, oy, oz\);/);
  });

  it('moves only looks to the weapon tip, and never for an echo', () => {
    expect(game).toMatch(/const tip = !echo && !fromEyes && this\.muzzleTipWorld\(id, this\.tipTmp\)/);
    // the bullets list takes ox/oz/oy, never the tip
    const spawn = game.slice(game.indexOf('this.bullets.push({'), game.indexOf('this.bullets.push({') + 400);
    expect(spawn).not.toMatch(/tip/);
  });

  it('warms the weapon shader against the same kind of target the frame draws into, and only from the title screen', () => {
    expect(game).toMatch(/this\.gr\.warmCompile\(\)/);
    const renderer = fs.readFileSync(path.resolve(__dirname, '../src/render/GameRenderer.ts'), 'utf8');
    const warmFn = renderer.slice(renderer.indexOf('warmCompile(): void'), renderer.indexOf('warmCompile(): void') + 600);
    expect(warmFn).toMatch(/setRenderTarget\(probe\)[\s\S]*compile\(this\.scene, this\.camera\)[\s\S]*setRenderTarget\(previous\)/);
    expect(game).toMatch(/if \(this\.weaponsWarm \|\| this\.weaponWarmProbe \|\| this\.phase !== 'title'\) return;/);
    // the warm-up's materials must outlive the compile, or three.js frees the program again
    const warm = game.slice(game.indexOf('private warmWeaponShaders'), game.indexOf('private warmWeaponShaders') + 900);
    expect(warm).toMatch(/this\.weaponWarmProbe = probe;/);
    expect(warm).not.toMatch(/disposeWeapon\(probe\)/);
  });
});
