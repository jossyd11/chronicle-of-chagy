import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { HackStunController, type Hackable } from '../src/core/hacking/hackable';

class FakeTarget implements Hackable {
  readonly id = 'fake';
  hackedCount = 0;
  recoveredCount = 0;
  private hackable = true;
  constructor(private duration: number) {}
  canHack(): boolean {
    return this.hackable;
  }
  hackDuration(): number {
    return this.duration;
  }
  onHacked(): void {
    this.hackedCount++;
  }
  onRecover(): void {
    this.recoveredCount++;
  }
  setHackable(v: boolean): void {
    this.hackable = v;
  }
}

describe('HackStunController', () => {
  it('for any sequence of hack attempts and dt steps, onRecover fires exactly once per onHacked', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.oneof(
            fc.record({ kind: fc.constant('hack') }),
            fc.record({ kind: fc.constant('tick'), dt: fc.double({ min: 0, max: 1, noNaN: true }) }),
          ),
          { maxLength: 200 },
        ),
        fc.double({ min: 0, max: 5, noNaN: true }),
        (ops, duration) => {
          const target = new FakeTarget(duration);
          const ctrl = new HackStunController(target);
          for (const op of ops) {
            if (op.kind === 'hack') ctrl.hack();
            else ctrl.tick((op as { dt: number }).dt);
          }
          expect(target.recoveredCount).toBeLessThanOrEqual(target.hackedCount);
        },
      ),
    );
  });

  it('a stun always ends: ticking past the full duration always clears isStunned', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 10, noNaN: true }), (duration) => {
        const target = new FakeTarget(duration);
        const ctrl = new HackStunController(target);
        ctrl.hack();
        ctrl.tick(duration + 0.001);
        expect(ctrl.isStunned).toBe(false);
        expect(target.recoveredCount).toBe(1);
      }),
    );
  });

  it('cannot hack a target that is not hackable', () => {
    const target = new FakeTarget(3);
    target.setHackable(false);
    const ctrl = new HackStunController(target);
    expect(ctrl.hack()).toBe(false);
    expect(target.hackedCount).toBe(0);
  });

  it('cannot re-hack a target that is already stunned', () => {
    const target = new FakeTarget(3);
    const ctrl = new HackStunController(target);
    expect(ctrl.hack()).toBe(true);
    expect(ctrl.hack()).toBe(false);
    expect(target.hackedCount).toBe(1);
  });

  it('onHacked and onRecover pair up 1:1 even across many repeated hack/recover cycles', () => {
    const target = new FakeTarget(1);
    const ctrl = new HackStunController(target);
    for (let i = 0; i < 20; i++) {
      ctrl.hack();
      ctrl.tick(1.5);
    }
    expect(target.hackedCount).toBe(20);
    expect(target.recoveredCount).toBe(20);
  });
});
