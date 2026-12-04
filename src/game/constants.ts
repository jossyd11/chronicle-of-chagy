export const ARENA_RADIUS = 22;
export const PLAYER_RADIUS = 0.5;
export const PLAYER_SPEED = 6.4;
export const PLAYER_MAX_HP = 100;
export const DASH_SPEED = 21;
export const DASH_TIME = 0.2;
export const DASH_COOLDOWN = 1.15;
/** Debt a dash costs. The echo dash that follows costs more. */
export const DASH_DEBT = 3.5;
export const ECHO_DASH_DEBT = 2.5;
export const ECHO_STRIKE_DAMAGE = 38;
export const ECHO_STRIKE_RADIUS = 1.9;
export const ECHO_STRIKE_WINDOW = 0.3;
export const BACKLASH_DAMAGE = 20;

/** Free melee strike: no ammo, short arc, fast, always available. */
export const MELEE_RANGE = 1.9;
export const MELEE_HALF_ANGLE = 0.95;
export const MELEE_DAMAGE = 18;
export const MELEE_COOLDOWN = 0.5;
export const MELEE_ANIM_TIME = 0.22;

/** Punch: a second, faster hand strike. Shorter reach and a tighter arc than the melee swing
 *  so it reads as a quick jab rather than the same move twice, with its own cooldown so the
 *  two can be alternated for a faster combined rate of attacks than either alone. */
export const PUNCH_RANGE = 1.5;
export const PUNCH_HALF_ANGLE = 0.6;
export const PUNCH_DAMAGE = 11;
export const PUNCH_COOLDOWN = 0.32;
export const PUNCH_ANIM_TIME = 0.16;

/** Boost-hop: a short airborne burst (the "fly-like" ability) — a forward+upward leap that
 *  carries CHAGY clear of ground hazards and over short gaps, then lands under his own weight.
 *  Grants the same dash-style invulnerability window as a dash so a desperate hop out of a
 *  telegraphed hit can also land a Phase. */
export const BOOST_HOP_TIME = 0.6;
export const BOOST_HOP_HEIGHT = 2.6;
export const BOOST_HOP_SPEED = 11;
export const BOOST_HOP_COOLDOWN = 2.2;
export const BOOST_HOP_DEBT = 4;

/** Visor charge shot: hold to charge a beam behind an eye-covering visor, release to fire.
 *  Fully charged, it hits far harder than the equipped weapon's own beam, as a cost for the
 *  hold-still commitment and its own long cooldown; a quick tap still fires a weak shot so the
 *  button is never a dead press. */
export const VISOR_CHARGE_TIME = 1.1;
export const VISOR_MIN_DAMAGE = 10;
export const VISOR_MAX_DAMAGE = 70;
export const VISOR_RANGE = 24;
export const VISOR_COOLDOWN = 3.2;
export const VISOR_DEBT = 5;

/** Seated melee from a vehicle: reach from the bike's centre, the arc around the aim, and how much
 *  speed adds to the damage (a strike at full speed hits about twice as hard as one at a standstill). */
export const RIDE_STRIKE_RANGE = 2.9;
export const RIDE_STRIKE_HALF_ANGLE = 1.0;
export const RIDE_STRIKE_SPEED_BONUS = 0.9;

/** Jump and levitate: combat payoffs. (Height, meter and timings live in core/movement/airMovement.ts.) */
export const POUND_RADIUS = 3.4;
export const POUND_DAMAGE = 18;
/** A melee swing thrown from the air hits harder and reaches a little further. */
export const AIR_MELEE_DAMAGE_MULT = 1.4;
export const AIR_MELEE_RANGE_BONUS = 0.4;

/** Squirrel melee (Dash Slash): close range, a fast lunge-strike. */
export const SQUIRREL_MELEE_RANGE = 2.1;
export const SQUIRREL_MELEE_DAMAGE = 16;
export const SQUIRREL_MELEE_COOLDOWN = 1.1;
/** Squirrel ranged (Zap Drone): longer cooldown than CHAGY's beam, scaled by variant below. */
export const SQUIRREL_ZAP_DAMAGE = 14;

export interface Circle {
  x: number;
  z: number;
  r: number;
}

/** Fallen ruin pillars. They block movement and shots. */
export const PILLARS: Circle[] = [
  { x: 9, z: -4, r: 1.1 },
  { x: -9.5, z: -3, r: 1.1 },
  { x: 4, z: 9.5, r: 1.1 },
  { x: -5, z: 10, r: 1.1 },
  { x: 0, z: -11.5, r: 1.3 },
  { x: 14, z: 7, r: 1.0 },
  { x: -14.5, z: 6.5, r: 1.0 },
];

/** Where the shatterable glass spires stand. */
export const SPIRES: { x: number; z: number }[] = [
  { x: -5, z: -6 },
  { x: 6.5, z: -6.5 },
  { x: -14, z: -10 },
  { x: 14, z: -11 },
  { x: 1, z: 6.5 },
];

/** Secret slices of pizza (Pizzarophuges easter eggs). Five of these are chosen each run. */
export const PIZZA_SPOTS: { x: number; z: number }[] = [
  { x: -19, z: -4 }, { x: 19, z: -3 }, { x: -3, z: -19 }, { x: 8, z: -18 }, { x: -12, z: 14 },
  { x: 15, z: 13 }, { x: -20, z: 6 }, { x: 0, z: 19.5 }, { x: 10, z: -9 }, { x: -9.5, z: -9.5 },
  { x: 16.5, z: -14 }, { x: -17, z: -13 },
];
