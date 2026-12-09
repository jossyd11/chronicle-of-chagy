import * as THREE from 'three';

/** The convoy vehicle: a low hover cart with a lamp, built from primitives (no model file to fail to load). */
export class ConvoyActor {
  readonly group = new THREE.Group();
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly mats: THREE.Material[] = [];
  private readonly lamp: THREE.Mesh;

  constructor() {
    const body = new THREE.MeshStandardMaterial({ color: 0x2b3340, roughness: 0.55, metalness: 0.5 });
    const trim = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x19e3c9).multiplyScalar(1.6) });
    const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd27a).multiplyScalar(2.2) });
    this.mats.push(body, trim, lampMat);
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, cast = true): THREE.Mesh => {
      this.geos.push(g);
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(x, y, z);
      mesh.castShadow = cast;
      this.group.add(mesh);
      return mesh;
    };
    add(new THREE.BoxGeometry(1.5, 0.7, 2.6), body, 0, 0.75, 0);
    add(new THREE.BoxGeometry(1.1, 0.5, 1.2), body, 0, 1.3, -0.3);
    add(new THREE.BoxGeometry(1.56, 0.08, 2.66), trim, 0, 0.45, 0, false);
    add(new THREE.BoxGeometry(1.2, 0.1, 0.1), trim, 0, 1.58, 0.5, false);
    // the lamp on a mast: the convoy's lighting cue
    add(new THREE.CylinderGeometry(0.05, 0.05, 1.4, 6), body, 0, 2.0, -0.9);
    this.lamp = add(new THREE.SphereGeometry(0.22, 12, 8), lampMat, 0, 2.75, -0.9, false);
  }

  setPose(x: number, y: number, z: number, heading: number, time: number): void {
    this.group.position.set(x, y + Math.sin(time * 2.2) * 0.06, z);
    this.group.rotation.y = heading;
    this.lamp.scale.setScalar(1 + Math.sin(time * 5) * 0.08);
  }

  /** World position of the lamp, for the light pool. */
  lampPosition(out: THREE.Vector3): THREE.Vector3 {
    return this.lamp.getWorldPosition(out);
  }

  dispose(): void {
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    this.group.removeFromParent();
  }
}
