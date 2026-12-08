import type {} from '@playgama/bridge/global';
import { PLACEMENT_FORMAT, type AdFormat, type AdPlacement, type AdProvider, type AdResult } from '../../core/ads/adTypes';
import { noAdsProvider } from './noAdsProvider';

/**
 * Ads through the Playgama Bridge (Vite mode `playgama` only). The Bridge picks the platform's
 * own ad SDK, handles consent and decides how often interstitials may show; the game decides where
 * (wiki.playgama.com/playgama/bridge-sdk/api/advertisement). Placement IDs match
 * playgama-bridge-config.json. A reward is granted only on the `rewarded` state.
 *
 * On our own site (/play/, platform `standalone`) the Bridge's own preload calls do nothing, and a
 * show with nothing preloaded runs Playgama's whole ad waterfall first (20+ s before an ad opens or
 * the request comes back empty). So there the game preloads through Playgama's wrap client
 * (window.PLAYGAMA_WRAP), whose host keeps one loaded ad per format and plays it on the next show.
 * A format then counts as ready only once an ad is actually loaded, so the revive offer only
 * appears when an ad can open straight away. Empty loads are retried with a growing delay.
 */

const PLACEMENT_ID: Partial<Record<AdPlacement, string>> = {
  'run-end-interstitial': 'run_end',
  'rewarded-revive': 'revive',
  'rewarded-bonus': 'double_reward',
  'menu-banner': 'menu',
};

type FullFormat = 'rewarded' | 'interstitial';

/** A full-screen ad that never reports back is given up on after this (ms). */
const SHOW_TIMEOUT_MS = 120_000;
/**
 * An ad that has not opened after this long is given up on, so the player is never left waiting
 * on a menu (ms). With a preloaded ad it opens in a second or two. If an ad opens later anyway,
 * the platform's pause state pauses the run (src/game/playgama.ts).
 */
export const OPEN_TIMEOUT_MS = 10_000;
/** A preload that never answers is treated as empty after this (ms). */
export const PRELOAD_TIMEOUT_MS = 60_000;
/** Delays before loading again after an empty or failed load (ms); the last one repeats. */
export const RETRY_DELAYS_MS = [15_000, 30_000, 60_000, 120_000, 180_000] as const;

/** The part of Playgama's wrap client (wrap.v1.js) the game uses. */
interface WrapAdvService {
  preloadRewarded(cb?: WrapCallbacks): unknown;
  preloadInterstitial(cb?: WrapCallbacks): unknown;
}
interface WrapCallbacks {
  onReady?: () => void;
  onEmpty?: () => void;
  onError?: (err?: unknown) => void;
}

function wrapAdv(): WrapAdvService | null {
  const w = (window as unknown as { PLAYGAMA_WRAP?: { advService?: WrapAdvService; adv?: WrapAdvService } }).PLAYGAMA_WRAP;
  const adv = w?.advService ?? w?.adv;
  return adv && typeof adv.preloadRewarded === 'function' && typeof adv.preloadInterstitial === 'function' ? adv : null;
}

export interface PlaygamaHooks {
  /** A full-screen ad finished loading or was used up (refresh offers). */
  onReadyChange?(): void;
}

type Slot = 'idle' | 'loading' | 'ready';

