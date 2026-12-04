/** Tunable numbers for a companion squirrel. Shared by every variant; see squirrelVariants.ts
 *  for per-variant overrides (health, speed). Kept separate from companion.ts so numbers can
 *  be tuned without touching the state machine. */
export interface CompanionConfig {
  /** Metres: the follower tries to stay between these two distances from the player. */
  followMin: number;
  followMax: number;
  /** Metres: how close an enemy must be before the companion will engage it. */
  attackRange: number;
  /** Seconds between Zap Drone shots. */
  attackCooldown: number;
  /** Seconds between Hack Pulse casts. */
  hackCooldown: number;
  /** Seconds a standard target is stunned by Hack Pulse. */
  hackStun: number;
  /** Seconds a boss/mini-boss target is stunned by Hack Pulse (shorter, see H2). */
  hackStunBoss: number;
  /** Seconds the companion stays in REBOOT after health reaches zero. */
  rebootTime: number;
  maxHealth: number;
}

export const DEFAULT_COMPANION_CONFIG: CompanionConfig = {
  followMin: 2,
  followMax: 4,
  attackRange: 14,
  attackCooldown: 1.4,
  hackCooldown: 6,
  hackStun: 3,
  hackStunBoss: 1.2,
  rebootTime: 5,
  maxHealth: 60,
};
