import { beforeEach, describe, expect, it } from 'vitest';
import { CATALOG, ECONOMY, defaults } from '../src/core/economy';
import { applyLook, look } from '../src/render/cosmetics';
import { VISOR_CYAN } from '../src/render/visorBeam';

describe('what the renderer is given for each cosmetic (MP-R10)', () => {
  beforeEach(() => applyLook(defaults()));

  it('the default look is exactly what the game always had', () => {
    applyLook(defaults());
    expect([VISOR_CYAN.r, VISOR_CYAN.g, VISOR_CYAN.b]).toEqual([0.1, 0.95, 1]);
    expect([look.echoRatio.r, look.echoRatio.g, look.echoRatio.b]).toEqual([1, 1, 1]);
    expect(look.echoShotHex).toBe(0x4df3ff);
    expect(look.echoFxHex).toBe(0x6ff7ff);
  });

  it('no visor skin drives the beam colour past the emissive cap, and no echo skin glows past it', () => {
    for (const c of CATALOG.filter((x) => x.slot === 'visor')) {
      applyLook({ ...defaults(), visor: c.id });
      expect(Math.max(VISOR_CYAN.r, VISOR_CYAN.g, VISOR_CYAN.b), c.id).toBeLessThanOrEqual(ECONOMY.cosmeticEmissiveCap + 1e-9);
    }
    // the echo's glow is the default glow times the ratio; the default is 1.6 on its brightest channel, the cap
    const defaultMax = 1.0 * 1.6;
    for (const c of CATALOG.filter((x) => x.slot === 'echo')) {
      applyLook({ ...defaults(), echo: c.id });
      const m = Math.max(look.echoRatio.r * 0.3 * 1.6, look.echoRatio.g * 0.95 * 1.6, look.echoRatio.b * 1.0 * 1.6);
      expect(m, c.id).toBeLessThanOrEqual(Math.max(defaultMax, ECONOMY.cosmeticEmissiveCap) + 1e-9);
    }
  });

  it('a preview overrides one slot and the saved set comes back after', () => {
    applyLook(defaults(), { echo: 'echo.aurora' });
    expect(look.echoRatio.b).toBeLessThan(0.7);
    applyLook(defaults());
    expect(look.echoRatio.b).toBe(1);
  });

  it('the equipped title shows, and a missing id falls back to the default look', () => {
    applyLook({ ...defaults(), title: 'title.keeper' });
    expect(look.title).toBe('TIME KEEPER');
    applyLook({ echo: 'nope', visor: 'nope', title: 'nope' });
    expect(look.title).toBe('TIME DEBTOR');
  });
});
