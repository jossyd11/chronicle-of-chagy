import * as THREE from 'three';
import { mergeStaticByMaterial, mergeUnlitTrim } from './mergeStatic';

/** Anything CHAGY can mount and drive: a buggy or a hoverbike share this surface. */
export interface RidableMesh {
  readonly group: THREE.Group;
  place(x: number, z: number, heading: number, speed: number, slip: number, time: number, occupied: boolean): void;
  dispose(): void;
}

/** Where the rider sits: height of the seat cushion above the group origin when the body is at rest, and how far the body floats. */
export interface RiderSeat {
  /** Cushion top, in the vehicle's own frame (before hover bob). */
  y: number;
}

/**
 * A hover-buggy with an open cockpit: a floor pan with side sills, a bucket seat for the driver and a
 * bench seat behind, a roll hoop, dash, windscreen, steering wheel and pedals. The driver sits in the
 * bucket seat at the vehicle's origin, so CHAGY needs no offset to be in it.
 */
export class Buggy implements RidableMesh {
  readonly group = new THREE.Group();
  private readonly body = new THREE.Group();
  /** The four lift pads: one instanced draw, each instance pulses on its own. */
  private readonly pads: THREE.InstancedMesh;
  private readonly padPos: THREE.Vector3[] = [];
  private readonly padM = new THREE.Matrix4();
  private readonly padQ = new THREE.Quaternion();
  private readonly padS = new THREE.Vector3();
  private readonly glow: THREE.MeshBasicMaterial;
  private readonly lamps: THREE.MeshBasicMaterial;
  private readonly wheel = new THREE.Group();
  private roll = 0;
  private pitch = 0;
  private steer = 0;
  /** The driver's seat cushion top, and the rear bench's, in the body frame. */
  readonly seat: RiderSeat = { y: 0.64 };
  readonly passengerSeat: RiderSeat & { z: number } = { y: 0.74, z: -1.02 };

