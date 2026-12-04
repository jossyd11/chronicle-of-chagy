/**
 * PAKO's Thaw (story bible, Chapter 7): the beats that play after CHAGY breaks the stasis
 * bubble. Data plus one pure lookup, so the timing can be tuned and tested without the scene.
 *
 * The lines are quoted verbatim from docs/story-bible.md.
 */

export interface ThawLine {
  /** Seconds after the bubble breaks. */
  at: number;
  speaker: string;
  text: string;
  /** How long the line stays on screen, in seconds. */
  hold: number;
}

export const THAW_LINES: readonly ThawLine[] = [
  { at: 0.9, speaker: 'PAKO', text: '...I only wanted to see what was in the garage.', hold: 3.4 },
  { at: 4.6, speaker: 'PAKO', text: 'Long enough to find out the thing in my garage is yours.', hold: 3.6 },
  { at: 8.6, speaker: 'PAKO · TO CHAGY', text: 'You owe me a very expensive Christmas.', hold: 3.4 },
];

/** Seconds after the break at which PAKO joins the squad and raises his Stasis Shield.
 *  Just after the startled hop, so he is on his feet before he starts fighting. */
export const THAW_JOIN_AT = 1.1;

/** Seconds the bubble takes to thaw with G held (a Rift Cage is 1.6 s; PAKO is a bigger deal). */
export const THAW_HOLD_SECONDS = 3;

/** Total length of the thaw sequence: the last line has finished. */
export const THAW_DURATION = Math.max(...THAW_LINES.map((l) => l.at + l.hold));

/** The line on screen at sequence time `t`, or null between lines. */
export function thawLineAt(t: number): ThawLine | null {
  for (const l of THAW_LINES) if (t >= l.at && t < l.at + l.hold) return l;
  return null;
}
