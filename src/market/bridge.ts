/**
 * The market page's side of the link to the game (see `src/game/marketBridge.ts`): it writes the Memories the
 * player owns and a few facts for the title link, and it reads and spends the run fragments the game counts.
 * Plain `localStorage` with `chagy.*` keys, which is where the game's own storage keeps its values on the web.
 */
import { ECHO_LEAD_KEY, serializeEchoLead } from '../core/market/echoRace';
import { FRAGMENTS_PER_BUBBLE, parseFragments, serializeFragments, spend, type Fragments } from '../core/market/fragments';
import { MEMORIES_KEY, serializeMemories } from '../core/market/sets';
import type { MarketFacts } from '../core/market/titleState';
import type { Standing } from './chain';

export const FRAGMENTS_KEY = 'chagy.fragments';
export const FACTS_KEY = 'chagy.market.state';

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const write = (key: string, value: string): void => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // private window or full storage: the link to the game just does not update
  }
};

/** The Memories this wallet owns, for the game's Collection Book. Only ever called for a real wallet on the real program. */
export const publishMemories = (files: Iterable<string>): void => write(MEMORIES_KEY, serializeMemories(files));

/** What the title link needs to know, from the player's two records. */
export function publishFacts(s: Standing, now = Date.now()): void {
  const d = s.duel;
  const facts: MarketFacts = {
    at: now,
    freeDay: s.hunter?.freeDay ?? 0,
    fragmentDay: s.hunter?.fragmentDay ?? 0,
    rewardsLeft: s.rewardsLeft,
    gap: d?.gap ?? 50,
    played: !!d && d.wins + d.losses + d.ties > 0,
  };
  write(FACTS_KEY, JSON.stringify(facts));
}

/** How far ahead of the picked Echo the player is (null: not racing), for the game's title link. */
export function publishEchoLead(lead: number | null, now = Date.now()): void {
  if (lead === null) {
    try {
      localStorage.removeItem(ECHO_LEAD_KEY);
    } catch {
      // nothing to remove
    }
    return;
  }
  write(ECHO_LEAD_KEY, serializeEchoLead(lead, now));
}

export const readFragments = (): Fragments => parseFragments(read(FRAGMENTS_KEY));

/** Takes one bubble's worth of fragments, once the bubble has been paid for. Returns false if there were not enough. */
export function spendFragments(): boolean {
  const next = spend(readFragments());
  if (!next) return false;
  write(FRAGMENTS_KEY, serializeFragments(next));
  return true;
}

export { FRAGMENTS_PER_BUBBLE };
