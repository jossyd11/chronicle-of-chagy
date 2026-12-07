import * as THREE from 'three';
import type { EnemyKind } from '../core/waves';
import type { EnemyModel } from './enemyModels';
import { loadWorldModel, type Lod, type WorldModel } from './worldGlb';

/** The enemy kinds that are drawn from GLB meshes. */
export type GlbEnemyKind = 'colossus' | 'trooper' | 'sentinel' | 'tracker';

type Rig = 'humanoid' | 'crab';

interface GlbEnemyDef {
  /** Runtime file base name, see scripts/build-assets.mjs. */
  file: string;
  /** World height of the model in game units. */
  height: number;
  rig: Rig;
  /** Where the hips and shoulders sit, as a fraction of model height. */
  hip: number;
  shoulder: number;
  /** Arms are the vertices wider than this fraction of the half-width, away from the body centre line. */
  armX: number;
  legAmp: number;
  armAmp: number;
  /** Radians the arms lift (negative = up) when a windup is at full charge. */
  windArm: number;
  /** Radians the torso twists with the stride. */
  twist: number;
  /** Walk cycle speed multiplier on top of the enemy's own gait. */
  cadence: number;
}

/** Per-model rig numbers, measured from the meshes: hips and shoulders are where the leg and arm gaps start. */
export const GLB_ENEMIES: Record<GlbEnemyKind, GlbEnemyDef> = {
  colossus: { file: 'enemy_brute_dark_a', height: 3.6, rig: 'humanoid', hip: 0.42, shoulder: 0.72, armX: 0.55, legAmp: 0.34, armAmp: 0.3, windArm: -2.3, twist: 0.1, cadence: 0.7 },
  trooper: { file: 'enemy_humanoid_white_a', height: 2.3, rig: 'humanoid', hip: 0.44, shoulder: 0.76, armX: 0.58, legAmp: 0.55, armAmp: 0.45, windArm: -1.5, twist: 0.12, cadence: 1 },
  sentinel: { file: 'enemy_humanoid_gold_a', height: 2.5, rig: 'humanoid', hip: 0.48, shoulder: 0.8, armX: 0.52, legAmp: 0.62, armAmp: 0.55, windArm: -1.9, twist: 0.16, cadence: 1.15 },
  tracker: { file: 'enemy_tracker_blue_a', height: 1.8, rig: 'crab', hip: 0.3, shoulder: 0.5, armX: 0.3, legAmp: 0.2, armAmp: 0.3, windArm: -0.6, twist: 0.05, cadence: 1 },
};

export function isGlbEnemy(kind: EnemyKind): kind is GlbEnemyKind {
  return kind in GLB_ENEMIES;
}

const loaded = new Map<string, WorldModel>();
const key = (k: GlbEnemyKind, lod: Lod) => `${k}:${lod}`;
let currentLod: Lod = 0;

/** Load the meshes for a quality tier. Safe to call repeatedly; failed loads simply leave the procedural fallback. */
export async function preloadEnemyGlbs(lod: Lod): Promise<void> {
  currentLod = lod;
  await Promise.all(
    (Object.keys(GLB_ENEMIES) as GlbEnemyKind[]).map(async (k) => {
      if (loaded.has(key(k, lod))) return;
      const m = await loadWorldModel(GLB_ENEMIES[k].file, lod);
      if (m) loaded.set(key(k, lod), m);
    }),
  );
}

/** Enemies cast shadows only at full detail (high); the same rule covers the procedural ones. */
export function enemyShadows(): boolean {
  return currentLod === 0;
}

export function setEnemyLod(lod: Lod): void {
  currentLod = lod;
}

/** True when the mesh for this kind is ready, so the caller knows whether the procedural stand-in is in use. */
export function hasGlbEnemy(kind: GlbEnemyKind): boolean {
  return loaded.has(key(kind, currentLod)) || loaded.has(key(kind, currentLod === 0 ? 1 : 0));
}

const VERT_HEAD = /* glsl */ `
uniform float uGait;
uniform float uMove;
uniform float uWind;
uniform float uTime;
uniform vec4 uBox;   // minY, height, centreX, centreZ
uniform vec4 uA;     // hip, shoulder, armX, legAmp
uniform vec4 uB;     // armAmp, windArm, twist, halfWidth
vec3 rotX(vec3 p, float py, float pz, float a) {
  float c = cos(a), s = sin(a);
  float dy = p.y - py, dz = p.z - pz;
  return vec3(p.x, py + dy * c - dz * s, pz + dy * s + dz * c);
}
vec3 rotY(vec3 p, float px, float pz, float a) {
  float c = cos(a), s = sin(a);
  float dx = p.x - px, dz = p.z - pz;
  return vec3(px + dx * c + dz * s, p.y, pz - dx * s + dz * c);
}
`;

