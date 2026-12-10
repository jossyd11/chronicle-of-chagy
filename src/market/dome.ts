/** Mend the Dome: everyone's calls this week against the goal, read from the players' own records. */
import { callsThisWeek, domeFill } from '../core/market/dome';
import { dayOf, weekOf } from '../core/market/days';
import { PROGRAM_ID, fetchDuels } from './chain';
import { S } from './strings';
import { $, state } from './ui';

const week = (): number => weekOf(dayOf(Date.now() / 1000));

/** Reads every record and shows the meter in the top strip, the backdrop's glow, and the player's own count. */
export async function refreshDome(fresh = false): Promise<void> {
  if (!PROGRAM_ID) return;
  const duels = await fetchDuels(fresh);
  const now = week();
  const fill = domeFill(duels.map((d) => ({ owner: d.owner.toBase58(), week: d.week, weekCalls: d.weekCalls })), now);
  const chip = $('dome-chip');
  chip.hidden = false;
  chip.textContent = S.dome.chip(fill.calls, fill.goal);
  chip.title = fill.full ? `${S.dome.full} ${S.dome.tip}` : S.dome.tip;
  chip.setAttribute('aria-label', S.dome.label(fill.calls, fill.goal));
  chip.setAttribute('aria-valuemax', String(fill.goal));
  chip.setAttribute('aria-valuenow', String(fill.calls));
  chip.style.setProperty('--fill', `${(fill.fraction * 100).toFixed(1)}%`);
  chip.classList.toggle('full', fill.full);
  document.documentElement.style.setProperty('--mend', fill.fraction.toFixed(3));
  const me = state.wallet?.publicKey.toBase58();
  const mine = me ? duels.find((d) => d.owner.toBase58() === me) : undefined;
  $('week-note').textContent = mine ? S.dome.yours(callsThisWeek(mine.week, mine.weekCalls, now)) : '';
}

/**
 * Looks now, and again after 3 s and 7 s when something changed (the public RPC can lag behind a confirmed
 * transaction); and once a minute while the page is open and visible.
 */
export function refreshDomeSoon(): void {
  for (const ms of [0, 3000, 7000]) window.setTimeout(() => void refreshDome(true).catch(() => undefined), ms);
}

export function initDome(): void {
  if (!PROGRAM_ID) return;
  void refreshDome().catch(() => undefined);
  window.addEventListener('calls-changed', refreshDomeSoon);
  window.setInterval(() => {
    if (!document.hidden) void refreshDome().catch(() => undefined);
  }, 60_000);
}
