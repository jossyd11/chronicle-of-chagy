/**
 * First visit: no wallet, SOL or chain words. One bubble floats; tapping it is a practice roll.
 * `market.html` starts with `<html class="first">`; leaving the first visit removes the class.
 */
import { PROGRAM_ID } from './chain';
import { hasStoredGuest } from './wallet';

const SEEN = 'chagy.market.seen';

const seen = (): boolean => {
  try {
    return localStorage.getItem(SEEN) !== null;
  } catch {
    return false;
  }
};

/** With the program deployed, a player is "new" until a guest wallet exists. In practice mode, until the first roll. */
export const isFirstVisit = (): boolean => (PROGRAM_ID ? !hasStoredGuest() : !seen());

export function leaveFirstVisit(): void {
  document.documentElement.classList.remove('first');
  try {
    localStorage.setItem(SEEN, '1');
  } catch {
    // private window: the page stays in its full layout until it closes
  }
}

/** Called once at start: returning players never see the first-visit layout. */
export function applyVisit(): boolean {
  const first = isFirstVisit();
  document.documentElement.classList.toggle('first', first);
  return first;
}
