import { registerPlugin } from '@capacitor/core';

/**
 * The Fire OS build's native ad plugin (android/app/src/main/java/app/chronicleofchagy/ads/
 * DtExchangeAdsPlugin.kt): DT Exchange (Digital Turbine, formerly AdColony/Fyber), standalone SDK,
 * not Google Mobile Ads. Used only for the `fireos` build (src/ui/ads/dtExchangeProvider.ts),
 * because Fire OS devices mostly lack Google Play Services, which AdMob needs to serve ads.
 *
 * One request in flight per format; a second `load` for a format that is already loading or ready
 * is a no-op on the native side. `show` resolves once the ad closes (or fails to open); it never
 * rejects for an ordinary "no ad" condition, only for a bad call (wrong format, already showing).
 */
export interface DtExchangeAdsPlugin {
  /** Starts the SDK with the app ID from src/config/ads.fireos.json. No-op if already initialised. */
  initialize(options: { appId: string }): Promise<{ ok: boolean }>;
  load(options: { format: 'interstitial' | 'rewarded'; placementId: string }): Promise<void>;
  isReady(options: { format: 'interstitial' | 'rewarded' }): Promise<{ ready: boolean }>;
  /** Resolves `completed` only for a rewarded ad the SDK reports as fully watched; otherwise `skipped`, `unavailable` or `error`. */
  show(options: { format: 'interstitial' | 'rewarded'; placementId: string }): Promise<{ result: 'completed' | 'skipped' | 'unavailable' | 'error' }>;
  showBanner(options: { placementId: string }): Promise<{ shown: boolean }>;
  hideBanner(): Promise<void>;
}

export const DtExchangeAds = registerPlugin<DtExchangeAdsPlugin>('DtExchangeAds');
