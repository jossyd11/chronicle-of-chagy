import * as THREE from 'three';
import type { Heightfield } from '../../core/terrain';
import { RIPPLE, RippleField, WakeEmitter, waterAt, waterLayout, type WaterLayout } from '../../core/water';
import { WATER_MAX, type WaterTier } from '../qualityConfig';
import { buildFalls } from './falls';
import { buildPool } from './pool';
import { buildStream } from './stream';
import { WaterParticles } from './waterParticles';
import { markLate } from './refraction';
import { createSurfaceUniforms, writeRipples, type SurfaceUniforms } from './waterSurface';
import { applyWaterLook, createWaterUniforms, type WaterLook, type WaterUniforms } from './waterShared';

export type { WaterLook } from './waterShared';
export { createWaterLook } from './waterShared';

/** What `wade` reports back, for the wading sound. */
export interface WadeState {
  inWater: boolean;
  depth: number;
  speed: number;
}

/**
 * The Mesa's water (requirement T5): the plateau stream, the layered waterfall rolling over the
 * lip on its real ballistic arc, the plunge pool, and spray, foam, rings and mist at the base.
 * Gameplay throws water around with `splash()` (dives, landings) and `wade()` (moving through it).
 *
 * Draw calls: falls 1, pool 1, stream 1, particles 1 (particles skipped beyond 80 m).
 * Everything sits on the late layer so the high tier can refract the scene behind it.
 */
export class MesaWater {
  readonly group = new THREE.Group();
  readonly layout: WaterLayout;
  /** Where the falls hit the pool. */
  readonly impact = new THREE.Vector3();
  /** Pool centre and radius, and its surface height. */
  readonly pool: { x: number; z: number; r: number; y: number };
  /** Spray and mist are simulated and drawn only within this distance of the falls (m). */
  static readonly PARTICLE_RANGE = 80;
  private readonly shared: WaterUniforms;
  private readonly surface: SurfaceUniforms;
  private readonly ripples = new RippleField();
  private readonly packed = new Float32Array(RIPPLE.max * 4);
  private readonly wake = new WakeEmitter();
  private readonly particles: WaterParticles;
  private falls: THREE.Mesh;
  private poolMesh: THREE.Mesh;
  private streamMesh: THREE.Mesh;
  private tier: WaterTier;
  private now = 0;
  private bigDrops = 0;

  constructor(private readonly hf: Heightfield, tier: WaterTier, private readonly terrain: Record<string, THREE.IUniform>) {
    this.layout = waterLayout(hf);
    const L = this.layout;
    this.impact.set(L.impact.x, L.impact.y, L.impact.z);
    this.pool = { ...L.pool };
    this.shared = createWaterUniforms();
    this.surface = createSurfaceUniforms(L.impact, L.pool.y);
    this.tier = tier;
    this.falls = this.makeFalls(tier);
    this.poolMesh = this.makePool(tier);
    this.streamMesh = this.makeStream(tier);
    this.particles = new WaterParticles(L, this.shared, (x, z) => hf.heightAt(x, z), WATER_MAX, (x, z, big) => this.onDropLanded(x, z, big));
    this.group.add(this.streamMesh, this.poolMesh, this.falls, this.particles.mesh);
    markLate(this.group);
    this.setQuality(tier, true);
  }

  setQuality(t: WaterTier, force = false): void {
    const prev = this.tier;
    this.tier = t;
    this.particles.setCaps(t);
    this.ripples.setSlots(t.ripples);
    if (force) return;
    if (prev.shells !== t.shells || prev.fallsRows !== t.fallsRows || prev.fallsCols !== t.fallsCols) {
      this.falls = this.swap(this.falls, this.makeFalls(t));
    }
    if (prev.poolSegments !== t.poolSegments || prev.displace !== t.displace || prev.refraction !== t.refraction) {
      this.poolMesh = this.swap(this.poolMesh, this.makePool(t));
    }
    if (prev.refraction !== t.refraction) this.streamMesh = this.swap(this.streamMesh, this.makeStream(t));
  }

