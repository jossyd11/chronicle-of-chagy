import { readFileSync } from 'node:fs';
import { Keypair } from '@solana/web3.js';
import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { GAP_MAX, GAP_START, GAP_STEP, HEARTBEAT_SECONDS, applyCall, applyGap, heartbeat, maruDistance, type ChaseEvent } from '../src/core/market/chase';
import { EMPTY_RECORD, type Outcome } from '../src/core/market/rules';

vi.stubEnv('VITE_MARKET_PROGRAM_ID', 'Vote111111111111111111111111111111111111111');
const chain = await import('../src/market/chain');

const outcomes: Outcome[] = ['win', 'loss', 'tie'];
const play = (list: Outcome[]) => list.reduce((acc, o) => {
  const step = applyCall(acc.record, o);
  return { record: step.record, events: [...acc.events, step.event] };
}, { record: EMPTY_RECORD, events: [] as ChaseEvent[] });

describe('the gap (TM-R6, TM-R7)', () => {
  it('starts at 50 and moves by ten', () => {
    expect(EMPTY_RECORD.gap).toBe(GAP_START);
    expect(applyGap(50, 'win')).toEqual({ gap: 60, event: 'none' });
    expect(applyGap(50, 'loss')).toEqual({ gap: 40, event: 'none' });
    expect(applyGap(50, 'tie')).toEqual({ gap: 50, event: 'none' });
    expect(GAP_STEP).toBe(10);
  });

  it('escapes at 100: one reward bubble and the gap resets to 50', () => {
    const { record, events } = play(['win', 'win', 'win', 'win', 'win']);
    expect(events).toEqual(['none', 'none', 'none', 'none', 'escaped']);
    expect(record.gap).toBe(50);
    expect(record.rewards).toBe(1);
  });

  it('is caught at 0: the gap resets to 50 and no reward is touched', () => {
    const { record, events } = play(['loss', 'loss', 'loss', 'loss', 'loss']);
    expect(events).toEqual(['none', 'none', 'none', 'none', 'caught']);
    expect(record.gap).toBe(50);
    expect(record.rewards).toBe(0);
    expect(record.losses).toBe(5);
  });

  it('leaves the gap alone on a tie, and a tie keeps the streak', () => {
    const { record } = play(['win', 'tie', 'win']);
    expect(record.gap).toBe(70);
    expect(record.streak).toBe(2);
    expect(record.ties).toBe(1);
  });

  it('keeps the best streak and counts escapes only', () => {
    const { record } = play(['win', 'win', 'loss', 'win']);
    expect(record.bestStreak).toBe(2);
    expect(record.rewards).toBe(0);
    expect(record.gap).toBe(50 + 10 + 10 - 10 + 10);
  });
});

describe('property: the chase', () => {
  const calls = fc.array(fc.constantFrom(...outcomes), { maxLength: 200 });

  it('keeps the gap in range and counts every outcome', () => {
    fc.assert(
      fc.property(calls, (list) => {
        let r = EMPTY_RECORD;
        for (const o of list) {
          r = applyCall(r, o).record;
          expect(r.gap).toBeGreaterThanOrEqual(0);
          expect(r.gap).toBeLessThanOrEqual(GAP_MAX);
          expect(r.gap % GAP_STEP).toBe(0);
        }
        expect(r.wins + r.losses + r.ties).toBe(list.length);
      }),
      { numRuns: 300 },
    );
  });

  it('earns a reward bubble only by escaping, once per escape', () => {
    fc.assert(
      fc.property(calls, (list) => {
        const { record, events } = play(list);
        expect(record.rewards).toBe(events.filter((e) => e === 'escaped').length);
      }),
      { numRuns: 300 },
    );
  });

  it('never takes anything when caught: only the gap changes', () => {
    fc.assert(
      fc.property(calls, (list) => {
        let r = EMPTY_RECORD;
        for (const o of list) {
          const step = applyCall(r, o);
          if (step.event === 'caught') {
            expect(step.record.rewards).toBe(r.rewards);
            expect(step.record.wins).toBe(r.wins);
            expect(step.record.bestStreak).toBe(r.bestStreak);
            expect(step.record.gap).toBe(GAP_START);
          }
          r = step.record;
        }
      }),
      { numRuns: 300 },
    );
  });

  it('needs five net wins to escape and five net losses to be caught', () => {
    for (let n = 1; n <= 4; n++) expect(play(Array(n).fill('win') as Outcome[]).events).not.toContain('escaped');
    for (let n = 1; n <= 4; n++) expect(play(Array(n).fill('loss') as Outcome[]).events).not.toContain('caught');
  });
});

