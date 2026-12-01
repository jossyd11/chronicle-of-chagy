import * as THREE from 'three';
import { Rng } from '../core/rng';

interface Piece {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  rx: number; ry: number; rz: number;
  sx: number; sy: number; sz: number;
  t: number;
  live: boolean;
}

const CAP = 110;
const PALETTE = [0x1b2028, 0x2b3340, 0x3a3f4a, 0x14181f, 0x4a2830];

/**
 * Broken robots stay where they fall, so the battlefield tells the story of the fight. A ring
 * buffer of boxy pieces: thrown out when a robot dies, then lying still as set dressing.
 */
export class Wreckage {
  readonly mesh: THREE.InstancedMesh;
  private readonly pieces: Piece[] = [];
  private next = 0;
  private readonly rng = new Rng(404);
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly s = new THREE.Vector3();
  private readonly p = new THREE.Vector3();
  private readonly c = new THREE.Color();

  constructor() {
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.7, roughness: 0.55 }), CAP);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    for (let i = 0; i < CAP; i++) {
      this.pieces.push({ x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, sx: 0.01, sy: 0.01, sz: 0.01, t: 9, live: false });
      this.mesh.setColorAt(i, this.c.set(0x111111));
      this.write(i);
    }
    this.mesh.instanceColor!.needsUpdate = true;
  }

  /** Throw pieces out of a destroyed robot of the given size class (1 small, 2 large, 4 huge). */
  add(x: number, z: number, size: number): void {
    const n = size >= 4 ? 8 : size >= 2 ? 5 : 3;
    for (let k = 0; k < n; k++) {
      const i = this.next++ % CAP;
      const a = this.rng.next() * Math.PI * 2;
      const sp = this.rng.range(2, 7) * (size >= 4 ? 1.4 : 1);
      const base = this.rng.range(0.14, 0.34) * Math.sqrt(size);
      this.pieces[i] = {
        x, y: 0.8 + this.rng.next(), z,
        vx: Math.cos(a) * sp, vy: this.rng.range(3, 7), vz: Math.sin(a) * sp,
        rx: this.rng.next() * 6, ry: this.rng.next() * 6, rz: this.rng.next() * 6,
        sx: base * this.rng.range(0.6, 1.8), sy: base * this.rng.range(0.4, 1.2), sz: base * this.rng.range(0.6, 1.8),
        t: 0, live: true,
      };
      this.mesh.setColorAt(i, this.c.setHex(PALETTE[Math.floor(this.rng.next() * PALETTE.length)]));
    }
    this.mesh.instanceColor!.needsUpdate = true;
  }

  update(dt: number): void {
    let dirty = false;
    for (let i = 0; i < CAP; i++) {
      const p = this.pieces[i];
      if (!p.live) continue;
      p.t += dt;
      p.vy -= 24 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rx += p.vx * dt * 1.2; p.rz += p.vz * dt * 1.2;
      const floor = p.sy * 0.5;
      if (p.y <= floor) {
        p.y = floor;
        p.vy *= -0.25;
        p.vx *= 0.55; p.vz *= 0.55;
        if (Math.abs(p.vy) < 0.8 && Math.hypot(p.vx, p.vz) < 0.5) p.live = false;
      }
      const r = Math.hypot(p.x, p.z);
      if (r > 22.5) { p.x *= 22.5 / r; p.z *= 22.5 / r; p.vx = p.vz = 0; }
      this.write(i);
      dirty = true;
    }
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true;
  }

  private write(i: number): void {
    const p = this.pieces[i];
    this.q.setFromEuler(this.e.set(p.rx, p.ry, p.rz));
    this.m.compose(this.p.set(p.x, p.y, p.z), this.q, this.s.set(p.sx, p.sy, p.sz));
    this.mesh.setMatrixAt(i, this.m);
  }

  clear(): void {
    for (let i = 0; i < CAP; i++) {
      this.pieces[i] = { x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, sx: 0.01, sy: 0.01, sz: 0.01, t: 9, live: false };
      this.write(i);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
