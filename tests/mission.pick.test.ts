import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { pickTemplate } from '../src/core/mission/pick';
import { TEMPLATES } from '../src/core/mission/templates';
import type { Capabilities, MissionKind } from '../src/core/mission/types';
import type { Region } from '../src/core/map';

const REGIONS: Region[] = ['campus', 'savanna', 'city', 'coast', 'dome', 'desert', 'industrial', 'winter'];
const KINDS: MissionKind[] = ['hunt', 'defend', 'survive', 'holdLine', 'escort', 'trackerHunt', 'patrolBreaker', 'riftDefense', 'salvage', 'demolition', 'bossHunt', 'rescue'];
const FULL: Capabilities = { navmesh: true, vfx: true, cosmeticPhysics: true };
const NONE: Capabilities = { navmesh: false, vfx: false, cosmeticPhysics: false };

describe('template pick', () => {
  it('the three original kinds resolve to themselves everywhere, at any tier, with nothing available', () => {
    for (const k of ['hunt', 'defend', 'survive'] as const) {
      for (const r of REGIONS) for (let tier = 0; tier <= 5; tier++) {
        const p = pickTemplate(k, r, tier, NONE);
        expect(p.kind).toBe(k);
        expect(p.degraded).toBe(false);
      }
    }
  });

  it('every template resolves, with and without the optional systems, in every region (MP-R8)', () => {
    for (const t of TEMPLATES) for (const r of REGIONS) for (const caps of [FULL, NONE]) {
      for (let tier = 0; tier <= 4; tier++) {
        const p = pickTemplate(t.kind, r, tier, caps);
        expect(p.template).toBeDefined();
        // what it picked really fits here
        expect(p.template.regions).toContain(r);
        expect((p.template.needs ?? []).every((n) => caps[n])).toBe(true);
      }
    }
  });

  it('a navigation contract degrades to its fallback without navigation, and runs with it', () => {
    expect(pickTemplate('holdLine', 'savanna', 3, FULL)).toMatchObject({ kind: 'holdLine', degraded: false });
    expect(pickTemplate('holdLine', 'savanna', 3, NONE)).toMatchObject({ kind: 'defend', degraded: true });
    expect(pickTemplate('escort', 'coast', 3, NONE)).toMatchObject({ kind: 'hunt', degraded: true });
    expect(pickTemplate('patrolBreaker', 'industrial', 3, NONE)).toMatchObject({ kind: 'survive', degraded: true });
  });

  it('respects region and tier gates', () => {
    expect(pickTemplate('trackerHunt', 'city', 5, FULL).kind).toBe('hunt'); // not offered in the city
    expect(pickTemplate('trackerHunt', 'desert', 0, FULL).kind).toBe('hunt'); // too early
    expect(pickTemplate('trackerHunt', 'desert', 3, FULL).kind).toBe('trackerHunt');
  });

  it('is deterministic', () => {
    fc.assert(fc.property(fc.constantFrom(...KINDS), fc.constantFrom(...REGIONS), fc.integer({ min: 0, max: 6 }), fc.boolean(), (k, r, tier, nav) => {
      const caps = { ...NONE, navmesh: nav };
      return JSON.stringify(pickTemplate(k, r, tier, caps)) === JSON.stringify(pickTemplate(k, r, tier, caps));
    }));
  });

  it('no template relieves Time Debt: contracts pay score and the economy hook only', () => {
    for (const t of TEMPLATES.filter((x) => !['hunt', 'defend', 'survive'].includes(x.kind))) expect(t.rewardRuleId).toMatch(/^reward\./);
  });
});