describe('what the chase view reads', () => {
  it('puts MARU further away as the gap grows', () => {
    expect(maruDistance(0)).toBe(0);
    expect(maruDistance(100)).toBe(1);
    expect(maruDistance(50)).toBeCloseTo(0.5);
    expect(maruDistance(-20)).toBe(0);
    expect(maruDistance(400)).toBe(1);
  });

  it('plays the heartbeat only in the last five seconds', () => {
    expect(heartbeat(HEARTBEAT_SECONDS + 0.1)).toBe(false);
    expect(heartbeat(HEARTBEAT_SECONDS)).toBe(true);
    expect(heartbeat(0.2)).toBe(true);
    expect(heartbeat(0)).toBe(false);
  });
});

/** The fixture is written by `cargo test` from the program's own rules and account struct. */
describe('TypeScript matches the program', () => {
  const fixture = JSON.parse(readFileSync('tests/fixtures/market-chase.json', 'utf8')) as {
    start: number;
    rules: [number, Outcome, number, ChaseEvent][];
    duel: Record<string, unknown> & { hex: string };
    hunter: Record<string, unknown> & { hex: string };
  };

  it('starts at the same gap', () => expect(fixture.start).toBe(GAP_START));

  it('moves every gap from 0 to 100 the same way for every outcome', () => {
    expect(fixture.rules).toHaveLength(101 * 3);
    for (const [gap, outcome, next, event] of fixture.rules) expect(applyGap(gap, outcome), `${gap} ${outcome}`).toEqual({ gap: next, event });
  });

  it('decodes the Duel bytes the program writes', () => {
    const d = chain.decodeDuel(Uint8Array.from(Buffer.from(fixture.duel.hex, 'hex')));
    expect(d.owner.toBytes()).toEqual(new Uint8Array(32).fill(1));
    expect(d.feed.toBytes()).toEqual(new Uint8Array(32).fill(2));
    expect({ open: d.open, up: d.up, openPrice: Number(d.openPrice), closePrice: Number(d.closePrice), openedAt: d.openedAt }).toEqual({ open: true, up: false, openPrice: -5, closePrice: 7, openedAt: 1700000000 });
    expect({ wins: d.wins, losses: d.losses, ties: d.ties, streak: d.streak, bestStreak: d.bestStreak, rewards: d.rewards, gap: d.gap }).toEqual({ wins: 11, losses: 12, ties: 13, streak: 14, bestStreak: 15, rewards: 16, gap: 70 });
    expect({ day: d.day, dayStreak: d.dayStreak, graceWeek: d.graceWeek, week: d.week, weekCalls: d.weekCalls }).toEqual({ day: 19800, dayStreak: 9, graceWeek: 2828, week: 2971, weekCalls: 23 });
  });

  it('skips a record left from an older layout instead of losing the whole list', () => {
    const good = Uint8Array.from(Buffer.from(fixture.duel.hex, 'hex'));
    const old = good.slice(0, good.length - 19); // before gap, the day fields and the week fields existed
    const read = chain.readDuels([old, good, new Uint8Array(3), good]);
    expect(read).toHaveLength(2);
    expect(read.every((d) => d.gap === 70)).toBe(true);
    expect(chain.readDuels([])).toEqual([]);
  });

  it('decodes the Hunter bytes the program writes', () => {
    const h = chain.decodeHunter(Uint8Array.from(Buffer.from(fixture.hunter.hex, 'hex')));
    expect({ serial: Number(h.serial), pending: h.pending, freeUsed: h.freeUsed, dry: h.dry, freeDay: h.freeDay, paidDay: h.paidDay, paidToday: h.paidToday }).toEqual({ serial: 5, pending: true, freeUsed: 2, dry: 7, freeDay: 19800, paidDay: 19801, paidToday: 4 });
  });
});

/** TM-R8: a call is never a stake. The accounts decide it: nothing writable that could pay, no system program. */
describe('no stake on a call (TM-R8)', () => {
  const layout = JSON.parse(readFileSync('tests/fixtures/market-layout.json', 'utf8')) as Record<string, { accounts: string[] }>;

  it.each(['open_call', 'settle_call'])('%s cannot move lamports', (name) => {
    const accounts = layout[name].accounts;
    expect(accounts.find((a) => a.startsWith('player:'))).toBe('player:s-');
    expect(accounts.some((a) => a.startsWith('system_program'))).toBe(false);
  });

  it('builds a call that carries a direction and nothing else', () => {
    const player = Keypair.generate().publicKey;
    const feed = Keypair.generate().publicKey;
    const ix = chain.instructions.openCall(player, true, feed);
    expect(ix.data).toHaveLength(8 + 1);
    expect(ix.keys.map((k) => k.isWritable)).toEqual([false, true, false]);
  });
});
