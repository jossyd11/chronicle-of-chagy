import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { WeaponId } from '../core/weapons';
import { WEAPONS } from '../core/weapons';

/**
 * Procedural, lit weapon models (barrel along +Z, grip at the origin, up is +Y).
 *
 * Each weapon is built from a handful of rounded, lathed and ringed parts, then merged by material
 * role so it costs at most four draw calls. Geometry is built once per weapon and shared. Colours
 * come from `WEAPONS[id].color`; the `glow` role is pushed above 1.0 so bloom picks it up.
 * The materialize dissolve is patched into the standard material, so the effect still works
 * and the weapon is lit by the sun, hemisphere light and sky environment like everything else.
 */

type Role = 'body' | 'trim' | 'accent' | 'glow';
const ROLES: Role[] = ['body', 'trim', 'accent', 'glow'];

/** Shared by every material of one weapon instance; the materializer drives `uProgress`. */
export interface DissolveHandle {
  uniforms: { uProgress: { value: number } };
}

class Builder {
  private readonly parts: Record<Role, THREE.BufferGeometry[]> = { body: [], trim: [], accent: [], glow: [] };

  add(role: Role, geo: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): this {
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    g.deleteAttribute('uv'); // not used; keeps every part's attribute set identical for merging
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    if (rz) g.rotateZ(rz);
    g.translate(x, y, z);
    this.parts[role].push(g);
    return this;
  }

  /** Part placed at `radius` from the barrel axis, `angle` radians around it (0 = straight up). */
  polar(role: Role, geo: THREE.BufferGeometry, radius: number, angle: number, z: number, tilt = 0): this {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    g.deleteAttribute('uv');
    if (tilt) g.rotateX(tilt);
    g.translate(0, radius, z);
    g.rotateZ(-angle);
    this.parts[role].push(g);
    return this;
  }

  build(): Record<Role, THREE.BufferGeometry | null> {
    const out = {} as Record<Role, THREE.BufferGeometry | null>;
    for (const r of ROLES) {
      const merged = this.parts[r].length ? mergeGeometries(this.parts[r], false) : null;
      for (const g of this.parts[r]) g.dispose();
      out[r] = merged;
    }
    return out;
  }
}

// shape helpers, all aligned to the Z axis -------------------------------------------------------
const rbox = (w: number, h: number, l: number, r = 0.012): THREE.BufferGeometry => new RoundedBoxGeometry(w, h, l, 2, Math.min(r, w / 2.2, h / 2.2, l / 2.2));
/** Cylinder along Z. `rFront` is the radius at +Z, `rBack` at -Z. */
const cyl = (rFront: number, rBack: number, len: number, seg = 20): THREE.BufferGeometry => new THREE.CylinderGeometry(rFront, rBack, len, seg, 1).rotateX(Math.PI / 2);
/** Ring around the Z axis. */
const ring = (radius: number, tube: number, seg = 28): THREE.BufferGeometry => new THREE.TorusGeometry(radius, tube, 8, seg);
/** Cone along Z with its tip at +Z. */
const cone = (radius: number, len: number, seg = 20): THREE.BufferGeometry => new THREE.ConeGeometry(radius, len, seg, 1).rotateX(Math.PI / 2);
const ball = (r: number, seg = 14): THREE.BufferGeometry => new THREE.SphereGeometry(r, seg, Math.round(seg * 0.7));
/** Ring that stands in the YZ plane (for dials on the side of a body). */
const sideRing = (radius: number, tube: number): THREE.BufferGeometry => new THREE.TorusGeometry(radius, tube, 8, 24).rotateY(Math.PI / 2);

interface Spec { build: () => Record<Role, THREE.BufferGeometry | null>; muzzleZ: number }

