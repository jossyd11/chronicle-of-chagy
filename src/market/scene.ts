/** The scene's chrome: the phone tab bar that switches stations, and the wallet chip. */
import { $ } from './ui';

const STATIONS = ['st-bubbles', 'st-chase', 'st-back'] as const;

/** On phones one station shows at a time; from 720 px wide all of them show (see market.css). */
export function initTabs(): void {
  const tabs = [...document.querySelectorAll<HTMLButtonElement>('#tabs button')];
  const show = (id: string): void => {
    for (const station of STATIONS) $(station).classList.toggle('active', station === id);
    for (const tab of tabs) tab.setAttribute('aria-selected', String(tab.dataset.station === id));
  };
  for (const tab of tabs) tab.addEventListener('click', () => show(tab.dataset.station ?? STATIONS[0]));
  show(STATIONS[0]);
}

/** The wallet is one chip; its buttons open below it. */
export function initWalletChip(): void {
  const chip = $<HTMLButtonElement>('chip');
  const panel = $('wallet-panel');
  const set = (open: boolean): void => {
    panel.hidden = !open;
    chip.setAttribute('aria-expanded', String(open));
  };
  chip.addEventListener('click', () => set(panel.hidden));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') set(false);
  });
}
