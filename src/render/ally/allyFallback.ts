import * as THREE from 'three';
import type { AllyModelId } from './allyModelConfig';

/**
 * Procedural stand-ins for the ally models, used when a GLB is missing or fails to load.
 * Built from primitives with named joint groups (`part:<name>`) so `proceduralPose.ts` can
 * animate them. Geometry is created once and shared by every clone; each part group pivots at
 * its joint so rotating it swings the limb.
 */
export const PART_PREFIX = 'part:';
export type PartName = 'body' | 'head' | 'tail' | 'armL' | 'armR' | 'legL' | 'legR' | 'shield';

const geo = {
  limb: new THREE.CapsuleGeometry(0.07, 0.42, 4, 8),
  torso: new THREE.CapsuleGeometry(0.2, 0.5, 4, 10),
  head: new THREE.SphereGeometry(0.17, 14, 12),
  ear: new THREE.ConeGeometry(0.06, 0.16, 6),
  tail: new THREE.CapsuleGeometry(0.1, 0.7, 4, 8),
  shield: new THREE.CylinderGeometry(0.42, 0.42, 0.06, 6),
  band: new THREE.BoxGeometry(0.46, 0.08, 0.5),
  eye: new THREE.SphereGeometry(0.035, 8, 6),
};

function mat(color: number, emissive = 0, intensity = 0): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.1, emissive, emissiveIntensity: intensity });
}

function part(name: PartName, parent: THREE.Object3D, x: number, y: number, z: number): THREE.Group {
  const g = new THREE.Group();
  g.name = PART_PREFIX + name;
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

function mesh(g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Mesh {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = true;
  parent.add(o);
  return o;
}

/** Roughly human-height squirrel: torso, head with ears, big tail, limbs, glowing eye. */
function buildSquirrel(): THREE.Group {
  const root = new THREE.Group();
  const fur = mat(0xd98a3d);
  const glow = mat(0x221133, 0xb24ae0, 1.2);
  const body = part('body', root, 0, 0.95, 0);
  mesh(geo.torso, fur, body, 0, 0.1, 0);
  const head = part('head', body, 0, 0.62, 0.05);
  mesh(geo.head, fur, head);
  mesh(geo.ear, fur, head, -0.09, 0.2, 0);
  mesh(geo.ear, fur, head, 0.09, 0.2, 0);
  mesh(geo.eye, glow, head, 0.07, 0.03, 0.15);
  mesh(geo.eye, glow, head, -0.07, 0.03, 0.15);
  const tail = part('tail', body, 0, -0.15, -0.2);
  const t = mesh(geo.tail, fur, tail, 0, 0.35, -0.12);
  t.rotation.x = -0.5;
  for (const s of [-1, 1] as const) {
    mesh(geo.limb, fur, part(s < 0 ? 'armL' : 'armR', body, s * 0.28, 0.45, 0), 0, -0.22, 0);
    mesh(geo.limb, fur, part(s < 0 ? 'legL' : 'legR', root, s * 0.12, 0.85, 0), 0, -0.4, 0);
  }
  return root;
}

/** Bulky ex-mercenary: broad torso, emerald-gold jacket, red scarf, hex shield on the left arm. */
function buildPako(bulk: number): THREE.Group {
  const root = new THREE.Group();
  const jacket = mat(0x1f8f5f);
  const gold = mat(0xd9a93a);
  const red = mat(0xc0283a);
  const skin = mat(0xc89870);
  const body = part('body', root, 0, 1.0, 0);
  body.scale.set(bulk, 1, bulk);
  mesh(geo.torso, jacket, body, 0, 0.1, 0);
  mesh(geo.band, red, body, 0, 0.42, 0).scale.set(0.9, 1, 0.5);
  const head = part('head', body, 0, 0.66, 0.02);
  mesh(geo.head, skin, head);
  mesh(geo.band, gold, head, 0, 0.14, 0).scale.set(0.45, 0.9, 0.45);
  for (const s of [-1, 1] as const) {
    const arm = part(s < 0 ? 'armL' : 'armR', body, s * 0.3, 0.45, 0);
    mesh(geo.limb, jacket, arm, 0, -0.22, 0).scale.set(1.2, 1, 1.2);
    mesh(geo.limb, gold, part(s < 0 ? 'legL' : 'legR', root, s * 0.14 * bulk, 0.9, 0), 0, -0.42, 0).scale.set(1.25, 1, 1.25);
  }
  const shield = part('shield', body, -0.55, 0.5, 0.15);
  mesh(geo.shield, gold, shield).rotation.x = Math.PI / 2;
  shield.visible = false;
  return root;
}

/** Builds a fresh fallback model. Geometry is shared across calls; materials are per call. */
export function buildFallbackAlly(id: AllyModelId, bulk = 1): THREE.Group {
  const g = id === 'squirrel' ? buildSquirrel() : buildPako(bulk);
  g.userData.fallback = true;
  return g;
}

/** Looks a named joint group up inside a clone (userData does not survive clone, names do). */
export function findPart(root: THREE.Object3D, name: PartName): THREE.Object3D | null {
  return root.getObjectByName(PART_PREFIX + name) ?? null;
}

export function disposeFallbackGeometry(): void {
  for (const g of Object.values(geo)) g.dispose();
}
