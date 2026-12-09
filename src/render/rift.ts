import { RENDER_ORDER } from './layers';
import * as THREE from 'three';
import { markLate, refractShared } from './water/refraction';
import type { RiftSpot } from '../core/rift/placement';

/**
 * A time rift on the ground, in two draws:
 *  - the disc: a noise swirl that turns faster toward the middle, an inky core that darkens what
 *    is under it, a ragged bright rim (capped, so bloom stays in hand) and a glow on the ground
 *    just outside it. Premultiplied alpha, so the core can darken as well as the rim brighten;
 *  - a faint heat-shimmer shell rising from the rim and fading upward.
 * Both are on the late layer, so on high and medium they read the scene's depth and fade where
 * they meet the ground or anything standing in them (soft edges); low fades them at grazing
 * angles instead. On high the disc and shell also bend the real scene behind them (lensing).
 * Every rift (and the campus time machine's portal) uses the same two shaders, compiled once;
 * only per-rift uniforms differ. The scene-wide distortion is the post pass (`HauntPass.setRift`).
 */

/** Uniforms every rift shares, set once a frame or on a quality change (`setRiftEnv`). */
export const RIFT_SHARED = {
  uSoft: { value: 0 },
  uLens: { value: 0 },
  /** 1 normally, slower under reduced motion. */
  uMotion: { value: 1 },
  /** Sun colour and the stage grade tint, so the rim sits in the scene's light. */
  uSun: { value: new THREE.Color(1, 1, 1) },
  uTint: { value: new THREE.Color(1, 1, 1) },
};

/** Tier switches (from `QUALITY_TIERS[q].rift`) and whether the scene depth is there to read. */
export function setRiftQuality(soft: boolean, lens: boolean): void {
  RIFT_SHARED.uSoft.value = soft ? 1 : 0;
  RIFT_SHARED.uLens.value = lens ? 1 : 0;
}

/** Per-frame light and motion: the stage's sun colour and grade tint. */
export function setRiftEnv(sun: THREE.Color, tint: THREE.Color, reducedMotion: boolean): void {
  RIFT_SHARED.uSun.value.copy(sun);
  RIFT_SHARED.uTint.value.copy(tint);
  RIFT_SHARED.uMotion.value = reducedMotion ? 0.25 : 1;
}

const COMMON = /* glsl */ `
  #include <packing>
  uniform sampler2D tDepth, tScene;
  uniform vec2 uResolution;
  uniform float uCamNear, uCamFar, uSoft, uLens, uMotion;
  uniform vec3 uSun, uTint;
  uniform float uTime, uOpen, uFlash, uCollapse, uSeed;
  varying float vViewZ;
  varying vec3 vVn, vVd;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { s += a * vnoise(p); p *= 2.03; a *= 0.5; } return s; }
  // 0 where the scene is at (or in front of) this fragment, 1 once it is \`range\` metres behind
  float softDepth(vec2 suv, float range) {
    if (uSoft < 0.5) return 1.0;
    float sz = perspectiveDepthToViewZ(texture2D(tDepth, suv).r, uCamNear, uCamFar);
    return smoothstep(0.0, range, vViewZ - sz);
  }
  float grazing() { return clamp(abs(dot(normalize(vVn), normalize(vVd))), 0.0, 1.0); }
  // for a flat surface lying on something (the disc on the ground): fade where the scene comes
  // within \`range\` metres of the surface's own plane, so flat ground under it leaves it whole and
  // a bump, a rock or a wall meeting it gives a soft line instead of a hard cut
  float softPlane(vec2 suv, vec3 viewPos, float range) {
    if (uSoft < 0.5) return 1.0;
    float sz = perspectiveDepthToViewZ(texture2D(tDepth, suv).r, uCamNear, uCamFar);
    vec3 scenePos = viewPos * (sz / viewPos.z);
    return smoothstep(0.0, range, abs(dot(scenePos - viewPos, normalize(vVn))));
  }
`;

