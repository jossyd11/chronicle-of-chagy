/**
 * UI strings (S1-R19). English first; another language is another entry in `STRINGS` with the
 * same keys, and `setLocale` picks it. `t(key, vars)` fills `{name}` placeholders. Callers put the
 * result in the page with `textContent`, never `innerHTML`, so a value can never become markup.
 * Pure: no DOM.
 */

const en = {
  'daily.kicker': 'DAILY CHALLENGE',
  'daily.play': 'PLAY DAILY',
  'daily.next': 'NEW CHALLENGE IN {time}',
  'daily.best': 'BEST TODAY {score}',
  'daily.bestNone': 'NO SCORE YET TODAY',
  'daily.week': '{n}/7 DAYS THIS WEEK',
  'daily.rules': '8 minutes. Same world for everyone today.',
  'daily.team': 'YOUR TEAM',
  'daily.pickTeam': 'Pick a team to play.',
  'daily.unverified': 'Scores are kept on this device and are not verified.',
  'daily.oracle': 'DRAWN BY THE RIFT ORACLE',
  'daily.oracleVerify': 'VERIFY ON SOLANA',
  'hud.daily': 'DAILY · {mod}',
  'hud.timeLeft': '{time}',
  'end.dailyKicker': 'DAILY · {date} · {mod}',
  'end.timeout.title': "TIME'S UP",
  'end.timeout.text': 'The Daily clock ran out. Every second you lasted counted.',
  'end.victory.title': 'MARU IS DOWN',
  'end.victory.text': 'You beat the Daily. The signal is quiet, for today.',
  'end.loss.title': 'THE DAILY GOT YOU',
  'end.loss.text': 'Same world tomorrow for everyone. Today, you can try again.',
  'end.dailyScore': 'DAILY SCORE',
  'end.newBest': 'NEW BEST TODAY',
  'end.share': 'SHARE',
  'end.story': 'STORY IMAGE',
  'end.again': 'PLAY DAILY AGAIN',
  'end.newDaily': "PLAY TODAY'S DAILY",
  'end.sharing': 'MAKING YOUR CARD…',
  'end.shared': 'SHARED',
  'end.saved': 'IMAGE SAVED · LINK COPIED',
  'end.savedNoCopy': 'IMAGE SAVED · COPY THE LINK BELOW',
  'end.shareFailed': 'COULD NOT MAKE THE CARD',
  'stat.allies': 'ALLIES FREED',
  'stat.defeated': 'DEFEATED',
  'stat.contracts': 'CONTRACTS',
  'stat.time': 'TIME',
  'stat.region': 'REGION',
  'faction.squirrel': 'TEAM SQUIRREL',
  'faction.pako': 'TEAM PAKO',
  'card.title': 'THE CHRONICLE OF CHAGY',
  'card.daily': 'DAILY CHALLENGE',
  'card.unverified': 'UNVERIFIED',
  'share.title': 'The Chronicle of CHAGY · Daily',
  'share.text': 'I scored {score} on the CHAGY Daily ({date}, {mod}). Can you beat it?',
  'link.banner': 'A {team} player scored {score} on the Daily for {date}. Can you beat it?',
  'link.bannerToday': "A {team} player scored {score} on today's Daily. Can you beat it?",
  'link.unverified': 'UNVERIFIED',
  'link.play': 'PLAY',
  'link.close': 'Close',
  'link.team.squirrel': 'Team Squirrel',
  'link.team.pako': 'Team PAKO',
  'link.pickTeam': 'Pick your team to play:',
  'link.aria': 'Shared Daily result',
  'outcome.win': 'WON',
  'outcome.loss': 'DOWN',
  'outcome.timeout': 'TIME UP',
  'mod.fire-season.name': 'FIRE SEASON',
  'mod.fire-season.desc': 'The grass is dry. Almost any hit starts a wildfire.',
  'mod.low-gravity.name': 'LOW GRAVITY',
  'mod.low-gravity.desc': 'Jumps go higher and falls drift down.',
  'mod.double-allies.name': 'DOUBLE ALLIES, HALF HEALTH',
  'mod.double-allies.desc': 'Twice the Rift Cages. CHAGY starts at half health.',
  'mod.rain-day.name': 'RAIN DAY',
  'mod.rain-day.desc': 'Steady rain all run. Nothing will burn.',
  'mod.glass-cannon.name': 'GLASS CANNON',
  'mod.glass-cannon.desc': 'Every hit lands harder, yours and theirs.',
  'mod.silent-night.name': 'SILENT NIGHT',
  'mod.silent-night.desc': 'Smaller patrols. MARU is much tougher.',
  'mod.time-surge.name': 'TIME SURGE',
  'mod.time-surge.desc': 'Time Debt fills faster. Spend carefully.',
} as const;

export type StringKey = keyof typeof en;
export type Locale = 'en';

export const STRINGS: Record<Locale, Record<StringKey, string>> = { en };

let locale: Locale = 'en';

export function setLocale(l: Locale): void {
  if (l in STRINGS) locale = l;
}

/** The string for `key` in the current locale (English if missing), with `{name}` filled from `vars`. */
export function t(key: StringKey, vars?: Readonly<Record<string, string | number>>): string {
  const s = STRINGS[locale][key] ?? STRINGS.en[key] ?? key;
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** Like `t` for a modifier id that may not be in the table (unknown ids show the id). */
export function modName(id: string): string {
  const key = `mod.${id}.name`;
  return key in STRINGS.en ? t(key as StringKey) : id.toUpperCase();
}

export function modDesc(id: string): string {
  const key = `mod.${id}.desc`;
  return key in STRINGS.en ? t(key as StringKey) : '';
}

/** 'm:ss' for a number of seconds (rounded up, never negative). */
/** A whole number in [0, MAX_SAFE_INTEGER] (so `toString` never switches to exponent form). */
function whole(n: number, round: (x: number) => number): number {
  return Number.isFinite(n) ? Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, round(n))) : 0;
}

export function clockText(sec: number): string {
  const s = whole(sec, Math.ceil);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** 'h:mm:ss' for a countdown in milliseconds. */
export function countdownText(ms: number): string {
  const s = whole(ms / 1000, Math.floor);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** Thousands separators that do not depend on the device locale (same on every card). */
export function scoreText(n: number): string {
  return whole(n, Math.floor).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
