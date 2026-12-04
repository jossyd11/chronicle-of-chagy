import { describe, expect, it } from 'vitest';
import { WEAPONS, WEAPON_ORDER } from '../src/core/weapons';
import { WEAPON_ROLES, computeWeaponStats, weaponCssColor, weaponHighlight, weaponIconSvg } from '../src/ui/weaponIcons';

describe('weapon list data', () => {
  it('every weapon has a distinct, well-formed icon', () => {
    const seen = new Set<string>();
    for (const id of WEAPON_ORDER) {
      const svg = weaponIconSvg(id);
      expect(svg.startsWith('<svg')).toBe(true);
      expect(svg.endsWith('</svg>')).toBe(true);
      expect(svg).toContain('viewBox="0 0 120 44"');
      expect(svg).not.toContain('<script');
      // unbalanced tags would corrupt the whole list when injected as markup
      expect((svg.match(/<(path|rect|circle)\b/g) ?? []).length).toBeGreaterThanOrEqual(4);
      expect(seen.has(svg), `${id} icon duplicates another`).toBe(false);
      seen.add(svg);
    }
  });

  it('every weapon has a role tag and valid colours', () => {
    for (const id of WEAPON_ORDER) {
      expect(WEAPON_ROLES[id].length).toBeGreaterThan(3);
      expect(weaponCssColor(id)).toMatch(/^#[0-9a-f]{6}$/);
      expect(weaponHighlight(id)).toMatch(/^#[0-9a-f]{6}$/);
      expect(weaponHighlight(id)).not.toBe(weaponCssColor(id));
    }
  });

  it('stat bars are within 0..1, and the best weapon in each stat is full', () => {
    const stats = computeWeaponStats();
    for (const key of ['damage', 'rate', 'reach'] as const) {
      const values = WEAPON_ORDER.map((id) => stats[id][key]);
      for (const v of values) { expect(v).toBeGreaterThan(0); expect(v).toBeLessThanOrEqual(1); }
      expect(Math.max(...values)).toBeCloseTo(1, 9);
    }
  });

  it('the bars reflect the real weapon numbers, not hand-set values', () => {
    const stats = computeWeaponStats();
    // the laser fires fastest, the Horizon Rail hits hardest and reaches furthest, then the
    // lance; the hammer reaches least
    expect(stats.laser.rate).toBe(1);
    expect(stats.sniper.damage).toBe(1);
    expect(stats.sniper.reach).toBe(1);
    expect(stats.lance.damage).toBeGreaterThan(stats.scatter.damage);
    expect(stats.scatter.damage).toBeGreaterThan(stats.pistol.damage);
    expect(Math.min(...WEAPON_ORDER.map((id) => stats[id].reach))).toBe(stats.hammer.reach);
    expect(WEAPONS.laser.fireInterval).toBeLessThan(WEAPONS.pistol.fireInterval);
  });
});
