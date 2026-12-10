/**
 * The Debt Exchange's places inside the game's own screens (web only): the link on the pause menu and the end
 * screen, the fragment line on the end screen and the fragment counter in the HUD. All of it is plain text and
 * links. Nothing here reads or changes combat, Time Debt or the Daily Challenge, and nothing changes after a loss
 * (TM-R12): the same line and link appear after every run.
 */
import { endLine, fragmentDay, hudText, type Fragments } from '../core/market/fragments';

const byId = (id: string): HTMLElement | null => document.getElementById(id);

/** Unhide the links that only the web build has. */
export function showMarketLinks(): void {
  for (const id of ['btn-market2', 'end-market']) byId(id)?.removeAttribute('hidden');
}

/** The counter beside the score; hidden at zero. */
export function paintHud(f: Fragments): void {
  const node = byId('hud-frag');
  if (!node) return;
  const text = hudText(f.balance);
  node.textContent = text;
  node.hidden = !text;
}

/** The line under the stats on the end screen. `gained` is what this run gave (a revived run adds up). */
export function paintEnd(gained: number, f: Fragments, now: number): void {
  const node = byId('end-frag');
  if (node) node.textContent = endLine(gained, f, fragmentDay(now));
}
