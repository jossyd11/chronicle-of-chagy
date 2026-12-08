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
  build: AdBuild;
  units: AdUnitIds;
  testDevices: string[];
  switchUrl: string;
  loadProvider: () => Promise<AdMobModule>;
}

/** This build's ads config, or null (the web build, and any build without ads). */
export const ADS_BUILD = raw as AdsBuildConfig | null;
