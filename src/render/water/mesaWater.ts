import * as THREE from 'three';
import type { Heightfield } from '../../core/terrain';
import { waterLayout, type WaterLayout } from '../../core/water';
import { WATER_MAX, type WaterTier } from '../qualityConfig';
import { buildFalls } from './falls';
import { buildPool, buildStream } from './poolStream';
import { WaterParticles } from './waterParticles';
import { applyWaterLook, createWaterUniforms, type WaterLook, type WaterUniforms } from './waterShared';

export type { WaterLook } from './waterShared';
export { createWaterLook } from './waterShared';

/**
 * The Mesa's water (requirement T5): the plateau stream, the layered waterfall rolling over the
 * lip in a real ballistic arc, the plunge pool, and spray, foam, rings and mist at the base.
 * `splash()` lets gameplay throw water around (dives and landings).
 *
 * Draw calls: falls 1, pool 1, stream 1, particles 1 (culled with the Mesa).
 */
export class MesaWater {
  readonly group = new THREE.Group();
  readonly layout: WaterLayout;
  /** Where the falls hit the pool. */
  readonly impact = new THREE.Vector3();
  /** Pool centre and radius, and its surface height. */
  readonly pool: { x: number; z: number; r: number; y: number };
  private readonly shared: WaterUniforms;
  private readonly legacy: THREE.ShaderMaterial[] = [];
  private readonly particles: WaterParticles;
  private falls: THREE.Mesh;
  private tier: WaterTier | null = null;
  private readonly sky = new THREE.Color();
  /** Spray and mist are simulated and drawn only within this distance of the falls (m). */
  static readonly PARTICLE_RANGE = 80;
  private static readonly NIGHT_SKY = new THREE.Color(0.2, 0.25, 0.4);

  constructor(private readonly hf: Heightfield, tier: WaterTier) {
    this.layout = waterLayout(hf);
    const L = this.layout;
    this.impact.set(L.impact.x, L.impact.y, L.impact.z);
    this.pool = { ...L.pool };
    this.shared = createWaterUniforms();
    this.falls = this.makeFalls(tier);
    this.group.add(this.falls);
    this.group.add(buildPool(L.impact, this.legacy));
    this.group.add(buildStream(hf, L.lip, this.legacy));
    this.particles = new WaterParticles(L, this.shared, (x, z) => hf.heightAt(x, z), WATER_MAX);
    this.group.add(this.particles.mesh);
    this.setQuality(tier);
  }

  setQuality(t: WaterTier): void {
    const prev = this.tier;
    this.tier = t;
    this.particles.setCaps(t);
    if (prev && (prev.shells !== t.shells || prev.fallsRows !== t.fallsRows || prev.fallsCols !== t.fallsCols)) {
      this.group.remove(this.falls);
      this.falls.geometry.dispose();
      (this.falls.material as THREE.Material).dispose();
      this.falls = this.makeFalls(t);
      this.group.add(this.falls);
    }
  }

  /** Throws water up from a point on the pool, e.g. a dive: a crown, a column, rings and foam. */
  splash(x: number, z: number, count: number, power = 1): void {
    this.particles.splash(x, z, count, power);
  }

  /** True if (x, z) is in the pool. */
  inPool(x: number, z: number): boolean {
    return Math.hypot(x - this.pool.x, z - this.pool.z) < this.pool.r;
  }

  update(dt: number, time: number, look: WaterLook): void {
    applyWaterLook(this.shared, time, look);
    // the pool and stream (not yet upgraded) still take one sky tint
    this.sky.copy(look.skyH).lerp(MesaWater.NIGHT_SKY, look.night * 0.7);
    for (const m of this.legacy) {
      m.uniforms.uTime.value = time;
      if (m.uniforms.uSky) (m.uniforms.uSky.value as THREE.Color).copy(this.sky);
    }
    // spray and mist are sub-pixel from far away: skip them and save the draw call
    const far = Math.hypot(look.focusX - this.impact.x, look.focusZ - this.impact.z) > MesaWater.PARTICLE_RANGE;
    if (far) this.particles.mesh.visible = false;
    else this.particles.update(dt, look);
  }

  private makeFalls(t: WaterTier): THREE.Mesh {
    return buildFalls(this.layout, { shells: t.shells, rows: t.fallsRows, cols: t.fallsCols }, this.shared, this.hf);
  }

  dispose(): void {
    this.group.traverse((o) => { const g = (o as THREE.Mesh).geometry; if (g) g.dispose(); });
    (this.falls.material as THREE.Material).dispose();
    for (const m of this.legacy) m.dispose();
    this.particles.dispose();
  }
}
