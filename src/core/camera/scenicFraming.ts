/**
 * The waterfall shot (pure, no Three.js). Near the plunge pool the follow camera swings round to
 * the north side of the pool and looks south, so the falls stand behind CHAGY and a fight there
 * plays out in front of them. On the Mesa's lip above the falls it frames from the pool side too,
 * but only when that view is clear.
 *
 * It never fights the player:
 *  - it turns at most ~40 degrees a second, easing in and out;
 *  - any hand turn (drag, turn keys, shoulder swap, recenter) hands the view to the player at
 *    once, and the shot stays off until CHAGY has left the falls and a cooldown has passed;
 *  - when CHAGY leaves, it hands back exactly the turn it added (unless the player took over);
 *  - the swing path is checked against big blockers before it starts;
 *  - while movement is held, the controls keep the yaw they had when the hold began, so a held
 *    key or stick never changes direction under the swing (see `inputYaw`).
 * The game freezes it (`hold`) while sniping, driving fast, downed, in a cinematic moment or rift
 * slow-time, and turns it off entirely under reduced motion or the settings switch.
 * Tested in tests/scenicFraming.test.ts.
 */
import { MESA, WATERFALL } from '../worldConsts';
import { clamp } from '../math';

export const SCENIC = {
  /** Plunge pool centre: the shot engages within `enterR` of it and lets go beyond `exitR`. */
  pool: { x: WATERFALL.x, z: WATERFALL.z - 8 },
  enterR: 15,
  exitR: 19,
  /** On the plateau, just behind the lip of the falls. */
  lip: { x: WATERFALL.x, z: WATERFALL.z + 5 },
  lipEnterR: 9,
  lipExitR: 12,
  /** Feet at least this high counts as on the plateau (m). */
  lipMinY: MESA.h - 2,
  /** Camera yaw of the shot: lens north of CHAGY, looking south at the falls. */
  yaw: Math.PI,
  /** Swing speed cap (rad/s, about 40 degrees a second) and its acceleration (rad/s^2). */
  maxRate: 0.7,
  accel: 1.6,
  /** Seconds after a hand turn before the shot may engage again (CHAGY must also leave first). */
  cooldown: 6,
  /** How many points along the swing are checked before it starts. */
  pathSamples: 4,
  /** The shot lets go if its target stays blocked this long (s). */
  blockedGrace: 0.35,
} as const;

/** Shortest signed angle from a to b, in [-pi, pi). */
export function angleTo(a: number, b: number): number {
  const TAU = Math.PI * 2;
  let d = (b - a) % TAU;
  if (d < -Math.PI) d += TAU;
  if (d >= Math.PI) d -= TAU;
  return d;
}

export interface ScenicInput {
  /** CHAGY's position and feet height. */
  x: number;
  z: number;
  y: number;
  dt: number;
  /** The camera's yaw right now (including what this shot has added). */
  yaw: number;
  /** Freeze where it is: sniping, driving fast, downed, a cinematic moment, rift slow-time. */
  hold: boolean;
  /** Off for good: reduced motion or the settings switch. Whatever it added stays with the player. */
  off: boolean;
  /** Movement input is held this frame (keys or stick). */
  moving: boolean;
  /** Whether a camera at this yaw would see CHAGY past every big blocker. */
  clearAt: (yaw: number) => boolean;
}

export class ScenicFraming {
  /** Net yaw this shot has added to the camera and not handed back (rad). */
  applied = 0;
  /** True while the shot wants the camera at `SCENIC.yaw`. */
  active = false;
  /** 0..1, how settled the shot is (1 = facing the falls); for the roar and the HUD. */
  settle = 0;
  private vel = 0;
  private cooldown = 0;
  private suppressed = false;
  private blockedT = 0;
  /** Yaw the shot has added while movement has been held, kept out of the controls. */
  private heldTurn = 0;

  reset(): void {
    this.applied = this.vel = this.cooldown = this.blockedT = this.heldTurn = this.settle = 0;
    this.active = this.suppressed = false;
  }

