/**
 * Kick Streamer Mode (YAWA ZONE GENESIS): shared types for the game client and the Netlify
 * functions (netlify/). Pure, no DOM.
 */

/** The game moments chat can trigger. All are mild and only ever act mid-run. */
export type EffectKind = 'heal' | 'swarm' | 'power';

export type StreamEventType = 'chat' | 'follow' | 'sub' | 'gift_subs' | 'kicks' | 'redemption' | 'live';

export interface StreamUser {
  /** Kick user id; null for anonymous gifters. */
  id: number | null;
  /** Display name, already cleaned (names.ts). */
  name: string;
}

/** One channel event, normalised from a Kick webhook (normalize.ts) and queued for the game. */
export interface StreamEvent {
  /** Kick-Event-Message-Id: unique, used to skip repeats. */
  id: string;
  type: StreamEventType;
  /** When Kick sent it (ms since epoch). */
  at: number;
  user: StreamUser;
  /** Chat text (cleaned, emotes removed). */
  text?: string;
  /** Gifted subs count, or sub duration in months. */
  count?: number;
  /** Kicks amount. */
  amount?: number;
  rewardId?: string;
  rewardTitle?: string;
  redemptionId?: string;
  /** Redemption status: pending | accepted | rejected. */
  status?: string;
  /** Livestream status events. */
  live?: boolean;
}

/** What the game exposes to Streamer Mode (Game.streamHooks()). */
export interface StreamHooks {
  phase(): 'title' | 'playing' | 'paused' | 'ended';
  /** A Daily Challenge run: chat effects are off (the run must stay comparable). */
  daily(): boolean;
  state(): StreamRunState;
  /** Restore `amount` HP; false when not mid-run or already at full health. */
  heal(amount: number): boolean;
  /** A patrol of `size` robots heading for the player; false when not mid-run or at the cap. */
  swarm(size: number): boolean;
  /** A power-up orb next to the player; false when not mid-run or too many orbs are out. */
  supply(): boolean;
}

export interface StreamRunState {
  score: number;
  tier: number;
  region: string;
  kills: number;
  hp: number;
  /** Run length so far, in seconds of play. */
  seconds: number;
}
