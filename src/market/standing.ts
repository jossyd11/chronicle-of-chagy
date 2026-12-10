/** The player's own records (Hunter and Duel), read once and shared: the limits under the bubble, the reward button, the day streak chip. */
import { PROGRAM_ID, fetchStanding, type Standing } from './chain';
import { state } from './ui';

const listeners: ((s: Standing | null) => void)[] = [];
export let standing: Standing | null = null;
export const onStanding = (f: (s: Standing | null) => void): void => void listeners.push(f);

export async function refreshStanding(): Promise<void> {
  standing = PROGRAM_ID && state.wallet ? await fetchStanding(state.wallet.publicKey) : null;
  for (const f of listeners) f(standing);
}

/**
 * Reads now and again after 2.5 s and 6 s: the public RPC can lag a few seconds behind a confirmed
 * transaction (seen in TM-T2), so a read straight after an action may still show the old state.
 */
export function refreshStandingSoon(): void {
  void refreshStanding().catch(() => undefined);
  for (const ms of [2500, 6000]) window.setTimeout(() => void refreshStanding().catch(() => undefined), ms);
}

for (const type of ['relics-changed', 'rewards-changed', 'calls-changed']) window.addEventListener(type, refreshStandingSoon);
