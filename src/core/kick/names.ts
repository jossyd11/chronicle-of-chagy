/**
 * Cleaning viewer names and chat text before they appear on screen or on the leaderboard.
 * Output is plain text (always rendered with textContent, never as HTML).
 */

const MAX_NAME = 20;

/** Word roots that never appear on stream. Matched after folding case and common look-alikes. */
const BLOCKED = ['fuck', 'shit', 'cunt', 'nigg', 'fag', 'bitch', 'whore', 'rape', 'nazi', 'retard', 'slut', 'dick', 'cock', 'pussy', 'kys'];

const LOOKALIKE: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', $: 's', '!': 'i' };

function fold(s: string): string {
  return s
    .toLowerCase()
    .split('')
    .map((c) => LOOKALIKE[c] ?? c)
    .join('')
    .replace(/[^a-z]/g, '');
}

/** True when the text contains a blocked word root (also with digits or symbols as letters). */
export function isBlocked(s: string): boolean {
  const f = fold(s);
  return BLOCKED.some((w) => f.includes(w));
}

/** Control, zero-width and bidi characters that can break or spoof the layout. */
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;

/**
 * A viewer name fit for the screen: letters, digits, `_`, `-` and `.`, at most 20 characters.
 * Blocked or empty names become "viewer".
 */
export function cleanName(raw: unknown): string {
  if (typeof raw !== 'string') return 'viewer';
  const s = raw.replace(INVISIBLE, '').replace(/[^\p{L}\p{N}_.-]/gu, '').slice(0, MAX_NAME);
  if (!s || isBlocked(s)) return 'viewer';
  return s;
}

/** Chat text without Kick emote tags or invisible characters, trimmed to `max` characters. */
export function cleanText(raw: unknown, max = 120): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/\[emote:\d+:[^\]]*\]/g, ' ')
    .replace(INVISIBLE, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** A short label (region name and the like) for the leaderboard: A-Z, digits, spaces, `·`. */
export function cleanLabel(raw: unknown, max = 24): string {
  if (typeof raw !== 'string') return '';
  return raw.toUpperCase().replace(/[^A-Z0-9 ·'-]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
}
