import type { AdProvider } from '../../core/ads/adTypes';

/** The default provider: the web build, and any build where ads are off. Nothing ever shows. */
export const noAdsProvider: AdProvider = {
  id: 'none',
  isReady: () => false,
  load: () => {},
  show: async () => 'unavailable',
  showBanner: async () => false,
  hideBanner: async () => {},
};
