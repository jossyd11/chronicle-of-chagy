import * as THREE from 'three';
import { groundY } from '../core/terrain';

const POOL = 2600;

/** GPU point-sprite particles with additive blending. One draw call. */
class Particles {
  readonly points: THREE.Points;
  private readonly pos = new Float32Array(POOL * 3);
  private readonly col = new Float32Array(POOL * 3);
  private readonly size = new Float32Array(POOL);
  private readonly alpha = new Float32Array(POOL);
  private readonly vel = new Float32Array(POOL * 3);
  private readonly life = new Float32Array(POOL);
  private readonly maxLife = new Float32Array(POOL);
  private readonly grav = new Float32Array(POOL);
  private readonly baseSize = new Float32Array(POOL);
  private cursor = 0;
  private readonly material: THREE.ShaderMaterial;
  density = 1;

  constructor() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.material = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
      vertexShader: /* glsl */ `
        uniform float uScale;
        attribute float aSize;
        attribute float aAlpha;
        varying float vAlpha;
        varying vec3 vColor;
        void main() {
          vAlpha = aAlpha;
          vColor = color;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uScale / max(-mv.z, 0.1);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        varying vec3 vColor;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = smoothstep(1.0, 0.0, d);
          gl_FragColor = vec4(vColor * a * vAlpha, a * vAlpha);
        }
      `,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    for (let i = 0; i < POOL; i++) this.pos[i * 3 + 1] = -999;
  }

  setScale(v: number): void {
    this.material.uniforms.uScale.value = v;
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, color: THREE.Color, size: number, life: number, grav: number): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % POOL;
    const p = i * 3;
    this.pos[p] = x; this.pos[p + 1] = y; this.pos[p + 2] = z;
    this.vel[p] = vx; this.vel[p + 1] = vy; this.vel[p + 2] = vz;
    this.col[p] = color.r; this.col[p + 1] = color.g; this.col[p + 2] = color.b;
    this.baseSize[i] = size;
    this.size[i] = size;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.grav[i] = grav;
    this.alpha[i] = 1;
  }

  update(dt: number): void {
    for (let i = 0; i < POOL; i++) {
      if (this.life[i] <= 0) {
        if (this.alpha[i] !== 0) { this.alpha[i] = 0; this.pos[i * 3 + 1] = -999; }
        continue;
      }
      this.life[i] -= dt;
      const p = i * 3;
      this.vel[p + 1] -= this.grav[i] * dt;
      const drag = Math.exp(-1.6 * dt);
      this.vel[p] *= drag; this.vel[p + 2] *= drag;
      this.pos[p] += this.vel[p] * dt;
      this.pos[p + 1] += this.vel[p + 1] * dt;
      this.pos[p + 2] += this.vel[p + 2] * dt;
      if (this.grav[i] > 0 && this.vel[p + 1] < 0) {
        const floor = groundY(this.pos[p], this.pos[p + 2]) + 0.02;
        if (this.pos[p + 1] < floor) { this.pos[p + 1] = floor; this.vel[p + 1] *= -0.3; }
      }
      const k = Math.max(this.life[i] / this.maxLife[i], 0);
      this.alpha[i] = k;
      this.size[i] = this.baseSize[i] * (0.4 + 0.6 * k);
    }
    const g = this.points.geometry;
    (g.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (g.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
    (g.getAttribute('aSize') as THREE.BufferAttribute).needsUpdate = true;
    (g.getAttribute('aAlpha') as THREE.BufferAttribute).needsUpdate = true;
  }
}

interface Swarm {
  items: { sx: number; sy: number; sz: number; ang: number; delay: number }[];
  t: number;
  dur: number;
  color: THREE.Color;
  target: () => THREE.Vector3;
  done?: () => void;
}

interface Timed {
  mesh: THREE.Mesh;
  t: number;
  dur: number;
  radius: number;
  active: boolean;
  fill?: THREE.Mesh;
  fade: boolean;
}

const addMat = (color: number, opacity = 1): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });

/** Particles, shockwave rings, beams and ground telegraphs, all pooled. */
export class Fx {
  readonly group = new THREE.Group();
  private readonly particles = new Particles();
  private readonly rings: Timed[] = [];
  private readonly beams: Timed[] = [];
  private readonly tele: Timed[] = [];
  private readonly tmpColor = new THREE.Color();
  private swarms: Swarm[] = [];

