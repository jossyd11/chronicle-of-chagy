import * as THREE from 'three';

/**
 * MARU's gunship: a big wedge of black armour with red engine glows and a searchlight, crossing
 * the sky above the glass skyline. It is the demo's first set piece. Purely a spectacle plus a
 * timer; the game decides what it does while it is overhead.
 */
export class Gunship {
  readonly group = new THREE.Group();
  readonly light: THREE.SpotLight;
  private readonly engines: THREE.MeshBasicMaterial;
  private readonly beam: THREE.Mesh;

  constructor() {
    const hull = new THREE.MeshStandardMaterial({ color: 0x15181f, metalness: 0.8, roughness: 0.35, flatShading: true });
    this.engines = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.12, 0.2).multiplyScalar(2.8) });
    const body = new THREE.Mesh(new THREE.BoxGeometry(5, 1.6, 14), hull);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(2.4, 6, 4), hull);
    nose.rotation.x = Math.PI / 2;
    nose.position.z = 9.5;
    nose.rotation.z = Math.PI / 4;
    const wing = new THREE.Mesh(new THREE.BoxGeometry(22, 0.35, 5), hull);
    wing.position.set(0, 0.2, -2.5);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.4, 3.4, 3), hull);
    tail.position.set(0, 2, -6.5);
    this.group.add(body, nose, wing, tail);
    for (const sx of [-1, 1]) {
      for (const dx of [5, 9]) {
        const e = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.7, 2.2, 10), this.engines);
        e.rotation.x = Math.PI / 2;
        e.position.set(sx * dx, 0, -5);
        this.group.add(e);
      }
    }
    this.light = new THREE.SpotLight(0xff4a5c, 0, 90, 0.34, 0.6, 1);
    this.light.position.set(0, -0.5, 6);
    this.light.target.position.set(0, -30, 18);
    this.group.add(this.light, this.light.target);
    this.beam = new THREE.Mesh(
      new THREE.ConeGeometry(7, 40, 20, 1, true).translate(0, -20, 0).rotateX(0.5),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.2, 0.3), transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }),
    );
    this.beam.position.set(0, -0.5, 6);
    this.group.add(this.beam);
    this.group.visible = false;
    this.group.traverse((o) => { if ((o as THREE.Mesh).isMesh && o !== this.beam) (o as THREE.Mesh).castShadow = false; });
  }

  /** Place along its flight path. t runs 0 to 1. */
  fly(t: number, from: THREE.Vector3, to: THREE.Vector3, time: number): void {
    this.group.visible = t > 0 && t < 1;
    this.group.position.lerpVectors(from, to, t);
    this.group.position.y += Math.sin(t * Math.PI) * 6;
    this.group.rotation.set(0.05 * Math.sin(time), Math.atan2(to.x - from.x, to.z - from.z), 0.1 * Math.sin(time * 0.7));
    this.light.intensity = 260 * Math.sin(t * Math.PI);
    (this.beam.material as THREE.MeshBasicMaterial).opacity = 0.12 * Math.sin(t * Math.PI);
    this.engines.color.setRGB(1, 0.12, 0.2).multiplyScalar(2 + Math.sin(time * 18) * 0.6);
  }
}
