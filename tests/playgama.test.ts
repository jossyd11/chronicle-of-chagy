import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { parseSnapshot, snapshotBackend } from '../src/game/persist';

type Handler = (state: unknown) => void;

/** A stand-in for window.bridge.advertisement: records calls, lets a test drive the ad states. */
function fakeBridge(support = { rewarded: true, interstitial: true, banner: true }) {
  const handlers = new Map<string, Handler[]>();
  const calls: string[] = [];
  const advertisement = {
    get isRewardedSupported() { return support.rewarded; },
    get isInterstitialSupported() { return support.interstitial; },
    get isBannerSupported() { return support.banner; },
    on: (ev: string, h: Handler) => handlers.set(ev, [...(handlers.get(ev) ?? []), h]),
    showRewarded: (p: string) => calls.push(`rewarded:${p}`),
    showInterstitial: (p: string) => calls.push(`interstitial:${p}`),
    preloadRewarded: (p: string) => calls.push(`preloadRewarded:${p}`),
    preloadInterstitial: (p: string) => calls.push(`preloadInterstitial:${p}`),
    showBanner: (pos: string, p: string) => calls.push(`banner:${pos}:${p}`),
    hideBanner: () => calls.push('hideBanner'),
  };
  const EVENT_NAME = { REWARDED_STATE_CHANGED: 'rewarded_state_changed', INTERSTITIAL_STATE_CHANGED: 'interstitial_state_changed' };
  const emit = (ev: string, s: string) => (handlers.get(ev) ?? []).forEach((h) => h(s));
  return {
    bridge: { advertisement, EVENT_NAME },
    calls,
    rewarded: (...states: string[]) => states.forEach((s) => emit(EVENT_NAME.REWARDED_STATE_CHANGED, s)),
    interstitial: (...states: string[]) => states.forEach((s) => emit(EVENT_NAME.INTERSTITIAL_STATE_CHANGED, s)),
  };
}

async function provider(f: ReturnType<typeof fakeBridge>) {
  (globalThis as unknown as { window: unknown }).window = { bridge: f.bridge, setTimeout, clearTimeout };
  const { createPlaygamaProvider } = await import('../src/ui/ads/playgamaProvider');
  return createPlaygamaProvider();
}

describe('Playgama ad provider', () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => { delete (globalThis as { window?: unknown }).window; });

  it('a revive is completed only when the Bridge reports rewarded before closing', async () => {
    const f = fakeBridge();
    const p = await provider(f);
    const ok = p.show('rewarded-revive');
    expect(f.calls).toContain('rewarded:revive');
    f.rewarded('loading', 'opened', 'rewarded', 'closed');
    expect(await ok).toBe('completed');

    const early = p.show('rewarded-revive');
    f.rewarded('loading', 'opened', 'closed');
    expect(await early).toBe('skipped');

    const failed = p.show('rewarded-revive');
    f.rewarded('loading', 'failed');
    expect(await failed).toBe('unavailable');
  });

  it('an interstitial resolves on closed, and a skipped call (failed) never blocks the game', async () => {
    const f = fakeBridge();
    const p = await provider(f);
    const a = p.show('run-end-interstitial');
    expect(f.calls).toContain('interstitial:run_end');
    f.interstitial('loading', 'opened', 'closed');
    expect(await a).toBe('completed');
    const b = p.show('run-end-interstitial');
    f.interstitial('failed');
    expect(await b).toBe('unavailable');
  });

  it('an ad that never opens is given up on, so the player is never stuck waiting', async () => {
    vi.useFakeTimers();
    const f = fakeBridge();
    const p = await provider(f);
    const a = p.show('run-end-interstitial');
    f.interstitial('loading');
    await vi.advanceTimersByTimeAsync(8100);
    expect(await a).toBe('unavailable');
    // an ad that does open is waited for, past the load limit
    const b = p.show('rewarded-revive');
    f.rewarded('loading', 'opened');
    await vi.advanceTimersByTimeAsync(30_000);
    f.rewarded('rewarded', 'closed');
    expect(await b).toBe('completed');
    vi.useRealTimers();
  });

  it('unsupported formats are unavailable and never call the Bridge', async () => {
    const f = fakeBridge({ rewarded: false, interstitial: false, banner: false });
    const p = await provider(f);
    expect(p.isReady('rewarded')).toBe(false);
    expect(await p.show('rewarded-revive')).toBe('unavailable');
    expect(await p.show('run-end-interstitial')).toBe('unavailable');
    expect(await p.showBanner()).toBe(false);
    await p.hideBanner();
    expect(f.calls).toEqual([]);
  });

  it('the menu banner uses the bottom position and the config placement', async () => {
    const f = fakeBridge();
    const p = await provider(f);
    expect(await p.showBanner()).toBe(true);
    await p.hideBanner();
    expect(f.calls).toEqual(['banner:bottom:menu', 'hideBanner']);
  });

  it('without a Bridge there are simply no ads', async () => {
    (globalThis as unknown as { window: unknown }).window = { setTimeout, clearTimeout };
    const { createPlaygamaProvider } = await import('../src/ui/ads/playgamaProvider');
    expect(createPlaygamaProvider().id).toBe('none');
  });
});

describe('Bridge save snapshot', () => {
  it('keeps chagy.* strings only, and never throws on junk', () => {
    expect(parseSnapshot('{"chagy.best":"10","other":"x","chagy.n":5}')).toEqual({ 'chagy.best': '10' });
    expect(parseSnapshot({ 'chagy.quality': 'low' })).toEqual({ 'chagy.quality': 'low' });
    for (const junk of [null, undefined, 42, '{', '[1,2]', [], 'null']) expect(parseSnapshot(junk)).toEqual({});
    fc.assert(fc.property(fc.anything(), (v) => typeof parseSnapshot(v) === 'object'));
  });

  it('writes the whole set once after a burst of changes, and flushes on demand', () => {
    vi.useFakeTimers();
    const writes: Record<string, string>[] = [];
    const s = snapshotBackend({ 'chagy.best': '5' }, (all) => writes.push(all), 500);
    expect(s.getItem('chagy.best')).toBe('5');
    s.setItem('chagy.best', '9');
    s.setItem('chagy.quality', 'low');
    s.setItem('chagy.quality', 'low');
    expect(writes).toHaveLength(0);
    vi.advanceTimersByTime(600);
    expect(writes).toEqual([{ 'chagy.best': '9', 'chagy.quality': 'low' }]);
    s.setItem('chagy.best', '9'); // unchanged: no write
    vi.advanceTimersByTime(600);
    expect(writes).toHaveLength(1);
    s.removeItem('chagy.quality');
    s.flush();
    expect(writes[1]).toEqual({ 'chagy.best': '9' });
    vi.useRealTimers();
  });
});
