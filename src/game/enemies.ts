import * as THREE from 'three';
import type { EnemyKind } from '../core/waves';
import type { Rng } from '../core/rng';
import { buildEnemyModel, type EnemyModel } from '../render/enemyModels';
import type { Fx } from '../render/fx';
import type { AudioEngine } from '../audio/AudioEngine';
import { clamp, damp } from '../core/math';
import { WORLD_HALF } from '../core/map';

/** How close the player must come before a patrol notices them, per kind. */
export const AGGRO: Record<EnemyKind, number> = { scrapper: 20, drone: 28, brute: 22, maru: 40 };
/** Past this distance a hunter loses interest and goes back to patrolling. */
export const LEASH = 70;

export interface EnemyStats {
  hp: number;
  radius: number;
  speed: number;
  score: number;
  hover: number;
}

export const ENEMY_STATS: Record<EnemyKind, EnemyStats> = {
  scrapper: { hp: 30, radius: 0.6, speed: 4.2, score: 100, hover: 0 },
  drone: { hp: 22, radius: 0.55, speed: 4.4, score: 150, hover: 2.6 },
  brute: { hp: 170, radius: 1.25, speed: 2.4, score: 400, hover: 0 },
  maru: { hp: 1100, radius: 1.7, speed: 3.0, score: 5000, hover: 0.2 },
};

export const SPAWN_TIME = 0.8;
const RED = 0xff3b5c;

/** What an enemy may ask of the world. Keeps AI free of Game internals. */
export interface EnemyContext {
  player: { x: number; z: number };
  time: number;
  rng: Rng;
  fx: Fx;
  audio: AudioEngine;
  fireBullet(x: number, z: number, dir: number, speed: number, damage: number, debt: number, color?: number): void;
  damagePlayer(damage: number, debt: number, fromX: number, fromZ: number, knock: number): void;
  spawn(kind: EnemyKind, x: number, z: number): void;
  announce(title: string, sub: string): void;
  shake(amount: number): void;
  playerDistanceTo(x: number, z: number): number;
}

export class Enemy {
  readonly stats: EnemyStats;
  readonly model: EnemyModel;
  readonly group = new THREE.Group();
  x: number;
  z: number;
  kx = 0;
  kz = 0;
  hp: number;
  readonly maxHp: number;
  facing = 0;
  age = 0;
  cd: number;
  windup = 0;
  windupMax = 1;
  stun = 0;
  flash = 0;
  invuln = 0;
  dead = false;
  moving = 0;
  gait = 0;
  stagger = 0;
  lean = 0;
  strafe: number;
  phase = 1;
  t1 = 2.5;
  t2 = 8;
  t3 = 6;
  burst = 0;
  spiral = 0;
  pending: 'ring' | 'slam' | 'fan' | null = null;
  /** Free-roam: patrols wander near home until the player is close or they are shot. */
  mode: 'patrol' | 'hunt' = 'patrol';
  homeX: number;
  homeZ: number;
  wx: number;
  wz: number;
  wanderT = 0;

  constructor(readonly kind: EnemyKind, x: number, z: number, hpScale: number, rng: Rng) {
    this.stats = ENEMY_STATS[kind];
    this.x = x;
    this.z = z;
    this.homeX = this.wx = x;
    this.homeZ = this.wz = z;
    this.maxHp = this.stats.hp * (kind === 'maru' ? 1 : hpScale);
    this.hp = this.maxHp;
    this.cd = 0.6 + rng.next();
    this.strafe = rng.chance(0.5) ? 1 : -1;
    this.model = buildEnemyModel(kind);
    this.group.add(this.model.group);
    this.group.position.set(x, this.stats.hover, z);
  }

  get spawning(): boolean {
    return this.age < SPAWN_TIME;
  }

  get radius(): number {
    return this.stats.radius;
  }

  applyFlash(): void {
    for (const f of this.model.flashMats) {
      f.mat.emissive.copy(f.color).lerp(new THREE.Color(1, 1, 1), this.flash);
      f.mat.emissiveIntensity = f.intensity + this.flash * 2.2;
    }
  }
}

function angleTo(ax: number, az: number, bx: number, bz: number): number {
  return Math.atan2(bx - ax, bz - az);
}

