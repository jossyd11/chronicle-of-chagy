import {
  AdMob,
  BannerAdPluginEvents,
  BannerAdPosition,
  BannerAdSize,
  InterstitialAdPluginEvents,
  MaxAdContentRating,
  RewardAdPluginEvents,
} from '@capacitor-community/admob';
import { resolveUnits } from '../../core/ads/adConfig';
import { CONSENT_START, adsAllowed, consentStep, type ConsentState } from '../../core/ads/adConsent';
import { PLACEMENT_FORMAT, type AdFormat, type AdPlacement, type AdProvider, type AdResult } from '../../core/ads/adTypes';
import type { AdMobHooks, AdMobSession, AdsBuildConfig } from './adsBuild';
import { noAdsProvider } from './noAdsProvider';

/**
 * Google AdMob through @capacitor-community/admob 9 (Google Mobile Ads Next-Gen SDK on Android).
 * Loaded only in the android build modes. Order, as the plugin README and Google require:
 * consent (UMP) first, then `initialize`, then ad requests. Every call is guarded: a failure
 * means "no ad", never an exception or a stuck game.
 */

/** A full-screen ad that never reports back (no dismiss) is given up on after this (ms). */
const SHOW_TIMEOUT_MS = 120_000;

type Slot = 'idle' | 'loading' | 'ready';

async function runConsent(cfg: AdsBuildConfig): Promise<ConsentState> {
  let s = consentStep(CONSENT_START, { type: 'request' });
  try {
    const info = await AdMob.requestConsentInfo(cfg.testDevices.length ? { testDeviceIdentifiers: cfg.testDevices } : undefined);
    s = consentStep(s, { type: 'info', status: info.status, formAvailable: !!info.isConsentFormAvailable, canRequestAds: !!info.canRequestAds, privacyRequired: info.privacyOptionsRequirementStatus === 'REQUIRED' });
    if (s.phase === 'form') {
      const after = await AdMob.showConsentForm();
      s = consentStep(s, { type: 'form-done', canRequestAds: !!after.canRequestAds, privacyRequired: after.privacyOptionsRequirementStatus === 'REQUIRED' });
    }
  } catch (err) {
    console.warn('[ads] consent flow failed; no ads this session', err);
    s = consentStep(s, { type: 'error' });
  }
  return s;
}

