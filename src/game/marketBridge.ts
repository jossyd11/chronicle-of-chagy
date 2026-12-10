/**
 * The game's side of the link to the Debt Exchange (web only; the Android and Playgama builds do not have it).
 * Three things cross over, all through `chagy.*` keys the market page writes and the game reads:
 *  - the Memories the player owns, so a finished set grants its cosmetics in the Collection Book;
 *  - run fragments, which the game writes (1 a run, 2 for a win, 6 a day at most) and the market spends;
 *  - a few facts for the title screen's link: "BUBBLE READY", "MARU IS 20 BEHIND", or its plain name.
 * None of it feeds back into play: the game reads these values for cosmetics and a label, nothing else,
 * so a made-up value changes nothing that matters. Nothing here touches combat, Time Debt or the Daily Challenge.
 */
import { earn, fragmentDay, parseFragments, serializeFragments, worth, type Fragments } from '../core/market/fragments';
import { MEMORIES_KEY, finishedSets, parseMemories, setProgress } from '../core/market/sets';
import { parseEchoLead, ECHO_LEAD_KEY } from '../core/market/echoRace';
import { parseFacts, titleState, type TitleState } from '../core/market/titleState';
import { paintEnd, paintHud, showMarketLinks } from './marketScreens';
import { persist } from './persist';

/** The market is on the web only: app stores and portals have their own rules for it. */
export const MARKET_ON: boolean = import.meta.env.MODE !== 'playgama' && !import.meta.env.MODE.startsWith('android');

export const FRAGMENTS_KEY = 'chagy.fragments';
export const FACTS_KEY = 'chagy.market.state';

/** The sets the player has finished in the Debt Exchange, as written by the market page. */
export const readMarketSets = (): string[] => finishedSets(parseMemories(persist.getItem(MEMORIES_KEY)));

/** How far each Debt Exchange set has come, from the Memories the market page wrote. For the Collection Book. */
export function readMarketProgress(): { name: string; have: number; total: number }[] {
  return setProgress(parseMemories(persist.getItem(MEMORIES_KEY))).map((s) => ({ name: s.name, have: s.have, total: s.total }));
}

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

/** The Echo being raced: "10 AHEAD OF ECHO", "10 BEHIND ECHO" or "LEVEL WITH ECHO". Only a fact, with no offer in it. */
export const echoText = (lead: number): string => (lead > 0 ? `${lead} AHEAD OF ECHO` : lead < 0 ? `${-lead} BEHIND ECHO` : 'LEVEL WITH ECHO');

export const titleLabel = (s: TitleState, echo: number | null = null): string => {
  const base = s.kind === 'bubble' ? TITLE.bubble : s.kind === 'behind' ? TITLE.behind(s.gap) : TITLE.plain;
  // a ready bubble keeps the line to itself
  if (echo === null || s.kind === 'bubble') return base;
  return s.kind === 'behind' ? `${base} · ${echoText(echo)}` : `THE DEBT EXCHANGE · ${echoText(echo)}`;
};

/** What a screen reader says for the link. */
export const titleAria = (s: TitleState, echo: number | null = null): string => {
  const base = s.kind === 'bubble' ? 'The Debt Exchange: a bubble is ready' : s.kind === 'behind' ? `The Debt Exchange: MARU is ${s.gap} behind` : 'The Debt Exchange';
  return echo === null || s.kind === 'bubble' ? base : `${base}. ${echoText(echo).toLowerCase()}`;
};

/** The Echo lead the market page last wrote, or null. */
export const currentEchoLead = (nowMs = Date.now()): number | null => parseEchoLead(persist.getItem(ECHO_LEAD_KEY), nowMs);

/** The title screen link, from the facts the market page last wrote and the fragments the game has counted. */
export function currentTitleState(nowMs = Date.now()): TitleState {
  return titleState(parseFacts(persist.getItem(FACTS_KEY)), parseFragments(persist.getItem(FRAGMENTS_KEY)).balance, nowMs);
}

/** Starts the web-only parts: counting fragments, and keeping the title link's label up to date. */
export function initMarketBridge(): void {
  const tracker = createFragmentTracker({ get: () => persist.getItem(FRAGMENTS_KEY), set: (v) => persist.setItem(FRAGMENTS_KEY, v) }, () => Date.now());
  const fragments = (): Fragments => parseFragments(persist.getItem(FRAGMENTS_KEY));
  let runGain = 0; // what this run gave; a revived run ends twice and adds up
  showMarketLinks();
  window.addEventListener('chagy:run-start', () => {
    tracker.start();
    runGain = 0;
    paintHud(fragments());
  });
  window.addEventListener('chagy:run-end', (e) => {
    runGain += tracker.end(!!(e as CustomEvent<{ win?: boolean }>).detail?.win);
    paintEnd(runGain, fragments(), Date.now());
  });

  const link = document.getElementById('btn-market');
  if (!link) return;
  const paint = (): void => {
    const state = currentTitleState();
    const echo = currentEchoLead();
    link.textContent = `⧗ ${titleLabel(state, echo)}`;
    link.setAttribute('aria-label', titleAria(state, echo));
  };
  paint();
  window.addEventListener('storage', paint);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) paint();
  });
  window.setInterval(paint, 60_000); // the daily bubble becomes ready at 00:00 UTC without any page being touched
}