const SPECS: Record<WeaponId, Spec> = {
  pistol: {
    muzzleZ: 0.82,
    build: () => new Builder()
      .add('body', rbox(0.13, 0.16, 0.56, 0.035), 0, 0.04, 0.3)
      .add('accent', rbox(0.12, 0.09, 0.42, 0.025), 0, -0.05, 0.25)
      .add('body', rbox(0.1, 0.27, 0.13, 0.03), 0, -0.2, 0.05, -0.22)
      .add('trim', rbox(0.112, 0.19, 0.07, 0.02), 0, -0.2, 0.05, -0.22)
      .add('trim', sideRing(0.05, 0.008), 0, -0.1, 0.2)
      .add('trim', cyl(0.032, 0.036, 0.24), 0, 0.04, 0.7)
      .add('glow', ring(0.04, 0.01), 0, 0.04, 0.82)
      .add('glow', sideRing(0.045, 0.01), 0.068, 0.04, 0.3)
      .add('glow', sideRing(0.045, 0.01), -0.068, 0.04, 0.3)
      .add('glow', rbox(0.03, 0.01, 0.34, 0.004), 0, 0.125, 0.3)
      .add('glow', cyl(0.028, 0.028, 0.12), 0, 0.05, -0.04)
      .add('trim', rbox(0.02, 0.03, 0.03, 0.006), 0, 0.15, 0.56)
      .add('trim', rbox(0.04, 0.03, 0.03, 0.006), 0, 0.15, 0.04)
      .build(),
  },
  scatter: {
    muzzleZ: 1.03,
    build: () => {
      const b = new Builder()
        .add('body', rbox(0.26, 0.26, 0.6, 0.045), 0, 0, 0.3)
        .add('accent', rbox(0.2, 0.08, 0.5, 0.02), 0, 0.15, 0.34)
        .add('body', rbox(0.14, 0.16, 0.2, 0.03), 0, 0, -0.12)
        .add('body', rbox(0.11, 0.28, 0.14, 0.03), 0, -0.22, 0.1, -0.25)
        .add('accent', rbox(0.14, 0.12, 0.22, 0.03), 0, -0.16, 0.62)
        .add('glow', rbox(0.01, 0.1, 0.3, 0.004), 0.134, 0, 0.3)
        .add('glow', rbox(0.01, 0.1, 0.3, 0.004), -0.134, 0, 0.3);
      for (const x of [-0.085, 0.085]) {
        b.add('trim', cyl(0.1, 0.075, 0.5), x, 0, 0.78).add('glow', ring(0.062, 0.012), x, 0, 1.03);
      }
      for (let i = 0; i < 5; i++) b.add('trim', rbox(0.22, 0.05, 0.02, 0.006), 0, 0.2, 0.14 + i * 0.1);
      for (const z of [0.56, 0.7, 0.84]) b.add('glow', ring(0.19, 0.018), 0, 0, z);
      return b.build();
    },
  },
  lance: {
    muzzleZ: 1.92,
    build: () => {
      const b = new Builder()
        .add('body', cyl(0.045, 0.045, 1.35), 0, 0, 0.5)
        .add('trim', cyl(0.1, 0.07, 0.1), 0, 0, 1.2)
        .add('glow', ring(0.11, 0.016), 0, 0, 1.27)
        .add('trim', cone(0.085, 0.62, 6), 0, 0, 1.6)
        .add('glow', rbox(0.012, 0.2, 0.46, 0.004), 0, 0, 1.5)
        .add('glow', rbox(0.2, 0.012, 0.46, 0.004), 0, 0, 1.5)
        .add('glow', ring(0.14, 0.012), 0, 0, 0.8)
        .add('glow', ring(0.11, 0.01), 0, 0, 1.0)
        .add('glow', ball(0.065), 0, 0, -0.2)
        .add('trim', cyl(0.07, 0.05, 0.1), 0, 0, -0.1);
      for (const z of [-0.02, 0.07, 0.16, 0.25]) b.add('trim', ring(0.052, 0.013), 0, 0, z);
      return b.build();
    },
  },
  laser: { muzzleZ: 0, build: () => ({ body: null, trim: null, accent: null, glow: null }) },
  hammer: {
    muzzleZ: 1.2,
    build: () => {
      const b = new Builder()
        .add('body', cyl(0.05, 0.04, 0.82), 0, 0, 0.4)
        .add('trim', ball(0.065), 0, 0, -0.02)
        .add('trim', cyl(0.09, 0.07, 0.1), 0, 0, 0.72)
        .add('accent', rbox(0.36, 0.3, 0.5, 0.035), 0, 0, 0.98)
        .add('glow', rbox(0.375, 0.315, 0.05, 0.008), 0, 0, 0.98)
        .add('glow', rbox(0.016, 0.006, 0.3, 0.002), 0.06, 0.152, 1.0, 0, 0.35)
        .add('glow', rbox(0.016, 0.006, 0.26, 0.002), -0.08, 0.152, 0.96, 0, -0.5)
        .add('glow', rbox(0.016, 0.006, 0.2, 0.002), 0.0, 0.152, 1.08, 0, 0.1);
      for (const x of [-0.23, 0.23]) b.add('trim', new THREE.CylinderGeometry(0.17, 0.15, 0.1, 8).rotateZ(Math.PI / 2), x, 0, 0.98);
      for (const z of [0.85, 0.98, 1.11]) b.add('trim', new THREE.ConeGeometry(0.04, 0.14, 6), 0, 0.22, z);
      for (let i = 0; i < 4; i++) b.add('trim', ring(0.056, 0.012), 0, 0, 0.1 + i * 0.1);
      return b.build();
    },
  },
  seeker: {
    muzzleZ: 0.8,
    build: () => {
      const b = new Builder()
        .add('body', cyl(0.1, 0.11, 0.55, 24), 0, 0, 0.1)
        .add('accent', cyl(0.035, 0.1, 0.34, 24), 0, 0, 0.56)
        .add('glow', ball(0.048), 0, 0, 0.76)
        .add('trim', ring(0.115, 0.02), 0, 0, 0.36)
        .add('trim', ring(0.115, 0.02), 0, 0, -0.1)
        .add('glow', ring(0.106, 0.012), 0, 0, 0.18)
        .add('trim', cyl(0.085, 0.06, 0.1), 0, 0, -0.22)
        .add('glow', ring(0.06, 0.014), 0, 0, -0.275)
        .add('body', rbox(0.09, 0.22, 0.12, 0.025), 0, -0.16, 0.0, -0.2)
        .add('trim', rbox(0.02, 0.03, 0.04, 0.006), 0, 0.125, 0.4);
      for (let i = 0; i < 3; i++) b.polar('accent', rbox(0.016, 0.15, 0.24, 0.006), 0.15, (i * Math.PI * 2) / 3 + Math.PI, -0.05, 0.25);
      return b.build();
    },
  },
  sniper: {
    muzzleZ: 1.36,
    build: () => {
      const b = new Builder()
        .add('body', rbox(0.1, 0.15, 0.5, 0.025), 0, 0, 0.05)
        .add('trim', cyl(0.026, 0.03, 1.1), 0, 0, 0.72)
        .add('body', cyl(0.05, 0.05, 0.5), 0, 0, 0.5)
        .add('trim', cyl(0.045, 0.04, 0.12), 0, 0, 1.3)
        .add('glow', ring(0.046, 0.008), 0, 0, 1.36)
        .add('body', cyl(0.045, 0.045, 0.38), 0, 0.14, 0.1)
        .add('trim', cyl(0.06, 0.045, 0.08), 0, 0.14, 0.32)
        .add('trim', cyl(0.045, 0.06, 0.08), 0, 0.14, -0.1)
        .add('glow', cyl(0.052, 0.052, 0.01), 0, 0.14, 0.365)
        .add('glow', cyl(0.052, 0.052, 0.01), 0, 0.14, -0.145)
        .add('trim', rbox(0.03, 0.06, 0.04, 0.006), 0, 0.09, 0.0)
        .add('trim', rbox(0.03, 0.06, 0.04, 0.006), 0, 0.09, 0.2)
        .add('body', rbox(0.08, 0.17, 0.32, 0.025), 0, -0.03, -0.34)
        .add('accent', rbox(0.07, 0.04, 0.2, 0.012), 0, 0.07, -0.32)
        .add('trim', rbox(0.09, 0.2, 0.04, 0.012), 0, -0.03, -0.52)
        .add('body', rbox(0.07, 0.2, 0.09, 0.02), 0, -0.15, -0.05, -0.25)
        .add('accent', rbox(0.07, 0.14, 0.12, 0.02), 0, -0.12, 0.15)
        .add('trim', cyl(0.008, 0.008, 0.3), 0.03, -0.07, 0.62)
        .add('trim', cyl(0.008, 0.008, 0.3), -0.03, -0.07, 0.62);
      for (const x of [-0.07, 0.07]) b.add('glow', cyl(0.009, 0.009, 0.9), x, 0, 0.75);
      for (const z of [0.45, 0.8, 1.15]) b.add('trim', rbox(0.16, 0.022, 0.03, 0.006), 0, 0, z);
      return b.build();
    },
  },
};