  /** The player turned the camera by hand: the view is theirs, from this frame on. */
  manual(): void {
    if (this.active || this.applied !== 0) {
      this.suppressed = true;
      this.cooldown = SCENIC.cooldown;
    }
    this.active = false;
    this.applied = this.vel = 0;
    this.settle = 0;
  }

  private inZone(x: number, z: number, y: number, wide: boolean): boolean {
    const S = SCENIC;
    // pool side: in front of the cliff, near the pool
    if (z < WATERFALL.z - 1 && Math.hypot(x - S.pool.x, z - S.pool.z) < (wide ? S.exitR : S.enterR)) return true;
    // on the plateau, behind the lip of the falls
    return y >= S.lipMinY && Math.hypot(x - S.lip.x, z - S.lip.z) < (wide ? S.lipExitR : S.lipEnterR);
  }

  /** Whether every point of the swing from `from` to the shot's yaw is clear. */
  private pathClear(from: number, clearAt: (yaw: number) => boolean): boolean {
    const d = angleTo(from, SCENIC.yaw);
    for (let i = 1; i <= SCENIC.pathSamples; i++) if (!clearAt(from + (d * i) / SCENIC.pathSamples)) return false;
    return true;
  }

  /** Advances one frame and returns the yaw (rad) to add to the camera's orbit this frame. */
  update(inp: ScenicInput): number {
    const dt = Number.isFinite(inp.dt) && inp.dt > 0 ? Math.min(inp.dt, 0.1) : 0;
    if (inp.off) {
      // reduced motion or switched off: nothing moves; what it added belongs to the player now
      this.active = false;
      this.applied = this.vel = this.settle = 0;
      return 0;
    }
    this.cooldown = Math.max(0, this.cooldown - dt);
    const inside = this.inZone(inp.x, inp.z, inp.y, this.active || this.suppressed);
    if (this.suppressed && !inside && this.cooldown <= 0) this.suppressed = false;
    if (!inp.moving) this.heldTurn = 0;
    if (inp.hold) {
      // frozen: no turning, no decisions; the swing picks up again from rest afterwards
      this.vel = 0;
      return 0;
    }
    if (this.active) {
      if (!inside) this.active = false;
      else {
        this.blockedT = inp.clearAt(SCENIC.yaw) ? 0 : this.blockedT + dt;
        if (this.blockedT > SCENIC.blockedGrace) this.active = false;
      }
    } else if (inside && !this.suppressed && this.pathClear(inp.yaw, inp.clearAt)) {
      this.active = true;
      this.blockedT = 0;
    }
    const goal = this.active ? this.applied + angleTo(inp.yaw, SCENIC.yaw) : 0;
    const err = goal - this.applied;
    // a speed that can still stop in time, capped, reached with limited acceleration
    const want = Math.sign(err) * Math.min(SCENIC.maxRate, Math.sqrt(2 * SCENIC.accel * Math.abs(err)));
    const dv = SCENIC.accel * dt;
    this.vel += clamp(want - this.vel, -dv, dv);
    let step = this.vel * dt;
    // land exactly on the goal instead of overshooting it
    if (Math.abs(err) < 1e-3 || (Math.sign(step) === Math.sign(err) && Math.abs(step) >= Math.abs(err))) {
      step = err;
      this.vel = 0;
    }
    this.applied += step;
    if (!this.active && Math.abs(this.applied) < 1e-4) this.applied = 0;
    if (inp.moving) this.heldTurn += step;
    else this.heldTurn = 0;
    const off = Math.abs(angleTo(inp.yaw + step, SCENIC.yaw));
    this.settle = this.active ? clamp(1 - off / 0.6, 0, 1) : 0;
    return step;
  }

  /**
   * The yaw movement input should be rotated by. While a key or stick is held, the turn this
   * shot has made since the hold began is kept out of it, so the direction CHAGY walks never
   * changes under a held input; letting go hands the controls the camera's real yaw again.
   * Hand turns pass straight through.
   */
  inputYaw(camYaw: number, moving: boolean): number {
    if (!moving) { this.heldTurn = 0; return camYaw; }
    return camYaw - this.heldTurn;
  }
}
