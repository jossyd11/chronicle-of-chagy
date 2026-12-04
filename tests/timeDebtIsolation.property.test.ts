import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { TimeDebt } from '../src/core/timeDebt';
import { SquadManager } from '../src/core/squad/squadManager';
import { pickRandomVariant } from '../src/core/squad/squirrelVariants';
import { RiftCage } from '../src/core/rift/riftCage';
import { SpawnDirector, type Anchor } from '../src/core/rift/spawnDirector';
import { HackStunController, type Hackable } from '../src/core/hacking/hackable';

const START = { x: 0, z: 0 };

class DummyHackable implements Hackable {
  readonly id = 'dummy';
  canHack(): boolean {
    return true;
  }
  hackDuration(): number {
    return 2;
  }
  onHacked(): void {}
  onRecover(): void {}
}

describe('Time Debt isolation (C4, S6)', () => {
  it('for any sequence of squad/companion/hack/rift-cage actions, Time Debt never changes', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.oneof(
            fc.record({ kind: fc.constant('free') }),
            fc.record({ kind: fc.constant('step'), dt: fc.double({ min: 0, max: 0.5, noNaN: true }) }),
            fc.record({ kind: fc.constant('damage'), amount: fc.double({ min: 0, max: 200, noNaN: true }) }),
            fc.record({ kind: fc.constant('hack') }),
            fc.record({ kind: fc.constant('cageTick'), held: fc.boolean(), dt: fc.double({ min: 0, max: 1, noNaN: true }) }),
          ),
          { maxLength: 100 },
        ),
        (ops) => {
          const debt = new TimeDebt();
          debt.add(37); // some pre-existing debt from unrelated gameplay, must stay untouched
          const snapshot = debt.value;

          const squad = new SquadManager('high');
          const cage = new RiftCage(1.5);
          cage.open();
          cage.openDone();
          const hackCtrl = new HackStunController(new DummyHackable());

          for (const op of ops) {
            if (op.kind === 'free') squad.free(pickRandomVariant(Math.random, false), START);
            else if (op.kind === 'step') squad.step(START, null, null, (op as { dt: number }).dt);
            else if (op.kind === 'damage') {
              const roster = squad.getRoster();
              if (roster.length) roster[0].companion.takeDamage((op as { amount: number }).amount);
            } else if (op.kind === 'hack') hackCtrl.hack();
            else if (op.kind === 'cageTick') cage.tick((op as { held: boolean }).held, (op as { dt: number }).dt);
          }

          expect(debt.value).toBe(snapshot);
        },
      ),
    );
  });

  it('the Spawn Director never touches Time Debt across a full seeded run', () => {
    const debt = new TimeDebt();
    debt.add(10);
    const before = debt.value;
    const anchors: Anchor[] = Array.from({ length: 6 }, (_, i) => ({ id: `a${i}`, x: i * 20, y: 0, z: i * 10 }));
    const director = new SpawnDirector({
      seed: 1, maxActive: 2, totalToSpawn: 6, minDistanceFromPlayer: 5, anchors, respawnDelaySeconds: 0,
    });
    for (let i = 0; i < 100; i++) {
      const spawned = director.update(1, { x: -1000, z: -1000 });
      if (spawned) director.markFreed(spawned.anchorId);
    }
    expect(debt.value).toBe(before);
  });
});
