import raw from 'virtual:chagy-ads';
import type { AdBuild } from '../../core/ads/adConfig';
import type { AdProvider, AdUnitIds } from '../../core/ads/adTypes';

/** The Android ads adapter module (loaded lazily, android build modes only). */
export interface AdMobModule {
  createAdMobProvider(cfg: AdsBuildConfig, hooks: AdMobHooks): Promise<AdMobSession | null>;
}

export interface AdMobHooks {
  /** The banner's height changed (0 when hidden), in CSS px. */
  onBannerHeight(px: number): void;
  /** A full-screen ad loaded or was used up (refresh offers). */
  onReadyChange(): void;
}

export interface AdMobSession {
  provider: AdProvider;
  privacyOptionsRequired: boolean;
  showPrivacyOptions(): Promise<void>;
}

export interface AdsBuildConfig {
  kind: 'admob';
  build: AdBuild;
  units: AdUnitIds;
  testDevices: string[];
  switchUrl: string;
  loadProvider: () => Promise<AdMobModule>;
}

/** The Playgama build: no IDs; the Bridge serves the platform's own ads. */
export interface PlaygamaAdsConfig {
  kind: 'playgama';
  loadProvider: () => Promise<{ createPlaygamaProvider(hooks?: { onReadyChange?(): void }): AdProvider }>;
}

/** DT Exchange placement IDs (not AdMob unit IDs): just the three formats v1 ever shows. */
export interface DtExchangePlacements {
  banner: string;
  interstitial: string;
  rewarded: string;
}

/** The Fire OS build (docs/FIRE_OS.md): DT Exchange standalone, no Google Mobile Ads SDK involved. */
export interface FireosAdsConfig {
  kind: 'dtexchange';
  appId: string;
  placements: DtExchangePlacements;
  switchUrl: string;
  loadProvider: () => Promise<{ createDtExchangeProvider(cfg: FireosAdsConfig, hooks: AdMobHooks): Promise<AdMobSession | null> }>;
}

/** This build's ads config, or null (the web build, and any build without ads). */
export const ADS_BUILD = raw as AdsBuildConfig | PlaygamaAdsConfig | FireosAdsConfig | null;
