import { featureOn, type SolanaPlatform, type SolanaSwitch } from './solanaSwitch';

/**
 * Whether the game may offer the owned-slab view (wallet link, slab lookups) at all.
 * Every condition must hold, and none of them has a default of "on": the build flag, a host that
 * allows external links, and the remote switch for this platform (never Playgama, fails closed).
 */
export function cardWalletOn(o: { flag: boolean; externalLinks: boolean; sw: SolanaSwitch; platform: SolanaPlatform }): boolean {
  return o.flag && o.externalLinks && featureOn(o.sw, 'cards', o.platform);
}
