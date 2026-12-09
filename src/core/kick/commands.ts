import type { EffectKind } from './kickTypes';
import { cleanText } from './names';

/** A chat command: an effect, or a vote for poll option 1-3. */
export type ChatCommand = { kind: 'effect'; effect: EffectKind } | { kind: 'vote'; option: number };

const EFFECT_WORDS: Record<string, EffectKind> = {
  heal: 'heal',
  repair: 'heal',
  swarm: 'swarm',
  robots: 'swarm',
  power: 'power',
  drop: 'power',
  supply: 'power',
};

/** What viewers are told to type (the panel's help line and the "connected" chat message). */
export const COMMAND_HELP = '!heal · !swarm · !power · votes: !1 !2 !3';

/**
 * Reads a chat message. Only messages that start with `!` count: `!heal`, `!swarm`, `!power`
 * (and a few aliases), and votes as `!1`..`!3` or `!vote 2`. Anything else is ordinary chat.
 */
export function parseCommand(raw: unknown): ChatCommand | null {
  const text = cleanText(raw, 40).toLowerCase();
  if (!text.startsWith('!')) return null;
  const [head, arg] = text.slice(1).split(' ');
  if (/^[1-3]$/.test(head)) return { kind: 'vote', option: Number(head) - 1 };
  if (head === 'vote' && arg && /^[1-3]$/.test(arg)) return { kind: 'vote', option: Number(arg) - 1 };
  const effect = EFFECT_WORDS[head];
  return effect ? { kind: 'effect', effect } : null;
}
