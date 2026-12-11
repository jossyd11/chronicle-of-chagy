import type { AdPlacement, AdResult } from './adTypes';

/** What each rewarded placement gives. Data only; nothing here touches Time Debt or scoring. */
export const AD_REWARDS = {
  revive: { hpFraction: 0.5, invulnSec: 3 },
} as const;

export type AdReward = { kind: 'revive'; hpFraction: number; invulnSec: number } | { kind: 'double-bonus' };

/** The reward for a finished rewarded ad: only on `completed`, never in a Daily Challenge. */
export function rewardFor(placement: AdPlacement, result: AdResult, dailyRun: boolean): AdReward | null {
  if (result !== 'completed' || dailyRun) return null;
  switch (placement) {
    case 'rewarded-revive':
      return { kind: 'revive', ...AD_REWARDS.revive };
    case 'rewarded-bonus':
    case 'rewarded-menu':
    case 'rewarded-interstitial-bonus':
      return { kind: 'double-bonus' };
    default:
      return null;
  }
}

/** The one-line offer shown before the ad starts (AD11). */
export const AD_OFFER_TEXT: Partial<Record<AdPlacement, string>> = {
  'rewarded-revive': 'WATCH AN AD · REVIVE WITH HALF HEALTH',
  'rewarded-bonus': 'WATCH AN AD · DOUBLE THIS RUN’S SHARDS',
  'rewarded-menu': 'WATCH AN AD · SUPPLY DROP',
};
