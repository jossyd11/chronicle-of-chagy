import { persist } from './persist';

/**
 * Feature flags. Each flag reads, in order: the URL (`?social=0` or `?social=1`), then
 * the saved flags (`chagy.flag.social` = '0' or '1', see persist.ts), then the default here. A flag that is
 * off must leave the game exactly as it was before the feature.
 */

/** S1-R21: on by default since S1-T10 (tests and build green). `?social=0` turns it off. */
const DEFAULTS: Record<'social' | 'economy' | 'cardWallet', boolean> = { social: true, economy: true, cardWallet: false };

function read(name: keyof typeof DEFAULTS): boolean {
  try {
    const q = new URLSearchParams(location.search).get(name);
    if (q === '0' || q === '1') return q === '1';
    const s = persist.getItem(`chagy.flag.${name}`);
    if (s === '0' || s === '1') return s === '1';
  } catch {
    // no location or storage (private mode, tests): use the default
  }
  return DEFAULTS[name];
}

export const FEATURES = {
  /** Social S1: Daily Challenge, Run Summary, Share Card, Deep Link. */
  socialS1: read('social'),
  /** Economy E1: Time Shards, rank, the shop, the collection book, reward presentation, ad bonuses. `?economy=0` turns it off. */
  economy: read('economy'),
  /** Owned graded slabs in the Cards tab. Off by default: the code ships only after a slab is listed. */
  cardWallet: read('cardWallet'),
} as const;
