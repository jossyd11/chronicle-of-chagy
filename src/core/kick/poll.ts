import type { EffectKind } from './kickTypes';

export interface PollOption {
  effect: EffectKind;
  label: string;
}

/** The three choices of every chat vote, in `!1 !2 !3` order. */
export const POLL_OPTIONS: readonly PollOption[] = [
  { effect: 'heal', label: 'REPAIR SURGE' },
  { effect: 'swarm', label: 'ROBOT SWARM' },
  { effect: 'power', label: 'SUPPLY DROP' },
];

/** Effect display names, shared by alerts and chat messages. */
export const EFFECT_LABEL: Readonly<Record<EffectKind, string>> = {
  heal: 'REPAIR SURGE',
  swarm: 'ROBOT SWARM',
  power: 'SUPPLY DROP',
};

/**
 * One chat vote. Each viewer has one vote and may change it while the vote is open. Time is
 * seconds of play, advanced by the caller.
 */
export class Poll {
  private readonly votes = new Map<string, number>();

  constructor(readonly options: readonly PollOption[], readonly closesAt: number) {}

  isOpen(now: number): boolean {
    return now < this.closesAt;
  }

  secondsLeft(now: number): number {
    return Math.max(0, Math.ceil(this.closesAt - now));
  }

  /** Records a vote; false when the option does not exist or the vote is closed. */
  vote(viewer: string, option: number, now: number): boolean {
    if (!this.isOpen(now) || !Number.isInteger(option) || option < 0 || option >= this.options.length) return false;
    this.votes.set(viewer, option);
    return true;
  }

  tally(): number[] {
    const t = this.options.map(() => 0);
    for (const o of this.votes.values()) t[o] += 1;
    return t;
  }

  get total(): number {
    return this.votes.size;
  }

  /** The winning option index; ties go to the earlier option; null when nobody voted. */
  winner(): number | null {
    const t = this.tally();
    let best = -1;
    let at: number | null = null;
    t.forEach((n, i) => {
      if (n > best && n > 0) {
        best = n;
        at = i;
      }
    });
    return at;
  }
}
