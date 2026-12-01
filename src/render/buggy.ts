import * as THREE from 'three';

/** A hover-buggy: low wedge body, four glowing lift pads, a canopy and headlights. */
export class Buggy {
  readonly group = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly pads: THREE.Mesh[] = [];
  private readonly glow: THREE.MeshBasicMaterial;
  private readonly lamps: THREE.MeshBasicMaterial;
  private roll = 0;
  private pitch = 0;

  constructor(color = 0xffb347) {
    const hull = new THREE.MeshStandardMaterial({ color, metalness: 0.55, roughness: 0.35, flatShading: true });
    const dark = new THREE.MeshStandardMaterial({ color: 0x14181f, metalness: 0.6, roughness: 0.5, flatShading: true });
    this.glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x19e3c9).multiplyScalar(2.2) });
    this.lamps = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.95, 0.8).multiplyScalar(2.4) });

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.42, 3.2), hull);
    chassis.position.y = 0.62;
    const nose = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.3, 1.1), hull);
    nose.position.set(0, 0.5, 1.7);
    nose.rotation.x = 0.18;
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.55, 1.3), new THREE.MeshStandardMaterial({ color: 0x0b1118, metalness: 0.9, roughness: 0.1, transparent: true, opacity: 0.8 }));
    canopy.position.set(0, 1.05, -0.2);
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.1, 0.5), dark);
    spoiler.position.set(0, 1.15, -1.55);
    const fin1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.4), dark);
    fin1.position.set(0.7, 0.9, -1.5);
    const fin2 = fin1.clone();
    fin2.position.x = -0.7;
    const strip = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.06, 0.12), this.glow);
    strip.position.set(0, 0.85, 1.1);
    for (const sx of [-1, 1]) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.08), this.lamps);
      lamp.position.set(sx * 0.5, 0.58, 2.28);
      this.body.add(lamp);
      for (const sz of [-1, 1]) {
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.18, 12), this.glow);
        pad.position.set(sx * 0.95, 0.28, sz * 1.15);
        this.pads.push(pad);
        this.body.add(pad);
        const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.12, 12), dark);
        skirt.position.set(sx * 0.95, 0.42, sz * 1.15);
        this.body.add(skirt);
      }
    }
    this.body.add(chassis, nose, canopy, spoiler, fin1, fin2, strip);
    this.body.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true; });
    this.group.add(this.body);

    // underglow so it floats visibly on the ground
    const under = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.8).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x19e3c9).multiplyScalar(1.4), transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false }));
    under.position.y = 0.06;
    this.group.add(under);
  }

  /** Lift, lean into turns, nose up under power. */
  place(x: number, z: number, heading: number, speed: number, slip: number, time: number, occupied: boolean): void {
    this.group.position.set(x, 0, z);
    this.group.rotation.y = heading;
    const bob = 0.22 + Math.sin(time * 3 + x) * 0.03 + Math.min(0.12, Math.abs(speed) * 0.006);
    this.roll += (-slip * 0.045 - this.roll) * 0.2;
    this.pitch += (-speed * 0.004 - this.pitch) * 0.12;
    this.body.position.y = bob;
    this.body.rotation.set(this.pitch, 0, this.roll);
    for (const [i, p] of this.pads.entries()) p.scale.setScalar(1 + 0.12 * Math.sin(time * 14 + i) * (occupied ? 1 : 0.3));
    this.glow.color.setRGB(0.1, 0.89, 0.79).multiplyScalar(occupied ? 2.4 : 1.2);
  }

  dispose(): void {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[];
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat.dispose();
    });
  }
}