const VERT = /* glsl */ `
  varying float vViewZ;
  varying vec3 vVn, vVd;
  varying vec3 vLocal, vViewPos;
  void main() {
    vLocal = position;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vViewZ = mv.z;
    vViewPos = mv.xyz;
    vVn = normalize(normalMatrix * normal);
    vVd = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

/** Disc: unit radius at the rim, out to 1.35 for the ground glow, lying in the local XZ plane. */
const DISC_FRAG = /* glsl */ `
  ${COMMON}
  varying vec3 vLocal, vViewPos;
  void main() {
    vec2 p = vLocal.xz;
    float r = length(p);
    if (r > 1.35) discard;
    float t = uTime * uMotion;
    float ang = atan(p.y, p.x);
    float tw = ang + 2.4 / (r + 0.35) - t * 0.8;
    float n = fbm(vec2(cos(tw), sin(tw)) * (0.6 + r * 1.8) * 1.7 + uSeed + vec2(t * 0.15, -t * 0.25));
    float rimR = 1.0 + (n - 0.5) * 0.08;
    float rim = exp(-pow((r - rimR) / 0.05, 2.0));
    float inside = 1.0 - smoothstep(rimR - 0.04, rimR, r);
    float arms = smoothstep(0.42, 0.85, n) * inside * smoothstep(0.08, 0.5, r);
    float core = 1.0 - smoothstep(0.0, 0.62, r);
    float glow = (1.0 - inside) * pow(clamp(1.0 - (r - 1.0) / 0.35, 0.0, 1.0), 2.0);
    vec3 cyan = vec3(0.36, 0.95, 1.0);
    vec3 violet = vec3(0.70, 0.36, 1.0);
    vec3 hue = mix(cyan, violet, smoothstep(0.3, 0.8, n));
    hue = mix(hue, hue * (0.6 + 0.4 * uSun) * uTint * 1.25, 0.25);
    vec2 suv = gl_FragCoord.xy / uResolution;
    // soft edges: the scene's depth on high and medium, the viewing angle on low
    float edge = softPlane(suv, vViewPos, 0.1) * mix(1.0, smoothstep(0.04, 0.3, grazing()), 1.0 - uSoft);
    float a = inside * (0.35 + core * 0.55);
    vec3 col = vec3(0.03, 0.01, 0.07) * a;
    if (uLens > 0.5) {
      vec2 off = vec2(sin(tw), cos(tw)) * 0.012 * inside * (1.0 - r);
      col += texture2D(tScene, suv + off).rgb * inside * (1.0 - core) * 0.55 * vec3(0.75, 0.9, 1.15);
    }
    col += hue * (arms * 0.9 + rim * 1.15 + glow * 0.4);
    col += vec3(0.9, 0.97, 1.0) * uFlash * (rim * 2.0 + inside * 0.6);
    col += mix(cyan, vec3(1.0), 0.5) * uCollapse * rim * 2.5;
    col = min(col, vec3(1.4));
    float k = uOpen * edge;
    gl_FragColor = vec4(col * k, clamp(a, 0.0, 1.0) * k);
  }
`;

/** Shell: an open cylinder, unit radius, height 1 from y = 0. */
const SHELL_FRAG = /* glsl */ `
  ${COMMON}
  varying vec3 vLocal;
  void main() {
    float h = clamp(vLocal.y, 0.0, 1.0);
    float t = uTime * uMotion;
    float ang = atan(vLocal.z, vLocal.x);
    float n = fbm(vec2(ang * 3.0 + uSeed, h * 4.0 - t * 1.2));
    float sil = 1.0 - grazing();
    float fall = smoothstep(0.0, 0.08, h) * pow(1.0 - h, 1.6);
    float s = fall * (0.35 + 0.65 * sil) * smoothstep(0.35, 0.75, n);
    vec2 suv = gl_FragCoord.xy / uResolution;
    float k = uOpen * softDepth(suv, 0.6);
    vec3 col;
    float a;
    if (uLens > 0.5) {
      vec2 off = (vec2(n, fbm(vec2(h * 5.0 + t, ang * 2.0))) - 0.5) * 0.012 * fall;
      a = s * 0.8;
      col = texture2D(tScene, suv + off).rgb * a + vec3(0.5, 0.4, 1.0) * s * 0.05;
    } else {
      a = 0.0;
      col = vec3(0.55, 0.45, 1.0) * s * 0.10;
    }
    gl_FragColor = vec4(col * k, a * k);
  }
