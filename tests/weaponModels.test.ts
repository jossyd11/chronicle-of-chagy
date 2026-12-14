import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { WEAPON_ORDER, WEAPONS } from '../src/core/weapons';
import { createWeaponMesh, DissolveMaterialize } from '../src/render/materialize';
import { buildWeapon, disposeWeapon, WEAPON_GLOW, weaponMuzzle } from '../src/render/weaponModels';

const meshes = (g: THREE.Object3D): THREE.Mesh[] => { const out: THREE.Mesh[] = []; g.traverse((o) => { if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh); }); return out; };
const tris = (m: THREE.Mesh): number => (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;

describe('weapon models', () => {
  const held = WEAPON_ORDER.filter((id) => id !== 'laser');

  it('keeps every held weapon within four draw calls and a small triangle budget', () => {
    for (const id of held) {
      const ms = meshes(buildWeapon(id));
      expect(ms.length, id).toBeGreaterThanOrEqual(2);
      expect(ms.length, id).toBeLessThanOrEqual(4);
      expect(ms.reduce((n, m) => n + tris(m), 0), id).toBeLessThan(12000);
    }
  });

  it('gives the Visor Laser no mesh: it fires from the goggles', () => {
    expect(meshes(buildWeapon('laser'))).toHaveLength(0);
  });

  it('points the barrel along +Z with the muzzle at the front and the grip at the origin', () => {
    for (const id of held) {
      const box = new THREE.Box3().setFromObject(buildWeapon(id));
      expect(box.max.z, id).toBeGreaterThan(0.7);
      expect(box.min.z, id).toBeLessThan(0.3);
      expect(weaponMuzzle(id).z, id).toBeLessThanOrEqual(box.max.z + 0.05);
      expect(weaponMuzzle(id).z, id).toBeGreaterThan(box.max.z - 0.35);
    }
  });

  it('glows in the weapon colour above the bloom threshold', () => {
    for (const id of held) {
      const glow = meshes(buildWeapon(id)).find((m) => m.name.endsWith('-glow'))!;
      const mat = glow.material as THREE.MeshStandardMaterial;
      expect(mat.emissive.getHex()).toBe(new THREE.Color(WEAPONS[id].color).getHex());
      expect(mat.emissiveIntensity).toBeGreaterThan(0.85);
      expect(WEAPON_GLOW).toBeGreaterThan(0.85);
    }
  });

  it('shares geometry between instances and gives each its own materials', () => {
    const a = buildWeapon('sniper'), b = buildWeapon('sniper');
    expect(meshes(a)[0].geometry).toBe(meshes(b)[0].geometry);
    expect(meshes(a)[0].material).not.toBe(meshes(b)[0].material);
    disposeWeapon(a);
  });

  it('works with the materialize effect: starts dissolved, ends solid, and can reverse', () => {
    const g = createWeaponMesh('hammer');
    const fx = new DissolveMaterialize();
    const handle = (g.userData.dissolve as { uniforms: { uProgress: { value: number } } }[])[0];
    expect(handle.uniforms.uProgress.value).toBe(0);
    fx.materialize(g, 0.25);
    for (let i = 0; i < 30; i++) fx.update(0.02);
    expect(handle.uniforms.uProgress.value).toBeGreaterThan(1.2);
    let gone = false;
    fx.dematerialize(g, () => { gone = true; }, 0.3);
    for (let i = 0; i < 30; i++) fx.update(0.02);
    expect(gone).toBe(true);
    expect(handle.uniforms.uProgress.value).toBeLessThan(0.05);
    expect(buildWeapon('hammer', false).userData.dissolve[0].uniforms.uProgress.value).toBeGreaterThan(1);
  });
});
