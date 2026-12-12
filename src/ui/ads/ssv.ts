/**
 * Rewarded-ad server-side verification (AdMob SSV) for the server ledger. When the ledger is on,
 * each rewarded ad is loaded with the player's id and a one-time nonce; Google sends both to our
 * server when the reward is earned, and the economy then claims the bonus with that nonce. With
 * the ledger off there is no source and ads load as before.
 */

export interface RewardSsv {
  userId: string;
  customData: string;
}

let source: (() => RewardSsv | null) | null = null;
let shown: string | null = null;

export function setRewardSsvSource(fn: (() => RewardSsv | null) | null): void {
  source = fn;
}

/** For the ad being loaded now (null: load it without verification). */
export function nextRewardSsv(): RewardSsv | null {
  try {
    return source?.() ?? null;
  } catch {
    return null;
  }
}

/** The ad loaded with this nonce was watched to the end. */
export function noteRewardEarned(customData: string | null): void {
  shown = customData;
}

/** The nonce of the last completed rewarded ad, once. */
export function takeRewardNonce(): string | null {
  const n = shown;
  shown = null;
  return n;
}