export function updateEnemy(e: Enemy, c: EnemyContext, dt: number): void {
  e.age += dt;
  e.flash = Math.max(0, e.flash - dt * 6);
  e.invuln = Math.max(0, e.invuln - dt);

  // knockback always applies
  e.x += e.kx * dt;
  e.z += e.kz * dt;
  const kd = Math.exp(-7 * dt);
  e.kx *= kd;
  e.kz *= kd;

  const sp = clamp(e.age / SPAWN_TIME, 0, 1);
  const px = c.player.x;
  const pz = c.player.z;
  const dx = px - e.x;
  const dz = pz - e.z;
  const d = Math.hypot(dx, dz) || 0.0001;
  let mvx = 0;
  let mvz = 0;
  let speedMul = 1;

  if (e.spawning) {
    e.group.scale.setScalar(0.2 + 0.8 * sp);
    e.moving = 0;
  } else if (e.stun > 0) {
    e.stun -= dt;
    e.moving = 0;
    e.group.scale.setScalar(1);
  } else {
    e.group.scale.setScalar(1);
    e.cd -= dt;
    if (e.mode === 'patrol' && d < AGGRO[e.kind]) e.mode = 'hunt';
    else if (e.mode === 'hunt' && d > LEASH && e.kind !== 'maru') e.mode = 'patrol';
    switch ((e.mode === 'patrol' ? 'patrol' : e.kind) as EnemyKind | 'patrol') {
      case 'patrol': {
        e.wanderT -= dt;
        const wd = Math.hypot(e.wx - e.x, e.wz - e.z);
        if (e.wanderT <= 0 || wd < 0.7) {
          const a = c.rng.next() * Math.PI * 2;
          const r = 2 + c.rng.next() * 8;
          e.wx = e.homeX + Math.cos(a) * r;
          e.wz = e.homeZ + Math.sin(a) * r;
          e.wanderT = 2.5 + c.rng.next() * 4;
        }
        mvx = (e.wx - e.x) / (wd || 1);
        mvz = (e.wz - e.z) / (wd || 1);
        speedMul = e.kind === 'drone' ? 0.5 : 0.34;
        break;
      }
      case 'scrapper': {
        if (e.windup > 0) {
          e.windup -= dt;
          speedMul = 0;
          if (e.windup <= 0) {
            // lunge
            e.kx += (dx / d) * 9;
            e.kz += (dz / d) * 9;
            if (d < 2.0) c.damagePlayer(10, 0, e.x, e.z, 5);
            c.fx.burst(e.x, 0.8, e.z, RED, 6, 4, 0.3, 0.16);
          }
        } else {
          // weave slightly so a crowd does not collapse into a line
          const weave = Math.sin(c.time * 2.3 + e.strafe * 2) * 0.45;
          mvx = dx / d + (-dz / d) * weave;
          mvz = dz / d + (dx / d) * weave;
          if (d < 1.9 && e.cd <= 0) {
            e.windup = 0.38;
            e.windupMax = 0.38;
            e.cd = 1.3;
          }
        }
        break;
      }
      case 'drone': {
        const want = 9;
        const radial = d > want + 2 ? 1 : d < want - 2 ? -1.2 : 0;
        if (Math.sin(c.time * 0.7 + e.age) > 0.97) e.strafe *= -1;
        mvx = (dx / d) * radial + (-dz / d) * e.strafe * 0.8;
        mvz = (dz / d) * radial + (dx / d) * e.strafe * 0.8;
        if (e.windup > 0) {
          e.windup -= dt;
          speedMul = 0.3;
          if (e.windup <= 0) {
            c.fireBullet(e.x, e.z, angleTo(e.x, e.z, px, pz), 13, 8, 0, RED);
            c.audio.shoot('pistol', true);
          }
        } else if (e.cd <= 0 && d < 20) {
          e.windup = 0.5;
          e.windupMax = 0.5;
          e.cd = 2.2 + c.rng.next() * 1.2;
        }
        break;
      }
      case 'brute': {
        if (e.windup > 0) {
          e.windup -= dt;
          speedMul = 0;
          if (e.windup <= 0) {
            const R = 3.8;
            c.fx.ring(e.x, e.z, RED, R, 0.45);
            c.fx.burst(e.x, 0.3, e.z, 0xffb347, 26, 9, 0.6, 0.3);
            c.audio.slam();
            c.shake(0.55);
            if (c.playerDistanceTo(e.x, e.z) < R) c.damagePlayer(24, 0, e.x, e.z, 11);
          }
        } else {
          mvx = dx / d;
          mvz = dz / d;
          if (d < 3.4 && e.cd <= 0) {
            e.windup = 0.95;
            e.windupMax = 0.95;
            e.cd = 3;
            c.fx.telegraph(e.x, e.z, 3.8, 0.95);
            c.audio.telegraph();
          }
        }
        break;
      }
      case 'maru':
        speedMul = updateMaru(e, c, dt, dx, dz, d, px, pz);
        mvx = e.windup > 0 ? 0 : dx / d;
        mvz = e.windup > 0 ? 0 : dz / d;
        if (d < 5.5 && e.phase < 3) { mvx = -mvx * 0.3; mvz = -mvz * 0.3; }
        break;
    }
    // steer
    const len = Math.hypot(mvx, mvz);
    if (len > 0.001) {
      const speed = e.stats.speed * speedMul * (1 + (e.kind === 'maru' ? (e.phase - 1) * 0.22 : 0));
      e.x += (mvx / len) * speed * dt;
      e.z += (mvz / len) * speed * dt;
      e.moving = damp(8, dt) * 1 + e.moving * (1 - damp(8, dt));
    } else {
      e.moving *= 1 - damp(8, dt);
    }
  }

  // stay inside the arena (flyers may drift a bit past the rim)
  const lim = WORLD_HALF - 1;
  e.x = clamp(e.x, -lim, lim);
  e.z = clamp(e.z, -lim, lim);

  // face the player (smoothly), or where a patrol is heading
  const target = e.mode === 'patrol' && Math.hypot(mvx, mvz) > 0.001 && e.stun <= 0 ? Math.atan2(mvx, mvz) : Math.atan2(dx, dz);
  let diff = target - e.facing;
  diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  e.facing += diff * damp(e.kind === 'brute' ? 4 : 9, dt);

  const hover = e.stats.hover + (e.kind === 'drone' || e.kind === 'maru' ? Math.sin(c.time * 2 + e.x) * 0.15 : 0);
  e.group.position.set(e.x, hover, e.z);
  e.group.rotation.y = e.facing;
  const windup01 = e.windup > 0 ? 1 - e.windup / e.windupMax : 0;

  // gait advances with movement, never with position; lean into travel; flinch when hit
  const cadence = e.kind === 'scrapper' ? 10 : e.kind === 'brute' ? 5.2 : 3;
  e.gait += dt * cadence * e.moving;
  e.stagger = Math.max(0, e.stagger - dt * 6);
  const leanTarget = (e.kind === 'drone' ? 0.3 : e.kind === 'scrapper' ? 0.17 : e.kind === 'brute' ? 0.08 : 0.1) * e.moving - windup01 * (e.kind === 'brute' ? 0.12 : 0.05);
  e.lean += (leanTarget - e.lean) * damp(9, dt);
  const flinch = e.stagger * (e.kind === 'brute' ? 0.18 : e.kind === 'maru' ? 0.08 : 0.45);
  e.model.group.rotation.x = e.lean - flinch;
  e.model.group.rotation.z = e.kind === 'drone' ? -e.strafe * 0.22 * e.moving + Math.sin(c.time * 1.7 + e.x) * 0.03 : 0;
  e.model.animate(c.time, e.moving, windup01, e.gait);
  e.applyFlash();
}