export function createPlaygamaProvider(hooks: PlaygamaHooks = {}): AdProvider {
  const b = window.bridge;
  if (!b?.advertisement) return noAdsProvider;
  const ad = b.advertisement;
  const E = b.EVENT_NAME;
  let pending: { format: FullFormat; earned: boolean; opened: boolean; done: (r: AdResult) => void } | null = null;
  /** True during the synchronous Bridge show call: a `failed` then is the Bridge refusing the call. */
  let calling = false;
  let refused = false;
  const settle = (r: AdResult): void => {
    const p = pending;
    pending = null;
    p?.done(r);
  };

  ad.on(E.REWARDED_STATE_CHANGED, (state: unknown) => {
    if (pending?.format !== 'rewarded') return;
    if (state === 'opened') pending.opened = true;
    if (state === 'rewarded') pending.earned = true;
    else if (state === 'closed') settle(pending.earned ? 'completed' : 'skipped');
    else if (state === 'failed') {
      if (calling) refused = true;
      settle(pending.earned ? 'completed' : 'unavailable');
    }
  });
  ad.on(E.INTERSTITIAL_STATE_CHANGED, (state: unknown) => {
    if (pending?.format !== 'interstitial') return;
    if (state === 'opened') pending.opened = true;
    // `failed` is also how the Bridge skips a call that came too soon: the game just carries on
    if (state === 'closed') settle('completed');
    else if (state === 'failed') {
      if (calling) refused = true;
      settle('unavailable');
    }
  });

  const supported = (format: AdFormat): boolean => {
    try {
      if (format === 'rewarded') return !!ad.isRewardedSupported;
      if (format === 'interstitial') return !!ad.isInterstitialSupported;
      if (format === 'banner') return !!ad.isBannerSupported;
    } catch {
      /* treat as unsupported */
    }
    return false;
  };

  // ---- preloading through the wrap client (standalone only) ----
  const wrap = wrapAdv();
  const slots: Record<FullFormat, Slot> = { rewarded: 'idle', interstitial: 'idle' };
  const fails: Record<FullFormat, number> = { rewarded: 0, interstitial: 0 };
  const retryTimers: Record<FullFormat, number> = { rewarded: 0, interstitial: 0 };

  const setSlot = (format: FullFormat, s: Slot): void => {
    const wasReady = slots[format] === 'ready';
    slots[format] = s;
    if (wasReady !== (s === 'ready')) hooks.onReadyChange?.();
  };

  const preload = (format: FullFormat): void => {
    if (!wrap || !supported(format) || slots[format] !== 'idle') return;
    window.clearTimeout(retryTimers[format]);
    retryTimers[format] = 0;
    setSlot(format, 'loading');
    let answered = false;
    const answer = (ok: boolean): void => {
      if (answered) return;
      answered = true;
      window.clearTimeout(limit);
      if (ok) {
        fails[format] = 0;
        setSlot(format, 'ready');
        return;
      }
      setSlot(format, 'idle');
      const wait = RETRY_DELAYS_MS[Math.min(fails[format], RETRY_DELAYS_MS.length - 1)];
      fails[format] += 1;
      retryTimers[format] = window.setTimeout(() => preload(format), wait);
    };
    const limit = window.setTimeout(() => answer(false), PRELOAD_TIMEOUT_MS);
    const cb: WrapCallbacks = { onReady: () => answer(true), onEmpty: () => answer(false), onError: () => answer(false) };
    try {
      const r = format === 'rewarded' ? wrap.preloadRewarded(cb) : wrap.preloadInterstitial(cb);
      if (r && typeof (r as Promise<unknown>).then === 'function') {
        (r as Promise<unknown>).then((v) => answer(v === 'done'), () => answer(false));
      }
    } catch {
      answer(false);
    }
  };

  return {
    id: 'playgama',
    // standalone: ready once an ad is loaded; elsewhere the Bridge preloads by itself, so "ready"
    // means "this platform has the format"
    isReady: (format) => {
      if (format !== 'rewarded' && format !== 'interstitial') return false;
      return wrap ? slots[format] === 'ready' : supported(format);
    },
    load: (format) => {
      if (format !== 'rewarded' && format !== 'interstitial') return;
      if (wrap) return preload(format);
      try {
        if (format === 'rewarded' && supported('rewarded')) ad.preloadRewarded(PLACEMENT_ID['rewarded-revive']);
        if (format === 'interstitial' && supported('interstitial')) ad.preloadInterstitial(PLACEMENT_ID['run-end-interstitial']);
      } catch {
        /* preloading is an optimisation only */
      }
    },
    async show(placement: AdPlacement): Promise<AdResult> {
      const format = PLACEMENT_FORMAT[placement];
      if ((format !== 'rewarded' && format !== 'interstitial') || !supported(format) || pending) return 'unavailable';
      if (wrap && slots[format] !== 'ready') {
        preload(format);
        return 'unavailable';
      }
      const done = new Promise<AdResult>((res) => { pending = { format, earned: false, opened: false, done: res }; });
      const timer = window.setTimeout(() => settle(pending?.earned ? 'completed' : 'error'), SHOW_TIMEOUT_MS);
      const openTimer = window.setTimeout(() => { if (pending && !pending.opened) settle('unavailable'); }, OPEN_TIMEOUT_MS);
      calling = true;
      refused = false;
      try {
        if (format === 'rewarded') ad.showRewarded(PLACEMENT_ID[placement]);
        else ad.showInterstitial(PLACEMENT_ID[placement]);
      } catch (err) {
        console.info('[ads] the Bridge could not show the ad', err);
        refused = true;
        settle('error');
      } finally {
        calling = false;
      }
      const r = await done;
      window.clearTimeout(timer);
      window.clearTimeout(openTimer);
      // a call the Bridge refused (too soon, another ad on screen) never reached the host, so
      // the loaded ad is still there; anything else used it up: load the next one
      if (wrap && !refused) {
        setSlot(format, 'idle');
        preload(format);
      }
      return r;
    },
    async showBanner(): Promise<boolean> {
      if (!supported('banner')) return false;
      try {
        ad.showBanner('bottom', PLACEMENT_ID['menu-banner']);
        return true;
      } catch {
        return false;
      }
    },
    async hideBanner(): Promise<void> {
      if (!supported('banner')) return;
      try {
        ad.hideBanner();
      } catch {
        /* nothing to hide */
      }
    },
  };
}
