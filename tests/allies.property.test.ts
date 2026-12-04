import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { ALLIES, hasMelee, hasRanged } from '../src/core/allies/allyDefinitions';
import { ALLY_IDS } from '../src/core/allies/allyTypes';
import { STASIS_SHIELD, StasisShield } from '../src/core/allies/stasisShield';
import { LEGION_SYNC, legionSyncPlan } from '../src/core/allies/legionSync';
import { LegionCharge } from '../src/core/link/linkCombo';
import { SQUIRREL_VARIANTS, pickRandomVariant } from '../src/core/squad/squirrelVariants';
import { MAX_ACTIVE_FOLLOWERS, SquadManager, type QualityTier } from '../src/core/squad/squadManager';
import { Companion } from '../src/core/companion/companion';
import { DEFAULT_COMPANION_CONFIG } from '../src/core/companion/companionConfig';
import { TimeDebt } from '../src/core/timeDebt';

const START = { x: 0, z: 0 };

describe('ally definitions (data)', () => {
  it('match the specified loadouts', () => {
    expect(ALLIES.rookie.abilities).toEqual(['dashSlash', 'snackBomb']);
    expect(ALLIES.hacker.abilities).toEqual(['zapDrone', 'hackPulse']);
    expect(ALLIES.brawler.abilities).toEqual(['dashSlash', 'zapDrone']);
    expect(ALLIES.overclocked.abilities).toEqual(['zapDrone', 'hackPulse', 'swarmDrone']);
    for (const a of ['zapDrone', 'hackPulse', 'dashSlash', 'snackBomb', 'swarmDrone', 'legionSync'] as const) {
      expect(ALLIES.prime.abilities).toContain(a);
    }
    expect(ALLIES.pako.abilities).toEqual(['stasisShield', 'mercBarrage', 'tauntFire', 'lastPresent', 'absorbRelease']);
  });

  it('PAKO is the tank, thawed in, held at front-left, and never rolled by the Spawn Director', () => {
    expect(ALLIES.pako.archetype).toBe('tank');
    expect(ALLIES.pako.introSequence).toBe('thaw');
    expect(ALLIES.pako.spawnWeight).toBe(0);
    const slot = ALLIES.pako.formationSlot;
    expect(slot).not.toBeNull();
    expect(slot!.x).toBeLessThan(0); // left
    expect(slot!.z).toBeLessThan(0); // ahead of the player (z measures distance behind)
    expect(ALLIES.pako.maxHealth).toBeGreaterThan(Math.max(...(['prime', 'rookie', 'hacker', 'brawler', 'overclocked'] as const).map((i) => ALLIES[i].maxHealth)));
    fc.assert(fc.property(fc.double({ min: 0, max: 0.999999, noNaN: true }), fc.boolean(), (r, ex) => {
      const id = pickRandomVariant(() => r, ex);
      expect(id).not.toBe('prime');
      expect(id).not.toBe('pako' as never);
    }));
  });

  it('every ally is well formed: ids match keys, valid colours, positive stats', () => {
    for (const id of ALLY_IDS) {
      const a = ALLIES[id];
      expect(a.id).toBe(id);
      expect(a.tint).toMatch(/^#[0-9a-f]{6}$/i);
      expect(a.glow).toMatch(/^#[0-9a-f]{6}$/i); // an 8-digit hex once triggered a THREE.Color warning
      expect(a.maxHealth).toBeGreaterThan(0);
      expect(a.moveSpeed).toBeGreaterThan(0);
      expect(a.abilities.length).toBeGreaterThan(0);
    }
  });

  it('the squirrel table is a view of the single source, not a copy', () => {
    for (const id of Object.keys(SQUIRREL_VARIANTS) as (keyof typeof SQUIRREL_VARIANTS)[]) expect(SQUIRREL_VARIANTS[id]).toBe(ALLIES[id]);
    expect('pako' in SQUIRREL_VARIANTS).toBe(false);
  });

  it('PAKO counts as ranged (Merc Barrage) but not melee; Brawler has both', () => {
    expect(hasRanged(ALLIES.pako)).toBe(true);
    expect(hasMelee(ALLIES.pako)).toBe(false);
    expect(hasRanged(ALLIES.brawler) && hasMelee(ALLIES.brawler)).toBe(true);
    expect(ALLIES.pako.zapDamage).toBeGreaterThan(0);
  });
});

describe('Stasis Shield (requirement L6)', () => {
  type Op = { k: 'raise' } | { k: 'lower' } | { k: 'tick'; dt: number } | { k: 'absorb'; dmg: number };
  const opArb: fc.Arbitrary<Op> = fc.oneof(
    fc.constant<Op>({ k: 'raise' }),
    fc.constant<Op>({ k: 'lower' }),
    fc.record({ k: fc.constant('tick' as const), dt: fc.double({ min: 0, max: 10, noNaN: true }) }),
    fc.record({ k: fc.constant('absorb' as const), dmg: fc.oneof(fc.double({ min: -50, max: 500 }), fc.constant(NaN), fc.constant(Infinity)) }),
  );

  it('value stays within [0, capacity], absorption is never negative, and damage is conserved', () => {
    fc.assert(fc.property(fc.array(opArb, { maxLength: 80 }), (ops) => {
      const s = new StasisShield();
      for (const op of ops) {
        if (op.k === 'raise') s.raise();
        else if (op.k === 'lower') s.lower();
        else if (op.k === 'tick') s.tick(op.dt);
        else {
          const before = s.value;
          const r = s.absorb(op.dmg);
          expect(r.absorbed).toBeGreaterThanOrEqual(0);
          expect(r.remaining).toBeGreaterThanOrEqual(0);
          expect(r.reflected).toBeGreaterThanOrEqual(0);
          expect(r.reflected).toBeLessThanOrEqual(STASIS_SHIELD.maxPulse);
          expect(r.absorbed).toBeLessThanOrEqual(before + 1e-9);
          if (Number.isFinite(op.dmg) && op.dmg > 0) expect(r.absorbed + r.remaining).toBeCloseTo(op.dmg, 6);
        }
        expect(s.value).toBeGreaterThanOrEqual(0);
        expect(s.value).toBeLessThanOrEqual(s.capacity);
      }
    }));
  });

  it('breaks at zero, then cannot be raised until its cooldown has fully elapsed', () => {
    const s = new StasisShield();
    expect(s.raise()).toBe(true);
    expect(s.absorb(1e9).absorbed).toBe(STASIS_SHIELD.capacity);
    expect(s.active).toBe(false);
    expect(s.raise()).toBe(false);
    s.tick(STASIS_SHIELD.cooldownSeconds - 0.01);
    expect(s.raise()).toBe(false);
    s.tick(0.02);
    expect(s.raise()).toBe(true);
  });

  it('a lowered shield soaks nothing', () => {
    const s = new StasisShield();
    expect(s.absorb(40)).toEqual({ absorbed: 0, remaining: 40, reflected: 0 });
  });
});

describe('Legion Sync (requirement L7, L8)', () => {
  it('does not fire with fewer than two allies and scales up with more', () => {
    expect(legionSyncPlan(0)).toBeNull();
    expect(legionSyncPlan(1)).toBeNull();
    expect(legionSyncPlan(NaN)).toBeNull();
    const two = legionSyncPlan(2)!;
    expect(two.freezeSeconds).toBe(1.2);
    expect(two.shots).toBe(2);
    let prev = two;
    for (let n = 3; n <= 6; n++) {
      const p = legionSyncPlan(n)!;
      expect(p.shots).toBe(n);
      expect(p.damagePerShot).toBeGreaterThan(prev.damagePerShot);
      expect(p.freezeSeconds).toBe(LEGION_SYNC.freezeSeconds);
      prev = p;
    }
  });

  it('the charge stays within 0..1 for any sequence of inputs, including junk', () => {
    fc.assert(fc.property(
      fc.array(fc.oneof(fc.double({ min: -5, max: 5 }), fc.constant(NaN), fc.constant(Infinity), fc.constant(-Infinity)), { maxLength: 60 }),
      (adds) => {
        const c = new LegionCharge();
        for (const a of adds) {
          c.add(a);
          expect(c.value).toBeGreaterThanOrEqual(0);
          expect(c.value).toBeLessThanOrEqual(1);
        }
      },
    ));
  });

  it('only triggers when full AND at least two allies are active', () => {
    const c = new LegionCharge();
    c.add(0.99);
    expect(c.canTrigger(4)).toBe(false);
    c.add(1);
    expect(c.canTrigger(1)).toBe(false);
    expect(c.canTrigger(2)).toBe(true);
    expect(c.consume(1)).toBe(false);
    expect(c.consume(3)).toBe(true);
    expect(c.value).toBe(0);
  });
});

describe('squad behaviour with PAKO', () => {
  it('PAKO takes an active slot, keeps its fixed formation slot, and the follower cap still holds', () => {
    fc.assert(fc.property(fc.constantFrom<QualityTier>('low', 'medium', 'high'), fc.integer({ min: 0, max: 8 }), (q, extra) => {
      const squad = new SquadManager(q);
      const pako = squad.free('pako', START);
      for (let i = 0; i < extra; i++) squad.free('rookie', START);
      expect(squad.getActiveFollowers().length).toBeLessThanOrEqual(MAX_ACTIVE_FOLLOWERS[q]);
      expect(pako.active).toBe(true);
      expect(squad.formationSlot(pako)).toEqual(ALLIES.pako.formationSlot);
    }));
  });

  it('PAKO thawed into a full squad still fights: the newest squirrel stands down for him', () => {
    fc.assert(fc.property(fc.constantFrom<QualityTier>('low', 'medium', 'high'), fc.integer({ min: 0, max: 8 }), (q, extra) => {
      const squad = new SquadManager(q);
      for (let i = 0; i < MAX_ACTIVE_FOLLOWERS[q] + extra; i++) squad.free('rookie', START);
      const pako = squad.free('pako', START);
      expect(pako.active).toBe(true);
      expect(squad.getActiveFollowers().length).toBe(MAX_ACTIVE_FOLLOWERS[q]);
      // dropping the cap never benches PAKO while a squirrel could stand down instead
      squad.setQuality('low');
      expect(pako.active).toBe(true);
      expect(squad.getActiveFollowers().length).toBe(MAX_ACTIVE_FOLLOWERS.low);
    }));
  });

  it('PAKO reboots at zero health and always returns, like every ally (requirement L1)', () => {
    const squad = new SquadManager('high');
    const pako = squad.free('pako', START);
    pako.companion.takeDamage(1e6);
    expect(pako.companion.getState()).toBe('REBOOT');
    for (let i = 0; i < 200; i++) squad.step(START, [], null, 0.1);
    expect(pako.companion.getState()).not.toBe('REBOOT');
    expect(pako.companion.getHealth()).toBe(ALLIES.pako.maxHealth);
  });

  it('PAKO engages at range with its ranged attack and never lunges into melee', () => {
    const squad = new SquadManager('high');
    const pako = squad.free('pako', START);
    const enemy = { id: 'e0', x: 9, z: 0 };
    let fired = false;
    for (let i = 0; i < 40; i++) {
      const out = squad.step(START, [enemy], null, 0.1).get(pako.rosterId);
      expect(out?.meleeAt ?? null).toBeNull();
      if (out?.fireAt) fired = true;
    }
    expect(fired).toBe(true);
  });
});

describe('focus fire and teleport fallback', () => {
  const cfg = DEFAULT_COMPANION_CONFIG;
  const base = { player: START, active: true, wantsHack: false, canMelee: false, canZap: true };

  it('prefers the shared focus target over a nearer enemy while it is in engage range', () => {
    const c = new Companion(cfg, START);
    const near = { id: 'near', x: 3, z: 0 };
    const focus = { id: 'focus', x: 12, z: 0 };
    const out = c.step({ ...base, enemies: [near, focus], focusId: 'focus' }, 0.016);
    expect(out.fireAt).toBe('focus');
  });

  it('ignores a focus target that is out of engage range', () => {
    const c = new Companion(cfg, START);
    const near = { id: 'near', x: 3, z: 0 };
    const far = { id: 'far', x: cfg.engageRange + 10, z: 0 };
    const out = c.step({ ...base, enemies: [near, far], focusId: 'far' }, 0.016);
    expect(out.fireAt).toBe('near');
  });

  it('snaps back near the player when left too far behind, and reports it once', () => {
    const c = new Companion(cfg, { x: cfg.teleportDistance + 20, z: 0 });
    const first = c.step({ ...base, enemies: [] }, 0.016);
    expect(first.teleported).toBe(true);
    expect(Math.hypot(first.position.x - START.x, first.position.z - START.z)).toBeLessThanOrEqual(cfg.followMax + 1e-6);
    const second = c.step({ ...base, enemies: [] }, 0.016);
    expect(second.teleported).toBe(false);
  });

  it('never teleports a rebooting companion', () => {
    const c = new Companion(cfg, { x: 500, z: 0 });
    c.takeDamage(1e6);
    const out = c.step({ ...base, enemies: [] }, 0.016);
    expect(out.teleported).toBe(false);
  });
});

describe('no ally, mission or reward may change Time Debt (requirement G2)', () => {
  it('a full session of ally actions leaves Time Debt exactly as it was', () => {
    const debt = new TimeDebt();
    debt.add(41);
    const before = debt.value;
    const squad = new SquadManager('high');
    for (const id of ['prime', 'rookie', 'hacker', 'brawler', 'overclocked', 'pako'] as const) squad.free(id, START);
    const shield = new StasisShield();
    const legion = new LegionCharge();
    for (let i = 0; i < 300; i++) {
      squad.step({ x: i * 0.1, z: 0 }, [{ id: 'e0', x: 5 + i * 0.1, z: 1 }], 'sq-1', 0.1, 'e0');
      shield.raise(); shield.absorb(25); shield.tick(0.1);
      legion.add(0.2); legion.consume(4); legionSyncPlan(4);
      if (i % 40 === 0) for (const m of squad.getRoster()) m.companion.takeDamage(500);
    }
    expect(debt.value).toBe(before);
  });

  it('no ally, squad, rift, rescue, hacking or link module imports Time Debt (static guard)', () => {
    const sources = import.meta.glob('../src/core/{allies,companion,squad,rift,rescue,hacking,link}/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    const files = Object.entries(sources);
    expect(files.length).toBeGreaterThan(8);
    for (const [file, src] of files) {
      expect(/from\s+['"][^'"]*timeDebt['"]/.test(src), `${file} must not import timeDebt`).toBe(false);
    }
  });
});
