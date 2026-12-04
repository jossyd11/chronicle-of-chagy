import type { EnemyKind } from '../core/waves';

/** All player-facing story text. Taken from docs/story-bible.md; keep in sync with .kiro/steering/lore.md. */
export const WAVE_TITLES: Record<number, { title: string; sub: string }> = {
  1: { title: 'THE FIRST RIPPLE', sub: 'A signal crossed time. Something heard it.' },
  2: { title: 'THE RUN', sub: 'Every step costs strength. Every rest costs distance.' },
  3: { title: 'YAWA ZONE', sub: 'No one enters whole. No one leaves the same.' },
  4: { title: 'THE MEND', sub: 'The cure runs on the same force that broke him.' },
  5: { title: 'MARU', sub: "MARU didn't come for the machine. MARU came for him." },
};

export const CLEAR_LINES: Record<number, string> = {
  1: 'Genius built it. Consequence found it.',
  2: 'The visor remembers what the lab burned.',
  3: 'Every legend lags before it leaps.',
  4: 'He once tried to rewrite time. Now he has to outrun it.',
};

export const WHISPERS: string[] = [
  "You can't borrow time without paying it back.",
  'Genius built it. Consequence found it.',
  'He opened a door in time. Something walked through.',
  'Half a second late. Always.',
  "MARU didn't come for the machine.",
  'Every legend lags before it leaps.',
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
  trooper: 'TROOPER',
  sentinel: 'SENTINEL',
  tracker: 'CRAB TRACKER',
  colossus: 'COLOSSUS',
};

export const DEBT_HINTS = [
  'Weapons, dashes and echoes add debt. Time shards pay it down.',
  'FLICKER: +8% damage. The world is starting to notice.',
  'FRACTURE: +20% damage, +12% damage taken. Your past leaks through.',
  'COLLAPSE: +40% damage, +30% damage taken. One more push and time strikes back.',
];

export const LOSE_TEXT = {
  robots: { title: 'TIME CLAIMED YOU', text: 'The hunters found the echo. The debt is still owed.' },
  collapse: { title: 'TIME COLLAPSED', text: 'You pushed the debt past its limit. Time tampered back.' },
  retire: { title: 'RUN COMPLETE', text: 'You walked away from the open world, for now. The signal on the coast is still burning.' },
};

export const WIN_TEXT = {
  title: 'THE DEBT IS PAID',
  text: 'MARU falls silent. The signal on the horizon gutters out. You once tried to rewrite time. Today, you outran it.',
};

/** Shown instead of WIN_TEXT when at least one Hedonistic Squirrel was freed and fought
 *  alongside CHAGY this run (Addendum A, task 9). */
export const WIN_TEXT_SQUAD = {
  title: 'THE DEBT IS PAID',
  text: 'Time was owed. Together, they paid it. MARU falls silent, and a small cybernetic squad stands over the wreckage beside you.',
};

/** Lines the lore station reads out between bursts of static. */
export const RADIO_LORE: string[] = [
  'YAWA ZONE BROADCAST: the debt is not owed to a bank. It is owed to the hour.',
  'WITNESSES REPORT: a boy whose shadow arrives half a second late.',
  'MEND DOME NOTICE: please do not breathe on the Dome more than strictly necessary.',
  'MARU TRANSMISSION: ... every clock in the glass city agrees with me now ...',
  'WEATHER: dust over the savanna, rain over the city, and rain frozen mid-air on the coast.',
  'PIZZAROPHUGES DISPATCH: a slice was seen somewhere out there. Possibly several.',
];

export const STATION_NAMES = ['RADIO OFF', 'KUMASI GROOVE FM · AFROBEAT', 'NEON MERIDIAN · SYNTHWAVE', 'CHRONICLE LORE · BROADCAST'];

export const REGION_BLURBS: Record<string, string> = {
  campus: 'Where the time machine fell. Labs, glass and a way out.',
  savanna: 'Wide, golden and watched. Long sightlines, long shadows.',
  city: 'A metropolis of glass. Look up, look down, keep moving.',
  coast: 'Waves frozen mid-fall. Time leaks hardest here.',
  dome: 'The Mend Dome. Breathe. It remembers every use.',
  desert: 'The Ashen Dunes. Wind-carved and empty. Nothing to hide behind, nowhere to hide.',
  industrial: 'The Rustworks. Tanks, pipe and rebar. The Mesa looms over all of it.',
  winter: 'Pure Winter. Snow, ice and hard cold. Tracks slide here, and the wind bites.',
};
