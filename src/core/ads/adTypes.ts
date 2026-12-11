/**
 * The provider-agnostic ad layer (docs/SOLANA_DAPP_STORE_PLAN.md, Part B and Addendum 1). The game
 * only ever talks to an `AdProvider`; AdMob is one adapter (src/ui/ads/admobProvider.ts, Android
 * build only) and `noAdsProvider` is the default everywhere else. Pure types, no DOM.
 */

export type AdFormat = 'banner' | 'interstitial' | 'rewarded' | 'native' | 'rewardedInterstitial' | 'appOpen';

export type AdPlacement =
  | 'menu-banner'
  | 'run-end-interstitial'
  | 'rewarded-revive'
  | 'rewarded-bonus'
  /** WATCH AN AD on the title and shop screens: the supply drop and the daily chest. */
  | 'rewarded-menu'
  | 'rewarded-interstitial-bonus'
  | 'native-card'
  | 'app-open';

export const PLACEMENT_FORMAT: Readonly<Record<AdPlacement, AdFormat>> = {
  'menu-banner': 'banner',
  'run-end-interstitial': 'interstitial',
  'rewarded-revive': 'rewarded',
  'rewarded-bonus': 'rewarded',
  'rewarded-menu': 'rewarded',
  'rewarded-interstitial-bonus': 'rewardedInterstitial',
  'native-card': 'native',
  'app-open': 'appOpen',
};

/** What a full-screen ad reports. Only `completed` ever grants a reward. */
export type AdResult = 'completed' | 'skipped' | 'unavailable' | 'error';

export interface AdUnitIds {
  banner: string;
  interstitial: string;
  native: string;
  rewarded: string;
  rewardedInterstitial: string;
  appOpen: string;
}

export interface AdProvider {
  readonly id: string;
  /** A full-screen ad of this format is loaded and can be shown now. */
  isReady(format: AdFormat): boolean;
  /** Start loading one ad of this format (no-op if one is loaded or loading). Never throws. */
  load(format: AdFormat): void;
  /** Show a full-screen placement. Never throws; resolves `unavailable` when nothing is loaded. */
  show(placement: AdPlacement): Promise<AdResult>;
  /** Show the anchored menu banner; resolves false if it could not be shown. Never throws. */
  showBanner(): Promise<boolean>;
  hideBanner(): Promise<void>;
}
