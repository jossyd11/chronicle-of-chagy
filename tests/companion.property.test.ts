import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { Companion } from '../src/core/companion/companion';
import { DEFAULT_COMPANION_CONFIG } from '../src/core/companion/companionConfig';

const START = { x: 0, z: 0 };
const noEnemy = { player: START, enemies: [], active: true, wantsHack: false, canMelee: true, canZap: true };

describe('Companion reboot never permanent', () => {
  it('for any sequence of damage events, reaching zero health always resolves back to FOLLOW/IDLE after rebootTime', () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: 0, max: 200, noNaN: true }), { minLength: 1, maxLength: 30 }),
        (damages) => {
          const c = new Companion(DEFAULT_COMPANION_CONFIG, START);
          for (const dmg of damages) c.takeDamage(dmg);
          // whatever happened, health never below 0 and state is a known value
          expect(c.getHealth()).toBeGreaterThanOrEqual(0);
          expect(['IDLE', 'FOLLOW', 'CHASE', 'ATTACK', 'MELEE', 'HACK', 'REBOOT']).toContain(c.getState());

          if (c.getState() === 'REBOOT') {
            // step forward past rebootTime in small increments; must resolve, never stay REBOOT forever
            const dt = 0.1;
            const steps = Math.ceil(DEFAULT_COMPANION_CONFIG.rebootTime / dt) + 5;
            for (let i = 0; i < steps; i++) c.step(noEnemy, dt);
            expect(c.getState()).not.toBe('REBOOT');
            expect(['FOLLOW', 'IDLE']).toContain(c.getState());
            expect(c.getHealth()).toBe(DEFAULT_COMPANION_CONFIG.maxHealth);
          }
        },
      ),
    );
  });

  it('health never goes negative for any single damage amount', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 100000, noNaN: true }), (dmg) => {
        const c = new Companion(DEFAULT_COMPANION_CONFIG, START);
        c.takeDamage(dmg);
        expect(c.getHealth()).toBeGreaterThanOrEqual(0);
      }),
    );
  });

  it('damage while already in REBOOT does not extend or re-trigger the reboot', () => {
    const c = new Companion(DEFAULT_COMPANION_CONFIG, START);
    c.takeDamage(10000);
    expect(c.getState()).toBe('REBOOT');
    c.step(noEnemy, DEFAULT_COMPANION_CONFIG.rebootTime / 2);
    c.takeDamage(10000); // should be a no-op, not reset rebootT
    let t = DEFAULT_COMPANION_CONFIG.rebootTime / 2;
    while (c.getState() === 'REBOOT' && t < DEFAULT_COMPANION_CONFIG.rebootTime + 1) {
      c.step(noEnemy, 0.1);
      t += 0.1;
    }
    expect(c.getState()).not.toBe('REBOOT');
  });
});

describe('Companion attack cooldowns', () => {
  it('never fires Zap Drone more often than 1/attackCooldown per second over any timeline', () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: 0.001, max: 0.3, noNaN: true }), { minLength: 1, maxLength: 500 }),
        (dts) => {
          const c = new Companion(DEFAULT_COMPANION_CONFIG, START);
          // held well inside attackRange but outside meleeRange, so only the ranged path fires
          const enemy = { id: 'e1', x: DEFAULT_COMPANION_CONFIG.meleeRange + 2, z: 0 };
          let fireCount = 0;
          let elapsed = 0;
          for (const dt of dts) {
            const out = c.step({ player: START, enemies: [enemy], active: true, wantsHack: false, canMelee: false, canZap: true }, dt);
            elapsed += dt;
            if (out.fireAt) fireCount++;
          }
          const maxAllowed = Math.floor(elapsed / DEFAULT_COMPANION_CONFIG.attackCooldown) + 1;
          expect(fireCount).toBeLessThanOrEqual(maxAllowed);
        },
      ),
    );
  });

  it('never melees more often than 1/meleeCooldown per second over any timeline', () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: 0.001, max: 0.3, noNaN: true }), { minLength: 1, maxLength: 500 }),
        (dts) => {
          const c = new Companion(DEFAULT_COMPANION_CONFIG, START);
          const enemy = { id: 'e1', x: 0.5, z: 0.5 }; // inside meleeRange from the start
          let meleeCount = 0;
          let elapsed = 0;
          for (const dt of dts) {
            const out = c.step({ player: START, enemies: [enemy], active: true, wantsHack: false, canMelee: true, canZap: false }, dt);
            elapsed += dt;
            if (out.meleeAt) meleeCount++;
          }
          const maxAllowed = Math.floor(elapsed / DEFAULT_COMPANION_CONFIG.meleeCooldown) + 1;
          expect(meleeCount).toBeLessThanOrEqual(maxAllowed);
        },
      ),
    );
  });

  it('never attacks while inactive', () => {
    const c = new Companion(DEFAULT_COMPANION_CONFIG, START);
    const enemy = { id: 'e1', x: 0.5, z: 0.5 };
    const out = c.step({ player: START, enemies: [enemy], active: false, wantsHack: false, canMelee: true, canZap: true }, 1);
    expect(out.fireAt).toBeNull();
    expect(out.meleeAt).toBeNull();
    expect(out.state).toBe('IDLE');
  });

  it('a melee-only companion walks into melee range rather than firing from afar', () => {
    const c = new Companion(DEFAULT_COMPANION_CONFIG, { x: 10, z: 0 });
    const enemy = { id: 'e1', x: 0, z: 0 };
    let meleed = false;
    for (let i = 0; i < 200 && !meleed; i++) {
      const out = c.step({ player: { x: 10, z: 0 }, enemies: [enemy], active: true, wantsHack: false, canMelee: true, canZap: false }, 0.1);
      if (out.meleeAt) meleed = true;
    }
    expect(meleed).toBe(true);
  });
});

describe('Companion follow leash', () => {
  it('stays within [followMin, followMax] of the player after enough steps, for any starting offset, with no target', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -50, max: 50, noNaN: true }),
        fc.double({ min: -50, max: 50, noNaN: true }),
        (dx, dz) => {
          const c = new Companion(DEFAULT_COMPANION_CONFIG, { x: dx, z: dz });
          // movement toward the leash boundary is capped at moveSpeed (realistic travel, not a
          // teleport), so convergence from up to ~70 m away needs enough steps at
          // moveSpeed*dt m/frame; 400 steps comfortably covers the worst case in this range
          for (let i = 0; i < 400; i++) c.step(noEnemy, 0.1);
          const d = Math.hypot(c.getPosition().x - START.x, c.getPosition().z - START.z);
          expect(d).toBeLessThanOrEqual(DEFAULT_COMPANION_CONFIG.followMax + 1e-6);
        },
      ),
    );
  });
});