/** MARU: three phases, each adds a pattern. Returns a speed multiplier. */
function updateMaru(e: Enemy, c: EnemyContext, dt: number, dx: number, dz: number, d: number, px: number, pz: number): number {
  const ratio = e.hp / e.maxHp;
  const phase = ratio > 0.66 ? 1 : ratio > 0.33 ? 2 : 3;
  if (phase !== e.phase) {
    e.phase = phase;
    e.invuln = 1.8;
    e.windup = 0;
    e.pending = null;
    c.audio.bossPhase();
    c.shake(0.8);
    c.fx.ring(e.x, e.z, RED, 14, 0.9);
    c.fx.burst(e.x, 2, e.z, RED, 60, 12, 1, 0.4);
    c.announce(phase === 2 ? 'MARU HUNTS' : 'MARU UNBOUND', phase === 2 ? 'The hunters answer the signal.' : 'Time itself is breaking.');
    if (phase === 2) for (let i = 0; i < 3; i++) c.spawn('scrapper', e.x + Math.cos(i * 2.1) * 4, e.z + Math.sin(i * 2.1) * 4);
    e.t1 = 2.2;
  }

  e.t1 -= dt;
  e.t2 -= dt;
  e.t3 -= dt;

  if (e.windup > 0) {
    e.windup -= dt;
    if (e.windup <= 0 && e.pending) {
      const p = e.pending;
      e.pending = null;
      if (p === 'ring') {
        const n = 14 + phase * 2;
        const off = c.rng.next() * 6.28;
        for (let i = 0; i < n; i++) c.fireBullet(e.x, e.z, off + (i / n) * Math.PI * 2, 8.5, 8, 3, RED);
        c.fx.ring(e.x, e.z, RED, 5, 0.5);
        c.audio.shoot('scatter', true);
      } else if (p === 'fan') {
        const base = angleTo(e.x, e.z, px, pz);
        for (let i = -2; i <= 2; i++) c.fireBullet(e.x, e.z, base + i * 0.17, 13, 9, 3, 0xffb347);
        c.audio.shoot('lance', true);
      } else if (p === 'slam') {
        const R = 5;
        c.fx.ring(e.x, e.z, RED, R, 0.5);
        c.fx.burst(e.x, 0.3, e.z, RED, 40, 11, 0.7, 0.35);
        c.audio.slam();
        c.shake(0.7);
        if (c.playerDistanceTo(e.x, e.z) < R) c.damagePlayer(22, 8, e.x, e.z, 13);
      }
    }
    return 0.2;
  }

  // pattern scheduling
  if (e.t1 <= 0) {
    e.pending = 'ring';
    e.windup = 0.85;
    e.windupMax = 0.85;
    e.t1 = phase === 1 ? 4.2 : phase === 2 ? 3.4 : 2.8;
    c.fx.telegraph(e.x, e.z, 5, 0.85);
    c.audio.telegraph();
    return 0.2;
  }
  if (phase >= 2 && e.t2 <= 0) {
    e.pending = 'fan';
    e.windup = 0.5;
    e.windupMax = 0.5;
    e.t2 = phase === 2 ? 5.5 : 4;
    return 0.3;
  }
  if (phase === 2 && e.t3 <= 0) {
    e.t3 = 12;
    c.announce('MARU CALLS', 'Scrap answers.');
    for (let i = 0; i < 3; i++) c.spawn('scrapper', e.x + Math.cos(i * 2.1 + 1) * 4.5, e.z + Math.sin(i * 2.1 + 1) * 4.5);
  }
  if (phase === 3) {
    // spiral stream
    e.spiral += dt * 2.6;
    e.burst -= dt;
    if (e.burst <= 0) {
      e.burst = 0.22;
      if (Math.sin(c.time * 0.9) > -0.25) c.fireBullet(e.x, e.z, e.spiral * 2.2, 9, 7, 2, RED);
    }
    if (e.t3 <= 0) {
      // blink next to the player, then slam
      e.t3 = 6.5;
      const a = c.rng.next() * Math.PI * 2;
      c.fx.burst(e.x, 2, e.z, RED, 30, 8, 0.6, 0.35);
      e.x = clamp(px + Math.cos(a) * 6, -WORLD_HALF + 3, WORLD_HALF - 3);
      e.z = clamp(pz + Math.sin(a) * 6, -WORLD_HALF + 3, WORLD_HALF - 3);
      c.fx.burst(e.x, 2, e.z, RED, 30, 8, 0.6, 0.35);
      e.pending = 'slam';
      e.windup = 0.95;
      e.windupMax = 0.95;
      c.fx.telegraph(e.x, e.z, 5, 0.95);
      c.audio.telegraph();
      return 0;
    }
  }
  void dx; void dz; void d;
  return 1;
}
