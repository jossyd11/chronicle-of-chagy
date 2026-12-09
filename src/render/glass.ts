import { RENDER_ORDER } from './layers';
import * as THREE from 'three';
import { Rng } from '../core/rng';
import { Shatterable, type ShatterEvent } from '../core/shatter';
import { clamp, lerp } from '../core/math';

/**
 * Glass is faked, not ray-traced: a reflection of the sky gradient, a sun glint, and a rainbow
 * fringe that shifts with view angle and height (the "light splitting" look). One shared set of
 * uniforms drives every glass surface in the world.
 */
export const glassShared = {
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(-0.25, 0.1, -1).normalize() },
  uSkyH: { value: new THREE.Color(1, 0.58, 0.22) },
  uSkyZ: { value: new THREE.Color(0.05, 0.12, 0.2) },
  uSunCol: { value: new THREE.Color(1, 0.75, 0.35) },
  uTint: { value: new THREE.Color(1, 1, 1) },
  /** 0..1: how many towers are currently "ruined" (debt and world instability). */
  uFlicker: { value: 0 },
  /** Mend Dome shockwave flash. */
  uPulse: { value: 0 },
  /** 0..1: colour drained from glass near the overused Dome. */
  uDesat: { value: 0 },
  uFogColor: { value: new THREE.Color(0.36, 0.24, 0.14) },
  uFogDensity: { value: 0.011 },
  /** 0..1: how dark it is. Windows and neon blaze at night. */
  uNight: { value: 0 },
};

const VERT = /* glsl */ `
  uniform float uTime;
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vW;
  varying float vSeed;
  varying float vFogDepth;
  void main() {
    mat4 m = modelMatrix;
    #ifdef USE_INSTANCING
      m = m * instanceMatrix;
    #endif
    vec4 wp = m * vec4(position, 1.0);
    vW = wp.xyz;
    vN = normalize(mat3(m) * normal);
    vV = normalize(cameraPosition - wp.xyz);
    vSeed = fract(sin(dot(m[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
    vec4 vp = viewMatrix * wp;
    vFogDepth = -vp.z;
    gl_Position = projectionMatrix * vp;
  }
`;

const FRAG = /* glsl */ `
  uniform float uTime, uFlicker, uPulse, uDesat, uWin, uOpacity, uCore, uFade, uNight;
  uniform vec3 uSunDir, uSkyH, uSkyZ, uSunCol, uTint, uFogColor;
  uniform float uFogDensity;
  varying float vFogDepth;
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vW;
  varying float vSeed;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  void main() {
    vec3 N = normalize(vN);
    vec3 V = normalize(vV);
    float ndv = abs(dot(N, V));
    float fres = pow(1.0 - ndv, 3.0);
    vec3 R = reflect(-V, N);

    // sky reflected in the glass, plus the low sun
    float h = clamp(R.y * 0.6 + 0.5, 0.0, 1.0);
    vec3 refl = mix(uSkyH, uSkyZ, smoothstep(0.3, 0.95, h));
    float glint = pow(max(dot(R, normalize(uSunDir)), 0.0), 70.0) * 3.0 + pow(max(dot(R, normalize(uSunDir)), 0.0), 7.0) * 0.3;

    // fake refraction: a rainbow fringe that slides with angle and height
    float k = fres * 1.5 + vW.y * 0.035 + dot(N, vec3(0.3, 0.0, 0.6)) * 0.45 + uTime * 0.02;
    vec3 rainbow = 0.5 + 0.5 * cos(6.28318 * (k + vec3(0.0, 0.33, 0.67)));
    rainbow = mix(vec3(dot(rainbow, vec3(0.33))), rainbow, 1.0 - uDesat * 0.85);

    vec3 col = mix(vec3(0.015, 0.035, 0.05), refl * 0.85, 0.5) + rainbow * (fres * 0.95 + 0.06) + glint * uSunCol;

    // some towers flicker between pristine and ruined
    float ruinWave = sin(uTime * 0.55 + vSeed * 40.0) * 0.5 + 0.5;
    float ruined = step(1.0 - uFlicker * 0.65, ruinWave) * step(0.001, uFlicker);

    // lit windows on the sides (world-space grid so every tower has the same density)
    float side = 1.0 - smoothstep(0.35, 0.6, abs(N.y));
    vec2 g = vec2((vW.x + vW.z) * 0.6, vW.y * 0.55);
    vec2 cell = floor(g);
    vec2 f = fract(g);
    float lit = step(0.52, hash(cell + vSeed * 19.0)) * step(0.14, f.x) * step(f.x, 0.8) * step(0.2, f.y) * step(f.y, 0.78);
    float blink = 0.8 + 0.2 * sin(uTime * 2.0 + hash(cell) * 30.0);
    vec3 windowCol = mix(vec3(1.0, 0.82, 0.45), vec3(0.4, 0.95, 0.9), hash(cell + 3.7));
    col += uWin * side * lit * blink * windowCol * (1.0 - ruined) * (0.9 + uNight * 0.35);

    // ruined: dark, magenta glitch seams, no windows
    float seam = step(0.96, hash(floor(vec2(vW.y * 0.6, (vW.x + vW.z) * 0.15 + floor(uTime * 3.0)))));
    col = mix(col, col * 0.25 + vec3(1.0, 0.1, 0.4) * seam * 1.6, ruined * 0.85);

    // Mend Dome shockwave lights everything for a moment
    col += uPulse * uSunCol * (0.5 + 1.5 * lit * uWin);

    // an inner core of trapped light (spires)
    col += uCore * vec3(1.0, 0.8, 0.35) * (0.25 + 0.75 * pow(ndv, 2.0)) * (0.7 + 0.3 * sin(uTime * 4.0 + vW.y));

    vec3 outc = col * uTint * 0.62;
    float fogF = 1.0 - exp(-pow(uFogDensity * vFogDepth, 2.0));
    outc = mix(outc, uFogColor, fogF);
    gl_FragColor = vec4(outc, mix(uOpacity, 1.0, fres * 0.8) * (1.0 - fogF * 0.4) * uFade);
  }
`;

