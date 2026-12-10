/** "Your log" (TM-T15): counts of what this browser did on the page, kept here and shown to the player. Never sent anywhere. */
import { dayOf } from '../core/market/days';
import { EMPTY_STATS, STATS_KEY, parseStats, recordCall, recordCrack, recordVisit, serializeStats, type Stats } from '../core/market/stats';
import { S } from './strings';
import { $ } from './ui';

let stats: Stats = EMPTY_STATS;

const read = (): string | null => {
  try {
    return localStorage.getItem(STATS_KEY);
  } catch {
    return null;
  }
};

function change(next: Stats): void {
  stats = next;
  try {
    localStorage.setItem(STATS_KEY, serializeStats(stats));
  } catch {
    // private window: the counts last until the page closes
  }
  render();
}

export const countCrack = (practice: boolean): void => change(recordCrack(stats, practice));
export const countCall = (practice: boolean): void => change(recordCall(stats, practice));

function render(): void {
  $('log-list').replaceChildren(
    ...(['cracks', 'practiceCracks', 'calls', 'practiceCalls', 'days'] as const).map((key) => {
      const row = document.createElement('div');
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = S.log[key];
      dd.textContent = String(stats[key]);
      row.append(dt, dd);
      return row;
    }),
  );
}

export function initLog(): void {
  stats = recordVisit(parseStats(read()), dayOf(Date.now() / 1000));
  change(stats);
  $('log-clear').addEventListener('click', () => {
    try {
      localStorage.removeItem(STATS_KEY);
    } catch {
      // nothing to remove
    }
    stats = recordVisit(EMPTY_STATS, dayOf(Date.now() / 1000));
    change(stats);
  });
}
