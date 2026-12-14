import * as THREE from 'three';
import type { WeaponId } from '../core/weapons';
import { buildWeapon, type DissolveHandle } from './weaponModels';

/**
 * Everything the game needs to know about a "weapon appears from thin air" effect.
 * The default implementation is a noise dissolve. An alternative (for example the
 * Xand3dmachine effect noted in docs/ASSETS.md) only has to implement this interface.
 */
export interface MaterializeEffect {
  materialize(obj: THREE.Object3D, duration?: number): void;
  dematerialize(obj: THREE.Object3D, onDone: () => void, duration?: number): void;
  update(dt: number): void;
}

/** Procedural weapon models, front pointing +Z (see weaponModels.ts). */
export function createWeaponMesh(id: WeaponId): THREE.Group {
  return buildWeapon(id, true);
}

interface Job {
  mats: DissolveHandle[];
  t: number;
  dur: number;
  reverse: boolean;
  done?: () => void;
}

export class DissolveMaterialize implements MaterializeEffect {
  private jobs: Job[] = [];

  private mats(obj: THREE.Object3D): DissolveHandle[] {
    return (obj.userData.dissolve as DissolveHandle[] | undefined) ?? [];
  }

  materialize(obj: THREE.Object3D, duration = 0.45): void {
    const mats = this.mats(obj);
    for (const m of mats) m.uniforms.uProgress.value = 0;
    this.jobs.push({ mats, t: 0, dur: duration, reverse: false });
  }

  dematerialize(obj: THREE.Object3D, onDone: () => void, duration = 0.3): void {
    this.jobs.push({ mats: this.mats(obj), t: 0, dur: duration, reverse: true, done: onDone });
  }

  update(dt: number): void {
    for (const j of this.jobs) {
      j.t += dt;
      const k = Math.min(j.t / j.dur, 1);
      const p = (j.reverse ? 1 - k : k) * 1.25;
      for (const m of j.mats) m.uniforms.uProgress.value = p;
      if (k >= 1) j.done?.();
    }
    this.jobs = this.jobs.filter((j) => j.t < j.dur);
  }
}
