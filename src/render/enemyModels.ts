import * as THREE from 'three';
import type { EnemyKind } from '../core/waves';
import { buildGlbEnemyModel, isGlbEnemy, type GlbEnemyKind } from './enemyGlb';

export interface EnemyModel {
  group: THREE.Group;
  /** Materials that blink white when the enemy is hit. */
  flashMats: { mat: THREE.MeshStandardMaterial; color: THREE.Color; intensity: number }[];
  /** `t` is world time, `gait` advances only while the enemy moves (so feet do not jitter). */
  animate(t: number, moving: number, windup: number, gait: number): void;
}

const RED = 0xff3b5c;

function metal(color: number, emissive = 0x000000, ei = 0, rough = 0.4): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, metalness: 0.8, roughness: rough, emissive, emissiveIntensity: ei });
}
function glow(color: number, strength = 3): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: strength });
}
function box(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}
function limb(parent: THREE.Object3D, mat: THREE.Material, w: number, h: number, d: number, x: number, y: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, 0);
  g.add(box(w, h, d, mat, 0, -h / 2, 0));
  parent.add(g);
  return g;
}

/** Procedural look used while a GLB is still loading, or when the file is missing. */
const STAND_IN: Record<GlbEnemyKind, 'scrapper' | 'brute'> = { trooper: 'scrapper', sentinel: 'scrapper', tracker: 'scrapper', colossus: 'brute' };

export function buildEnemyModel(kind: EnemyKind): EnemyModel {
  if (isGlbEnemy(kind)) return buildGlbEnemyModel(kind) ?? buildProcedural(STAND_IN[kind]);
  return buildProcedural(kind as 'scrapper' | 'drone' | 'brute' | 'maru');
}

