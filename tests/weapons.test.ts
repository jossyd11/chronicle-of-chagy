import { describe, expect, it } from 'vitest';
import { Arsenal, WEAPONS, isUnlocked } from '../src/core/weapons';
import { TimeDebt } from '../src/core/timeDebt';

describe('Arsenal', () => {
  it('charges debt when a weapon is materialized and refuses locked weapons', () => {
    const debt = new TimeDebt();
    const a = new Arsenal();
    expect(a.materialize('laser', debt, 0)).toBeNull();
    expect(debt.value).toBe(0);
    expect(a.materialize('pistol', debt, 0)).toEqual({ backlash: false });
    expect(debt.value).toBe(WEAPONS.pistol.debtCost);
    expect(a.ammo).toBe(WEAPONS.pistol.maxAmmo);
    expect(isUnlocked('laser', 2)).toBe(true);
  });

  it('respects cooldown and dematerializes at zero ammo', () => {
    const debt = new TimeDebt();
    const a = new Arsenal();
    a.materialize('lance', debt, 0);
    a.cooldown = 0;
    let shots = 0;
    for (let i = 0; i < 100; i++) {
      if (a.consumeShot()) shots++;
      a.update(1);
    }
    expect(shots).toBe(WEAPONS.lance.maxAmmo);
    expect(a.current).toBeNull();
  });
});
