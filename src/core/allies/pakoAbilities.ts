/**
 * PAKO's three abilities and his kick (pure, no Three.js). The game feeds what PAKO can see each
 * frame and acts on the events this returns.
 *
 *  - Taunt Fire: a 1.2 s gesture, then for 4 s every enemy within 10 m turns on PAKO and his
 *    shield takes the hits. Needs at least two enemies close. 14 s cooldown.
 *  - Last Present: when CHAGY drops under 25% health and is within reach, PAKO throws him a gift
 *    that heals 25 and stuns enemies within 3 m of where it lands. Once per 90 s.
 *  - Absorb and Release: what the Stasis Shield soaks is stored. At 60 stored, a 1.5 s wind-up
 *    glow, then a 6 m shockwave of up to 60 damage (half at the edge). 25 s cooldown.
 *  - Kick: a short melee kick when an enemy is in his face (the GLB's kick clips). 2.6 s cooldown.
 *
 * PAKO helps; he does not clear the field alone: ability and kick damage never takes an enemy
 * below 1 health (`capAllyDamage`), so the finishing blow is CHAGY's (or PAKO's Merc Barrage).
 * Tested in tests/pakoAbilities.test.ts.
 */

export const PAKO_ABILITIES = {
  taunt: { gesture: 1.2, radius: 10, duration: 4, cooldown: 14, minEnemies: 2 },
  present: { hpBelow: 0.25, heal: 25, stunRadius: 3, stun: 2.5, cooldown: 90, range: 30, flight: 0.6 },
  release: { capacity: 60, windup: 1.5, radius: 6, maxDamage: 60, edgeFactor: 0.5, cooldown: 25 },
  kick: { range: 2.2, damage: 8, cooldown: 2.6 },
} as const;

export type AbilityEvent =
  | { kind: 'tauntGesture' }
  | { kind: 'taunt'; duration: number; radius: number }
  | { kind: 'tauntEnd' }
  | { kind: 'presentThrow'; flight: number }
  | { kind: 'presentLand'; heal: number; stunRadius: number; stun: number }
  | { kind: 'windup'; duration: number }
  | { kind: 'release'; radius: number }
  | { kind: 'kick'; damage: number; range: number };

export interface AbilityInput {
  dt: number;
  /** Freed, following and not rebooting. */
  active: boolean;
  /** On a vehicle: no gestures, wind-ups or kicks from the seat (the present still flies). */
  seated: boolean;
  /** Enemies within the taunt radius of PAKO. */
  enemiesNear: number;
  /** Enemies within the release radius of PAKO. */
  enemiesInBlast: number;
  /** Distance to the nearest enemy (m), Infinity when none. */
  nearestEnemy: number;
  /** CHAGY's health 0..1, and how far he is from PAKO (m). */
  chagyHp01: number;
  chagyDistance: number;
  chagyDead: boolean;
}

export class PakoAbilities {
  tauntCd = 0;
  private gestureT = 0;
  tauntLeft = 0;
  presentCd = 0;
  private flightT = 0;
  releaseCd = 0;
  private windupT = 0;
  kickCd = 0;
  /** Damage the shield has soaked toward the next release. */
  stored = 0;

  /** The shield soaked `n` damage. */
  absorb(n: number): void {
    if (!(n > 0)) return;
    this.stored = Math.min(PAKO_ABILITIES.release.capacity, this.stored + n);
  }

  /** 0..1 toward a release. */
  get charge01(): number {
    return this.stored / PAKO_ABILITIES.release.capacity;
  }

  /** 0..1 through the wind-up (0 when not winding up). */
  get windup01(): number {
    return this.windupT > 0 ? 1 - this.windupT / PAKO_ABILITIES.release.windup : 0;
  }

  get gesturing(): boolean {
    return this.gestureT > 0;
  }

  get taunting(): boolean {
    return this.tauntLeft > 0;
  }

  reset(): void {
    this.tauntCd = this.gestureT = this.tauntLeft = 0;
    this.presentCd = this.flightT = 0;
    this.releaseCd = this.windupT = 0;
    this.kickCd = 0;
    this.stored = 0;
  }

