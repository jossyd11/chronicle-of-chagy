/**
 * Owns every freed squirrel (the roster, unbounded) and the subset actually fighting at once
 * (capped by quality tier). See docs/blueprint-squirrel-arc.md Addendum A.5 and S3-S6.
 *
 * Pure logic: `Companion` instances live here, but anything position-related is plain
 * `{x,z}`. The render layer reads `getActiveFollowers()` each frame to know who to draw and
 * where to put them (this module hands out formation slot offsets; render applies them to
 * the player's actual world position/heading).
 */
import type { Vec2 } from '../math';
import { Companion, type CompanionInput, type CompanionOutput } from '../companion/companion';
import { DEFAULT_COMPANION_CONFIG } from '../companion/companionConfig';
import { ALLIES, hasMelee, hasRanged } from '../allies/allyDefinitions';
import type { AllyId } from '../allies/allyTypes';

export type QualityTier = 'low' | 'medium' | 'high';

export const MAX_ACTIVE_FOLLOWERS: Record<QualityTier, number> = { low: 2, medium: 3, high: 4 };

export interface RosterMember {
  readonly rosterId: string;
  readonly variantId: AllyId;
  readonly companion: Companion;
  /** True while this member currently holds one of the capped active-follower slots. */
  active: boolean;
}

/** Loose arc of slot offsets behind/beside the player, in player-local space (x = right,
 *  z = back), so followers never stack on each other or stand in front of the player. */
const FORMATION_SLOTS: Vec2[] = [
  { x: -2.4, z: 2.2 },
  { x: 2.4, z: 2.2 },
  { x: -3.4, z: 3.6 },
  { x: 3.4, z: 3.6 },
];

/** Story allies (thawed, never rolled by the Spawn Director) keep their active slot over squirrels. */
function isPriorityAlly(id: AllyId): boolean {
  return ALLIES[id].introSequence === 'thaw';
}

export class SquadManager {
  private readonly roster: RosterMember[] = [];
  private nextId = 0;

  constructor(private quality: QualityTier = 'high') {}

  setQuality(q: QualityTier): void {
    this.quality = q;
    this.enforceCap();
  }

  get cap(): number {
    return MAX_ACTIVE_FOLLOWERS[this.quality];
  }

  get freedCount(): number {
    return this.roster.length;
  }

  getRoster(): readonly RosterMember[] {
    return this.roster;
  }

  getActiveFollowers(): readonly RosterMember[] {
    return this.roster.filter((m) => m.active);
  }

  /** Empties the whole roster. Used when a run restarts, so freed squirrels from the
   *  previous run do not persist into the next one. */
  clear(): void {
    this.roster.length = 0;
  }

  /** Add a newly-freed squirrel to the roster (S3). Activates it immediately if there is a
   *  free slot under the cap; otherwise it stays in the roster as an idle reserve. */
  /**
   * Takes a member out of the roster for good: it was recaptured (dragged back into a Rift
   * Cage, or PAKO back into stasis) and has to be freed again as a new member. An idle member
   * is promoted into the slot it leaves. Returns whether it was in the roster.
   */
  remove(rosterId: string): boolean {
    const i = this.roster.findIndex((m) => m.rosterId === rosterId);
    if (i < 0) return false;
    this.roster.splice(i, 1);
    this.promoteIdleIntoFreedSlots();
    return true;
  }

  free(variantId: AllyId, startPosition: Vec2): RosterMember {
    const variant = ALLIES[variantId];
    const config = { ...DEFAULT_COMPANION_CONFIG, maxHealth: variant.maxHealth, moveSpeed: variant.moveSpeed };
    const member: RosterMember = {
      rosterId: `sq-${this.nextId++}`,
      variantId,
      companion: new Companion(config, startPosition),
      active: this.getActiveFollowers().length < this.cap,
    };
    // a story ally (PAKO) always fights: if the squad is full, the newest squirrel stands down
    // to the reserve and makes room, rather than the story ally sitting idle after his thaw
    if (!member.active && isPriorityAlly(variantId)) {
      const bump = [...this.getActiveFollowers()].reverse().find((m) => !isPriorityAlly(m.variantId));
      if (bump) { bump.active = false; member.active = true; }
    }
    this.roster.push(member);
    return member;
  }

