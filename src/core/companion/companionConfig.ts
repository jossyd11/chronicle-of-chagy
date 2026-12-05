/** Tunable numbers for a companion squirrel. Shared by every variant; see squirrelVariants.ts
 *  for per-variant overrides (health, speed, damage). Kept separate from companion.ts so
 *  numbers can be tuned without touching the state machine. */
export interface CompanionConfig {
  /** Metres: the follower tries to stay between these two distances from the player, but only
   *  while it has no engaged target (see moveSpeed/engageRange: a companion actively fighting
   *  breaks the leash to chase). */
  followMin: number;
  followMax: number;
  /** Metres/second: how fast the companion moves, toward its formation slot or toward a target
   *  it is engaging. Comes from the variant (squirrelVariants.ts `moveSpeed`). */
  moveSpeed: number;
  /** Metres: how far the companion will notice and commit to chasing an enemy. */
  engageRange: number;
  /** Metres: ranged (Zap Drone) attack range; must be in range and have line-of-sight-free
   *  reach for `fireAt` to trigger. */
  attackRange: number;
  /** Metres: melee (Dash Slash) range; shorter than attackRange so a companion closes in. */
  meleeRange: number;
  /** Seconds between Zap Drone shots. */
  attackCooldown: number;
  /** Seconds between Dash Slash strikes. */
  meleeCooldown: number;
  /** Seconds between Hack Pulse casts. */
  hackCooldown: number;
  /** Seconds a standard target is stunned by Hack Pulse. */
  hackStun: number;
  /** Seconds a boss/mini-boss target is stunned by Hack Pulse (shorter, see H2). */
  hackStunBoss: number;
  /** Seconds the companion stays in REBOOT after health reaches zero. */
  rebootTime: number;
  maxHealth: number;
  /** Metres from the player beyond which a follower snaps back to them (it got stuck or left
   *  behind). Never applied while rebooting. */
  teleportDistance: number;
  /** World-space collision/attack-reach radius, sized for the Squirrel's human-scale model
   *  (render config `ALLY_MODELS.squirrel.heightVsChagy`) instead of the old 0.5 m sidekick. */
  radius: number;
}

export const DEFAULT_COMPANION_CONFIG: CompanionConfig = {
  followMin: 2,
  followMax: 4,
  moveSpeed: 5.4,
  engageRange: 20,
  attackRange: 14,
  meleeRange: 2.1,
  attackCooldown: 1.4,
  meleeCooldown: 1.1,
  hackCooldown: 6,
  hackStun: 3,
  hackStunBoss: 1.2,
  // long enough to hurt: a downed ally is out of the fight for a real stretch, and a downed
  // ally with robots standing over it is dragged back into captivity (see Game.onAllyDowned)
  rebootTime: 14,
  maxHealth: 60,
  teleportDistance: 32,
  radius: 0.85,
};