  step(i: AbilityInput): AbilityEvent[] {
    const out: AbilityEvent[] = [];
    const dt = Number.isFinite(i.dt) && i.dt > 0 ? i.dt : 0;
    const A = PAKO_ABILITIES;
    this.tauntCd = Math.max(0, this.tauntCd - dt);
    this.presentCd = Math.max(0, this.presentCd - dt);
    this.releaseCd = Math.max(0, this.releaseCd - dt);
    this.kickCd = Math.max(0, this.kickCd - dt);

    // a gift already in the air still lands, whatever happens to PAKO
    if (this.flightT > 0) {
      this.flightT -= dt;
      if (this.flightT <= 0) {
        this.flightT = 0;
        if (!i.chagyDead) out.push({ kind: 'presentLand', heal: A.present.heal, stunRadius: A.present.stunRadius, stun: A.present.stun });
      }
    }
    if (this.tauntLeft > 0) {
      this.tauntLeft -= dt;
      if (this.tauntLeft <= 0 || !i.active) { this.tauntLeft = 0; out.push({ kind: 'tauntEnd' }); }
    }
    if (!i.active || i.seated) {
      // downed, gone or climbing into a seat: gestures and wind-ups are cut short (the stored
      // charge is kept). A seated PAKO can still throw the present, below.
      this.gestureT = 0;
      this.windupT = 0;
    }
    if (!i.active) return out;

    if (this.gestureT > 0) {
      this.gestureT -= dt;
      if (this.gestureT <= 0) {
        this.gestureT = 0;
        this.tauntLeft = A.taunt.duration;
        out.push({ kind: 'taunt', duration: A.taunt.duration, radius: A.taunt.radius });
      }
    }
    if (this.windupT > 0) {
      this.windupT -= dt;
      if (this.windupT <= 0) {
        this.windupT = 0;
        this.stored = 0;
        this.releaseCd = A.release.cooldown;
        out.push({ kind: 'release', radius: A.release.radius });
      }
    }

    // the present comes first: CHAGY is about to go down
    if (this.presentCd <= 0 && this.flightT <= 0 && !i.chagyDead && i.chagyHp01 < A.present.hpBelow && i.chagyDistance <= A.present.range) {
      this.presentCd = A.present.cooldown;
      this.flightT = A.present.flight;
      out.push({ kind: 'presentThrow', flight: A.present.flight });
    }
    if (i.seated) return out;
    const busy = this.gestureT > 0 || this.windupT > 0;
    if (!busy && this.stored >= A.release.capacity && this.releaseCd <= 0 && i.enemiesInBlast > 0) {
      this.windupT = A.release.windup;
      out.push({ kind: 'windup', duration: A.release.windup });
    } else if (!busy && this.tauntCd <= 0 && this.tauntLeft <= 0 && i.enemiesNear >= A.taunt.minEnemies) {
      this.tauntCd = A.taunt.cooldown;
      this.gestureT = A.taunt.gesture;
      out.push({ kind: 'tauntGesture' });
    } else if (!busy && this.kickCd <= 0 && i.nearestEnemy <= A.kick.range) {
      this.kickCd = A.kick.cooldown;
      out.push({ kind: 'kick', damage: A.kick.damage, range: A.kick.range });
    }
    return out;
  }
}

/** Release damage at distance `d` from PAKO: full at the centre, `edgeFactor` at the rim, 0 beyond. */
export function releaseDamage(d: number): number {
  const R = PAKO_ABILITIES.release;
  if (!(d >= 0) || d > R.radius) return 0;
  return R.maxDamage * (1 - (1 - R.edgeFactor) * (d / R.radius));
}

/** PAKO's ability damage never finishes an enemy: it stops at 1 health. */
export function capAllyDamage(hp: number, dmg: number): number {
  if (!(dmg > 0) || !(hp > 1)) return 0;
  return Math.min(dmg, hp - 1);
}
