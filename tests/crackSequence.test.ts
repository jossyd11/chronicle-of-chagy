import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  CRACK_MAX, CRACK_STEP_MS, FREEZE_MS, HOLD_MS, MIN_PENDING_MS, NEXT, REVEAL, SHATTER_MS, START, TICKS,
  chargeLevel, crackCount, step, ticksBetween, type Sequence, type SequenceEvent,
} from '../src/core/market/crackSequence';
import { RARITIES } from '../src/core/market/rules';

const run = (events: SequenceEvent[], from: Sequence = START): Sequence => events.reduce(step, from);
const result = { memory: 3, practice: false };

describe('hold to charge', () => {
  it('fires after a full hold and not before', () => {
    expect(run([{ type: 'press' }, { type: 'tick', dt: HOLD_MS - 1 }]).phase).toBe('charging');
    expect(run([{ type: 'press' }, { type: 'tick', dt: HOLD_MS }]).phase).toBe('pending');
  });

  it('cancels when released early, and nothing is pending', () => {
    const s = run([{ type: 'press' }, { type: 'tick', dt: HOLD_MS - 100 }, { type: 'release' }]);
    expect(s).toEqual(START);
  });

  it('ignores a release once the bubble is cracked', () => {
    expect(run([{ type: 'press', instant: true }, { type: 'release' }]).phase).toBe('pending');
  });

  it('reports the charge level and one tick per sixth of the hold', () => {
    expect(chargeLevel(run([{ type: 'press' }, { type: 'tick', dt: HOLD_MS / 2 }]))).toBeCloseTo(0.5);
    expect(ticksBetween(0, HOLD_MS)).toBe(TICKS);
    expect(ticksBetween(0, 10)).toBe(0);
    expect(ticksBetween(HOLD_MS, HOLD_MS * 3)).toBe(0);
  });

  it('lets a tap skip the hold', () => {
    expect(run([{ type: 'press', instant: true }]).phase).toBe('pending');
  });
});

describe('pending', () => {
  it('shows the first crack at once and adds one per step, up to the cap', () => {
    const s = run([{ type: 'press', instant: true }]);
    expect(crackCount(s)).toBe(1);
    expect(crackCount(run([{ type: 'tick', dt: CRACK_STEP_MS }], s))).toBe(2);
    expect(crackCount(run([{ type: 'tick', dt: 60_000 }], s))).toBe(CRACK_MAX);
  });

  it('waits for the result however long it takes (TM-R15)', () => {
    const s = run([{ type: 'press', instant: true }, { type: 'tick', dt: 120_000 }]);
    expect(s.phase).toBe('pending');
    expect(s.result).toBeNull();
  });

  it('keeps the cracks on screen for a minimum time even when the result is already there', () => {
    const early = run([{ type: 'press', instant: true }, { type: 'result', result }, { type: 'tick', dt: MIN_PENDING_MS - 1 }]);
    expect(early.phase).toBe('pending');
    expect(run([{ type: 'tick', dt: 1 }], early).phase).toBe('freeze');
  });

  it('returns to idle when the roll fails', () => {
    expect(run([{ type: 'press', instant: true }, { type: 'fail' }])).toEqual(START);
  });

  it('ignores a result that nobody asked for', () => {
    expect(run([{ type: 'result', result }])).toEqual(START);
    expect(run([{ type: 'press' }, { type: 'result', result }]).result).toBeNull();
  });
});

describe('freeze, shatter, reveal', () => {
  const frozen = run([{ type: 'press', instant: true }, { type: 'result', result }, { type: 'tick', dt: MIN_PENDING_MS }]);

  it('freezes for 120 ms, shatters, then reveals the result it was given', () => {
    expect(frozen.phase).toBe('freeze');
    const shattering = run([{ type: 'tick', dt: FREEZE_MS }], frozen);
    expect(shattering.phase).toBe('shatter');
    const revealed = run([{ type: 'tick', dt: SHATTER_MS }], shattering);
    expect(revealed.phase).toBe('reveal');
    expect(revealed.result).toEqual(result);
  });

  it('keeps the practice label on the result', () => {
    const practice = run([{ type: 'press', instant: true }, { type: 'result', result: { memory: 0, practice: true } }, { type: 'tick', dt: 5000 }, { type: 'tick', dt: 5000 }, { type: 'tick', dt: 5000 }, { type: 'tick', dt: 5000 }]);
    expect(practice.result?.practice).toBe(true);
  });

  it('ignores a release and a failure while it plays', () => {
    expect(run([{ type: 'release' }, { type: 'fail' }], frozen)).toEqual(frozen);
  });

  it('starts over from a reveal with the next press, clearing the old result', () => {
    // one tick moves one phase: freeze, shatter, reveal
    const revealed = run([{ type: 'tick', dt: 10_000 }, { type: 'tick', dt: 10_000 }, { type: 'tick', dt: 10_000 }], frozen);
    expect(revealed.phase).toBe('reveal');
    const again = run([{ type: 'press' }], revealed);
    expect(again.phase).toBe('charging');
    expect(again.result).toBeNull();
  });
});

describe('property: a reveal never shows what does not exist yet', () => {
  const event: fc.Arbitrary<SequenceEvent> = fc.oneof(
    fc.constant<SequenceEvent>({ type: 'press' }),
    fc.constant<SequenceEvent>({ type: 'press', instant: true }),
    fc.constant<SequenceEvent>({ type: 'release' }),
    fc.constant<SequenceEvent>({ type: 'fail' }),
    fc.integer({ min: 0, max: 900 }).map((dt): SequenceEvent => ({ type: 'tick', dt })),
    fc.integer({ min: 0, max: 18 }).map((memory): SequenceEvent => ({ type: 'result', result: { memory, practice: memory % 2 === 0 } })),
  );

  it('holds for any sequence of events', () => {
    fc.assert(
      fc.property(fc.array(event, { maxLength: 80 }), (events) => {
        let s = START;
        for (const e of events) {
          const next = step(s, e);
          expect(NEXT[s.phase], `${s.phase} -> ${next.phase}`).toContain(next.phase);
          if (next.phase === 'freeze' || next.phase === 'shatter' || next.phase === 'reveal') expect(next.result).not.toBeNull();
          if (next.phase === 'idle' || next.phase === 'charging') expect(next.result).toBeNull();
          expect(next.pendingMs).toBeGreaterThanOrEqual(0);
          expect(next.heldMs).toBeLessThan(HOLD_MS);
          s = next;
        }
      }),
      { numRuns: 400 },
    );
  });

  it('never freezes before a result event reached it', () => {
    fc.assert(
      fc.property(fc.array(event.filter((e) => e.type !== 'result'), { maxLength: 80 }), (events) => {
        const s = events.reduce(step, START);
        expect(['freeze', 'shatter', 'reveal']).not.toContain(s.phase);
      }),
      { numRuns: 300 },
    );
  });
});

describe('reveal profiles', () => {
  it('has one per rarity, getting stronger with rarity', () => {
    expect(REVEAL).toHaveLength(RARITIES.length);
    for (let i = 1; i < REVEAL.length; i++) {
      expect(REVEAL[i].light).toBeGreaterThan(REVEAL[i - 1].light);
      expect(REVEAL[i].notes.length).toBeGreaterThanOrEqual(REVEAL[i - 1].notes.length);
    }
    expect(REVEAL.filter((p) => p.rays).length).toBe(2);
  });
});