export function makeGlassMaterial(opts: { windows: boolean; transparent: boolean; opacity?: number; core?: number }): THREE.ShaderMaterial {
  const m = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      ...glassShared,
      uWin: { value: opts.windows ? 1 : 0 },
      uOpacity: { value: opts.opacity ?? 1 },
      uCore: { value: opts.core ?? 0 },
      uFade: { value: 1 },
    },
    transparent: opts.transparent,
    depthWrite: !opts.transparent,
    side: opts.transparent ? THREE.DoubleSide : THREE.FrontSide,
  });
  return m;
}

/** The skyline: glass towers in a haze beyond the arena rim. Instanced, one draw call. */
export function buildSkyline(count: number, seed = 11): THREE.InstancedMesh {
  const rng = new Rng(seed);
  const geo = new THREE.BoxGeometry(1, 1, 1);
  geo.translate(0, 0.5, 0);
  const mesh = new THREE.InstancedMesh(geo, makeGlassMaterial({ windows: true, transparent: false }), count);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    // bunch the towers behind the arena (toward -Z, where the camera looks) and thin them out elsewhere
    const a = -Math.PI / 2 + (rng.next() - 0.5) * Math.PI * (i < count * 0.72 ? 1.25 : 2);
    const r = rng.range(38, 78);
    const w = rng.range(4, 10);
    const h = rng.range(14, 62);
    p.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    s.set(w, h, w * rng.range(0.7, 1.3));
    // a few are listing, as if time bent them
    e.set(rng.range(-0.05, 0.05) * (rng.next() > 0.7 ? 2.4 : 0.4), -a + rng.range(-0.3, 0.3), rng.range(-0.05, 0.05) * (rng.next() > 0.7 ? 2.4 : 0.4));
    q.setFromEuler(e);
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
  }
  mesh.frustumCulled = false;
  return mesh;
}

// ---------------------------------------------------------------------------
// Shatterable glass spire
// ---------------------------------------------------------------------------

interface Shard {
  home: THREE.Vector3;
  homeQ: THREE.Quaternion;
  scale: THREE.Vector3;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  q: THREE.Quaternion;
  spin: THREE.Vector3;
  restQ: THREE.Quaternion;
  restPos: THREE.Vector3;
  delay: number;
  rested: boolean;
}

export const SPIRE_HEIGHT = 7.5;
export const SPIRE_RADIUS = 1.2;

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const tmpV = new THREE.Vector3();