function buildProcedural(kind: 'scrapper' | 'drone' | 'brute' | 'maru'): EnemyModel {
  const group = new THREE.Group();
  const flashMats: EnemyModel['flashMats'] = [];
  const track = (m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial => {
    flashMats.push({ mat: m, color: m.emissive.clone(), intensity: m.emissiveIntensity });
    return m;
  };

  switch (kind) {
    case 'scrapper': {
      const hull = track(metal(0x2b3340, 0x200308, 0.4));
      const trim = track(metal(0x55606e));
      const eye = glow(RED, 4);
      const body = box(0.72, 0.8, 0.5, hull, 0, 1.05, 0);
      const vent = box(0.4, 0.1, 0.05, eye, 0, 1.15, 0.26);
      const head = box(0.42, 0.32, 0.42, trim, 0, 1.68, 0.02);
      const lens = box(0.3, 0.07, 0.05, eye, 0, 1.7, 0.24);
      group.add(body, vent, head, lens);
      const legL = limb(group, trim, 0.2, 0.7, 0.24, -0.2, 0.7);
      const legR = limb(group, trim, 0.2, 0.7, 0.24, 0.2, 0.7);
      const armL = limb(group, hull, 0.13, 0.65, 0.13, -0.46, 1.38);
      const armR = limb(group, hull, 0.13, 0.65, 0.13, 0.46, 1.38);
      armL.add(box(0.04, 0.5, 0.22, glow(RED, 1.5), 0, -0.55, 0.12));
      armR.add(box(0.04, 0.5, 0.22, glow(RED, 1.5), 0, -0.55, 0.12));
      return {
        group, flashMats,
        animate(_t, moving, windup, gait) {
          const s = Math.sin(gait) * moving;
          legL.rotation.x = s * 0.95;
          legR.rotation.x = -s * 0.95;
          armL.rotation.x = -s * 0.7 - windup * 1.8;
          armR.rotation.x = s * 0.7 - windup * 1.8;
          body.position.y = 1.05 + Math.abs(Math.cos(gait)) * 0.06 * moving;
          body.rotation.y = s * 0.14;
          head.rotation.y = -s * 0.1;
          head.position.y = 1.68 + Math.abs(Math.cos(gait)) * 0.03 * moving;
        },
      };
    }
    case 'drone': {
      const hull = track(metal(0x232a35, 0x200308, 0.4));
      const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), hull);
      core.position.y = 0;
      core.castShadow = true;
      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 12), glow(RED, 5));
      lens.position.set(0, 0, 0.36);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.04, 8, 32), glow(0xff7a8c, 1.6));
      ring.rotation.x = Math.PI / 2;
      const fins = new THREE.Group();
      for (const s of [-1, 1]) fins.add(box(0.5, 0.05, 0.2, track(metal(0x55606e)), s * 0.62, 0, 0));
      group.add(core, lens, ring, fins);
      group.position.y = 0; // Game lifts drones to hover height
      return {
        group, flashMats,
        animate(t, _m, windup) {
          ring.rotation.z = t * 3;
          fins.rotation.z = Math.sin(t * 2) * 0.15;
          core.rotation.z = Math.sin(t * 1.3) * 0.1;
          lens.scale.setScalar(1 + windup * 1.8);
        },
      };
    }
    case 'brute': {
      const hull = track(metal(0x2a2f3a, 0x200308, 0.5, 0.55));
      const plate = track(metal(0x4a4036, 0x000000, 0, 0.6));
      const eye = glow(RED, 4);
      const torso = box(1.5, 1.3, 1.0, hull, 0, 2.0, 0);
      const chest = box(0.8, 0.3, 0.06, eye, 0, 2.1, 0.53);
      const head = box(0.55, 0.42, 0.5, plate, 0, 2.95, 0.05);
      const visor = box(0.42, 0.08, 0.05, eye, 0, 2.97, 0.31);
      const shoulders = box(2.1, 0.35, 0.9, plate, 0, 2.55, 0);
      group.add(torso, chest, head, visor, shoulders);
      const legL = limb(group, plate, 0.5, 1.1, 0.55, -0.45, 1.15);
      const legR = limb(group, plate, 0.5, 1.1, 0.55, 0.45, 1.15);
      const armL = limb(group, hull, 0.45, 1.2, 0.45, -1.1, 2.5);
      const armR = limb(group, hull, 0.45, 1.2, 0.45, 1.1, 2.5);
      armL.add(box(0.7, 0.7, 0.7, plate, 0, -1.3, 0));
      armR.add(box(0.7, 0.7, 0.7, plate, 0, -1.3, 0));
      return {
        group, flashMats,
        animate(_t, moving, windup, gait) {
          const s = Math.sin(gait) * moving;
          legL.rotation.x = s * 0.55;
          legR.rotation.x = -s * 0.55;
          const up = -windup * 2.8;
          armL.rotation.x = windup > 0 ? up : -s * 0.4;
          armR.rotation.x = windup > 0 ? up : s * 0.4;
          torso.position.y = 2.0 + Math.abs(Math.cos(gait)) * 0.08 * moving;
          torso.rotation.y = s * 0.1;
          shoulders.rotation.y = -s * 0.08;
        },
      };
    }
    case 'maru': {
      const obsidian = track(metal(0x0c0e16, 0x3a0010, 0.9, 0.2));
      const vein = glow(RED, 3);
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), obsidian);
      core.scale.set(0.9, 1.9, 0.9);
      core.position.y = 1.9;
      core.castShadow = true;
      const wire = new THREE.LineSegments(new THREE.EdgesGeometry(core.geometry), new THREE.LineBasicMaterial({ color: new THREE.Color(RED).multiplyScalar(2.5) }));
      wire.scale.copy(core.scale).multiplyScalar(1.02);
      wire.position.copy(core.position);
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.1), vein);
      eye.position.set(0, 2.5, 0.62);
      const halo = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.06, 8, 64), glow(RED, 2.5));
      halo.position.set(0, 2.4, -0.7);
      const halo2 = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.04, 8, 64), glow(0xff8a9c, 2));
      halo2.position.set(0, 2.4, -0.6);
      const shards: THREE.Mesh[] = [];
      for (let i = 0; i < 5; i++) {
        const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), i % 2 ? obsidian : glow(RED, 1.6));
        shards.push(s);
        group.add(s);
      }
      group.add(core, wire, eye, halo, halo2);
      return {
        group, flashMats,
        animate(t, _m, windup) {
          halo.rotation.z = t * 0.7;
          halo2.rotation.z = -t * 1.3;
          halo.scale.setScalar(1 + windup * 0.5);
          shards.forEach((s, i) => {
            const a = t * (1.1 + i * 0.1) + (i * Math.PI * 2) / shards.length;
            const r = 2.0 + windup * 1.2;
            s.position.set(Math.cos(a) * r, 1.9 + Math.sin(t * 2 + i) * 0.5, Math.sin(a) * r);
            s.rotation.set(t * 2, t * 1.5, 0);
          });
          core.position.y = 1.9 + Math.sin(t * 1.6) * 0.12;
          wire.position.y = core.position.y;
        },
      };
    }
  }
}