  /** prefers-reduced-motion: the pool's swell, chop and impact rings calm down; the stream keeps flowing. */
  setReducedMotion(on: boolean): void {
    this.surface.uMotion.value = on ? 0.4 : 1;
  }

  /** Throws water up from a point on the pool, e.g. a dive: a crown, a column, rings, foam and ripples. */
  splash(x: number, z: number, count: number, power = 1): void {
    this.particles.splash(x, z, count, power);
    this.ripples.add(x, z, Math.min(0.2, 0.05 + power * 0.06), this.now);
    // a second, slower ring behind the first for the big ones
    if (power > 1.4) this.ripples.add(x, z, 0.06 * power, this.now - 0.35);
  }

  /** True if (x, z) is in the pool. */
  inPool(x: number, z: number): boolean {
    return Math.hypot(x - this.pool.x, z - this.pool.z) < this.pool.r;
  }

  /**
   * Something (CHAGY) moving at (x, y, z): leaves a wake of ripples through the pool or stream,
   * and kicks up little splashes when running. Returns whether it is in the water.
   */
  wade(x: number, y: number, z: number, dt: number, onKick?: (size: number) => void): WadeState {
    const w = waterAt(this.layout, this.hf, x, z);
    // only when actually standing in it, not flying over
    const inWater = w !== null && y < w.surface + 0.25;
    this.wake.update(x, z, dt, inWater, (wx, wz, amp, run) => {
      this.ripples.add(wx, wz, amp, this.now);
      if (run && w?.inPool) {
        this.particles.splash(wx, wz, 5, 0.35);
        onKick?.(0.12);
      }
    });
    return { inWater, depth: inWater && w ? w.depth : 0, speed: inWater ? this.wake.speed : 0 };
  }

  update(dt: number, time: number, look: WaterLook): void {
    this.now = time;
    applyWaterLook(this.shared, time, look);
    const s = this.surface;
    s.uRain.value = look.rain;
    s.uSnow.value = look.snow;
    s.uWind.value.set(look.windX, look.windZ, look.windSpeed);
    this.ripples.pack(this.packed, time);
    writeRipples(s, this.packed);
    // spray and mist are sub-pixel from far away: skip them and save the draw call
    const far = Math.hypot(look.focusX - this.impact.x, look.focusZ - this.impact.z) > MesaWater.PARTICLE_RANGE;
    this.bigDrops = 0;
    if (far) this.particles.mesh.visible = false;
    else this.particles.update(dt, look);
  }

  /** A large droplet fell back into the pool: now and then it leaves a real ripple too. */
  private onDropLanded(x: number, z: number, big: boolean): void {
    if (!big || this.bigDrops >= 2) return;
    this.bigDrops++;
    this.ripples.add(x, z, 0.018, this.now);
  }

  private swap(old: THREE.Mesh, next: THREE.Mesh): THREE.Mesh {
    this.group.remove(old);
    old.geometry.dispose();
    (old.material as THREE.Material).dispose();
    markLate(next);
    this.group.add(next);
    return next;
  }

  private makeFalls(t: WaterTier): THREE.Mesh {
    return buildFalls(this.layout, { shells: t.shells, rows: t.fallsRows, cols: t.fallsCols }, this.shared, this.hf);
  }

  private makePool(t: WaterTier): THREE.Mesh {
    return buildPool(this.layout, { segments: t.poolSegments, displace: t.displace, refraction: t.refraction }, this.shared, this.surface, this.terrain);
  }

  private makeStream(t: WaterTier): THREE.Mesh {
    return buildStream(this.layout, t.refraction, this.shared, this.surface, this.terrain);
  }

  dispose(): void {
    for (const m of [this.falls, this.poolMesh, this.streamMesh]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    this.particles.dispose();
  }
}