const geometryCache = new Map<WeaponId, Record<Role, THREE.BufferGeometry | null>>();

function geometryFor(id: WeaponId): Record<Role, THREE.BufferGeometry | null> {
  let g = geometryCache.get(id);
  if (!g) { g = SPECS[id].build(); geometryCache.set(id, g); }
  return g;
}

/** Patches the materialize dissolve (hashed-voxel discard plus a hot edge) into a standard material. */
function withDissolve(mat: THREE.MeshStandardMaterial, handle: DissolveHandle): THREE.MeshStandardMaterial {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uProgress = handle.uniforms.uProgress;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDissolveP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDissolveP = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uProgress;
        varying vec3 vDissolveP;
        float dissolveHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        float dissolveN = dissolveHash(floor(vDissolveP * 26.0)) * 0.55 + clamp(vDissolveP.z * 0.6 + 0.5, 0.0, 1.0) * 0.45;
        if (dissolveN > uProgress) discard;
        float dissolveEdge = 1.0 - smoothstep(0.0, 0.14, uProgress - dissolveN);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += dissolveEdge * vec3(1.8, 2.0, 2.2);`);
  };
  mat.customProgramCacheKey = () => 'weapon-dissolve-v1';
  return mat;
}

/** Strength of the glow role. Above 1.0 so the bloom threshold (0.85) catches it. */
export const WEAPON_GLOW = 2.6;

function materialsFor(color: number, handle: DissolveHandle): Record<Role, THREE.MeshStandardMaterial> {
  const tint = new THREE.Color(color);
  return {
    body: withDissolve(new THREE.MeshStandardMaterial({ color: 0x232830, metalness: 0.6, roughness: 0.42 }), handle),
    trim: withDissolve(new THREE.MeshStandardMaterial({ color: 0xaab3c0, metalness: 0.75, roughness: 0.28 }), handle),
    accent: withDissolve(new THREE.MeshStandardMaterial({ color: new THREE.Color(0x232830).lerp(tint, 0.38), metalness: 0.55, roughness: 0.4, emissive: tint, emissiveIntensity: 0.08 }), handle),
    glow: withDissolve(new THREE.MeshStandardMaterial({ color: 0x0a0c10, metalness: 0, roughness: 0.6, emissive: tint, emissiveIntensity: WEAPON_GLOW }), handle),
  };
}

/** Where the shots leave the model, in the model's own frame (x right, y up, z forward). */
export function weaponMuzzle(id: WeaponId): THREE.Vector3 {
  return new THREE.Vector3(0, id === 'pistol' ? 0.04 : 0, SPECS[id].muzzleZ);
}

/**
 * Builds a weapon model. `userData.dissolve` holds the handle the materialize effect drives; the
 * model starts fully dissolved when `startDissolved` is true (the in-game default) and fully solid
 * otherwise (studio and card renders). Geometry is shared between instances; materials are not.
 */
export function buildWeapon(id: WeaponId, startDissolved = true): THREE.Group {
  const handle: DissolveHandle = { uniforms: { uProgress: { value: startDissolved ? 0 : 2 } } };
  const geos = geometryFor(id);
  const mats = materialsFor(WEAPONS[id].color, handle);
  const g = new THREE.Group();
  g.name = `weapon-${id}`;
  for (const r of ROLES) {
    const geo = geos[r];
    if (!geo) continue;
    const m = new THREE.Mesh(geo, mats[r]);
    m.name = `${id}-${r}`;
    m.castShadow = false;
    g.add(m);
  }
  g.userData.dissolve = [handle];
  g.userData.materials = mats;
  g.userData.muzzle = weaponMuzzle(id);
  return g;
}

/** Releases the materials of a model made by `buildWeapon` (geometry is shared and kept). */
export function disposeWeapon(g: THREE.Object3D): void {
  const mats = g.userData.materials as Record<Role, THREE.Material> | undefined;
  if (mats) for (const m of Object.values(mats)) m.dispose();
}