/**
 * A crystal spire that blocks movement and shots until it is hit. Then it bursts into shards,
 * lies in pieces, and stitches itself whole from the bottom up. The state machine is pure
 * (`Shatterable`); this class only draws it.
 */
export class GlassSpire {
  readonly group = new THREE.Group();
  readonly state = new Shatterable();
  readonly x: number;
  readonly z: number;
  private readonly body: THREE.Mesh;
  private readonly core: THREE.Mesh;
  private readonly shardMesh: THREE.InstancedMesh;
  private readonly shards: Shard[] = [];
  private readonly rng: Rng;
  private flash = 0;

  constructor(x: number, z: number, shardCount: number, seed: number) {
    this.x = x;
    this.z = z;
    this.rng = new Rng(seed);
    this.group.position.set(x, 0, z);

    const bodyGeo = new THREE.CylinderGeometry(0.85, SPIRE_RADIUS, SPIRE_HEIGHT, 6, 1).toNonIndexed();
    bodyGeo.translate(0, SPIRE_HEIGHT / 2, 0);
    bodyGeo.computeVertexNormals();
    this.body = new THREE.Mesh(bodyGeo, makeGlassMaterial({ windows: false, transparent: true, opacity: 0.38, core: 0.0 }));
    this.body.renderOrder = RENDER_ORDER.TRANSPARENT;
    const coreGeo = new THREE.CylinderGeometry(0.16, 0.3, SPIRE_HEIGHT * 0.9, 6, 1);
    coreGeo.translate(0, SPIRE_HEIGHT * 0.5, 0);
    this.core = new THREE.Mesh(
      coreGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.78, 0.3).multiplyScalar(1.15), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
    );
    this.group.add(this.body, this.core);

    const shardGeo = new THREE.TetrahedronGeometry(1);
    this.shardMesh = new THREE.InstancedMesh(shardGeo, makeGlassMaterial({ windows: false, transparent: true, opacity: 0.55 }), shardCount);
    this.shardMesh.frustumCulled = false;
    this.shardMesh.visible = false;
    this.shardMesh.renderOrder = RENDER_ORDER.TRANSPARENT;
    this.group.add(this.shardMesh);

