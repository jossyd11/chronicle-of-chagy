/** Race an Echo (TM-T13): pick someone from The Hunted and see your gap against theirs. Client only, saved in this browser. */
import { ECHO_KEY, parsePick, race, serializePick, trackAt } from '../core/market/echoRace';
import type { Duel } from './chain';
import { publishEchoLead } from './bridge';
import { S } from './strings';
import { $, short } from './ui';

let picked: string | null = null;
let mine = 50;
let all: readonly Duel[] = [];

const read = (): string | null => {
  try {
    return localStorage.getItem(ECHO_KEY);
  } catch {
    return null;
  }
};

const save = (): void => {
  try {
    if (picked) localStorage.setItem(ECHO_KEY, serializePick(picked));
    else localStorage.removeItem(ECHO_KEY);
  } catch {
    // private window: the pick lasts until the page closes
  }
};

export const racing = (): string | null => picked;

let changed: () => void = () => {};
/** Called after every pick or stop, so the list's buttons can follow. */
export const onPick = (fn: () => void): void => {
  changed = fn;
};

export function pick(owner: string | null): void {
  picked = owner;
  save();
  render();
  changed();
}

export function setMine(gap: number): void {
  mine = gap;
  render();
}

export function setDuels(duels: readonly Duel[]): void {
  all = duels;
  render();
}

export function initEcho(): void {
  picked = parsePick(read());
  $('echo-stop').addEventListener('click', () => pick(null));
  render();
}

function render(): void {
  const panel = $('echo-race');
  panel.hidden = !picked;
  if (!picked) return publishEchoLead(null);
  const them = all.find((d) => d.owner.toBase58() === picked);
  const who = short({ toBase58: () => picked as string });
  if (!them) {
    $('echo-line').textContent = S.echo.unknown(who);
    publishEchoLead(null);
    $('echo-them').hidden = true;
  } else {
    const r = race(mine, them.gap);
    publishEchoLead(r.lead);
    $('echo-line').textContent = r.state === 'ahead' ? S.echo.ahead(who, r.away) : r.state === 'behind' ? S.echo.behind(who, r.away) : S.echo.level(who);
    $('echo-them').hidden = false;
    $('echo-them').style.left = `${trackAt(them.gap) * 100}%`;
  }
  $('echo-me').style.left = `${trackAt(mine) * 100}%`;
}
