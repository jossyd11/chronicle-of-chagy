/**
 * The companion squirrel's state machine. Pure logic: positions in and out are plain
 * `{x,z}` pairs, no three.js. One instance per active follower; see squad/squadManager.ts
 * for how several of these are run together and rotated in/out of the active set.
 *
 * Rules enforced here (see docs/blueprint-squirrel-arc.md Section 5.2 and C1-C4):
 *  - follows the player, staying between followMin and followMax metres away, until it has
 *    picked up a target worth engaging
 *  - picks its own nearest live target within engageRange (not a single target shared by the
 *    whole squad) and actually moves toward it, closing to melee range or holding at ranged
 *    attack range depending on which abilities the variant has
 *  - attacks on a cooldown: Dash Slash (melee) when close and able, Zap Drone (ranged)
 *    otherwise, never faster than each move's own cooldown
 *  - on health reaching zero, REBOOTs for rebootTime seconds, then always recovers to
 *    FOLLOW/IDLE — never a permanent death
 *  - never touches Time Debt; this module has no reference to it at all
 */
import { clamp, dist, type Vec2 } from '../math';
import type { CompanionConfig } from './companionConfig';

export type CompanionState = 'IDLE' | 'FOLLOW' | 'CHASE' | 'ATTACK' | 'MELEE' | 'HACK' | 'REBOOT';

export interface CompanionInput {
  player: Vec2;
  /** Every live, targetable hostile this companion could choose to engage. The companion picks
   *  its own nearest from this list, so several squad members spread across different targets
   *  instead of dog-piling whatever is nearest the player. */
  enemies: readonly (Vec2 & { id: string })[];
  /** True while the player is asking this companion to actively fight (e.g. squad is active). */
  active: boolean;
  /** True when the player has asked for a Hack Pulse and this companion is the one casting it. */
  wantsHack: boolean;
  /** True if this variant has the Dash Slash (melee) ability. */
  canMelee: boolean;
  /** True if this ally has a ranged attack (Zap Drone, or PAKO's Merc Barrage). */
  canZap: boolean;
  /** The squad's shared focus target (id from `enemies`), if any. A companion prefers it over
   *  its own nearest enemy while it is within engage range, so the squad focus-fires. */
  focusId?: string | null;
  /** The world moves this companion (see allyMotion.ts): `step` decides states, targets and
   *  attacks from the current position but never moves it, and never teleports it. */
  externalMotion?: boolean;
  /** Clear shot at an enemy? When given, a blocked target is not fired at (the cooldown is
   *  kept for when the line clears) and a seen target is preferred over a hidden one. */
  canSee?: (id: string) => boolean;
}

export interface CompanionOutput {
  state: CompanionState;
  position: Vec2;
  health: number;
  /** Set for exactly one tick the frame a Zap Drone shot should fire, naming the target id. */
  fireAt: string | null;
  /** Set for exactly one tick the frame a Dash Slash strike should land, naming the target id. */
  meleeAt: string | null;
  /** Set for exactly one tick the frame a Hack Pulse should fire, naming the target id. */
  hackAt: string | null;
  /** True for exactly one tick when the companion snapped back to the player (for a VFX puff). */
  teleported: boolean;
  /** The enemy it is currently engaging, if any (stable between ticks, not one-shot). */
  targetId: string | null;
}

export class Companion {
  private state: CompanionState = 'IDLE';
  private targetId: string | null = null;
  private position: Vec2;
  private health: number;
  private attackCd = 0;
  private meleeCd = 0;
  private hackCd = 0;
  private rebootT = 0;

  constructor(private readonly config: CompanionConfig, startPosition: Vec2) {
    this.position = { ...startPosition };
    this.health = config.maxHealth;
  }

  getState(): CompanionState {
    return this.state;
  }

  getHealth(): number {
    return this.health;
  }

  /** Seconds left before a downed companion is back up (0 when it is not rebooting). */
  getRebootRemaining(): number {
    return this.state === 'REBOOT' ? this.rebootT : 0;
  }

  getPosition(): Vec2 {
    return { ...this.position };
  }

  /** Moves the companion to where the world allowed it to go (colliders, terrain). Non-finite
   *  input is ignored. */
  setPosition(p: Vec2): void {
    if (Number.isFinite(p.x) && Number.isFinite(p.z)) this.position = { x: p.x, z: p.z };
  }

  /** Apply damage. Never drops health below zero; triggers REBOOT, never permanent death (C3). */
  takeDamage(amount: number): void {
    if (this.state === 'REBOOT') return;
    this.health = Math.max(0, this.health - Math.max(0, amount));
    if (this.health <= 0) {
      this.state = 'REBOOT';
      this.rebootT = this.config.rebootTime;
    }
  }

