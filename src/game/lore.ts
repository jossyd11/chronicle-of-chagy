import type { EnemyKind } from '../core/waves';

/** All player-facing story text. Taken from docs/story-bible.md; keep in sync with .kiro/steering/lore.md. */
export const WAVE_TITLES: Record<number, { title: string; sub: string }> = {
  1: { title: 'THE FIRST RIPPLE', sub: 'A signal crossed time. Something heard it.' },
  2: { title: 'THE RUN', sub: 'Every step costs strength. Every rest costs distance.' },
  3: { title: 'LIMP CITY', sub: 'No one enters whole. No one leaves the same.' },
  4: { title: 'THE MEND', sub: 'The cure runs on the same force that broke him.' },
  5: { title: 'MARU', sub: "MARU didn't come for the machine. MARU came for him." },
};

export const CLEAR_LINES: Record<number, string> = {
  1: 'Genius built it. Consequence found it.',
  2: 'The visor remembers what the lab burned.',
  3: 'Every legend limps before it leaps.',
  4: 'He once tried to rewrite time. Now he has to outrun it.',
};

export const WHISPERS: string[] = [
  "You can't borrow time without paying it back.",
  'Genius built it. Consequence found it.',
  'He opened a door in time. Something walked through.',
  'Half a second late. Always.',
  "MARU didn't come for the machine.",
  'Every legend limps before it leaps.',
  'Time is not a tool. It is a debt.',
  'You were warned. Eleven seconds.',
  'The land remembers.',
  'Rounding error.',
];

export const ENEMY_NAMES: Record<EnemyKind, string> = {
  scrapper: 'SCRAPPER',
  drone: 'HUNTER DRONE',
  brute: 'BRUTE',
  maru: 'MARU',
};

export const DEBT_HINTS = [
  'Weapons, dashes and echoes add debt. Time shards pay it down.',
  'FLICKER: +8% damage. The world is starting to notice.',
  'FRACTURE: +20% damage, +12% damage taken. Your past leaks through.',
  'COLLAPSE: +40% damage, +30% damage taken. One more push and time strikes back.',
];

export const LOSE_TEXT = {
  robots: { title: 'TIME CLAIMED YOU', text: 'The hunters found the limp. The debt is still owed.' },
  collapse: { title: 'TIME COLLAPSED', text: 'You pushed the debt past its limit. Time tampered back.' },
};

export const WIN_TEXT = {
  title: 'THE DEBT IS PAID',
  text: 'MARU falls silent. The signal on the horizon gutters out. You once tried to rewrite time. Today, you outran it.',
};