  constructor() {
    this.group.add(this.particles.points);
    const ringGeo = new THREE.RingGeometry(0.88, 1, 56);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 28; i++) {
      const m = new THREE.Mesh(ringGeo, addMat(0xffffff));
      m.visible = false;
      this.group.add(m);
      this.rings.push({ mesh: m, t: 0, dur: 1, radius: 1, active: false, fade: true });
    }
    const beamGeo = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(beamGeo, addMat(0xffffff));
      m.visible = false;
      this.group.add(m);
      this.beams.push({ mesh: m, t: 0, dur: 1, radius: 1, active: false, fade: true });
    }
    const outline = new THREE.RingGeometry(0.96, 1, 48);
    outline.rotateX(-Math.PI / 2);
    const disc = new THREE.CircleGeometry(1, 40);
    disc.rotateX(-Math.PI / 2);
    for (let i = 0; i < 12; i++) {
      const o = new THREE.Mesh(outline, addMat(0xff3b5c, 0.9));
      const f = new THREE.Mesh(disc, addMat(0xff3b5c, 0.28));
      o.add(f);
      o.visible = false;
      this.group.add(o);
      this.tele.push({ mesh: o, fill: f, t: 0, dur: 1, radius: 1, active: false, fade: false });
    }
  }

  setCameraScale(height: number, fovDeg: number): void {
    this.particles.setScale(height / (2 * Math.tan((fovDeg * Math.PI) / 360)));
  }

  setDensity(d: number): void {
    this.particles.density = d;
  }

  burst(x: number, y: number, z: number, color: number, count: number, speed: number, life: number, size = 0.22, gravity = 6, upBias = 0.6): void {
    y += groundY(x, z);
    this.tmpColor.setHex(color).multiplyScalar(1.8);
    const n = Math.max(1, Math.round(count * this.particles.density));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.35 + Math.random() * 0.65);
      const up = (Math.random() * 0.8 + 0.2) * speed * upBias;
      this.particles.emit(x, y, z, Math.cos(a) * s, up, Math.sin(a) * s, this.tmpColor, size * (0.6 + Math.random() * 0.8), life * (0.6 + Math.random() * 0.6), gravity);
    }
  }

  /** Directional spray (for hits). */
  spray(x: number, y: number, z: number, dirX: number, dirZ: number, color: number, count: number): void {
    y += groundY(x, z);
    this.tmpColor.setHex(color).multiplyScalar(2);
    const n = Math.max(1, Math.round(count * this.particles.density));
    for (let i = 0; i < n; i++) {
      const spread = (Math.random() - 0.5) * 1.4;
      const c = Math.cos(spread), s = Math.sin(spread);
      const dx = dirX * c - dirZ * s, dz = dirX * s + dirZ * c;
      const sp = 3 + Math.random() * 7;
      this.particles.emit(x, y, z, dx * sp, Math.random() * 3, dz * sp, this.tmpColor, 0.14 + Math.random() * 0.12, 0.3 + Math.random() * 0.3, 9);
    }
  }

  /** Slow rising motes (ambient and materialize sparkle). */
  mote(x: number, y: number, z: number, color: number, size = 0.12, life = 1.2): void {
    y += groundY(x, z);
    this.tmpColor.setHex(color).multiplyScalar(1.5);
    this.particles.emit(x, y, z, (Math.random() - 0.5) * 0.6, 0.5 + Math.random() * 1.2, (Math.random() - 0.5) * 0.6, this.tmpColor, size, life, -0.4);
  }

  ring(x: number, z: number, color: number, radius: number, dur: number, y = 0.06): void {
    const r = this.rings.find((q) => !q.active);
    if (!r) return;
    r.active = true; r.t = 0; r.dur = dur; r.radius = radius;
    r.mesh.visible = true;
    r.mesh.position.set(x, y + groundY(x, z), z);
    (r.mesh.material as THREE.MeshBasicMaterial).color.setHex(color).multiplyScalar(1.6);
    r.mesh.scale.setScalar(0.01);
  }

  /** A straight beam. Heights are `y` above the ground, unless absolute end heights `ay` and
   *  `by` are given, in which case the beam slopes between them (a shot down a mountain). */
  beam(ax: number, az: number, bx: number, bz: number, color: number, width: number, dur: number, y = 1.2, ay?: number, by?: number): void {
    const b = this.beams.find((q) => !q.active);
    if (!b) return;
    const dx = bx - ax, dz = bz - az;
    const flat = Math.hypot(dx, dz);
    b.active = true; b.t = 0; b.dur = dur; b.radius = width;
    b.mesh.visible = true;
    b.mesh.rotation.order = 'YXZ';
    if (ay !== undefined && by !== undefined) {
      b.mesh.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
      b.mesh.rotation.set(-Math.atan2(by - ay, flat), Math.atan2(dx, dz), 0);
      b.mesh.scale.set(width, width, Math.hypot(flat, by - ay));
    } else {
      b.mesh.position.set((ax + bx) / 2, y + Math.max(groundY(ax, az), groundY(bx, bz)), (az + bz) / 2);
      b.mesh.rotation.set(0, Math.atan2(dx, dz), 0);
      b.mesh.scale.set(width, width, flat);
    }
    (b.mesh.material as THREE.MeshBasicMaterial).color.setHex(color).multiplyScalar(2.2);
  }

  /** A filling danger zone on the ground. */
  telegraph(x: number, z: number, radius: number, dur: number, color = 0xff3b5c): void {
    const t = this.tele.find((q) => !q.active);
    if (!t || !t.fill) return;
    t.active = true; t.t = 0; t.dur = dur; t.radius = radius;
    t.mesh.visible = true;
    t.mesh.position.set(x, 0.07 + groundY(x, z), z);
    t.mesh.scale.setScalar(radius);
    (t.mesh.material as THREE.MeshBasicMaterial).color.setHex(color).multiplyScalar(1.4);
    (t.fill.material as THREE.MeshBasicMaterial).color.setHex(color).multiplyScalar(1.2);
    t.fill.scale.setScalar(0.01);
  }

  /**
   * Fragments of light stream in from the air around `center` and converge on a moving target.
   * Used when a weapon is summoned. `done` fires when the last fragment arrives.
   */
  swarm(count: number, color: number, center: THREE.Vector3, target: () => THREE.Vector3, dur: number, radius: number, done?: () => void): void {
    const n = Math.max(6, Math.round(count * Math.min(1, this.particles.density + 0.35)));
    const items: Swarm['items'] = [];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = radius * (0.55 + Math.random() * 0.6);
      items.push({ sx: center.x + Math.cos(a) * r, sy: center.y + (Math.random() - 0.3) * radius * 0.9, sz: center.z + Math.sin(a) * r, ang: Math.random() * 6.28, delay: Math.random() * dur * 0.35 });
    }
    this.swarms.push({ items, t: 0, dur, color: new THREE.Color(color).multiplyScalar(2.2), target, done });
  }

  update(dt: number): void {
    this.particles.update(dt);
    if (this.swarms.length) {
      const keep: Swarm[] = [];
      for (const sw of this.swarms) {
        sw.t += dt;
        const tp = sw.target();
        for (const it of sw.items) {
          const k = Math.min(1, Math.max(0, (sw.t - it.delay) / (sw.dur - it.delay)));
          if (k <= 0 || k >= 1) continue;
          const e = k * k * (3 - 2 * k);
          const swirl = (1 - e) * 1.1;
          const a = it.ang + e * 6;
          const x = it.sx + (tp.x - it.sx) * e + Math.cos(a) * swirl;
          const y = it.sy + (tp.y - it.sy) * e + Math.sin(a * 1.3) * swirl * 0.5;
          const z = it.sz + (tp.z - it.sz) * e + Math.sin(a) * swirl;
          this.particles.emit(x, y, z, 0, 0, 0, sw.color, 0.2 + 0.14 * e, 0.22, 0);
        }
        if (sw.t >= sw.dur) sw.done?.();
        else keep.push(sw);
      }
      this.swarms = keep;
    }
    for (const r of this.rings) {
      if (!r.active) continue;
      r.t += dt;
      const k = r.t / r.dur;
      if (k >= 1) { r.active = false; r.mesh.visible = false; continue; }
      r.mesh.scale.setScalar(Math.max(0.01, r.radius * (1 - Math.pow(1 - k, 3))));
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.9;
    }
    for (const b of this.beams) {
      if (!b.active) continue;
      b.t += dt;
      const k = b.t / b.dur;
      if (k >= 1) { b.active = false; b.mesh.visible = false; continue; }
      (b.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - k;
      b.mesh.scale.x = b.mesh.scale.y = b.radius * (1 - k * 0.6);
    }
    for (const t of this.tele) {
      if (!t.active || !t.fill) continue;
      t.t += dt;
      const k = t.t / t.dur;
      if (k >= 1) { t.active = false; t.mesh.visible = false; continue; }
      t.fill.scale.setScalar(Math.max(0.01, k));
      (t.mesh.material as THREE.MeshBasicMaterial).opacity = 0.5 + 0.5 * Math.sin(t.t * 22);
    }
  }

  clear(): void {
    for (const list of [this.rings, this.beams, this.tele]) for (const r of list) { r.active = false; r.mesh.visible = false; }
    this.swarms = [];
  }
}
