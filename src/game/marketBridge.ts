/**
 * The game's side of the link to the Debt Exchange (web only; the Android and Playgama builds do not have it).
 * Three things cross over, all through `chagy.*` keys the market page writes and the game reads:
 *  - the Memories the player owns, so a finished set grants its cosmetics in the Collection Book;
 *  - run fragments, which the game writes (1 a run, 2 for a win, 6 a day at most) and the market spends;
 *  - a few facts for the title screen's link: "BUBBLE READY", "MARU IS 20 BEHIND", or its plain name.
 * None of it feeds back into play: the game reads these values for cosmetics and a label, nothing else,
 * so a made-up value changes nothing that matters. Nothing here touches combat, Time Debt or the Daily Challenge.
 */
import { earn, fragmentDay, parseFragments, serializeFragments, worth } from '../core/market/fragments';
import { MEMORIES_KEY, finishedSets, parseMemories } from '../core/market/sets';
import { parseFacts, titleState, type TitleState } from '../core/market/titleState';
import { persist } from './persist';

/** The market is on the web only: app stores and portals have their own rules for it. */
export const MARKET_ON: boolean = import.meta.env.MODE !== 'playgama' && !import.meta.env.MODE.startsWith('android');

export const FRAGMENTS_KEY = 'chagy.fragments';
export const FACTS_KEY = 'chagy.market.state';

/** The sets the player has finished in the Debt Exchange, as written by the market page. */
export const readMarketSets = (): string[] => finishedSets(parseMemories(persist.getItem(MEMORIES_KEY)));

export interface FragmentStore {
  get(): string | null;
  set(value: string): void;
}

/**
 * Counts fragments for finished runs. A run that is revived ends twice: the second end adds only what the
 * first one did not, so a run is never counted twice.
 */
export function createFragmentTracker(store: FragmentStore, now: () => number): { start(): void; end(win: boolean): number } {
  let run = 0;
  let counted: { run: number; worth: number } | null = null;
  return {
    start: () => {
      run += 1;
      counted = null;
    },
    end: (win) => {
      const already = counted && counted.run === run ? counted.worth : 0;
      const r = earn(parseFragments(store.get()), win, fragmentDay(now()), already);
      counted = { run, worth: Math.max(already, worth(win)) };
      if (r.gained > 0) store.set(serializeFragments(r.state));
      return r.gained;
    },
  };
}

export const TITLE = { plain: 'THE DEBT EXCHANGE · COLLECT · CALL · TRADE', bubble: 'BUBBLE READY', behind: (gap: number) => `MARU IS ${gap} BEHIND` } as const;

export const titleLabel = (s: TitleState): string => (s.kind === 'bubble' ? TITLE.bubble : s.kind === 'behind' ? TITLE.behind(s.gap) : TITLE.plain);

/** What a screen reader says for the link. */
export const titleAria = (s: TitleState): string => (s.kind === 'bubble' ? 'The Debt Exchange: a bubble is ready' : s.kind === 'behind' ? `The Debt Exchange: MARU is ${s.gap} behind` : 'The Debt Exchange');

/** The title screen link, from the facts the market page last wrote and the fragments the game has counted. */
export function currentTitleState(nowMs = Date.now()): TitleState {
  return titleState(parseFacts(persist.getItem(FACTS_KEY)), parseFragments(persist.getItem(FRAGMENTS_KEY)).balance, nowMs);
}

/** Starts the web-only parts: counting fragments, and keeping the title link's label up to date. */
export function initMarketBridge(): void {
  const tracker = createFragmentTracker({ get: () => persist.getItem(FRAGMENTS_KEY), set: (v) => persist.setItem(FRAGMENTS_KEY, v) }, () => Date.now());
  window.addEventListener('chagy:run-start', () => tracker.start());
  window.addEventListener('chagy:run-end', (e) => void tracker.end(!!(e as CustomEvent<{ win?: boolean }>).detail?.win));

  const link = document.getElementById('btn-market');
  if (!link) return;
  const paint = (): void => {
    const state = currentTitleState();
    const label = titleLabel(state);
    link.textContent = `⧗ ${label}`;
    link.setAttribute('aria-label', titleAria(state));
  };
  paint();
  window.addEventListener('storage', paint);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) paint();
  });
  window.setInterval(paint, 60_000); // the daily bubble becomes ready at 00:00 UTC without any page being touched
}