  /** World-space collision/attack-reach radius for a roster member, matching the Squirrel's
   *  human-scale model rather than the old fixed sidekick size. */
  radiusOf(_member: RosterMember): number {
    return DEFAULT_COMPANION_CONFIG.radius;
  }

  /** Formation slot offset for an active follower, stable across frames by active-list index
   *  so followers do not visually swap places as others rotate in and out. */
  formationSlot(member: RosterMember): Vec2 {
    // an ally with a fixed slot (PAKO, front-left) keeps it; everyone else takes an arc slot
    const fixed = ALLIES[member.variantId].formationSlot;
    if (fixed) return fixed;
    const idx = this.getActiveFollowers().indexOf(member);
    return FORMATION_SLOTS[idx % FORMATION_SLOTS.length] ?? FORMATION_SLOTS[0];
  }

  /** Advance every active follower one tick, then rotate in an idle roster member for any
   *  active slot that just went into REBOOT and freed up headroom (S4, S5). Returns each
   *  active member's CompanionOutput for this tick, keyed by rosterId. Each companion picks
   *  its own nearest target out of `enemies` (see companion.ts), so passing the full list
   *  rather than one shared nearest-enemy lets the squad spread across several targets. */
  /**
   * `world` is optional: with it, the game moves every member itself (terrain, colliders,
   * spacing; see companion/allyMotion.ts) and shots need a clear line from that member.
   */
  step(
    playerPos: Vec2,
    enemies: readonly (Vec2 & { id: string })[],
    hackCasterId: string | null,
    dt: number,
    focusId: string | null = null,
    world?: { canSee(member: RosterMember, enemyId: string): boolean },
  ): Map<string, CompanionOutput> {
    this.enforceCap();
    const outputs = new Map<string, CompanionOutput>();
    for (const member of this.roster) {
      // rebooting members still need their timer ticked even while inactive/off-slot, or
      // they would never recover and come back (companion.step is what counts down
      // rebootT); everyone else only ticks while holding an active slot
      const rebooting = member.companion.getState() === 'REBOOT';
      if (!member.active && !rebooting) continue;
      const def = ALLIES[member.variantId];
      const input: CompanionInput = {
        player: playerPos,
        enemies,
        active: member.active,
        wantsHack: member.active && hackCasterId === member.rosterId,
        canMelee: hasMelee(def),
        canZap: hasRanged(def),
        focusId,
        externalMotion: world !== undefined,
        canSee: world ? (id: string) => world.canSee(member, id) : undefined,
      };
      const out = member.companion.step(input, dt);
      if (member.active) outputs.set(member.rosterId, out);
      // S5: a member that just entered REBOOT gives up its active slot so an idle roster
      // member can be rotated into the fight. It silently rejoins the idle pool and will be
      // re-promoted like any other idle member once it recovers and a slot is free.
      if (out.state === 'REBOOT') member.active = false;
    }
    this.promoteIdleIntoFreedSlots();
    return outputs;
  }

  /** Active followers never exceed the cap (S4): if the cap shrinks (e.g. a quality drop),
   *  deactivate the newest active members first, keeping the longest-serving ones fighting. */
  private enforceCap(): void {
    const active = this.getActiveFollowers();
    let excess = active.length - this.cap;
    if (excess <= 0) return;
    // newest first, but a story ally (PAKO) is the last to stand down
    const order = [...active].reverse().sort((a, b) => Number(isPriorityAlly(a.variantId)) - Number(isPriorityAlly(b.variantId)));
    for (const m of order) {
      if (excess-- <= 0) break;
      m.active = false;
    }
  }

  /** Fill any open active slot with the next idle roster member (S5). A member whose
   *  companion just entered REBOOT releases its slot in `step()` above; it rejoins the idle
   *  pool and recovers there, exactly like `Companion.step` already guarantees (C3) — once
   *  its reboot timer ends it is just another idle member available for promotion. */
  private promoteIdleIntoFreedSlots(): void {
    let freeSlots = this.cap - this.getActiveFollowers().length;
    if (freeSlots <= 0) return;
    for (const member of this.roster) {
      if (freeSlots <= 0) break;
      // skip members currently rebooting: they are inactive but not available to fight yet,
      // only a genuinely idle (fully recovered, never-activated, or stood-down) member counts
      if (!member.active && member.companion.getState() !== 'REBOOT') {
        member.active = true;
        freeSlots--;
      }
    }
  }
}
