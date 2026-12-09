import { RENDER_ORDER } from './layers';
import * as THREE from 'three';

/**
 * CHAGY's visor laser, drawn from the goggles on his face (no separate emitter).
 *
 *  - `VisorLens`: a thin band of light that sits exactly on the goggles of the CHAGY model,
 *    invisible at rest, glowing cyan while the visor charges or fires. It is also where every
 *    visor beam starts (`origin`).
 *  - `VisorBeams`: camera-facing ribbons with a white-hot core, a cyan glow, energy pulses
 *    racing down the beam and a heat shimmer at the edges; a flare at the eyes and a flare at
 *    the impact. A continuous stream (Visor Laser, weapon 4) tracks the eyes every frame; a
 *    one-shot blast (the charged visor shot, `V`) flashes wide and fades.
 *
 * All additive, no depth writes, one draw call per beam plus two sprites. Pools are fixed size.
 */

export const VISOR_CYAN = new THREE.Color(0.1, 0.95, 1);
const CORE = new THREE.Color(0.85, 1, 1);

const BEAM_VERT = /* glsl */ `
  uniform vec3 uA, uB;
  uniform float uWidth;
  varying vec2 vUv;
  varying float vLen;
  void main() {
    // position.x is 0..1 along the beam, position.y is -1..1 across it
    vec3 axis = uB - uA;
    float len = max(length(axis), 1e-4);
    vec3 dir = axis / len;
    vec3 p = mix(uA, uB, position.x);
    vec3 toCam = normalize(cameraPosition - p);
    vec3 side = cross(dir, toCam);
    float sl = length(side);
    side = sl > 1e-4 ? side / sl : vec3(0.0, 1.0, 0.0);
    // taper at the eyes so the beam grows out of the lens instead of starting as a slab
    float taper = smoothstep(0.0, min(0.6 / len, 0.25), position.x) * 0.75 + 0.25;
    p += side * position.y * uWidth * taper;
    vUv = vec2(position.x, position.y);
    vLen = len;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`;

const BEAM_FRAG = /* glsl */ `
  uniform vec3 uCore, uGlow;
  uniform float uTime, uAlpha, uCharge;
  varying vec2 vUv;
  varying float vLen;
  float h(float x) { return fract(sin(x * 91.7) * 43758.5453); }
  void main() {
    float v = abs(vUv.y);
    float s = vUv.x * vLen;
    // energy pulses racing from the eyes outward, and a fine shimmer on the edge
    float pulse = 0.5 + 0.5 * sin(s * 2.2 - uTime * 46.0);
    float grain = h(floor(s * 7.0 - uTime * 60.0));
    float edge = v + (grain - 0.5) * 0.08;
    float core = smoothstep(0.26 + 0.06 * pulse, 0.0, edge);
    float glow = exp(-edge * edge * 5.5) * (0.55 + 0.25 * pulse);
    float halo = exp(-edge * 2.4) * 0.35;
    // a bright knot just in front of the eyes, fading over the first metre
    float knot = exp(-s * 2.2) * 0.9;
    // fade out at the far end, where it meets what it hit
    float tail = smoothstep(1.0, 0.97, vUv.x);
    vec3 col = uCore * (core * (1.5 + uCharge * 0.7) + knot * 0.7) + uGlow * (glow * 1.5 + halo);
    float a = clamp(core + glow + halo + knot, 0.0, 1.0) * uAlpha * tail;
    gl_FragColor = vec4(col * a, a);
  }`;

function flareTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.18, 'rgba(200,255,255,0.9)');
  r.addColorStop(0.45, 'rgba(40,230,255,0.35)');
  r.addColorStop(1, 'rgba(0,180,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  // a thin horizontal streak: the anamorphic lens look
  const s = g.createLinearGradient(0, 0, 128, 0);
  s.addColorStop(0, 'rgba(60,240,255,0)');
  s.addColorStop(0.5, 'rgba(220,255,255,0.85)');
  s.addColorStop(1, 'rgba(60,240,255,0)');
  g.fillStyle = s;
  g.fillRect(0, 61, 128, 6);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

interface Beam {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  a: THREE.Vector3;
  b: THREE.Vector3;
  width: number;
  life: number;
  dur: number;
  charge: number;
  start: THREE.Sprite;
  end: THREE.Sprite;
}

export class VisorBeams {
  readonly group = new THREE.Group();
  private readonly beams: Beam[] = [];
  private readonly geo: THREE.BufferGeometry;
  private readonly flareTex = flareTexture();
  private time = 0;
  /** The continuous stream, while weapon 4 is firing. */
  private stream: Beam | null = null;

  constructor(pool = 6) {
    // a ribbon of 24 segments along the length, so the pulses and taper are smooth
    const seg = 24;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= seg; i++) {
      const x = i / seg;
      pos.push(x, -1, 0, x, 1, 0);
      if (i < seg) {
        const k = i * 2;
        idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.geo.setIndex(idx);
    // the beam's real extent is set in the shader; a huge bound keeps it from being culled
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    for (let i = 0; i < pool; i++) this.beams.push(this.makeBeam());
    this.group.userData.noGround = true;
  }

  private makeBeam(): Beam {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uA: { value: new THREE.Vector3() }, uB: { value: new THREE.Vector3() }, uWidth: { value: 0.1 },
        uCore: { value: CORE.clone() }, uGlow: { value: VISOR_CYAN.clone() },
        uTime: { value: 0 }, uAlpha: { value: 0 }, uCharge: { value: 0 },
      },
      vertexShader: BEAM_VERT,
      fragmentShader: BEAM_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
    });
    const mesh = new THREE.Mesh(this.geo, mat);
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = RENDER_ORDER.ADDITIVE + 2;
    const sprite = (): THREE.Sprite => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.flareTex, color: VISOR_CYAN.clone(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      s.visible = false;
      s.renderOrder = RENDER_ORDER.ADDITIVE + 3;
      this.group.add(s);
      return s;
    };
    this.group.add(mesh);
    return { mesh, mat, a: new THREE.Vector3(), b: new THREE.Vector3(), width: 0.1, life: 0, dur: 1, charge: 0, start: sprite(), end: sprite() };
  }

  /** One-shot beam (the charged visor shot). `charge` 0..1 makes it wider and hotter. */
  blast(a: THREE.Vector3, b: THREE.Vector3, width: number, dur: number, charge = 0, color: THREE.Color = VISOR_CYAN): void {
    const beam = this.beams.find((q) => q.life <= 0 && q !== this.stream) ?? this.beams[0];
    this.arm(beam, a, b, width, dur, charge, color);
  }

  /**
   * The Visor Laser's continuous stream: call on every shot. Between shots it stays lit for a
   * moment, so the rapid fire reads as one unbroken beam; `track` moves its start every frame.
   */
  pulse(a: THREE.Vector3, b: THREE.Vector3, width: number, color: THREE.Color = VISOR_CYAN): void {
    let s = this.stream;
    if (!s || s.life <= 0) {
      s = this.beams.find((q) => q.life <= 0) ?? this.beams[1];
      this.stream = s;
      this.arm(s, a, b, width, 0.13, 0, color);
      return;
    }
    s.a.copy(a);
    s.b.lerp(b, 0.6); // the end slides to the new hit, so a sweeping beam carves smoothly
    s.width = width;
    s.life = s.dur;
  }

  /** Keeps the stream's start on the goggles while CHAGY moves and turns. */
  track(a: THREE.Vector3): void {
    if (this.stream && this.stream.life > 0) this.stream.a.copy(a);
  }

  private arm(beam: Beam, a: THREE.Vector3, b: THREE.Vector3, width: number, dur: number, charge: number, color: THREE.Color): void {
    beam.a.copy(a);
    beam.b.copy(b);
    beam.width = width;
    beam.dur = dur;
    beam.life = dur;
    beam.charge = charge;
    (beam.mat.uniforms.uGlow.value as THREE.Color).copy(color);
    (beam.start.material as THREE.SpriteMaterial).color.copy(color);
    (beam.end.material as THREE.SpriteMaterial).color.copy(color);
  }

  update(dt: number): void {
    this.time += dt;
    for (const beam of this.beams) {
      if (beam.life <= 0) {
        if (beam.mesh.visible) { beam.mesh.visible = false; beam.start.visible = false; beam.end.visible = false; }
        continue;
      }
      beam.life -= dt;
      const k = Math.max(0, beam.life / beam.dur);
      // the stream holds full strength between shots; a blast flashes and decays
      const isStream = beam === this.stream;
      const alpha = isStream ? Math.min(1, k * 3) : k * k * (3 - 2 * k);
      const flick = 0.88 + 0.12 * Math.sin(this.time * 90 + beam.width * 13);
      const u = beam.mat.uniforms;
      (u.uA.value as THREE.Vector3).copy(beam.a);
      (u.uB.value as THREE.Vector3).copy(beam.b);
      u.uWidth.value = beam.width * flick * (isStream ? 1 : 0.6 + 0.4 * k);
      u.uTime.value = this.time;
      u.uAlpha.value = alpha;
      u.uCharge.value = beam.charge;
      beam.mesh.visible = true;
      beam.start.visible = true;
      beam.end.visible = true;
      beam.start.position.copy(beam.a);
      beam.end.position.copy(beam.b);
      // the eye flare stays small enough that the goggles still read inside it
      const fs = (0.32 + beam.width * 1.3) * flick;
      beam.start.scale.set(fs * 1.8, fs * 0.7, 1);
      beam.end.scale.setScalar((0.6 + beam.width * 3.5) * (0.8 + 0.2 * Math.sin(this.time * 60)));
      (beam.start.material as THREE.SpriteMaterial).opacity = alpha * 0.85;
      (beam.end.material as THREE.SpriteMaterial).opacity = alpha * 0.9;
    }
    if (this.stream && this.stream.life <= 0) this.stream = null;
  }

  /** True while any visor beam is lit (drives the lens glow). */
  get lit(): number {
    let m = 0;
    for (const b of this.beams) if (b.life > 0) m = Math.max(m, b.life / b.dur);
    return this.stream && this.stream.life > 0 ? 1 : m;
  }
}

