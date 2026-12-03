import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { LegionCharge, LinkComboGate, requiredSyncCount } from '../src/core/link/linkCombo';

describe('LegionCharge', () => {
  it('charge stays within [0,1] for any sequence of add() calls', () => {
    fc.assert(
      fc.property(fc.array(fc.double({ min: -2, max: 2, noNaN: true }), { maxLength: 200 }), (amounts) => {
        const legion = new LegionCharge();
        for (const a of amounts) {
          legion.add(a);
          expect(legion.value).toBeGreaterThanOrEqual(0);
          expect(legion.value).toBeLessThanOrEqual(1);
        }
      }),
    );
  });

  it('Legion Sync is impossible below 2 active squirrels, even at full charge', () => {
    const legion = new LegionCharge();
    legion.add(1);
    expect(legion.canTrigger(0)).toBe(false);
    expect(legion.canTrigger(1)).toBe(false);
    expect(legion.consume(1)).toBe(false);
    expect(legion.value).toBe(1); // untouched by a failed consume
  });

  it('charge resets to 0 after a successful consume, and only then', () => {
    const legion = new LegionCharge();
    legion.add(1);
    expect(legion.canTrigger(2)).toBe(true);
    expect(legion.consume(2)).toBe(true);
    expect(legion.value).toBe(0);
  });

  it('consume never succeeds when charge is below 1', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 0.999, noNaN: true }), fc.integer({ min: 2, max: 10 }), (amount, count) => {
        const legion = new LegionCharge();
        legion.add(amount);
        expect(legion.consume(count)).toBe(false);
      }),
    );
  });
});

describe('LinkComboGate', () => {
  it('never fires more often than its own cooldown allows', () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: 0, max: 1, noNaN: true }), { minLength: 1, maxLength: 200 }),
        fc.double({ min: 0.1, max: 3, noNaN: true }),
        (dts, cooldownSeconds) => {
          const gate = new LinkComboGate();
          let fires = 0;
          let elapsed = 0;
          for (const dt of dts) {
            gate.tick(dt);
            elapsed += dt;
            if (gate.tryTrigger(true, true, cooldownSeconds)) fires++;
          }
          const maxAllowed = Math.floor(elapsed / cooldownSeconds) + 1;
          expect(fires).toBeLessThanOrEqual(maxAllowed);
        },
      ),
    );
  });

  it('never fires without a second enemy or without a squirrel in range', () => {
    const gate = new LinkComboGate();
    expect(gate.tryTrigger(false, true, 1)).toBe(false);
    expect(gate.tryTrigger(true, false, 1)).toBe(false);
    expect(gate.tryTrigger(true, true, 1)).toBe(true);
  });
});

describe('requiredSyncCount (F1)', () => {
  it('equals min(freedCount, 3), floored at 1, for any freedCount', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1000 }), (freedCount) => {
        const n = requiredSyncCount(freedCount);
        expect(n).toBe(Math.max(1, Math.min(freedCount, 3)));
        expect(n).toBeGreaterThanOrEqual(1);
        if (freedCount >= 1) expect(n).toBeLessThanOrEqual(freedCount);
      }),
    );
  });
});
