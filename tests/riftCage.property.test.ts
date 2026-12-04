import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { RiftCage } from '../src/core/rift/riftCage';

function activate(c: RiftCage): void {
  c.open();
  c.openDone();
}

describe('RiftCage', () => {
  it('progress stays within [0,1] for any sequence of tick calls after activation', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({ held: fc.boolean(), dt: fc.double({ min: 0, max: 2, noNaN: true }) }),
          { maxLength: 300 },
        ),
        fc.double({ min: 0.5, max: 5, noNaN: true }),
        (ops, holdSeconds) => {
          const c = new RiftCage(holdSeconds);
          activate(c);
          for (const op of ops) {
            c.tick(op.held, op.dt);
            expect(c.snapshot().progress).toBeGreaterThanOrEqual(0);
            expect(c.snapshot().progress).toBeLessThanOrEqual(1);
          }
        },
      ),
    );
  });

  it('progress is monotonically non-decreasing while continuously held in range', () => {
    const c = new RiftCage(1.5);
    activate(c);
    let prev = 0;
    for (let i = 0; i < 50; i++) {
      c.tick(true, 0.05);
      expect(c.snapshot().progress).toBeGreaterThanOrEqual(prev);
      prev = c.snapshot().progress;
    }
  });

  it('FREED is absorbing: once reached, further ticks never change state or progress', () => {
    const c = new RiftCage(0.2);
    activate(c);
    for (let i = 0; i < 20; i++) c.tick(true, 0.05);
    expect(c.snapshot().state).toBe('FREED');
    for (let i = 0; i < 50; i++) {
      c.tick(Math.random() < 0.5, Math.random() * 2);
      expect(c.snapshot().state).toBe('FREED');
      expect(c.snapshot().progress).toBe(1);
    }
  });

  it('leaving range (not held) never frees or destroys the cage, only drains progress (U2)', () => {
    const c = new RiftCage(1);
    activate(c);
    c.tick(true, 0.5); // half progress
    const before = c.snapshot().progress;
    expect(before).toBeGreaterThan(0);
    for (let i = 0; i < 100; i++) {
      c.tick(false, 0.1);
      expect(c.snapshot().state).not.toBe('FREED');
    }
    expect(c.snapshot().progress).toBe(0);
    expect(c.snapshot().state).toBe('ACTIVE'); // back to interactable, not destroyed
  });

  it('a cage that is not yet ACTIVE ignores tick() entirely', () => {
    const c = new RiftCage(1);
    c.tick(true, 10);
    expect(c.snapshot()).toEqual({ state: 'DORMANT', progress: 0 });
    c.open();
    c.tick(true, 10);
    expect(c.snapshot()).toEqual({ state: 'OPENING', progress: 0 });
  });
});
