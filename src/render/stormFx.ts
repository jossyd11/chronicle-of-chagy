import { RENDER_ORDER } from './layers';
import * as THREE from 'three';
import type { TornadoState } from '../core/storm';

const FUNNEL_H = 46;

/** Debris and flying trees share this tiny pooled integrator. One instanced mesh each, so the cost is flat. */
interface Piece {
  alive: boolean;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  rx: number; ry: number; rz: number;
  spin: number;
  age: number;
  life: number;
  size: number;
  /** Heavier things lift more slowly and resist the swirl. */
  mass: number;
}

const blank = (): Piece => ({ alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, spin: 0, age: 0, life: 0, size: 1, mass: 1 });

export interface StormFxQuality {
  debris: number;
  bolts: number;
}

/**
 * Lightning bolts, the screen flash, the tornado funnel, and its flying debris. Nothing here decides
 * gameplay: `Game` feeds it the storm state and asks it questions about where debris landed.
 */
export class StormFx {
  readonly group = new THREE.Group();
  /** Reduced-flash mode: dimmer, single pulse. Set from the player's setting. */
  reducedFlash = false;
  /** 0..1, decays on its own. Read by the sky and fog. */
  flash = 0;

  private readonly overlay: HTMLDivElement;
  private readonly bolts: { line: THREE.Line; life: number }[] = [];
  private pulse2 = 0;
  private pulse2In = -1;

  private readonly funnel: THREE.Mesh;
  private readonly funnelU = { uTime: { value: 0 }, uAlpha: { value: 0 }, uCol: { value: new THREE.Color(0.33, 0.31, 0.3) } };
  private readonly dustRing: THREE.Mesh;

  private readonly debris: InstancedMesh3;
  private readonly trees: { trunk: THREE.InstancedMesh; crown: THREE.InstancedMesh };
  private readonly pieces: Piece[] = [];
  private readonly treePieces: Piece[] = [];
  private emit = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly s = new THREE.Vector3();
  private readonly p = new THREE.Vector3();
  private cap: number;

