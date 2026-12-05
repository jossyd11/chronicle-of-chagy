import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { SquadManager, MAX_ACTIVE_FOLLOWERS, type QualityTier } from '../src/core/squad/squadManager';
import { pickRandomVariant } from '../src/core/squad/squirrelVariants';
import { DEFAULT_COMPANION_CONFIG } from '../src/core/companion/companionConfig';

const START = { x: 0, z: 0 };
const QUALITIES: QualityTier[] = ['low', 'medium', 'high'];

describe('SquadManager', () => {
  it('active followers never exceed the cap for the current quality tier, for any sequence of frees', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...QUALITIES),
        fc.integer({ min: 0, max: 20 }),
        (quality, freeCount) => {
          const squad = new SquadManager(quality);
          for (let i = 0; i < freeCount; i++) {
            squad.free(pickRandomVariant(() => 0.5, false), START);
            expect(squad.getActiveFollowers().length).toBeLessThanOrEqual(MAX_ACTIVE_FOLLOWERS[quality]);
          }
        },
      ),
    );
  });

  it('every freed squirrel stays in the roster forever, regardless of reboot cycles', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 10 }), (freeCount) => {
        const squad = new SquadManager('high');
        for (let i = 0; i < freeCount; i++) squad.free('rookie', START);
        expect(squad.freedCount).toBe(freeCount);
        // kill them all, step a bunch, roster size must not change
        for (const m of squad.getRoster()) m.companion.takeDamage(99999);
        for (let i = 0; i < 100; i++) squad.step(START, [], null, 0.1);
        expect(squad.freedCount).toBe(freeCount);
      }),
    );
  });

  it('a rebooting active member is replaced by an idle roster member when one is available', () => {
    const squad = new SquadManager('low'); // cap = 2
    const a = squad.free('rookie', START);
    const b = squad.free('hacker', START);
    const c = squad.free('brawler', START); // over cap, stays idle in roster
    expect(a.active).toBe(true);
    expect(b.active).toBe(true);
    expect(c.active).toBe(false);

    // kill `a`; its slot should free up and `c` should be promoted
    a.companion.takeDamage(99999);
    for (let i = 0; i < 5; i++) squad.step(START, [], null, 0.1);
    expect(a.active).toBe(false); // rebooting, out of the active slots
    expect(c.active).toBe(true); // promoted into the freed slot
    expect(squad.getActiveFollowers().length).toBeLessThanOrEqual(2);
  });

  it('shrinking the quality tier never raises active count above the new cap', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 10 }), (freeCount) => {
        const squad = new SquadManager('high');
        for (let i = 0; i < freeCount; i++) squad.free('rookie', START);
        squad.setQuality('low');
        expect(squad.getActiveFollowers().length).toBeLessThanOrEqual(MAX_ACTIVE_FOLLOWERS.low);
      }),
    );
  });

  it('a rebooting member (even off-slot) always recovers and becomes promotable again', () => {
    const squad = new SquadManager('low'); // cap = 2
    const a = squad.free('rookie', START);
    squad.free('hacker', START);
    squad.free('brawler', START);
    a.companion.takeDamage(99999);
    // step well past rebootTime; `a` must recover even though it is off-slot the whole time
    const dt = 0.1;
    const steps = Math.ceil(DEFAULT_COMPANION_CONFIG.rebootTime / dt) + 10;
    for (let i = 0; i < steps; i++) squad.step(START, [], null, dt);
    expect(a.companion.getState()).not.toBe('REBOOT');
    expect(a.companion.getHealth()).toBeGreaterThan(0);
    // `b` and `c` occupy the two slots from the earlier rotation; `a` is idle again, not stuck
    expect(squad.getActiveFollowers().length).toBeLessThanOrEqual(2);
  });

  it('active followers never exceed the cap even while members reboot and get replaced repeatedly', () => {
    fc.assert(
      fc.property(fc.constantFrom(...QUALITIES), fc.integer({ min: 3, max: 12 }), (quality, freeCount) => {
        const squad = new SquadManager(quality);
        for (let i = 0; i < freeCount; i++) squad.free('rookie', START);
        for (let round = 0; round < 10; round++) {
          for (const m of squad.getActiveFollowers()) m.companion.takeDamage(99999);
          for (let i = 0; i < 3; i++) {
            squad.step(START, [], null, 0.1);
            expect(squad.getActiveFollowers().length).toBeLessThanOrEqual(MAX_ACTIVE_FOLLOWERS[quality]);
          }
        }
      }),
    );
  });

  it('formation slots are unique among currently active followers', () => {
    const squad = new SquadManager('high');
    for (let i = 0; i < 4; i++) squad.free('rookie', START);
    const active = squad.getActiveFollowers();
    const slots = active.map((m) => squad.formationSlot(m));
    const keys = slots.map((s) => `${s.x},${s.z}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
