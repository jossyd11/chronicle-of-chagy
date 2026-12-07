import * as THREE from 'three';
import { mergeStaticByMaterial } from './mergeStatic';

/** A slice of pizza: a small love letter to the Pizzarophuges community, hidden around the arena. */
export function buildPizzaSlice(): THREE.Group {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(-0.5, 1.15);
  shape.quadraticCurveTo(0, 1.32, 0.5, 1.15);
  shape.lineTo(0, 0);
  const cheese = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2 }),
    new THREE.MeshStandardMaterial({ color: 0xffc83d, roughness: 0.55, emissive: 0xff9a1a, emissiveIntensity: 0.55 }),
  );
  const crust = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.1, 1.04, 10).rotateZ(Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0xb8742a, roughness: 0.8, emissive: 0x6a3a10, emissiveIntensity: 0.4 }),
  );
  crust.position.set(0, 1.26, 0.07);
  const pep = new THREE.MeshStandardMaterial({ color: 0xc8281e, roughness: 0.5, emissive: 0x7a0a08, emissiveIntensity: 0.6 });
  for (const [px, py] of [[-0.18, 0.85], [0.2, 0.7], [0.0, 0.42]] as const) {
    const d = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 12).rotateX(Math.PI / 2), pep);
    d.position.set(px, py, 0.16);
    g.add(d);
  }
  const glow = new THREE.Mesh(
    new THREE.RingGeometry(0.7, 0.95, 28).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.75, 0.25).multiplyScalar(1.6), transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
  );
  glow.position.y = -0.55;
  // cheese, crust and the three pepperoni never move apart: one draw per material (3, not 5)
  const parts = [cheese, crust, ...(g.children as THREE.Mesh[])];
  const inner = new THREE.Group();
  for (const m of mergeStaticByMaterial(parts)) inner.add(m);
  for (const m of parts) m.geometry.dispose();
  inner.rotation.set(Math.PI / 2 - 0.35, 0, 0);
  inner.position.y = 0.2;
  g.children.length = 0;
  g.add(inner, glow);
  g.userData.inner = inner;
  g.scale.setScalar(0.9);
  return g;
}
