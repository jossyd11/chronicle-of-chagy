import * as THREE from 'three';
import type { EnemyKind } from '../core/waves';
import { buildGlbEnemyModel, enemyShadows, isGlbEnemy, type GlbEnemyKind } from './enemyGlb';
import { buildRig, rigColor, type RigMaterials } from './enemyRig';

export interface EnemyModel {
  group: THREE.Group;
  flashMats: { mat: THREE.MeshStandardMaterial; color: THREE.Color; intensity: number }[];
  animate(t: number, moving: number, windup: number, gait: number): void;
}

const RED = 0xff3b5c;

function metal(color: number, emissive = 0x000000, ei = 0, rough = 0.45): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, metalness: 0.75, roughness: rough, emissive, emissiveIntensity: ei });
}
function glow(color: number, strength = 3): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: strength });
}
function box(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d, 2, 2, 2), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}
function cyl(r: number, h: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.85, h, 10), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}
function sphere(r: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

const STAND_IN: Record<GlbEnemyKind, 'scrapper' | 'brute'> = { trooper: 'scrapper', sentinel: 'scrapper', tracker: 'scrapper', colossus: 'brute' };

export function buildEnemyModel(kind: EnemyKind): EnemyModel {
  if (isGlbEnemy(kind)) return buildGlbEnemyModel(kind) ?? glowsCastNoShadow(buildProcedural(STAND_IN[kind]));
  return glowsCastNoShadow(buildProcedural(kind as 'scrapper' | 'drone' | 'brute' | 'maru'));
}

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
    case 'scrapper': { // Standard Spartan Trooper — olive + gold, blue visor
      const hull = track(metal(0x3a4a2a, 0x102010, 0.3, 0.5));
      const plate = track(metal(0x5a6a3a, 0x000000, 0, 0.4));
      const visor = glow(0x44aaff, 6);
      const body = box(0.68, 0.85, 0.48, hull, 0, 1.1, 0);
      const head = sphere(0.22, plate, 0, 1.72, 0.02);
      const visorMesh = box(0.28, 0.08, 0.04, visor, 0, 1.74, 0.22);
      const legL = cyl(0.12, 0.75, plate, -0.18, 0.42, 0);
      const legR = cyl(0.12, 0.75, plate, 0.18, 0.42, 0);
      const armL = cyl(0.08, 0.62, hull, -0.48, 1.35, 0);
      const armR = cyl(0.08, 0.62, hull, 0.48, 1.35, 0);
      const shoulderL = sphere(0.14, plate, -0.42, 1.55, 0);
      const shoulderR = sphere(0.14, plate, 0.42, 1.55, 0);
      group.add(body, head, visorMesh, legL, legR, armL, armR, shoulderL, shoulderR);
      return {
        group, flashMats,
        animate(_t, moving, windup, gait) {
          const s = Math.sin(gait) * moving;
          legL.rotation.x = s * 0.9;
          legR.rotation.x = -s * 0.9;
          armL.rotation.x = -s * 0.6 - windup * 1.6;
          armR.rotation.x = s * 0.6 - windup * 1.6;
          body.position.y = 1.1 + Math.abs(Math.cos(gait)) * 0.05 * moving;
        },
      };
    }
    case 'brute': { // Heavy Spartan — bulkier, orange visor
      const hull = track(metal(0x2a2f38, 0x200810, 0.4, 0.55));
      const plate = track(metal(0x4a4036, 0x000000, 0, 0.5));
      const visor = glow(0xff6622, 5);
      const body = box(1.4, 1.25, 0.95, hull, 0, 2.05, 0);
      const head = sphere(0.28, plate, 0, 2.95, 0.04);
      const visorMesh = box(0.36, 0.1, 0.05, visor, 0, 2.98, 0.3);
      const legL = cyl(0.22, 1.15, plate, -0.42, 0.65, 0);
      const legR = cyl(0.22, 1.15, plate, 0.42, 0.65, 0);
      const armL = cyl(0.18, 1.15, hull, -1.05, 2.45, 0);
      const armR = cyl(0.18, 1.15, hull, 1.05, 2.45, 0);
      const shoulderL = sphere(0.28, plate, -0.85, 2.65, 0);
      const shoulderR = sphere(0.28, plate, 0.85, 2.65, 0);
      group.add(body, head, visorMesh, legL, legR, armL, armR, shoulderL, shoulderR);
      return {
        group, flashMats,
        animate(_t, moving, windup, gait) {
          const s = Math.sin(gait) * moving;
          legL.rotation.x = s * 0.5;
          legR.rotation.x = -s * 0.5;
          const up = -windup * 2.6;
          armL.rotation.x = windup > 0 ? up : -s * 0.35;
          armR.rotation.x = windup > 0 ? up : s * 0.35;
          body.position.y = 2.05 + Math.abs(Math.cos(gait)) * 0.07 * moving;
        },
      };
    }
    case 'drone': { // Scout-style floating unit
      const hull = track(metal(0x3a4a55, 0x001820, 0.5));
      const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.38, 1), hull);
      core.position.y = 0;
      core.castShadow = true;
      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), glow(0x44ddff, 6));
      lens.position.set(0, 0, 0.34);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.045, 8, 32), glow(0x66eeff, 2));
      ring.rotation.x = Math.PI / 2;
      group.add(core, lens, ring);
      return {
        group, flashMats,
        animate(t, _m, windup) {
          ring.rotation.z = t * 2.8;
          core.rotation.z = Math.sin(t * 1.2) * 0.12;
          lens.scale.setScalar(1 + windup * 1.6);
        },
      };
    }
    case 'maru': { // Elite Commander style
      const obsidian = track(metal(0x1a1c28, 0x3a0018, 0.8, 0.25));
      const vein = glow(0xffcc44, 4);
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(1.05, 0), obsidian);
      core.scale.set(0.85, 1.85, 0.85);
      core.position.y = 1.95;
      core.castShadow = true;
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.07, 0.08), vein);
      eye.position.set(0, 2.55, 0.58);
      const halo = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.055, 8, 64), glow(0xffdd66, 3));
      halo.position.set(0, 2.45, -0.65);
      group.add(core, eye, halo);
      return {
        group, flashMats,
        animate(t, _m, windup) {
          halo.rotation.z = t * 0.65;
          halo.scale.setScalar(1 + windup * 0.45);
          core.position.y = 1.95 + Math.sin(t * 1.5) * 0.1;
        },
      };
    }
  }
}