/**
 * A band of light shaped to the goggles on the CHAGY model: a short arc of a cylinder that
 * wraps the front of the face at eye height. It adds light on top of the painted goggles and is
 * invisible at rest.
 */
export class VisorLens {
  readonly group = new THREE.Group();
  /** Where beams leave the goggles, in the lens group's frame (between the eyes, on the glass). */
  readonly origin = new THREE.Object3D();
  private readonly mat: THREE.MeshBasicMaterial;
  private readonly rimMat: THREE.MeshBasicMaterial;
  private glow = 0;
  private target = 0;
  private flash = 0;

  constructor(radius = 0.105, height = 0.05, arc = 2.1) {
    this.mat = new THREE.MeshBasicMaterial({ color: VISOR_CYAN.clone(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    this.rimMat = this.mat.clone();
    // open cylinder arc centred on +z (the face's forward)
    const glass = new THREE.CylinderGeometry(radius, radius, height, 24, 1, true, -arc / 2, arc);
    const band = new THREE.Mesh(glass, this.mat);
    band.renderOrder = RENDER_ORDER.ADDITIVE + 2;
    // thin bright lines along the top and bottom edge of the glass
    const rimGeo = new THREE.CylinderGeometry(radius * 1.01, radius * 1.01, height * 0.12, 24, 1, true, -arc / 2, arc);
    const top = new THREE.Mesh(rimGeo, this.rimMat);
    top.position.y = height * 0.5;
    const bottom = new THREE.Mesh(rimGeo, this.rimMat);
    bottom.position.y = -height * 0.5;
    this.group.add(band, top, bottom);
    this.origin.position.set(0, 0, radius + 0.01);
    this.group.add(this.origin);
  }

  /** 0..1 steady glow (the charge level). */
  setGlow(v: number): void {
    this.target = Math.max(0, Math.min(1, v));
  }

  /** A shot left the lens: a brief white-hot flash. */
  fire(power = 1): void {
    this.flash = Math.max(this.flash, Math.min(1, power));
  }

  update(dt: number, beamLit: number): void {
    this.flash = Math.max(0, this.flash - dt * 5);
    const want = Math.max(this.target, beamLit * 0.85);
    this.glow += (want - this.glow) * (1 - Math.exp(-dt * 18));
    const v = Math.min(1, this.glow + this.flash * 0.6);
    this.mat.opacity = v * 0.75;
    this.mat.color.copy(VISOR_CYAN).lerp(CORE, this.flash * 0.7).multiplyScalar(1 + v * 1.5);
    this.rimMat.opacity = v;
    this.rimMat.color.copy(CORE).multiplyScalar(1.2 + v * 1.8);
    this.group.visible = v > 0.01;
  }

  /** World position of the beam origin. */
  originWorld(out: THREE.Vector3): THREE.Vector3 {
    return this.origin.getWorldPosition(out);
  }
}