  constructor(color = 0xffb347) {
    const hull = new THREE.MeshStandardMaterial({ color, metalness: 0.55, roughness: 0.35, flatShading: true });
    const dark = new THREE.MeshStandardMaterial({ color: 0x14181f, metalness: 0.6, roughness: 0.5, flatShading: true });
    const leather = new THREE.MeshStandardMaterial({ color: 0x241913, metalness: 0.1, roughness: 0.7, flatShading: true });
    const frame = new THREE.MeshStandardMaterial({ color: 0xb9c2cc, metalness: 0.85, roughness: 0.28, flatShading: true });
    this.glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x19e3c9).multiplyScalar(2.2) });
    this.lamps = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.95, 0.8).multiplyScalar(2.4) });
    const piping = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.55, 0.18).multiplyScalar(2.2) });
    const screen = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 0.95, 0.85).multiplyScalar(1.8) });

    const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, rx = 0): THREE.Mesh => {
      const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      o.position.set(x, y, z);
      o.rotation.x = rx;
      return o;
    };
    const rod = (r: number, len: number, m: THREE.Material, x: number, y: number, z: number, rz = 0, rx = 0): THREE.Mesh => {
      const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), m);
      o.position.set(x, y, z);
      o.rotation.set(rx, 0, rz);
      return o;
    };
    const statics: THREE.Mesh[] = [];
    // fixed-colour unlit trim (screen, lamps, piping): one vertex-coloured draw
    const trim: THREE.Mesh[] = [];

    // tub: floor pan, side sills, front cowl and nose, rear engine deck
    statics.push(box(1.64, 0.1, 3.1, dark, 0, 0.5, 0));
    for (const sx of [-1, 1]) statics.push(box(0.24, 0.36, 3.0, hull, sx * 0.8, 0.68, 0));
    statics.push(box(1.64, 0.48, 1.0, hull, 0, 0.76, 1.05));
    const nose = box(1.4, 0.3, 1.1, hull, 0, 0.55, 1.78, 0.18);
    statics.push(nose);
    statics.push(box(1.64, 0.6, 0.85, hull, 0, 0.82, -1.62));
    statics.push(box(1.8, 0.1, 0.5, dark, 0, 1.2, -1.85)); // spoiler
    for (const sx of [-1, 1]) statics.push(box(0.08, 0.5, 0.4, dark, sx * 0.72, 0.95, -1.78)); // fins
    // dash with a glowing instrument strip, pedals and footrests in the footwell
    statics.push(box(1.3, 0.16, 0.38, dark, 0, 1.1, 0.72, -0.2));
    trim.push(box(0.6, 0.05, 0.12, screen, 0, 1.19, 0.62, -0.2));
    statics.push(box(0.1, 0.05, 0.2, dark, -0.18, 0.62, 0.58, -0.5));
    statics.push(box(0.1, 0.05, 0.2, dark, 0.04, 0.62, 0.58, -0.5));
    statics.push(box(0.5, 0.05, 0.3, dark, 0.35, 0.58, 0.55));
    // light strip and headlamps
    const strip = box(1.7, 0.06, 0.12, this.glow, 0, 0.9, 1.52);
    statics.push(strip);
    for (const sx of [-1, 1]) trim.push(box(0.3, 0.12, 0.08, this.lamps, sx * 0.5, 0.62, 2.32));

    // driver's bucket seat at the origin: cushion, raked back, headrest and side bolsters
    const sy = this.seat.y;
    statics.push(box(0.64, 0.14, 0.62, leather, 0, sy - 0.07, 0));
    statics.push(box(0.64, 0.8, 0.14, leather, 0, sy + 0.4, -0.34, -0.16));
    statics.push(box(0.36, 0.24, 0.1, leather, 0, sy + 0.92, -0.4, -0.16));
    for (const sx of [-1, 1]) {
      statics.push(box(0.1, 0.3, 0.5, leather, sx * 0.37, sy + 0.1, -0.02));
      statics.push(box(0.1, 0.5, 0.14, leather, sx * 0.37, sy + 0.36, -0.34, -0.16));
    }
    trim.push(box(0.5, 0.02, 0.02, piping, 0, sy + 0.01, 0.31)); // seat piping
    // rear bench for a passenger
    const py = this.passengerSeat.y;
    const pz = this.passengerSeat.z;
    statics.push(box(1.0, 0.14, 0.58, leather, 0, py - 0.07, pz));
    statics.push(box(1.0, 0.7, 0.14, leather, 0, py + 0.35, pz - 0.3, -0.1));
    trim.push(box(0.5, 0.02, 0.02, piping, 0, py + 0.01, pz + 0.3));

    // roll hoop behind the driver, tied into the sills, with a top bar
    for (const sx of [-1, 1]) {
      statics.push(rod(0.045, 1.12, frame, sx * 0.76, 1.55, -0.66));
      statics.push(rod(0.04, 0.82, frame, sx * 0.76, 1.12, -1.0, 0, 0.5)); // brace down to the rear deck
    }
    statics.push(rod(0.045, 1.6, frame, 0, 2.1, -0.66, Math.PI / 2));
    // A-pillars of a low windscreen
    for (const sx of [-1, 1]) statics.push(rod(0.035, 0.55, frame, sx * 0.72, 1.35, 0.9, 0, -0.5));

    // pads: they pulse, so they are instances of one mesh rather than merged statics
    this.pads = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.42, 0.5, 0.18, 12), this.glow, 4);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const at = new THREE.Vector3(sx * 0.95, 0.28, sz * 1.15);
        this.pads.setMatrixAt(this.padPos.length, this.padM.makeTranslation(at.x, at.y, at.z));
        this.padPos.push(at);
        statics.push(new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.12, 12), dark).translateX(sx * 0.95).translateY(0.42).translateZ(sz * 1.15));
      }
    }
    // the steering column is static on the body: merged with the rest
    statics.push(rod(0.03, 0.4, dark, 0, 1.02, 0.66, 0, -0.95));
    this.body.add(this.pads);
    for (const m of mergeStaticByMaterial(statics, [hull, dark, leather, frame])) this.body.add(m);
    const trimMesh = mergeUnlitTrim(trim);
    if (trimMesh) this.body.add(trimMesh);
    for (const m of trim) m.geometry.dispose();
    screen.dispose();
    piping.dispose();

    // windscreen: low and tinted, so the rider is seen over it
    const glass = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.36, 0.03), new THREE.MeshStandardMaterial({ color: 0x0b1118, metalness: 0.9, roughness: 0.1, transparent: true, opacity: 0.55 }));
    glass.position.set(0, 1.3, 0.93);
    glass.rotation.x = -0.5;
    this.body.add(glass);

    // steering wheel: a ring on a raked column, turns with the vehicle's sideslip
    // (ring, hub and spokes turn together, so they are merged by material: two draws, not five)
    const wheelParts: THREE.Mesh[] = [
      new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.028, 8, 20), dark),
      new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 10).rotateX(Math.PI / 2), frame),
    ];
    for (const a of [0, 2.1, 4.2]) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.17, 0.02), dark);
      spoke.position.set(Math.sin(a) * 0.09, Math.cos(a) * 0.09, 0);
      spoke.rotation.z = -a;
      wheelParts.push(spoke);
    }
    for (const m of mergeStaticByMaterial(wheelParts)) this.wheel.add(m);
    for (const m of wheelParts) m.geometry.dispose();
    const wheelPivot = new THREE.Group();
    wheelPivot.position.set(0, 1.22, 0.58);
    wheelPivot.rotation.set(-0.95, 0, 0);
    wheelPivot.add(this.wheel);
    this.wheel.rotation.y = Math.PI; // ring faces the driver
    this.body.add(wheelPivot);
    this.group.add(this.body);

    // underglow so it floats visibly on the ground
    const under = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.8).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x19e3c9).multiplyScalar(1.4), transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false }));
    under.position.y = 0.06;
    this.group.add(under);
  }

  /** How high the body is floating right now. The rider adds this to the seat height so he rides it, not through it. */
  /** Top of the driver's cushion above the vehicle's origin (m), for seating a rider. */
  seatTop(): number {
    return this.seat.y + this.body.position.y;
  }

  lift(): number {
    return this.body.position.y;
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
    this.steer += (clampSteer(slip * 0.22) - this.steer) * 0.2;
    this.wheel.rotation.z = this.steer;
    for (const [i, at] of this.padPos.entries()) {
      this.padS.setScalar(1 + 0.12 * Math.sin(time * 14 + i) * (occupied ? 1 : 0.3));
      this.pads.setMatrixAt(i, this.padM.compose(at, this.padQ, this.padS));
    }
    this.pads.instanceMatrix.needsUpdate = true;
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

const clampSteer = (v: number): number => Math.max(-1.2, Math.min(1.2, v));

/**
 * A sci-fi hoverbike: a narrow mono-chassis CHAGY straddles rather than sits inside. One front
 * lift fan under an angled nose fairing, a rear thruster that flares with speed, and a single
 * tail fin instead of the buggy's wide spoiler. Leans hard into turns like a real bike.
 */
export class Hoverbike implements RidableMesh {
  readonly group = new THREE.Group();
  private readonly body = new THREE.Group();
  /** Top of the saddle above the bike's origin (m), for seating a rider. */
  seatTop(): number {
    return this.body.position.y + 0.72;
  }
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
    // fixed-colour unlit trim (piping, lamps): one vertex-coloured draw
    const trim: THREE.Mesh[] = [];

    // ---- chassis: a wider keel with side pods, so the bike has real mass under the rider ----
    statics.push(box(0.5, 0.16, 2.7, hull, 0, 0.3, 0));
    for (const sx of [-1, 1]) {
      statics.push(box(0.14, 0.16, 1.4, hull, sx * 0.3, 0.3, 0.1));
      // footboards sit just outboard of the pods; the rider's boots rest on these
      statics.push(box(0.34, 0.04, 0.5, dark, sx * 0.46, 0.33, 0.42));
      trim.push(box(0.34, 0.012, 0.012, piping, sx * 0.46, 0.356, 0.67));
    }
    // tapered nose fairing swept forward and down like a bike's front cowl
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.15, 6), hull);
    nose.rotation.x = Math.PI / 2 + 0.3;
    nose.position.set(0, 0.42, 1.55);
    statics.push(nose);
    // windscreen and headlamps
    const screen = box(0.34, 0.2, 0.05, glass, 0, 0.92, 0.95, -0.55);
    statics.push(screen);
    for (const sx of [-1, 1]) trim.push(box(0.12, 0.09, 0.05, lampMat, sx * 0.14, 0.4, 2.05));

    // ---- the saddle: padded base, cushion, backrest and amber piping ----
    statics.push(box(0.5, 0.22, 0.95, dark, 0, 0.5, 0));
    statics.push(box(0.46, 0.12, 0.88, leather, 0, 0.66, 0));
    // raised front and rear swells so he sits IN the seat, not on top of it
    statics.push(box(0.46, 0.08, 0.14, leather, 0, 0.74, 0.38));
    statics.push(box(0.5, 0.34, 0.1, leather, 0, 0.82, -0.52, -0.22)); // backrest, raked back
    for (const sx of [-1, 1]) {
      trim.push(box(0.025, 0.02, 0.9, piping, sx * 0.235, 0.725, 0)); // side piping
      trim.push(box(0.025, 0.3, 0.025, piping, sx * 0.25, 0.82, -0.52)); // backrest piping
      statics.push(box(0.05, 0.22, 0.3, dark, sx * 0.3, 0.55, -0.28)); // side pads gripping the thighs
    }
    trim.push(box(0.48, 0.02, 0.02, piping, 0, 0.995, -0.585, -0.22)); // backrest top piping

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
    const trimMesh = mergeUnlitTrim(trim);
    if (trimMesh) this.body.add(trimMesh);
    for (const m of trim) m.geometry.dispose();
    piping.dispose();
    lampMat.dispose();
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
