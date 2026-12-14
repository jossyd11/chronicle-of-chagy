/**
 * The remote kill switch for every Solana feature (SOL-R12), in the same style as `public/ads-switch.json`:
 *
 *   { "v": 1, "enabled": false, "ticker": false, "holdings": false, "cards": false, "oracle": false }
 *
 * The site serves it, the server functions and the game both read it, and **anything unreadable means off**
 * (the opposite of the ads switch's staging default: a wallet feature must never come on by accident).
 */
export interface SolanaSwitch {
  enabled: boolean;
  ticker: boolean;
  holdings: boolean;
  /** Graded-slab ownership for the trading cards. Off until a real slab is listed. */
  cards: boolean;
  /** RIFT ORACLE: Daily Challenge worlds drawn by MagicBlock VRF on Solana (docs/proposals/MAGICBLOCK_INTEGRATION.md). */
  oracle: boolean;
}

export const SWITCH_OFF: SolanaSwitch = { enabled: false, ticker: false, holdings: false, cards: false, oracle: false };

export function parseSolanaSwitch(json: unknown): SolanaSwitch {
  if (!json || typeof json !== 'object') return SWITCH_OFF;
  const r = json as Record<string, unknown>;
  if (r.v !== 1 || r.enabled !== true) return SWITCH_OFF;
  return { enabled: true, ticker: r.ticker === true, holdings: r.holdings === true, cards: r.cards === true, oracle: r.oracle === true };
}

export type SolanaPlatform = 'web' | 'android' | 'playgama';

export type SolanaFeature = 'ticker' | 'holdings' | 'cards' | 'oracle';

/** A feature is on only when the switch says so and the platform may show it. Playgama and other portals never do (SOL-R9). */
export function featureOn(sw: SolanaSwitch, feature: SolanaFeature, platform: SolanaPlatform): boolean {
  if (platform === 'playgama') return false;
  return sw.enabled && sw[feature];
}
