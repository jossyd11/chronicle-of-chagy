import type { WeaponId } from './weapons';

export type EchoEventKind = 'fire' | 'dash';

/** A player action that the Echo Shadow will repeat `delay` seconds later. */
export interface EchoEvent {
  t: number;
  kind: EchoEventKind;
  x: number;
  z: number;
  dir: number;
  weapon: WeaponId | null;
}

export const ECHO_DELAY = 0.5;

/**
 * Queue of recorded actions. `drainDue(now)` hands back every action whose replay time
 * (t + delay) has arrived, exactly once and in recorded order.
 */
export class EchoEventLog {
  private queue: EchoEvent[] = [];

  constructor(public readonly delay = ECHO_DELAY) {}

  get pending(): number {
    return this.queue.length;
  }

  push(e: EchoEvent): void {
    this.queue.push(e);
  }

  drainDue(now: number): EchoEvent[] {
    let i = 0;
    while (i < this.queue.length && this.queue[i].t + this.delay <= now) i++;
    return i === 0 ? [] : this.queue.splice(0, i);
  }

  clear(): void {
    this.queue.length = 0;
  }
}
