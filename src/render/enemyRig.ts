import * as THREE from 'three';

/**
 * Procedural box robots as two skinned draws instead of one draw per box. Every box is welded
 * into one of two geometries, each vertex bound to the bone that moves it:
 *  - `solid`: the armour, lit, its shade from vertex colours (one material, so a hit flashes the
 *    whole robot at once, as before);
 *  - `glow`: eyes, vents and blades, unlit HDR vertex colours (bloom picks them up as before).
 * Both meshes share one skeleton per robot. The geometries are built once per kind and shared by
 * every robot of that kind (`userData.sharedGeometry`); only bones and materials are per robot.
 */

export interface RigBone {
  name: string;
  /** Parent bone name, or null for a bone on the model root. */
  parent: string | null;
  /** Rest position relative to the parent. */
  x: number;
  y: number;
  z: number;
}

export interface RigBox {
  bone: string;
  /** Size, and centre relative to the bone. */
  w: number;
  h: number;
  d: number;
  x: number;
  y: number;
  z: number;
  /** Linear colour: albedo for armour, light (may exceed 1) for glow. */
  color: THREE.Color;
  glow?: boolean;
}

export interface RigSpec {
  bones: RigBone[];
  boxes: RigBox[];
}

export interface RigMaterials {
  solid: THREE.MeshStandardMaterial;
  glow: THREE.MeshBasicMaterial;
}

export interface Rig {
  group: THREE.Group;
  bones: Record<string, THREE.Bone>;
  solid: THREE.SkinnedMesh;
  glow: THREE.SkinnedMesh | null;
}

interface Baked {
  solid: THREE.BufferGeometry;
  glow: THREE.BufferGeometry | null;
}

const baked = new Map<string, Baked>();

/** Rest-pose model-space position of every bone (bones are translated only at rest). */
function restPositions(spec: RigSpec): Map<string, THREE.Vector3> {
  const out = new Map<string, THREE.Vector3>();
  for (const b of spec.bones) {
    const p = new THREE.Vector3(b.x, b.y, b.z);
    if (b.parent) p.add(out.get(b.parent)!);
    out.set(b.name, p);
  }
  return out;
}

function bake(spec: RigSpec, glow: boolean, rest: Map<string, THREE.Vector3>, index: Map<string, number>): THREE.BufferGeometry | null {
  const boxes = spec.boxes.filter((b) => !!b.glow === glow);
  if (!boxes.length) return null;
  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  const skinI: number[] = [];
  const skinW: number[] = [];
  const idx: number[] = [];
  for (const b of boxes) {
    const g = new THREE.BoxGeometry(b.w, b.h, b.d).toNonIndexed();
    const o = rest.get(b.bone)!;
    const bi = index.get(b.bone)!;
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const base = pos.length / 3;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i) + b.x + o.x, p.getY(i) + b.y + o.y, p.getZ(i) + b.z + o.z);
      nrm.push(n.getX(i), n.getY(i), n.getZ(i));
      col.push(b.color.r, b.color.g, b.color.b);
      skinI.push(bi, 0, 0, 0);
      skinW.push(1, 0, 0, 0);
      idx.push(base + i);
    }
    g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinI, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinW, 4));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  // limbs swing out of the rest pose: pad the bounds so culling never clips a swung arm
  if (geo.boundingSphere) geo.boundingSphere.radius *= 1.3;
  return geo;
}

/** Builds one robot from `spec` (geometry cached under `key`), with its own bones and materials. */
export function buildRig(key: string, spec: RigSpec, mats: RigMaterials, castShadow: boolean): Rig {
  const rest = restPositions(spec);
  const index = new Map(spec.bones.map((b, i) => [b.name, i + 1] as const)); // 0 is the root
  let geo = baked.get(key);
  if (!geo) {
    geo = { solid: bake(spec, false, rest, index)!, glow: bake(spec, true, rest, index) };
    baked.set(key, geo);
  }
  const group = new THREE.Group();
  const root = new THREE.Bone();
  const bones: Record<string, THREE.Bone> = {};
  const list: THREE.Bone[] = [root];
  for (const b of spec.bones) {
    const bone = new THREE.Bone();
    bone.name = b.name;
    bone.position.set(b.x, b.y, b.z);
    (b.parent ? bones[b.parent] : root).add(bone);
    bones[b.name] = bone;
    list.push(bone);
  }
  group.add(root);
  group.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(list);
  const solid = new THREE.SkinnedMesh(geo.solid, mats.solid);
  solid.castShadow = castShadow;
  solid.userData.sharedGeometry = true;
  group.add(solid);
  solid.bind(skeleton);
  let glow: THREE.SkinnedMesh | null = null;
  if (geo.glow) {
    glow = new THREE.SkinnedMesh(geo.glow, mats.glow);
    glow.userData.sharedGeometry = true;
    group.add(glow);
    glow.bind(skeleton);
  }
  return { group, bones, solid, glow };
}

/** Linear colour from an sRGB hex, scaled (glow strengths above 1 feed bloom). */
export function rigColor(hex: number, scale = 1): THREE.Color {
  return new THREE.Color(hex).multiplyScalar(scale);
}
