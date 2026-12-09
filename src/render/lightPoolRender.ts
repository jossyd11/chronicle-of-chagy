import * as THREE from 'three';
import { LightPool, type LightRequest } from '../core/lights/lightPool';

/** Most lights any tier may use (high). The Three.js objects exist once and are reused. */
const MAX = 4;

/**
 * The scene's dynamic point lights. Effects call `request()` each frame; `resolve()` hands the
 * best `cap` of them to real lights. The lights are created once, kept in the scene while the
 * tier allows them, and dimmed to zero when idle, so a light starting or stopping never makes
 * three.js recompile the lit materials. Changing the cap (a tier change) does recompile, once.
 */
export class LightPoolRender {
  private readonly pool = new LightPool(0);
  private readonly lights: THREE.PointLight[] = [];

  constructor(private readonly scene: THREE.Scene) {
    for (let i = 0; i < MAX; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 10, 1.6);
      l.name = `pool-light-${i}`;
      l.userData.noGround = true;
      l.castShadow = false;
      this.lights.push(l);
    }
  }

  get cap(): number {
    return this.pool.cap;
  }

  setCap(cap: number): void {
    const n = Math.min(MAX, Math.max(0, cap));
    this.pool.setCap(n);
    this.lights.forEach((l, i) => {
      if (i < n && !l.parent) this.scene.add(l);
      else if (i >= n && l.parent) l.removeFromParent();
    });
  }

  request(r: LightRequest): void {
    this.pool.request(r);
  }

  /** Assign this frame's requests and write them to the lights. */
  resolve(dt: number): void {
    const slots = this.pool.resolve(dt);
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      const l = this.lights[i];
      l.position.set(s.x, s.y, s.z);
      l.color.setRGB(s.r, s.g, s.b);
      l.distance = s.distance;
      l.decay = s.decay;
      l.intensity = s.intensity * s.gain;
    }
  }

  dispose(): void {
    for (const l of this.lights) l.removeFromParent();
  }
}