`;

let discGeo: THREE.BufferGeometry | null = null;
let shellGeo: THREE.BufferGeometry | null = null;
function geometries(): { disc: THREE.BufferGeometry; shell: THREE.BufferGeometry } {
  // shared by every rift and never disposed: two small meshes for the life of the page
  discGeo ??= new THREE.CircleGeometry(1.35, 64).rotateX(-Math.PI / 2);
  shellGeo ??= new THREE.CylinderGeometry(1, 1, 1, 32, 6, true).translate(0, 0.5, 0);
  return { disc: discGeo, shell: shellGeo };
}

type RiftUniforms = { uTime: { value: number }; uOpen: { value: number }; uFlash: { value: number }; uCollapse: { value: number }; uSeed: { value: number } };

/** One rift's material: same shader source as every other (one program), its own few uniforms. */
function portalMaterial(frag: string, own: RiftUniforms, side: THREE.Side): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: frag,
    uniforms: { ...refractShared, ...RIFT_SHARED, ...own },
    transparent: true,
    premultipliedAlpha: true,
    blending: THREE.NormalBlending,
    depthWrite: false,
    side,
    fog: false,
  });
}

/**
 * A standing portal from the same shader (the campus time machine's ring): one disc, always
 * open, in its parent's local XY plane, `radius` m to the rim. One draw.
 */
export class PortalDisc {
  readonly mesh: THREE.Mesh;
  private readonly own: RiftUniforms;

  constructor(radius: number, seed = 7) {
    this.own = { uTime: { value: 0 }, uOpen: { value: 1 }, uFlash: { value: 0 }, uCollapse: { value: 0 }, uSeed: { value: seed } };
    this.mesh = new THREE.Mesh(geometries().disc, portalMaterial(DISC_FRAG, this.own, THREE.DoubleSide));
    this.mesh.rotation.x = Math.PI / 2;
    this.mesh.scale.setScalar(radius);
    this.mesh.renderOrder = RENDER_ORDER.TRANSPARENT;
    markLate(this.mesh);
  }

  update(time: number, hum: number): void {
    this.own.uTime.value = time;
    this.own.uOpen.value = hum;
  }
}

/** Height of the shimmer shell (m). */
const SHELL_H = 5;

export class RiftVisual {
  readonly group = new THREE.Group();
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly r: number;
  private readonly own: RiftUniforms;
  private readonly discMat: THREE.ShaderMaterial;
  private readonly shellMat: THREE.ShaderMaterial;
  private readonly disc: THREE.Mesh;
  private readonly shell: THREE.Mesh;
  private open = 0;
  private closing = false;
  /** Softer open flash (the lightning setting). */
  reducedFlash = false;
  /** True for the one frame it first opens fully (the game plays the arcs then). */
  justOpened = false;
  private opened = false;

  constructor(spot: RiftSpot, r: number, seed = Math.random() * 100) {
    this.x = spot.x;
    this.y = spot.y;
    this.z = spot.z;
    this.r = r;
    this.group.position.set(spot.x, spot.y, spot.z);
    // tilt to the ground under it (placement only allows gentle slopes)
    this.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(spot.nx, spot.ny, spot.nz));
    this.own = { uTime: { value: 0 }, uOpen: { value: 0 }, uFlash: { value: 0 }, uCollapse: { value: 0 }, uSeed: { value: seed } };
    const g = geometries();
    this.discMat = portalMaterial(DISC_FRAG, this.own, THREE.FrontSide);
    this.shellMat = portalMaterial(SHELL_FRAG, this.own, THREE.DoubleSide);
    this.disc = new THREE.Mesh(g.disc, this.discMat);
    this.disc.position.y = 0.12; // just clear of flat ground (see softPlane)
    this.disc.renderOrder = RENDER_ORDER.TRANSPARENT;
    this.shell = new THREE.Mesh(g.shell, this.shellMat);
    this.shell.renderOrder = RENDER_ORDER.TRANSPARENT + 1;
    this.disc.frustumCulled = this.shell.frustumCulled = true;
    this.group.add(this.disc, this.shell);
    markLate(this.group);
  }

  close(): void {
    this.closing = true;
  }

  get isClosing(): boolean {
    return this.closing;
  }

  get done(): boolean {
    return this.closing && this.open <= 0.001;
  }

  /** 0..1: how far open it is (also scales the distortion). */
  get strength(): number {
    return this.open;
  }

  update(dt: number, time: number): void {
    const was = this.open;
    // opens in about a second; collapses faster, with a bright implosion at the rim
    this.open = this.closing ? Math.max(0, this.open - dt * 1.6) : Math.min(1, this.open + dt * 0.9);
    this.justOpened = !this.opened && this.open >= 1 && was < 1;
    if (this.justOpened) this.opened = true;
    const o = this.open;
    const e = o * o * (3 - 2 * o);
    const u = this.own;
    u.uTime.value = time;
    u.uOpen.value = this.closing ? Math.min(1, o * 1.6) : e;
    // the flash as it tears open (softer under the reduced-flash setting)
    u.uFlash.value = this.closing ? 0 : (this.reducedFlash ? 0.3 : 1) * Math.sin(Math.PI * Math.min(1, o / 0.45)) * (o < 0.45 ? 1 : 0);
    u.uCollapse.value = this.closing ? Math.sin(Math.PI * (1 - o)) : 0;
    // grows from a point; on close it is sucked in, fastest at the end
    const s = this.closing ? this.r * (0.15 + 0.85 * Math.pow(o, 0.6)) : this.r * (0.3 + 0.7 * e);
    this.disc.scale.set(s, 1, s);
    this.shell.scale.set(s * 0.92, SHELL_H * (this.closing ? o : e), s * 0.92);
  }

  dispose(): void {
    // the geometries are shared; only the two materials belong to this rift
    this.discMat.dispose();
    this.shellMat.dispose();
  }
}
