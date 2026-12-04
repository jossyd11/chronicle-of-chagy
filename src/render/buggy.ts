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
    // the saddle: dark padded leather with glowing amber piping, so the seat reads as the bike's centrepiece
    const leather = new THREE.MeshStandardMaterial({ color: 0x1d1511, metalness: 0.15, roughness: 0.62, flatShading: true });
    const piping = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.55, 0.18).multiplyScalar(2.4) });
    const glass = new THREE.MeshStandardMaterial({ color: 0x0b1118, metalness: 0.9, roughness: 0.1, transparent: true, opacity: 0.85 });
    const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.95, 0.8).multiplyScalar(2.4) });
    this.rim = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x19e3c9).multiplyScalar(2.2) });
    this.thruster = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.55, 0.2).multiplyScalar(2.6), transparent: true, opacity: 0.85 });

    const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, rx = 0): THREE.Mesh => {
      const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      o.position.set(x, y, z);
      o.rotation.x = rx;
      return o;
    };
    const statics: THREE.Mesh[] = [];

    // ---- chassis: a wider keel with side pods, so the bike has real mass under the rider ----
    statics.push(box(0.5, 0.16, 2.7, hull, 0, 0.3, 0));
    for (const sx of [-1, 1]) {
      statics.push(box(0.14, 0.16, 1.4, hull, sx * 0.3, 0.3, 0.1));
      // footboards sit just outboard of the pods; the rider's boots rest on these
      statics.push(box(0.34, 0.04, 0.5, dark, sx * 0.46, 0.33, 0.42));
      statics.push(box(0.34, 0.012, 0.012, piping, sx * 0.46, 0.356, 0.67));
    }
    // tapered nose fairing swept forward and down like a bike's front cowl
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.15, 6), hull);
    nose.rotation.x = Math.PI / 2 + 0.3;
    nose.position.set(0, 0.42, 1.55);
    statics.push(nose);
    // windscreen and headlamps
    const screen = box(0.34, 0.2, 0.05, glass, 0, 0.92, 0.95, -0.55);
    statics.push(screen);
    for (const sx of [-1, 1]) statics.push(box(0.12, 0.09, 0.05, lampMat, sx * 0.14, 0.4, 2.05));

    // ---- the saddle: padded base, cushion, backrest and amber piping ----
    statics.push(box(0.5, 0.22, 0.95, dark, 0, 0.5, 0));
    statics.push(box(0.46, 0.12, 0.88, leather, 0, 0.66, 0));
    // raised front and rear swells so he sits IN the seat, not on top of it
    statics.push(box(0.46, 0.08, 0.14, leather, 0, 0.74, 0.38));
    statics.push(box(0.5, 0.34, 0.1, leather, 0, 0.82, -0.52, -0.22)); // backrest, raked back
    for (const sx of [-1, 1]) {
      statics.push(box(0.025, 0.02, 0.9, piping, sx * 0.235, 0.725, 0)); // side piping
      statics.push(box(0.025, 0.3, 0.025, piping, sx * 0.25, 0.82, -0.52)); // backrest piping
      statics.push(box(0.05, 0.22, 0.3, dark, sx * 0.3, 0.55, -0.28)); // side pads gripping the thighs
    }
    statics.push(box(0.48, 0.02, 0.02, piping, 0, 0.995, -0.585, -0.22)); // backrest top piping

    // ---- steering: a stem rising from the nose to bars the rider can actually reach ----
    statics.push(box(0.08, 0.5, 0.08, dark, 0, 0.62, 0.68));
    for (const sx of [-1, 1]) {
      const bar = box(0.3, 0.06, 0.06, dark, sx * 0.18, 0.9, 0.7);
      bar.rotation.z = sx * -0.12;
      statics.push(bar);
      statics.push(box(0.1, 0.075, 0.075, leather, sx * 0.36, 0.93, 0.7)); // grips
    }
    // tall single tail fin, well clear of the backrest so it reads against the sky
    statics.push(box(0.06, 0.85, 0.5, dark, 0, 0.95, -1.35, 0.22));

    // ---- the only moving parts: the front lift fan and the rear thruster ----
    this.frontFan = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.38, 0.14, 14), this.rim);
    this.frontFan.position.set(0, 0.06, 1.25);
    statics.push(new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.09, 14), dark));
    statics[statics.length - 1].position.set(0, 0.14, 1.25);
    const thrusterMesh = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.65, 10, 1, true).rotateX(-Math.PI / 2), this.thruster);
    thrusterMesh.position.set(0, 0.32, -1.65);

    for (const m of mergeStaticByMaterial(statics, [hull, dark, leather])) this.body.add(m);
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
