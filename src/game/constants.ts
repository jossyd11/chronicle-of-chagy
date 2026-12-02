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

/** Parry: a short window that blocks a hit outright and counters it. */
export const PARRY_WINDOW = 0.25;
export const PARRY_COOLDOWN = 1.6;
export const PARRY_DEBT_RELIEF = 6;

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
