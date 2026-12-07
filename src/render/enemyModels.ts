import * as THREE from 'three';
import type { EnemyKind } from '../core/waves';
import { buildGlbEnemyModel, enemyShadows, isGlbEnemy, type GlbEnemyKind } from './enemyGlb';
import { buildRig, rigColor, type RigMaterials } from './enemyRig';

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
/** Procedural look used while a GLB is still loading, or when the file is missing. */
const STAND_IN: Record<GlbEnemyKind, 'scrapper' | 'brute'> = { trooper: 'scrapper', sentinel: 'scrapper', tracker: 'scrapper', colossus: 'brute' };

export function buildEnemyModel(kind: EnemyKind): EnemyModel {
  if (isGlbEnemy(kind)) return buildGlbEnemyModel(kind) ?? glowsCastNoShadow(buildProcedural(STAND_IN[kind]));
  return glowsCastNoShadow(buildProcedural(kind as 'scrapper' | 'drone' | 'brute' | 'maru'));
}

/** Glowing trim (eyes, vents, blades) is too small and too bright to cast a visible shadow, and
 *  every caster is another draw in the shadow pass. Below full detail no enemy casts at all,
 *  the same rule as the GLB enemies (`enemyShadows`). */
function glowsCastNoShadow(m: EnemyModel): EnemyModel {
  const shadows = enemyShadows();
  m.group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as THREE.MeshStandardMaterial | undefined;
    if (!shadows || (mat?.isMeshStandardMaterial && mat.color.getHex() === 0 && mat.emissiveIntensity > 0)) mesh.castShadow = false;
  });
  return m;
}

/** One lit armour material (tracked for the hit flash) and one unlit glow material per robot. */
function rigMaterials(track: (m: THREE.MeshStandardMaterial) => THREE.MeshStandardMaterial, metalness: number, roughness: number, emissive: number, ei: number): RigMaterials {
  return {
    solid: track(new THREE.MeshStandardMaterial({ vertexColors: true, metalness, roughness, emissive, emissiveIntensity: ei })),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
  };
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
      // two skinned draws (armour and glow) instead of ten boxes (render/enemyRig.ts)
      const hull = rigColor(0x2b3340);
      const trim = rigColor(0x55606e);
      const rig = buildRig('scrapper', {
        bones: [
          { name: 'base', parent: null, x: 0, y: 0, z: 0 },
          { name: 'body', parent: null, x: 0, y: 1.05, z: 0 },
          { name: 'head', parent: null, x: 0, y: 1.68, z: 0.02 },
          { name: 'legL', parent: null, x: -0.2, y: 0.7, z: 0 },
          { name: 'legR', parent: null, x: 0.2, y: 0.7, z: 0 },
          { name: 'armL', parent: null, x: -0.46, y: 1.38, z: 0 },
          { name: 'armR', parent: null, x: 0.46, y: 1.38, z: 0 },
        ],
        boxes: [
          { bone: 'body', w: 0.72, h: 0.8, d: 0.5, x: 0, y: 0, z: 0, color: hull },
          { bone: 'head', w: 0.42, h: 0.32, d: 0.42, x: 0, y: 0, z: 0, color: trim },
          { bone: 'legL', w: 0.2, h: 0.7, d: 0.24, x: 0, y: -0.35, z: 0, color: trim },
          { bone: 'legR', w: 0.2, h: 0.7, d: 0.24, x: 0, y: -0.35, z: 0, color: trim },
          { bone: 'armL', w: 0.13, h: 0.65, d: 0.13, x: 0, y: -0.325, z: 0, color: hull },
          { bone: 'armR', w: 0.13, h: 0.65, d: 0.13, x: 0, y: -0.325, z: 0, color: hull },
          { bone: 'base', w: 0.4, h: 0.1, d: 0.05, x: 0, y: 1.15, z: 0.26, color: rigColor(RED, 4), glow: true },
          { bone: 'base', w: 0.3, h: 0.07, d: 0.05, x: 0, y: 1.7, z: 0.24, color: rigColor(RED, 4), glow: true },
          { bone: 'armL', w: 0.04, h: 0.5, d: 0.22, x: 0, y: -0.55, z: 0.12, color: rigColor(RED, 1.5), glow: true },
          { bone: 'armR', w: 0.04, h: 0.5, d: 0.22, x: 0, y: -0.55, z: 0.12, color: rigColor(RED, 1.5), glow: true },
        ],
      }, rigMaterials(track, 0.8, 0.4, 0x200308, 0.4), enemyShadows());
      group.add(rig.group);
      const { body, head, legL, legR, armL, armR } = rig.bones;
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
      // two skinned draws (armour and glow) instead of eleven boxes (render/enemyRig.ts)
      const hull = rigColor(0x2a2f3a);
      const plate = rigColor(0x4a4036);
      const rig = buildRig('brute', {
        bones: [
          { name: 'base', parent: null, x: 0, y: 0, z: 0 },
          { name: 'torso', parent: null, x: 0, y: 2.0, z: 0 },
          { name: 'shoulders', parent: null, x: 0, y: 2.55, z: 0 },
          { name: 'legL', parent: null, x: -0.45, y: 1.15, z: 0 },
          { name: 'legR', parent: null, x: 0.45, y: 1.15, z: 0 },
          { name: 'armL', parent: null, x: -1.1, y: 2.5, z: 0 },
          { name: 'armR', parent: null, x: 1.1, y: 2.5, z: 0 },
        ],
        boxes: [
          { bone: 'torso', w: 1.5, h: 1.3, d: 1.0, x: 0, y: 0, z: 0, color: hull },
          { bone: 'base', w: 0.55, h: 0.42, d: 0.5, x: 0, y: 2.95, z: 0.05, color: plate },
          { bone: 'shoulders', w: 2.1, h: 0.35, d: 0.9, x: 0, y: 0, z: 0, color: plate },
          { bone: 'legL', w: 0.5, h: 1.1, d: 0.55, x: 0, y: -0.55, z: 0, color: plate },
          { bone: 'legR', w: 0.5, h: 1.1, d: 0.55, x: 0, y: -0.55, z: 0, color: plate },
          { bone: 'armL', w: 0.45, h: 1.2, d: 0.45, x: 0, y: -0.6, z: 0, color: hull },
          { bone: 'armR', w: 0.45, h: 1.2, d: 0.45, x: 0, y: -0.6, z: 0, color: hull },
          { bone: 'armL', w: 0.7, h: 0.7, d: 0.7, x: 0, y: -1.3, z: 0, color: plate },
          { bone: 'armR', w: 0.7, h: 0.7, d: 0.7, x: 0, y: -1.3, z: 0, color: plate },
          { bone: 'base', w: 0.8, h: 0.3, d: 0.06, x: 0, y: 2.1, z: 0.53, color: rigColor(RED, 4), glow: true },
          { bone: 'base', w: 0.42, h: 0.08, d: 0.05, x: 0, y: 2.97, z: 0.31, color: rigColor(RED, 4), glow: true },
        ],
      }, rigMaterials(track, 0.8, 0.57, 0x200308, 0.5), enemyShadows());
      group.add(rig.group);
      const { torso, shoulders, legL, legR, armL, armR } = rig.bones;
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