    for (let i = 0; i < shardCount; i++) {
      const y = this.rng.next() * SPIRE_HEIGHT;
      const rad = lerp(1.2, 0.85, y / SPIRE_HEIGHT) * Math.sqrt(this.rng.next()) * 0.95;
      const a = this.rng.next() * Math.PI * 2;
      const sc = new THREE.Vector3(this.rng.range(0.22, 0.45), this.rng.range(0.55, 1.15), this.rng.range(0.1, 0.2));
      this.shards.push({
        home: new THREE.Vector3(Math.cos(a) * rad, y, Math.sin(a) * rad),
        homeQ: new THREE.Quaternion().setFromEuler(tmpE.set(this.rng.range(-0.4, 0.4), this.rng.next() * 6.28, this.rng.range(-0.4, 0.4))),
        scale: sc,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        q: new THREE.Quaternion(),
        spin: new THREE.Vector3(),
        restQ: new THREE.Quaternion(),
        restPos: new THREE.Vector3(),
        delay: y / SPIRE_HEIGHT,
        rested: false,
      });
    }
  }

  private fade = 1;

  /** Ghost the spire out while it stands between the camera and the player. */
  setOccluding(occluding: boolean, dt: number): void {
    this.fade += ((occluding ? 0.12 : 1) - this.fade) * Math.min(1, dt * 8);
    (this.body.material as THREE.ShaderMaterial).uniforms.uFade.value = this.fade;
    (this.core.material as THREE.MeshBasicMaterial).opacity = 0.55 * this.fade;
  }

  get solid(): boolean {
    return this.state.solid;
  }

  /** Put it back together at once (new run). */
  reset(): void {
    this.state.reset();
    this.body.visible = true;
    this.core.visible = true;
    this.shardMesh.visible = false;
    this.flash = 0;
  }

  /** Burst from a hit at (hx, hz), travelling in direction (dx, dz). */
  shatter(hx: number, hz: number, dx: number, dz: number): boolean {
    if (!this.state.shatter()) return false;
    this.body.visible = false;
    this.core.visible = false;
    this.shardMesh.visible = true;
    this.flash = 1;
    for (const s of this.shards) {
      s.pos.copy(s.home);
      s.q.copy(s.homeQ);
      // blow outward from the impact, biased along the bullet's travel, and upward
      const ox = this.x + s.home.x - hx;
      const oz = this.z + s.home.z - hz;
      const l = Math.hypot(ox, oz) || 1;
      const burst = this.rng.range(3, 9);
      s.vel.set((ox / l) * burst + dx * 4, this.rng.range(3, 11) * (0.5 + s.home.y / SPIRE_HEIGHT), (oz / l) * burst + dz * 4);
      s.spin.set(this.rng.range(-9, 9), this.rng.range(-9, 9), this.rng.range(-9, 9));
      s.rested = false;
    }
    return true;
  }

  /** Returns the phase-change event, if any. `speed` > 1 rewinds faster. */
  update(dt: number, speed = 1): ShatterEvent | null {
    this.flash = Math.max(0, this.flash - dt * 3);
    if (this.state.phase === 'intact') return null;
    const ev = this.state.update(dt, speed);
    const phase = this.state.phase;

    if (phase === 'shattering' || phase === 'scattered') {
      for (const s of this.shards) {
        if (s.rested) continue;
        s.vel.y -= 24 * dt;
        s.pos.addScaledVector(s.vel, dt);
        tmpE.set(s.spin.x * dt, s.spin.y * dt, s.spin.z * dt);
        s.q.multiply(tmpQ.setFromEuler(tmpE));
        const floor = 0.12 + s.scale.z * 0.5;
        if (s.pos.y <= floor && s.vel.y < 0) {
          s.pos.y = floor;
          s.vel.y *= -0.28;
          s.vel.x *= 0.62;
          s.vel.z *= 0.62;
          s.spin.multiplyScalar(0.55);
          if (Math.abs(s.vel.y) < 1.2 && Math.hypot(s.vel.x, s.vel.z) < 0.8) {
            s.rested = true;
            s.vel.set(0, 0, 0);
            s.restPos.copy(s.pos);
            s.restQ.copy(s.q);
          }
        }
        // keep them in the arena
        const wx = this.x + s.pos.x;
        const wz = this.z + s.pos.z;
        const r = Math.hypot(wx, wz);
        if (r > 23) { s.vel.x *= -0.4; s.vel.z *= -0.4; s.pos.x -= (wx / r) * 0.3; s.pos.z -= (wz / r) * 0.3; }
      }
    } else if (phase === 'reassembling') {
      const p = this.state.progress();
      for (const s of this.shards) {
        if (!s.rested) { s.rested = true; s.restPos.copy(s.pos); s.restQ.copy(s.q); }
        // rebuild bottom-up: low shards go first
        const q = clamp((p * 1.55 - s.delay * 0.55) , 0, 1);
        const e = q * q * (3 - 2 * q);
        s.pos.lerpVectors(s.restPos, s.home, e);
        s.pos.y += Math.sin(q * Math.PI) * 2.2;
        s.q.slerpQuaternions(s.restQ, s.homeQ, e);
      }
    }
    if (ev === 'restored') {
      this.body.visible = true;
      this.core.visible = true;
      this.shardMesh.visible = false;
      this.flash = 1;
    }
    this.writeShards(phase === 'scattered');
    return ev;
  }

  private writeShards(glitter: boolean): void {
    let i = 0;
    for (const s of this.shards) {
      const g = glitter ? 1 + 0.18 * Math.sin(performance.now() * 0.006 + i) : 1;
      tmpM.compose(s.pos, s.q, tmpV.copy(s.scale).multiplyScalar(g));
      this.shardMesh.setMatrixAt(i++, tmpM);
    }
    this.shardMesh.instanceMatrix.needsUpdate = true;
  }

  /** Progress of the repair, 0..1 (0 when not repairing). */
  get repairing(): number {
    return this.state.phase === 'reassembling' ? this.state.progress() : 0;
  }

  get flashAmount(): number {
    return this.flash;
  }

  dispose(): void {
    this.body.geometry.dispose();
    (this.body.material as THREE.Material).dispose();
    this.core.geometry.dispose();
    (this.core.material as THREE.Material).dispose();
    this.shardMesh.geometry.dispose();
    (this.shardMesh.material as THREE.Material).dispose();
  }
}