const HUMANOID = /* glsl */ `
{
  float H = uBox.y;
  float h = (transformed.y - uBox.x) / H;
  float xc = transformed.x - uBox.z;
  float ax = abs(xc) / uB.w;
  float side = clamp(xc / (uB.w * 0.3), -1.0, 1.0);
  float hipY = uBox.x + uA.x * H;
  float shY = uBox.x + uA.y * H;
  float armW = smoothstep(uA.z - 0.08, uA.z + 0.08, ax) * (1.0 - smoothstep(uA.y + 0.1, uA.y + 0.2, h));
  float legW = (1.0 - smoothstep(uA.x - 0.05, uA.x + 0.06, h)) * (1.0 - armW);
  float upW = smoothstep(uA.x - 0.02, uA.x + 0.14, h);
  vec3 p = transformed;
  float ph = uGait;
  // torso twists against the stride
  p = rotY(p, uBox.z, uBox.w, sin(ph) * uB.z * uMove * upW);
  // legs swing about the hip, one side opposite the other
  float la = sin(ph) * side * uA.w * uMove;
  p = rotX(p, hipY, uBox.w, la * legW);
  // knees lift on the forward swing
  p.y += max(0.0, cos(ph) * side) * 0.06 * H * uMove * legW * (1.0 - h / max(uA.x, 0.01));
  // arms swing opposite to the leg on the same side, and rise on a windup
  float sa = sign(xc);
  float aa = -sin(ph) * sa * uB.x * uMove + uWind * uB.y + sin(uTime * 1.7 + sa) * 0.05 * (1.0 - uMove);
  p = rotX(p, shY, uBox.w, aa * armW);
  // slow breathing at rest
  p.y += sin(uTime * 2.1) * 0.004 * H * upW * (1.0 - uMove);
  transformed = p;
}
`;

const CRAB = /* glsl */ `
{
  float H = uBox.y;
  float h = (transformed.y - uBox.x) / H;
  float xc = transformed.x - uBox.z;
  float zc = transformed.z - uBox.w;
  float ax = abs(xc) / uB.w;
  float sa = sign(xc);
  vec3 p = transformed;
  // claws: the forward, mid-height, off-centre part
  float clawW = smoothstep(0.05, 0.3, zc / (uB.w * 1.1)) * (1.0 - smoothstep(0.56, 0.66, h)) * smoothstep(0.1, 0.25, ax);
  float snap = sin(uTime * 3.0 + sa) * 0.1 * (1.0 - uMove) + sin(uGait * 1.0) * 0.14 * uMove + uWind * 0.8;
  p = rotY(p, uBox.z + sa * uB.w * 0.35, uBox.w, sa * snap * clawW);
  p = rotX(p, uBox.x + 0.4 * H, uBox.w, uWind * uB.y * clawW);
  // tracks: low and wide. A travelling ripple along the tread sells the roll.
  float trackW = (1.0 - smoothstep(0.2, 0.34, h)) * smoothstep(0.55, 0.72, ax);
  p.y += sin(zc * 22.0 - uGait * 2.4) * 0.012 * H * uMove * trackW;
  // the carapace rocks gently over the tracks
  p = rotX(p, uBox.x + 0.25 * H, uBox.w, sin(uGait * 0.5) * 0.03 * uMove * smoothstep(0.3, 0.5, h));
  transformed = p;
}
`;

interface Pose {
  gait: { value: number };
  move: { value: number };
  wind: { value: number };
  time: { value: number };
}

function makeMaterial(base: THREE.MeshStandardMaterial, def: GlbEnemyDef, box: THREE.Box3): { mat: THREE.MeshStandardMaterial; pose: Pose } {
  const mat = base.clone();
  mat.emissive = new THREE.Color(0x000000);
  mat.emissiveIntensity = 0;
  mat.envMapIntensity = 1;
  const pose: Pose = { gait: { value: 0 }, move: { value: 0 }, wind: { value: 0 }, time: { value: 0 } };
  const H = box.max.y - box.min.y;
  const halfW = Math.max(box.max.x - box.min.x, 1e-3) / 2;
  const uBox = { value: new THREE.Vector4(box.min.y, H, (box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2) };
  const uA = { value: new THREE.Vector4(def.hip, def.shoulder, def.armX, def.legAmp) };
  const uB = { value: new THREE.Vector4(def.armAmp, def.windArm, def.twist, halfW) };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uGait = pose.gait;
    shader.uniforms.uMove = pose.move;
    shader.uniforms.uWind = pose.wind;
    shader.uniforms.uTime = pose.time;
    shader.uniforms.uBox = uBox;
    shader.uniforms.uA = uA;
    shader.uniforms.uB = uB;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_HEAD}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${def.rig === 'humanoid' ? HUMANOID : CRAB}`);
  };
  mat.customProgramCacheKey = () => `enemyGlb-${def.rig}`;
  return { mat, pose };
}

/** Builds a GLB-backed enemy model, or null when the mesh is not loaded (the caller then draws a stand-in). */
export function buildGlbEnemyModel(kind: GlbEnemyKind): EnemyModel | null {
  const src = loaded.get(key(kind, currentLod)) ?? loaded.get(key(kind, currentLod === 0 ? 1 : 0));
  if (!src) return null;
  const def = GLB_ENEMIES[kind];
  const { scale, offset } = src.fit(def.height);
  const { mat, pose } = makeMaterial(src.material, def, src.box);
  const mesh = new THREE.Mesh(src.geometry, mat);
  mesh.scale.setScalar(scale);
  mesh.position.copy(offset);
  mesh.castShadow = enemyShadows();
  // the deform moves vertices outside the original bounds, so skip culling on the tight box
  mesh.frustumCulled = false;
  mesh.userData.sharedGeometry = true;
  const group = new THREE.Group();
  group.add(mesh);
  return {
    group,
    flashMats: [{ mat, color: mat.emissive.clone(), intensity: 0 }],
    animate(t, moving, windup, gait) {
      pose.time.value = t;
      pose.move.value = moving;
      pose.wind.value = windup;
      pose.gait.value = gait * def.cadence;
    },
  };
}