  private nearestEnemy(input: CompanionInput): (Vec2 & { id: string }) | null {
    if (input.focusId) {
      const focus = input.enemies.find((e) => e.id === input.focusId);
      if (focus && dist(this.position, focus) <= this.config.engageRange) return focus;
    }
    let best: (Vec2 & { id: string }) | null = null;
    let bestScore = Infinity;
    for (const e of input.enemies) {
      const d = dist(this.position, e);
      if (d > this.config.engageRange) continue;
      // stick with the current target unless another is clearly better (no flip-flopping
      // between two equally close robots), and prefer one it can actually shoot
      let score = d;
      if (e.id === this.targetId) score *= 0.7;
      if (input.canSee && !input.canSee(e.id)) score += 8;
      if (score < bestScore) { bestScore = score; best = e; }
    }
    return best;
  }

  /** Move a fraction of the remaining distance toward `target`, at `speed` m/s. */
  private moveToward(target: Vec2, speed: number, dt: number): void {
    const d = dist(this.position, target);
    if (d < 0.001) return;
    const step = Math.min(d, speed * dt);
    this.position = {
      x: this.position.x + ((target.x - this.position.x) / d) * step,
      z: this.position.z + ((target.z - this.position.z) / d) * step,
    };
  }

  step(input: CompanionInput, dt: number): CompanionOutput {
    this.attackCd = Math.max(0, this.attackCd - dt);
    this.meleeCd = Math.max(0, this.meleeCd - dt);
    this.hackCd = Math.max(0, this.hackCd - dt);

    let fireAt: string | null = null;
    let meleeAt: string | null = null;
    let hackAt: string | null = null;
    let teleported = false;

    if (this.state === 'REBOOT') {
      this.rebootT = Math.max(0, this.rebootT - dt);
      if (this.rebootT <= 0) {
        this.health = this.config.maxHealth;
        this.state = input.active ? 'FOLLOW' : 'IDLE';
      }
    } else if (!input.active) {
      this.state = 'IDLE';
      this.targetId = null;
    } else {
      // left far behind (stuck, or the player outran it): snap back rather than trail forever
      if (!input.externalMotion && dist(this.position, input.player) > this.config.teleportDistance) {
        this.position = { x: input.player.x + this.config.followMax * 0.75, z: input.player.z };
        teleported = true;
      }
      const enemy = this.nearestEnemy(input);
      this.targetId = enemy?.id ?? null;
      const ext = input.externalMotion === true;

      if (!enemy) {
        // no target: leash to the player, staying within [followMin, followMax]. Closing the
        // gap is capped at moveSpeed, but never steps past followMax itself — otherwise a
        // companion starting far away overshoots the boundary by its last frame's travel
        // distance instead of settling exactly on it.
        const d = dist(this.position, input.player);
        if (ext) {
          // the world steers it into its formation slot
        } else if (d > this.config.followMax) {
          const target: Vec2 = { x: input.player.x, z: input.player.z };
          const remaining = d - this.config.followMax;
          const step = Math.min(remaining, this.config.moveSpeed * dt);
          this.position = {
            x: this.position.x + ((target.x - this.position.x) / d) * step,
            z: this.position.z + ((target.z - this.position.z) / d) * step,
          };
        } else if (d < this.config.followMin && d > 0.0001) {
          const t = (this.config.followMin - d) / d;
          this.position = {
            x: this.position.x - (input.player.x - this.position.x) * t,
            z: this.position.z - (input.player.z - this.position.z) * t,
          };
        }
        this.state = 'FOLLOW';
      } else {
        const d = dist(this.position, enemy);
        const inMelee = input.canMelee && d <= this.config.meleeRange;
        const inRanged = input.canZap && d <= this.config.attackRange && (!input.canSee || input.canSee(enemy.id));

        // in the real world a Hack Pulse needs the target in range and in sight
        const hackOk = !ext || (d <= this.config.attackRange && (!input.canSee || input.canSee(enemy.id)));
        if (input.wantsHack && this.hackCd <= 0 && hackOk) {
          this.state = 'HACK';
          this.hackCd = this.config.hackCooldown;
          hackAt = enemy.id;
        } else if (inMelee && this.meleeCd <= 0) {
          this.state = 'MELEE';
          this.meleeCd = this.config.meleeCooldown;
          meleeAt = enemy.id;
        } else if (inRanged && this.attackCd <= 0) {
          this.state = 'ATTACK';
          this.attackCd = this.config.attackCooldown;
          fireAt = enemy.id;
        } else {
          // close the distance: melee-only variants push all the way in; ranged variants
          // hold at attackRange rather than walking into melee they cannot use
          const holdAt = input.canZap && !input.canMelee ? this.config.attackRange * 0.85 : 0;
          if (!ext && d > holdAt + 0.3) this.moveToward(enemy, this.config.moveSpeed, dt);
          this.state = 'CHASE';
        }
      }
    }

    return {
      state: this.state,
      position: this.getPosition(),
      health: clamp(this.health, 0, this.config.maxHealth),
      fireAt,
      meleeAt,
      hackAt,
      teleported,
      targetId: this.state === 'REBOOT' ? null : this.targetId,
    };
  }
}
