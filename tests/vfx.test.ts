import { describe, expect, it } from 'vitest';
import { VFX_CATALOG, VfxBudget, effekseerFrames, vfxPolicy, type VfxId } from '../src/core/vfx/catalog';
import { VfxHub, type VfxHost } from '../src/render/vfx/VfxPlayer';
import type { LightRequest } from '../src/core/lights/lightPool';

describe('vfx catalog', () => {
  it('every effect has a cue or a light, a positive life, and its own id', () => {
    for (const [id, d] of Object.entries(VFX_CATALOG)) {
      expect(d.id).toBe(id);
      expect(d.dur).toBeGreaterThan(0);
      expect(d.fallback.length > 0 || d.light !== undefined).toBe(true);
    }
  });

  it('the tier policy: low and ?safe never use the backend', () => {
    expect(vfxPolicy('high', false).backend).toBe(true);
    expect(vfxPolicy('medium', false).backend).toBe(true);
    expect(vfxPolicy('low', false)).toEqual({ backend: false, maxActive: 0, lights: false });
    for (const t of ['low', 'medium', 'high'] as const) expect(vfxPolicy(t, true)).toEqual({ backend: false, maxActive: 0, lights: false });
    expect(vfxPolicy('high', false).maxActive).toBeGreaterThan(vfxPolicy('medium', false).maxActive);
  });

  it('effect frames follow the world time scale', () => {
    expect(effekseerFrames(1 / 60, 1)).toBeCloseTo(1);
    expect(effekseerFrames(1 / 60, 0.5)).toBeCloseTo(0.5);
    expect(effekseerFrames(1 / 60, 0.08)).toBeCloseTo(0.08);
    expect(effekseerFrames(1 / 60, 0)).toBe(0);
    expect(effekseerFrames(0, 1)).toBe(0);
    expect(effekseerFrames(-1, 1)).toBe(0);
    expect(effekseerFrames(Number.NaN, 1)).toBe(0);
    // a long stall counts as one 50 ms frame, and a scale above 1 never speeds effects up
    expect(effekseerFrames(2, 1)).toBeCloseTo(3);
    expect(effekseerFrames(1 / 60, 3)).toBeCloseTo(1);
  });

  it('the budget refuses new effects past the cap and frees them with world time', () => {
    const b = new VfxBudget(2);
    expect(b.acquire(1)).toBe(true);
    expect(b.acquire(2)).toBe(true);
    expect(b.acquire(1)).toBe(false);
    b.update(0); // a frozen world frees nothing
    expect(b.active).toBe(2);
    b.update(1.01);
    expect(b.active).toBe(1);
    expect(b.acquire(1)).toBe(true);
    b.setMax(0);
    expect(b.acquire(1)).toBe(false);
    b.clear();
    expect(b.active).toBe(0);
  });
});

function host(): { h: VfxHost; calls: string[]; lights: LightRequest[] } {
  const calls: string[] = [];
  const lights: LightRequest[] = [];
  const h: VfxHost = {
    fx: {
      ring: (...a) => calls.push(`ring:${a.length}`),
      burst: () => calls.push('burst'),
      telegraph: () => calls.push('telegraph'),
      beam: () => calls.push('beam'),
    },
    light: (r) => lights.push(r),
    onBackend: () => undefined,
    loadBackend: () => Promise.reject(new Error('no runtime in tests')),
    groundY: () => 0,
  };
  return { h, calls, lights };
}

describe('VfxHub', () => {
  it('draws the built-in cue when no backend is loaded', () => {
    const { h, calls } = host();
    const hub = new VfxHub(h, false);
    hub.setTier('high');
    hub.play('rift.open', 3, 4);
    expect(calls).toContain('burst');
    expect(calls.some((c) => c.startsWith('ring'))).toBe(true);
    expect(hub.counts.fallback).toBe(1);
    expect(hub.counts.authored).toBe(0);
    expect(hub.backendReady).toBe(false);
  });

  it('requests a fading light each frame and drops it with world time', () => {
    const { h, lights } = host();
    const hub = new VfxHub(h, false);
    hub.setTier('high');
    hub.play('demo.blast', 0, 0);
    hub.update(0.1, 1);
    const first = lights.at(-1)!;
    expect(first.id.startsWith('vfx:demo.blast')).toBe(true);
    hub.update(0.4, 1);
    expect(lights.at(-1)!.intensity).toBeLessThan(first.intensity);
    // hit-stop: the light does not age
    const n = lights.length;
    hub.update(0.5, 0);
    expect(lights.length).toBe(n + 1);
    expect(lights.at(-1)!.intensity).toBeCloseTo(lights[n - 1].intensity, 5);
    hub.update(5, 1);
    const after = lights.length;
    hub.update(0.1, 1);
    expect(lights.length).toBe(after); // expired
  });

  it('asks for no lights on low or under ?safe, but still draws the cue', () => {
    for (const [tier, safe] of [['low', false], ['high', true]] as const) {
      const { h, calls, lights } = host();
      const hub = new VfxHub(h, safe);
      hub.setTier(tier);
      hub.play('salvage.pickup', 1, 1);
      hub.update(0.1, 1);
      expect(lights.length).toBe(0);
      expect(calls.length).toBeGreaterThan(0);
    }
  });

  it('never starts the backend on low or under ?safe, and a failed start keeps the cues', async () => {
    for (const [tier, safe] of [['low', false], ['high', true]] as const) {
      const hub = new VfxHub(host().h, safe);
      hub.setTier(tier);
      expect(await hub.start()).toBe(false);
      expect(hub.state.failed).toBe(false);
    }
    const hub = new VfxHub(host().h, false);
    hub.setTier('high');
    expect(await hub.start()).toBe(false); // the loader rejects
    expect(hub.state.failed).toBe(true);
    const { h, calls } = host();
    const h2 = new VfxHub(h, false);
    h2.setTier('high');
    h2.play('boss.mark', 0, 0);
    expect(calls.length).toBeGreaterThan(0);
  });

  it('caps the lights alive at once', () => {
    const { h, lights } = host();
    const hub = new VfxHub(h, false);
    hub.setTier('high');
    const ids: VfxId[] = ['rift.open', 'rift.pulse', 'rift.seal', 'salvage.crate', 'salvage.pickup', 'demo.rig', 'demo.blast', 'boss.slam'];
    for (const id of ids) hub.play(id, 0, 0);
    hub.update(0.01, 1);
    expect(lights.length).toBeLessThanOrEqual(6);
  });
});
