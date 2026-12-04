import * as THREE from 'three';
import type { WeaponId } from '../core/weapons';
import { WEAPONS } from '../core/weapons';
import { clamp } from '../core/math';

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

function dissolveMaterial(color: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uProgress: { value: 0 } },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec3 vP;
      varying vec3 vN;
      void main() {
        vP = position;
        vN = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uProgress;
      varying vec3 vP;
      varying vec3 vN;
      float h(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      void main() {
        float n = h(floor(vP * 26.0)) * 0.55 + clamp(vP.z * 0.6 + 0.5, 0.0, 1.0) * 0.45;
        if (n > uProgress) discard;
        float edge = 1.0 - smoothstep(0.0, 0.14, uProgress - n);
        float fres = pow(1.0 - abs(normalize(vN).z), 2.0);
        vec3 col = uColor * (0.7 + fres * 1.6) + edge * vec3(1.8, 2.0, 2.2);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/** Procedural weapon models, front pointing +Z. All meshes share dissolve materials. */
export function createWeaponMesh(id: WeaponId): THREE.Group {
  const color = WEAPONS[id].color;
  const mat = dissolveMaterial(color);
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0): void => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.x = rx;
    g.add(m);
  };
  switch (id) {
    case 'pistol':
      add(new THREE.BoxGeometry(0.14, 0.2, 0.5), 0, 0, 0.25);
      add(new THREE.BoxGeometry(0.1, 0.26, 0.12), 0, -0.18, 0.06);
      add(new THREE.CylinderGeometry(0.04, 0.05, 0.3, 8), 0, 0.02, 0.62, Math.PI / 2);
      break;
    case 'scatter':
      add(new THREE.BoxGeometry(0.24, 0.24, 0.6), 0, 0, 0.3);
      add(new THREE.CylinderGeometry(0.09, 0.11, 0.5, 10), -0.08, 0, 0.74, Math.PI / 2);
      add(new THREE.CylinderGeometry(0.09, 0.11, 0.5, 10), 0.08, 0, 0.74, Math.PI / 2);
      add(new THREE.TorusGeometry(0.2, 0.025, 6, 16), 0, 0, 0.5);
      break;
    case 'lance':
      add(new THREE.CylinderGeometry(0.05, 0.05, 1.5, 8), 0, 0, 0.55, Math.PI / 2);
      add(new THREE.ConeGeometry(0.1, 0.45, 8), 0, 0, 1.52, Math.PI / 2);
      add(new THREE.TorusGeometry(0.12, 0.03, 6, 16), 0, 0, 0.15);
      add(new THREE.TorusGeometry(0.1, 0.03, 6, 16), 0, 0, 0.9);
      break;
    case 'laser':
      add(new THREE.BoxGeometry(0.34, 0.07, 0.1), 0, 0, 0.1);
      add(new THREE.BoxGeometry(0.1, 0.1, 0.1), 0, 0, 0.2);
      break;
    case 'hammer':
      add(new THREE.CylinderGeometry(0.045, 0.06, 0.7, 8), 0, 0, 0.35, Math.PI / 2);
      add(new THREE.BoxGeometry(0.32, 0.26, 0.5), 0, 0, 0.95);
      add(new THREE.TorusGeometry(0.17, 0.035, 6, 14), 0, 0, 0.95);
      break;
    case 'seeker':
      add(new THREE.ConeGeometry(0.1, 0.4, 8), 0, 0, 0.5, Math.PI / 2);
      add(new THREE.CylinderGeometry(0.1, 0.1, 0.5, 10), 0, 0, 0.1, Math.PI / 2);
      add(new THREE.TorusGeometry(0.14, 0.03, 6, 16), 0, 0, 0.32);
      add(new THREE.TorusGeometry(0.1, 0.025, 6, 16), -0.06, 0.06, 0.05);
      add(new THREE.TorusGeometry(0.1, 0.025, 6, 16), 0.06, -0.06, 0.05);
      break;
    case 'sniper':
      // long barrel, receiver, scope tube with lens rings, stock
      add(new THREE.CylinderGeometry(0.03, 0.035, 1.05, 8), 0, 0, 0.62, Math.PI / 2);
      add(new THREE.BoxGeometry(0.1, 0.13, 0.42), 0, 0, 0.05);
      add(new THREE.CylinderGeometry(0.045, 0.045, 0.34, 10), 0, 0.12, 0.12, Math.PI / 2);
      add(new THREE.TorusGeometry(0.05, 0.015, 6, 14), 0, 0.12, 0.29);
      add(new THREE.TorusGeometry(0.05, 0.015, 6, 14), 0, 0.12, -0.05);
      add(new THREE.BoxGeometry(0.07, 0.16, 0.3), 0, -0.04, -0.3);
      break;
  }
  g.userData.dissolve = [mat];
  return g;
}

/**
 * The visor-charge ability's own eye-covering visor band, distinct from the (also
 * head-mounted) Visor Laser weapon mesh above: that one is a small forward-facing emitter
 * that sits in front of the head, while this one is a wide band that actually covers the
 * eyes, with an emissive slit that brightens with charge (see `setVisorGlow`). Always
 * available regardless of the equipped weapon, since the ability has its own cooldown.
 */
export function createVisorMesh(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.35, metalness: 0.7 });
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.09, 0.08), bodyMat);
  g.add(band);
  const slitMat = new THREE.MeshBasicMaterial({ color: 0xff3b6b, transparent: true, opacity: 0.9 });
  const slit = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.035, 0.03), slitMat);
  slit.position.z = 0.035;
  g.add(slit);
  g.userData.slitMat = slitMat;
  return g;
}

/** Brightens the visor's emissive slit with charge (0..1) — dim red idle, white-hot at full
 *  charge — so the charge level actually reads on the model, not just in a HUD meter. */
export function setVisorGlow(visor: THREE.Group, charge01: number): void {
  const mat = visor.userData.slitMat as THREE.MeshBasicMaterial | undefined;
  if (!mat) return;
  const c = clamp(charge01, 0, 1);
  mat.color.setRGB(1, 0.23 + c * 0.7, 0.42 + c * 0.58).multiplyScalar(1.2 + c * 2.2);
  mat.opacity = 0.75 + c * 0.25;
}

interface Job {
  mats: THREE.ShaderMaterial[];
  t: number;
  dur: number;
  reverse: boolean;
  done?: () => void;
}

export class DissolveMaterialize implements MaterializeEffect {
  private jobs: Job[] = [];

  private mats(obj: THREE.Object3D): THREE.ShaderMaterial[] {
    return (obj.userData.dissolve as THREE.ShaderMaterial[] | undefined) ?? [];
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
