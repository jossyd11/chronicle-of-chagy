import * as THREE from 'three';
import { mergeStaticByMaterial } from './mergeStatic';

/** Anything CHAGY can mount and drive: a buggy or a hoverbike share this surface. */
export interface RidableMesh {
  readonly group: THREE.Group;
  place(x: number, z: number, heading: number, speed: number, slip: number, time: number, occupied: boolean): void;
  dispose(): void;
}

/** A hover-buggy: low wedge body, four glowing lift pads, a canopy and headlights. */
export class Buggy implements RidableMesh {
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
    // static parts are merged per material (one draw call each instead of ~13 per vehicle);
    // only the pulsing lift pads stay separate meshes
    const statics: THREE.Mesh[] = [chassis, nose, canopy, spoiler, fin1, fin2, strip];
    for (const sx of [-1, 1]) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.08), this.lamps);
      lamp.position.set(sx * 0.5, 0.58, 2.28);
      statics.push(lamp);
      for (const sz of [-1, 1]) {
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.18, 12), this.glow);
        pad.position.set(sx * 0.95, 0.28, sz * 1.15);
        this.pads.push(pad);
        this.body.add(pad);
        const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.12, 12), dark);
        skirt.position.set(sx * 0.95, 0.42, sz * 1.15);
        statics.push(skirt);
      }
    }
    for (const m of mergeStaticByMaterial(statics, [hull, dark])) this.body.add(m);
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

/**
 * A sci-fi hoverbike: a narrow mono-chassis CHAGY straddles rather than sits inside. One front
 * lift fan under an angled nose fairing, a rear thruster that flares with speed, and a single
 * tail fin instead of the buggy's wide spoiler. Leans hard into turns like a real bike.
 */
export class Hoverbike implements RidableMesh {
  readonly group = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly frontFan: THREE.Mesh;
  private readonly thruster: THREE.MeshBasicMaterial;
  private readonly rim: THREE.MeshBasicMaterial;
  private roll = 0;
  private pitch = 0;

  constructor(color = 0x6ff7ff) {
    const hull = new THREE.MeshStandardMaterial({ color, metalness: 0.65, roughness: 0.3, flatShading: true });
    const dark = new THREE.MeshStandardMaterial({ color: 0x11141b, metalness: 0.7, roughness: 0.45, flatShading: true });
    this.rim = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x19e3c9).multiplyScalar(2.2) });
    this.thruster = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.55, 0.2).multiplyScalar(2.6), transparent: true, opacity: 0.85 });

    // keel: a low, narrow running board along the belly — the thing the lift fans and
    // thruster actually mount to, kept thin so it reads as an undercarriage, not the body
    const keel = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 2.6), hull);
    keel.position.y = 0.3;
    // tapered nose fairing, swept forward and down like a bike's front cowl
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.15, 6), hull);
    nose.rotation.x = Math.PI / 2 + 0.3;
    nose.position.set(0, 0.42, 1.5);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.4), new THREE.MeshStandardMaterial({ color: 0x0b1118, metalness: 0.9, roughness: 0.1, transparent: true, opacity: 0.85 }));
    visor.position.set(0, 0.6, 0.95);
    visor.rotation.x = -0.4;
    // raised seat hump, tall enough that the rider visibly sits up and astride it.
    // CHAGY's feet are planted at a fixed y=0.5 on any vehicle (see Game.ts), so the seat
    // top sits just below that — he reads as straddling it, not standing on the hull.
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.85), dark);
    seat.position.set(0, 0.52, -0.25);
    const seatCap = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.9), hull);
    seatCap.position.set(0, 0.68, -0.25);
    // tall single tail fin, well clear of the seat so it reads against the sky
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.85, 0.5), dark);
    fin.position.set(0, 0.95, -1.35);
    fin.rotation.x = 0.22;
    // front lift fan, slung low under the nose
    this.frontFan = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.38, 0.14, 14), this.rim);
    this.frontFan.position.set(0, 0.06, 1.25);
    const fanSkirt = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.09, 14), dark);
    fanSkirt.position.set(0, 0.14, 1.25);
    // handlebars: swept up and forward from the nose, at roughly hand height for a seated rider
    const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.95, 0.8).multiplyScalar(2.4) });
    const statics: THREE.Mesh[] = [keel, nose, visor, seat, seatCap, fin, fanSkirt];
    for (const sx of [-1, 1]) {
      const riser = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.32, 0.07), dark);
      riser.position.set(sx * 0.1, 0.72, 1.3);
      riser.rotation.z = sx * 0.18;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.07, 0.07), dark);
      bar.position.set(sx * 0.35, 0.86, 1.3);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.05), lampMat);
      lamp.position.set(sx * 0.14, 0.4, 2.05);
      statics.push(riser, bar, lamp);
    }
    // rear thruster cone, the bike's only propulsion glow
    const thrusterMesh = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.65, 10, 1, true).rotateX(-Math.PI / 2), this.thruster);
    thrusterMesh.position.set(0, 0.32, -1.65);

    // static parts merge per material; the spinning front fan and the thruster stay separate
    for (const m of mergeStaticByMaterial(statics, [hull, dark])) this.body.add(m);
    this.body.add(this.frontFan, thrusterMesh);
    this.group.add(this.body);

    // underglow, narrower than the buggy's to match the bike's footprint
    const under = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 3.2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x19e3c9).multiplyScalar(1.4), transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }));
    under.position.y = 0.05;
    this.group.add(under);
  }

  /** Lift, lean hard into turns (more than the buggy), thruster flares with speed. */
  place(x: number, z: number, heading: number, speed: number, slip: number, time: number, occupied: boolean): void {
    this.group.position.set(x, 0, z);
    this.group.rotation.y = heading;
    const bob = 0.2 + Math.sin(time * 3.4 + x) * 0.025 + Math.min(0.1, Math.abs(speed) * 0.005);
    // a bike banks much harder than a four-pad buggy
    this.roll += (-slip * 0.11 - this.roll) * 0.22;
    this.pitch += (-speed * 0.005 - this.pitch) * 0.14;
    this.body.position.y = bob;
    this.body.rotation.set(this.pitch, 0, this.roll);
    this.frontFan.rotation.y += (1 + Math.abs(speed) * 0.08) * 0.3;
    this.rim.color.setRGB(0.1, 0.89, 0.79).multiplyScalar(occupied ? 2.4 : 1.2);
    const thrust = Math.min(1, Math.abs(speed) / 14);
    this.thruster.opacity = 0.35 + 0.55 * thrust * (occupied ? 1 : 0.4);
    this.thruster.color.setRGB(1, 0.55 - 0.15 * thrust, 0.2).multiplyScalar(2.2 + thrust * 1.4);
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