export async function createAdMobProvider(cfg: AdsBuildConfig, hooks: AdMobHooks): Promise<AdMobSession | null> {
  const units = resolveUnits(cfg.build, cfg.units);
  if (!units) {
    console.warn(`[ads] the ad unit IDs do not match a ${cfg.build} build; ads stay off`);
    return null;
  }
  const consent = await runConsent(cfg);
  const session = (provider: AdProvider): AdMobSession => ({
    provider,
    privacyOptionsRequired: consent.privacyOptionsRequired,
    showPrivacyOptions: async () => {
      try {
        await AdMob.showPrivacyOptionsForm();
      } catch (err) {
        console.warn('[ads] privacy options unavailable', err);
      }
    },
  });
  if (!adsAllowed(consent, cfg.build)) {
    hooks.onStatus?.('consent not given');
    return session(noAdsProvider);
  }
  if (consent.failed) {
    console.info('[ads] consent check failed with the sample App ID; demo ads only (test build)');
    hooks.onStatus?.('consent check skipped (test build)');
  }
  // iOS: Apple's App Tracking Transparency prompt, after Google's consent message and before the
  // first ad request (Google's order). Either answer is fine: without it, ads are not personalised.
  if (cfg.os === 'ios') {
    try {
      const { status } = await AdMob.trackingAuthorizationStatus();
      if (status === 'notDetermined') await AdMob.requestTrackingAuthorization();
    } catch (err) {
      console.info('[ads] tracking prompt unavailable', err);
    }
  }

  try {
    await AdMob.initialize({
      // registered test devices get test ads even with production unit IDs
      initializeForTesting: cfg.testDevices.length > 0,
      testingDevices: cfg.testDevices,
      tagForChildDirectedTreatment: false,
      // a 13+ game: nothing above teen content
      maxAdContentRating: MaxAdContentRating.Teen,
    });
  } catch (err) {
    console.warn('[ads] AdMob did not initialise; no ads this session', err);
    hooks.onStatus?.('AdMob did not start');
    return session(noAdsProvider);
  }

  const isTesting = cfg.build === 'staging';
  const slots: Record<'rewarded' | 'interstitial', Slot> = { rewarded: 'idle', interstitial: 'idle' };
  let earned = false;
  let finish: ((r: AdResult) => void) | null = null;
  const settle = (r: AdResult): void => {
    const f = finish;
    finish = null;
    f?.(r);
  };
  let banner: 'none' | 'shown' | 'hidden' = 'none';
  let bannerH = 0;

  try {
    await AdMob.addListener(RewardAdPluginEvents.Rewarded, () => { earned = true; });
    await AdMob.addListener(RewardAdPluginEvents.Dismissed, () => settle(earned ? 'completed' : 'skipped'));
    await AdMob.addListener(RewardAdPluginEvents.FailedToShow, () => settle('error'));
    await AdMob.addListener(InterstitialAdPluginEvents.Dismissed, () => settle('completed'));
    await AdMob.addListener(InterstitialAdPluginEvents.FailedToShow, () => settle('error'));
    await AdMob.addListener(BannerAdPluginEvents.SizeChanged, (s) => { bannerH = Math.max(0, s.height); hooks.onBannerHeight(banner === 'shown' ? bannerH : 0); });
    await AdMob.addListener(BannerAdPluginEvents.FailedToLoad, () => hooks.onBannerHeight(0));
  } catch (err) {
    console.warn('[ads] could not listen to ad events; no ads this session', err);
    return session(noAdsProvider);
  }

  const provider: AdProvider = {
    id: 'admob',
    isReady: (format) => (format === 'rewarded' || format === 'interstitial') && slots[format] === 'ready',
    load(format: AdFormat): void {
      if (format !== 'rewarded' && format !== 'interstitial') return;
      if (slots[format] !== 'idle') return;
      slots[format] = 'loading';
      const req = format === 'rewarded' ? AdMob.prepareRewardVideoAd({ adId: units.rewarded, isTesting, immersiveMode: true }) : AdMob.prepareInterstitial({ adId: units.interstitial, isTesting, immersiveMode: true });
      req.then(
        () => { slots[format] = 'ready'; hooks.onReadyChange(); },
        // no retry loop: the next eligible break asks again (AD10)
        (err: unknown) => { slots[format] = 'idle'; console.info(`[ads] no ${format} ad right now`, err); hooks.onStatus?.(`no ${format} ad: ${String((err as { message?: string })?.message ?? err).slice(0, 60)}`); hooks.onReadyChange(); },
      );
    },
    async show(placement: AdPlacement): Promise<AdResult> {
      const format = PLACEMENT_FORMAT[placement];
      if ((format !== 'rewarded' && format !== 'interstitial') || slots[format] !== 'ready' || finish) return 'unavailable';
      slots[format] = 'idle';
      earned = false;
      const done = new Promise<AdResult>((res) => { finish = res; });
      const timer = window.setTimeout(() => settle(format === 'rewarded' && earned ? 'completed' : 'error'), SHOW_TIMEOUT_MS);
      try {
        if (format === 'rewarded') await AdMob.showRewardVideoAd({ adId: units.rewarded });
        else await AdMob.showInterstitial({ adId: units.interstitial });
      } catch (err) {
        console.info('[ads] the ad could not be shown', err);
        settle('error');
      }
      const r = await done;
      window.clearTimeout(timer);
      hooks.onReadyChange();
      return r;
    },
    async showBanner(): Promise<boolean> {
      try {
        if (banner === 'hidden') await AdMob.resumeBanner();
        else if (banner === 'none') await AdMob.showBanner({ adId: units.banner, adSize: BannerAdSize.ADAPTIVE_BANNER, position: BannerAdPosition.BOTTOM_CENTER, margin: 0, isTesting });
        banner = 'shown';
        if (bannerH > 0) hooks.onBannerHeight(bannerH);
        return true;
      } catch (err) {
        console.info('[ads] no banner right now', err);
        hooks.onBannerHeight(0);
        return false;
      }
    },
    async hideBanner(): Promise<void> {
      hooks.onBannerHeight(0);
      if (banner !== 'shown') return;
      banner = 'hidden';
      try {
        await AdMob.hideBanner();
      } catch (err) {
        console.info('[ads] could not hide the banner', err);
      }
    },
  };
  return session(provider);
}
