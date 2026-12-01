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
