import type {} from '@playgama/bridge/global';
import { PLACEMENT_FORMAT, type AdFormat, type AdPlacement, type AdProvider, type AdResult } from '../../core/ads/adTypes';
import { noAdsProvider } from './noAdsProvider';

/**
 * Ads through the Playgama Bridge (Vite mode `playgama` only). The Bridge picks the platform's
 * own ad SDK, handles consent, preloads ads and decides how often interstitials may show; the
 * game decides where (wiki.playgama.com/playgama/bridge-sdk/api/advertisement). Placement IDs
 * match playgama-bridge-config.json. A reward is granted only on the `rewarded` state.
 */

const PLACEMENT_ID: Partial<Record<AdPlacement, string>> = {
  'run-end-interstitial': 'run_end',
  'rewarded-revive': 'revive',
  'rewarded-bonus': 'double_reward',
  'menu-banner': 'menu',
};

/** A full-screen ad that never reports back is given up on after this (ms). */
const SHOW_TIMEOUT_MS = 120_000;
/**
 * An ad that has not opened after this long is given up on, so the player is never left waiting
 * on a menu (ms). This is a load limit, not a frequency rule. If the ad opens later anyway, the
 * platform's pause state pauses the run (src/game/playgama.ts).
 */
const OPEN_TIMEOUT_MS = 8000;

export function createPlaygamaProvider(): AdProvider {
  const b = window.bridge;
  if (!b?.advertisement) return noAdsProvider;
  const ad = b.advertisement;
  const E = b.EVENT_NAME;
  let pending: { format: 'rewarded' | 'interstitial'; earned: boolean; opened: boolean; done: (r: AdResult) => void } | null = null;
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
    else if (state === 'failed') settle(pending.earned ? 'completed' : 'unavailable');
  });
  ad.on(E.INTERSTITIAL_STATE_CHANGED, (state: unknown) => {
    if (pending?.format !== 'interstitial') return;
    if (state === 'opened') pending.opened = true;
    // `failed` is also how the Bridge skips a call that came too soon: the game just carries on
    if (state === 'closed') settle('completed');
    else if (state === 'failed') settle('unavailable');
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

  return {
    id: 'playgama',
    // the Bridge preloads by itself; "ready" here means "this platform has the format"
    isReady: (format) => supported(format),
    load: (format) => {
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
      const done = new Promise<AdResult>((res) => { pending = { format, earned: false, opened: false, done: res }; });
      const timer = window.setTimeout(() => settle(pending?.earned ? 'completed' : 'error'), SHOW_TIMEOUT_MS);
      const openTimer = window.setTimeout(() => { if (pending && !pending.opened) settle('unavailable'); }, OPEN_TIMEOUT_MS);
      try {
        if (format === 'rewarded') ad.showRewarded(PLACEMENT_ID[placement]);
        else ad.showInterstitial(PLACEMENT_ID[placement]);
      } catch (err) {
        console.info('[ads] the Bridge could not show the ad', err);
        settle('error');
      }
      const r = await done;
      window.clearTimeout(timer);
      window.clearTimeout(openTimer);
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
