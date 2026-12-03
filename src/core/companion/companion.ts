/**
 * The companion squirrel's state machine. Pure logic: positions in and out are plain
 * `{x,z}` pairs, no three.js. One instance per active follower; see squad/squadManager.ts
 * for how several of these are run together and rotated in/out of the active set.
 *
 * Rules enforced here (see docs/blueprint-squirrel-arc.md Section 5.2 and C1-C4):
 *  - follows the player, staying between followMin and followMax metres away
 *  - attacks the nearest enemy in range on a cooldown (never faster than 1/attackCooldown)
 *  - on health reaching zero, REBOOTs for rebootTime seconds, then always recovers to
 *    FOLLOW/IDLE — never a permanent death
 *  - never touches Time Debt; this module has no reference to it at all
 */
import { clamp, dist, type Vec2 } from '../math';
import type { CompanionConfig } from './companionConfig';

export type CompanionState = 'IDLE' | 'FOLLOW' | 'ATTACK' | 'HACK' | 'REBOOT';

export interface CompanionInput {
  player: Vec2;
  /** Nearest hostile in world space, or null if none visible. */
  nearestEnemy: (Vec2 & { id: string }) | null;
  /** True while the player is asking this companion to actively fight (e.g. squad is active). */
  active: boolean;
  /** True when the player has asked for a Hack Pulse and this companion is the one casting it. */
  wantsHack: boolean;
}

export interface CompanionOutput {
  state: CompanionState;
  position: Vec2;
  health: number;
  /** Set for exactly one tick the frame a Zap Drone shot should fire, naming the target id. */
  fireAt: string | null;
  /** Set for exactly one tick the frame a Hack Pulse should fire, naming the target id. */
  hackAt: string | null;
}

export class Companion {
  private state: CompanionState = 'IDLE';
  private position: Vec2;
  private health: number;
  private attackCd = 0;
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

  getPosition(): Vec2 {
    return { ...this.position };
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

  step(input: CompanionInput, dt: number): CompanionOutput {
    this.attackCd = Math.max(0, this.attackCd - dt);
    this.hackCd = Math.max(0, this.hackCd - dt);

    let fireAt: string | null = null;
    let hackAt: string | null = null;

    if (this.state === 'REBOOT') {
      this.rebootT = Math.max(0, this.rebootT - dt);
      if (this.rebootT <= 0) {
        this.health = this.config.maxHealth;
        this.state = input.active ? 'FOLLOW' : 'IDLE';
      }
    } else if (!input.active) {
      this.state = 'IDLE';
    } else {
      // move: stay within [followMin, followMax] of the player along the straight line
      // between current position and the player (formation offsets are applied by the
      // squad layer on top of this before rendering; this is just the leash behaviour)
      const d = dist(this.position, input.player);
      if (d > this.config.followMax) {
        const t = (d - this.config.followMax) / d;
        this.position = {
          x: this.position.x + (input.player.x - this.position.x) * t,
          z: this.position.z + (input.player.z - this.position.z) * t,
        };
      } else if (d < this.config.followMin && d > 0.0001) {
        const t = (this.config.followMin - d) / d;
        this.position = {
          x: this.position.x - (input.player.x - this.position.x) * t,
          z: this.position.z - (input.player.z - this.position.z) * t,
        };
      }

      const enemy = input.nearestEnemy;
      const inRange = enemy && dist(this.position, enemy) <= this.config.attackRange;

      if (input.wantsHack && this.hackCd <= 0 && enemy) {
        this.state = 'HACK';
        this.hackCd = this.config.hackCooldown;
        hackAt = enemy.id;
      } else if (inRange && this.attackCd <= 0) {
        this.state = 'ATTACK';
        this.attackCd = this.config.attackCooldown;
        fireAt = enemy!.id;
      } else {
        this.state = 'FOLLOW';
      }
    }

    return {
      state: this.state,
      position: this.getPosition(),
      health: clamp(this.health, 0, this.config.maxHealth),
      fireAt,
      hackAt,
    };
  }
}
