import { PLACEMENT_FORMAT, type AdFormat, type AdPlacement, type AdProvider, type AdResult } from '../../core/ads/adTypes';
import type { AdMobHooks, AdMobSession, FireosAdsConfig } from './adsBuild';
import { DtExchangeAds } from './dtExchangeAds';
import { noAdsProvider } from './noAdsProvider';

/**
 * DT Exchange (Digital Turbine, formerly AdColony/Fyber) for the Fire OS build only. Standalone
 * SDK, not routed through Google Mobile Ads: Fire OS devices mostly lack Google Play Services,
 * which AdMob needs to serve ads at all (docs/FIRE_OS.md). No consent flow of its own is wired in
 * yet (DT Exchange does not require Google's UMP); the game's own ad policy (core/ads/adPolicy)
 * still gates every placement the same way as every other platform.
 *
 * A placeholder config (src/config/ads.fireos.json, until a real DT Console account and app exist)
 * never reaches the SDK: this refuses to initialise and the build shows no ads, same as any build
 * with no ads config at all.
 */
const PENDING_PREFIX = 'PENDING_';

/** True if the config is still the placeholder shipped until a real DT Console app exists (tests/adPolicy.test.ts). */
export function isPlaceholder(cfg: Pick<FireosAdsConfig, 'appId' | 'placements'>): boolean {
  return cfg.appId.startsWith(PENDING_PREFIX) || Object.values(cfg.placements).some((id) => id.startsWith(PENDING_PREFIX));
}

export async function createDtExchangeProvider(cfg: FireosAdsConfig, hooks: AdMobHooks): Promise<AdMobSession | null> {
  const session = (provider: AdProvider): AdMobSession => ({
    provider,
    privacyOptionsRequired: false,
    showPrivacyOptions: async () => {},
  });
  if (isPlaceholder(cfg)) {
    console.info('[ads] Fire OS build has no real DT Exchange app yet (src/config/ads.fireos.json); no ads');
    return session(noAdsProvider);
  }

  try {
    const r = await DtExchangeAds.initialize({ appId: cfg.appId });
    if (!r.ok) return session(noAdsProvider);
  } catch (err) {
    console.warn('[ads] DT Exchange did not initialise; no ads this session', err);
    return session(noAdsProvider);
  }

  const slots: Record<'rewarded' | 'interstitial', boolean> = { rewarded: false, interstitial: false };
  let banner: 'none' | 'shown' | 'hidden' = 'none';

  const refreshReady = async (format: 'rewarded' | 'interstitial'): Promise<void> => {
    try {
      const { ready } = await DtExchangeAds.isReady({ format });
      if (slots[format] !== ready) { slots[format] = ready; hooks.onReadyChange(); }
    } catch {
      /* leave the slot as it was; the next load attempt will settle it */
    }
  };

  const provider: AdProvider = {
    id: 'dtexchange',
    isReady: (format) => (format === 'rewarded' || format === 'interstitial') && slots[format],
    load(format: AdFormat): void {
      if (format !== 'rewarded' && format !== 'interstitial') return;
      if (slots[format]) return;
      const placementId = format === 'rewarded' ? cfg.placements.rewarded : cfg.placements.interstitial;
      DtExchangeAds.load({ format, placementId }).then(
        () => void refreshReady(format),
        (err: unknown) => console.info(`[ads] no ${format} ad right now`, err),
      );
    },
    async show(placement: AdPlacement): Promise<AdResult> {
      const format = PLACEMENT_FORMAT[placement];
      if (format !== 'rewarded' && format !== 'interstitial') return 'unavailable';
      if (!slots[format]) return 'unavailable';
      slots[format] = false;
      const placementId = format === 'rewarded' ? cfg.placements.rewarded : cfg.placements.interstitial;
      try {
        const { result } = await DtExchangeAds.show({ format, placementId });
        hooks.onReadyChange();
        return result;
      } catch (err) {
        console.info('[ads] the ad could not be shown', err);
        hooks.onReadyChange();
        return 'error';
      }
    },
    async showBanner(): Promise<boolean> {
      try {
        const { shown } = await DtExchangeAds.showBanner({ placementId: cfg.placements.banner });
        banner = shown ? 'shown' : banner;
        return shown;
      } catch (err) {
        console.info('[ads] no banner right now', err);
        return false;
      }
    },
    async hideBanner(): Promise<void> {
      if (banner !== 'shown') return;
      banner = 'hidden';
      try {
        await DtExchangeAds.hideBanner();
      } catch (err) {
        console.info('[ads] could not hide the banner', err);
      }
    },
  };
  return session(provider);
}