  constructor(quality: StormFxQuality = { debris: 24, bolts: 3 }) {
    this.cap = quality.debris;
    this.group.name = 'stormFx';
    // screen flash
    this.overlay = document.createElement('div');
    this.overlay.style.cssText = 'position:fixed;inset:0;pointer-events:none;background:#dfeaff;opacity:0;z-index:5;mix-blend-mode:screen;';
    document.body.appendChild(this.overlay);

    for (let i = 0; i < quality.bolts; i++) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(26 * 3), 3));
      const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: new THREE.Color(0.85, 0.92, 1).multiplyScalar(3), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      line.frustumCulled = false;
      line.visible = false;
      this.group.add(line);
      this.bolts.push({ line, life: 0 });
    }

    // funnel: a lathe with a swirling banded shader
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 22; i++) {
      const t = i / 22;
      pts.push(new THREE.Vector2(0.7 + 10.5 * Math.pow(t, 1.7), t * FUNNEL_H));
    }
    this.funnel = new THREE.Mesh(
      new THREE.LatheGeometry(pts, 20),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, uniforms: this.funnelU,
        vertexShader: /* glsl */ `
          uniform float uTime; varying vec2 vUv; varying float vH;
          void main(){
            vUv = uv; vH = position.y / ${FUNNEL_H.toFixed(1)};
            vec3 p = position;
            // the funnel snakes: the base stays put, the top leans and wobbles
            p.x += sin(uTime * 1.3 + vH * 3.0) * 3.2 * vH * vH;
            p.z += cos(uTime * 1.1 + vH * 2.6) * 2.6 * vH * vH;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform float uTime, uAlpha; uniform vec3 uCol; varying vec2 vUv; varying float vH;
          float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
          float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
          void main(){
            float a = vUv.x * 6.2831 * 3.0;
            float swirl = n(vec2(a * 0.6 + vH * 8.0 - uTime * 3.2, vH * 9.0 - uTime * 1.6));
            float bands = 0.35 + 0.65 * swirl;
            float fade = smoothstep(0.0, 0.08, vH) * (1.0 - smoothstep(0.78, 1.0, vH));
            vec3 col = uCol * (0.55 + 0.7 * swirl);
            gl_FragColor = vec4(col, uAlpha * bands * fade * 1.15);
          }`,
      }),
    );
    this.funnel.frustumCulled = false;
    this.funnel.renderOrder = RENDER_ORDER.ADDITIVE + 3;
    this.funnel.visible = false;
    this.dustRing = new THREE.Mesh(
      new THREE.RingGeometry(1, 3.2, 28, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x8b7a68, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide, fog: false }),
    );
    this.dustRing.visible = false;
    this.dustRing.position.y = 0.12;
    this.group.add(this.funnel, this.dustRing);

    // debris: small planks and chunks
    this.debris = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.18, 0.28), new THREE.MeshStandardMaterial({ color: 0x6b5a48, roughness: 0.9, flatShading: true }), quality.debris) as InstancedMesh3;
    this.debris.count = 0;
    this.debris.frustumCulled = false;
    this.debris.castShadow = false;
    this.group.add(this.debris);
    for (let i = 0; i < quality.debris; i++) this.pieces.push(blank());

    // uprooted trees: trunk and crown, drawn as two instanced meshes
    const trunkG = new THREE.CylinderGeometry(0.14, 0.22, 2.4, 6).translate(0, 1.2, 0);
    const crownG = new THREE.IcosahedronGeometry(1.4, 0).translate(0, 3.0, 0);
    this.trees = {
      trunk: new THREE.InstancedMesh(trunkG, new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.9, flatShading: true }), 8),
      crown: new THREE.InstancedMesh(crownG, new THREE.MeshStandardMaterial({ color: 0x4d6a22, roughness: 0.85, flatShading: true }), 8),
    };
    for (const mesh of [this.trees.trunk, this.trees.crown]) {
      mesh.count = 0;
      mesh.frustumCulled = false;
      this.group.add(mesh);
    }
    for (let i = 0; i < 8; i++) this.treePieces.push(blank());
  }

  /** A lightning bolt at (x, z). `power` 0..1 scales the flash (distant strikes are dimmer). */
  strike(x: number, z: number, power: number): void {
    const bolt = this.bolts.find((b) => b.life <= 0) ?? this.bolts[0];
    const attr = bolt.line.geometry.getAttribute('position') as THREE.BufferAttribute;
    let px = x + (Math.random() - 0.5) * 18;
    let pz = z + (Math.random() - 0.5) * 18;
    const top = 70;
    for (let i = 0; i < 26; i++) {
      const t = i / 25;
      const y = top * (1 - t);
      const pull = t * t;
      px += (x - px) * pull * 0.35 + (Math.random() - 0.5) * (6 * (1 - t) + 0.6);
      pz += (z - pz) * pull * 0.35 + (Math.random() - 0.5) * (6 * (1 - t) + 0.6);
      attr.setXYZ(i, i === 25 ? x : px, y, i === 25 ? z : pz);
    }
    attr.needsUpdate = true;
    bolt.line.visible = true;
    bolt.life = 0.28;
    // the flash: one pulse in reduced mode, a double flicker otherwise
    const max = this.reducedFlash ? 0.16 : 0.62;
    this.flash = Math.max(this.flash, power * max);
    if (!this.reducedFlash) {
      this.pulse2 = power * max * 0.7;
      this.pulse2In = 0.1;
    }
  }

  /** Launch an uprooted tree from (x, z). Returns false when the pool is full (the caller should then not hide the tree). */
  launchTree(x: number, z: number, scale: number, tornado: TornadoState): boolean {
    const t = this.treePieces.find((c) => !c.alive);
    if (!t) return false;
    Object.assign(t, blank(), { alive: true, x, y: 0.3, z, size: scale, mass: 1.6, life: 9 });
    const dx = x - tornado.x;
    const dz = z - tornado.z;
    const d = Math.hypot(dx, dz) || 1;
    t.vx = (-dz / d) * 6;
    t.vz = (dx / d) * 6;
    t.vy = 3.5;
    t.spin = (Math.random() - 0.5) * 5;
    return true;
  }

  /** Returns a list of positions where flying trees touched down this frame, so the caller can add dust. */
  update(dt: number, t: TornadoState | null, cam: THREE.Vector3, density = 1): { x: number; z: number }[] {
    const landed: { x: number; z: number }[] = [];
    // flash and bolts
    this.flash = Math.max(0, this.flash - dt * 4.2);
    if (this.pulse2In >= 0) {
      this.pulse2In -= dt;
      if (this.pulse2In < 0) {
        this.flash = Math.max(this.flash, this.pulse2);
        this.pulse2 = 0;
      }
    }
    this.overlay.style.opacity = String(Math.min(0.7, this.flash * 0.85).toFixed(3));
    for (const b of this.bolts) {
      if (b.life <= 0) continue;
      b.life -= dt;
      (b.line.material as THREE.LineBasicMaterial).opacity = Math.max(0, b.life / 0.28) * (0.6 + 0.4 * Math.random());
      if (b.life <= 0) b.line.visible = false;
    }

    // tornado
    const on = !!t;
    this.funnel.visible = on;
    this.dustRing.visible = on;
    if (t) {
      const scale = t.radius / 5.5;
      this.funnel.position.set(t.x, 0, t.z);
      this.funnel.scale.set(scale, 0.35 + 0.65 * t.strength, scale);
      this.funnelU.uTime.value += dt;
      this.funnelU.uAlpha.value = t.strength;
      this.dustRing.position.set(t.x, 0.12, t.z);
      this.dustRing.scale.setScalar(t.radius * (0.9 + 0.2 * Math.sin(this.funnelU.uTime.value * 4)));
      (this.dustRing.material as THREE.MeshBasicMaterial).opacity = 0.35 * t.strength;
      // debris is torn up around the base
      this.emit += dt * (4 + 10 * t.strength) * density;
      while (this.emit >= 1) {
        this.emit -= 1;
        const p = this.pieces.find((c) => !c.alive);
        if (!p || this.pieces.indexOf(p) >= this.cap) break;
        const a = Math.random() * Math.PI * 2;
        const r = t.radius * (0.5 + Math.random() * 1.6);
        Object.assign(p, blank(), { alive: true, x: t.x + Math.cos(a) * r, y: 0.2, z: t.z + Math.sin(a) * r, size: 0.7 + Math.random() * 1.1, mass: 0.6 + Math.random() * 0.8, life: 5 + Math.random() * 3, spin: (Math.random() - 0.5) * 12 });
      }
    }

    const step = (pc: Piece[]): number => {
      let n = 0;
      for (const p of pc) {
        if (!p.alive) continue;
        p.age += dt;
        if (t && p.age < p.life * 0.65) {
          const dx = p.x - t.x;
          const dz = p.z - t.z;
          const d = Math.hypot(dx, dz) || 0.01;
          const reach = t.radius * 3.2;
          const k = Math.max(0, 1 - d / reach) * t.strength / p.mass;
          // spin around the axis, spiral in a little, lift hard near the core
          p.vx += ((-dz / d) * 26 - (dx / d) * 5) * k * dt * 2.2;
          p.vz += ((dx / d) * 26 - (dz / d) * 5) * k * dt * 2.2;
          p.vy += (18 * k - 3.5) * dt * 1.2;
        } else {
          p.vy -= 9.8 * dt;
        }
        const drag = Math.exp(-0.35 * dt);
        p.vx *= drag; p.vz *= drag;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        p.rx += p.spin * dt; p.ry += p.spin * 0.6 * dt; p.rz += p.spin * 0.3 * dt;
        if ((p.y <= 0 && p.age > 0.4) || p.age > p.life + 4) {
          if (pc === this.treePieces) landed.push({ x: p.x, z: p.z });
          p.alive = false;
        }
        if (p.y < 0) p.y = 0;
      }
      return n;
    };
    step(this.pieces);
    step(this.treePieces);

    let n = 0;
    for (const p of this.pieces) {
      if (!p.alive) continue;
      this.e.set(p.rx, p.ry, p.rz);
      this.q.setFromEuler(this.e);
      this.m.compose(this.p.set(p.x, p.y, p.z), this.q, this.s.setScalar(p.size));
      this.debris.setMatrixAt(n++, this.m);
    }
    this.debris.count = n;
    this.debris.instanceMatrix.needsUpdate = true;
    let nt = 0;
    for (const p of this.treePieces) {
      if (!p.alive) continue;
      this.e.set(p.rx, p.ry, p.rz);
      this.q.setFromEuler(this.e);
      this.m.compose(this.p.set(p.x, p.y, p.z), this.q, this.s.setScalar(p.size));
      this.trees.trunk.setMatrixAt(nt, this.m);
      this.trees.crown.setMatrixAt(nt, this.m);
      nt++;
    }
    this.trees.trunk.count = this.trees.crown.count = nt;
    this.trees.trunk.instanceMatrix.needsUpdate = true;
    this.trees.crown.instanceMatrix.needsUpdate = true;
    void cam;
    return landed;
  }

  /** Number of live debris pieces and flying trees, for tests and the debug view. */
  counts(): { debris: number; trees: number } {
    return { debris: this.pieces.filter((p) => p.alive).length, trees: this.treePieces.filter((p) => p.alive).length };
  }

  /** Stops the tornado visuals and clears every piece. */
  clear(): void {
    for (const p of [...this.pieces, ...this.treePieces]) p.alive = false;
    this.flash = 0;
  }

  dispose(): void {
    this.overlay.remove();
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh && !(o as THREE.Line).isLine) return;
      (m.geometry as THREE.BufferGeometry).dispose();
      const mat = m.material as THREE.Material;
      mat.dispose();
    });
  }
}

type InstancedMesh3 = THREE.InstancedMesh;
