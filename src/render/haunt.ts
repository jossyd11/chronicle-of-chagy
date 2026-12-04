import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

export const MAX_RIFT_FX = 3;

/**
 * The world-answers-back pass. One full-screen shader:
 *  - Time Debt: chromatic split, band glitch, desaturation, a sick red cast, grain, vignette
 *  - chapter colour grade (tint + saturation)
 *  - god rays: a radial blur toward the low sun
 *  - time rifts: swirling, fringing distortion of the real scene inside each rift's ellipse
 *  - weapon-spawn dim, Mend Dome flash, Time Dilation tint
 */
const HauntShader = {
  name: 'HauntShader',
  defines: { RIFTS: MAX_RIFT_FX },
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uDebt: { value: 0 },
    uGlitch: { value: 0 },
    uBacklash: { value: 0 },
    uHurt: { value: 0 },
    uDilate: { value: 0 },
    uTint: { value: new THREE.Color(1, 1, 1) },
    uSat: { value: 1 },
    uDim: { value: 0 },
    uPulse: { value: 0 },
    uSun: { value: new THREE.Vector3(0.5, 0.9, 0) },
    uSunCol: { value: new THREE.Color(1, 0.75, 0.4) },
    uGod: { value: 0 },
    uAspect: { value: 1.7 },
    uRiftA: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
    uRiftB: { value: [0, 0, 0] },
    uRiftDesat: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime, uDebt, uGlitch, uBacklash, uHurt, uDilate, uSat, uDim, uPulse, uGod, uAspect, uRiftDesat;
    uniform vec3 uTint, uSun, uSunCol;
    uniform vec4 uRiftA[RIFTS];
    uniform float uRiftB[RIFTS];
    varying vec2 vUv;

    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

    void main() {
      vec2 uv = vUv;
      float d = uDebt;
      float bl = uBacklash;

      // horizontal band glitch
      float band = floor(uv.y * mix(14.0, 42.0, d)) + floor(uTime * mix(2.0, 14.0, d));
      float g = step(1.0 - uGlitch, hash(vec2(band, floor(uTime * 9.0))));
      uv.x += g * (hash(vec2(band, 3.0)) - 0.5) * (0.04 + 0.12 * d);

      // backlash warp
      uv += bl * 0.035 * vec2(sin(uv.y * 40.0 + uTime * 30.0), cos(uv.x * 30.0 + uTime * 25.0));

      // time rifts: swirl and fringe the scene inside each rift's ellipse
      float riftMask = 0.0;
      float riftCA = 0.0;
      for (int i = 0; i < RIFTS; i++) {
        float s = uRiftB[i];
        if (s > 0.001) {
          vec4 a = uRiftA[i];
          vec2 q = (uv - a.xy) / max(a.zw, vec2(0.0001));
          float dist = length(q);
          float m = smoothstep(1.0, 0.25, dist) * s;
          float ang = m * (2.6 + 0.8 * sin(uTime * 1.3)) + uTime * 0.4 * m;
          float cs = cos(ang), sn = sin(ang);
          vec2 qr = vec2(q.x * cs - q.y * sn, q.x * sn + q.y * cs);
          // pull the picture inward a little so the rift looks like a lens
          qr *= 1.0 - m * 0.22;
          uv = a.xy + qr * a.zw;
          riftMask = max(riftMask, m);
          riftCA += m * smoothstep(0.35, 1.0, dist);
        }
      }

      // chromatic aberration grows with debt, backlash, dilation and rifts
      vec2 c = uv - 0.5;
      float ca = 0.0007 + d * d * 0.006 + bl * 0.02 + g * 0.012 + uDilate * 0.0035 * length(c) * 2.0 + riftCA * 0.012;
      vec3 col;
      col.r = texture2D(tDiffuse, uv + c * ca).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - c * ca).b;

      // god rays: smear the bright sun and glass glints back toward the viewer
      if (uGod > 0.001 && uSun.z > 0.5) {
        vec2 dir = (uSun.xy - vUv);
        float len = length(dir * vec2(uAspect, 1.0));
        vec2 stepv = dir / 10.0;
        vec2 p = vUv;
        float decay = 1.0;
        vec3 acc = vec3(0.0);
        for (int i = 0; i < 10; i++) {
          p += stepv * 0.9;
          vec3 s = texture2D(tDiffuse, p).rgb;
          float l = dot(s, vec3(0.3, 0.59, 0.11));
          acc += s * smoothstep(0.85, 2.2, l) * decay;
          decay *= 0.86;
        }
        float fall = exp(-len * 1.6);
        col += acc * 0.05 * uGod * fall * uSunCol;
      }

      // the world drains of colour, then turns sickly
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      float sat = (1.0 - smoothstep(0.25, 1.0, d) * 0.7) * (1.0 - uRiftDesat * 0.75);
      col = mix(vec3(l), col, sat);
      col = mix(col, col * vec3(1.3, 0.72, 0.8), smoothstep(0.55, 1.0, d) * 0.6);

      // chapter grade
      float lg = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(lg), col, uSat) * uTint;

      // inside a rift the world goes cold and glassy
      col = mix(col, vec3(dot(col, vec3(0.33))) * vec3(0.7, 0.95, 1.25) + vec3(0.02, 0.05, 0.09), riftMask * 0.5);
      col += vec3(0.5, 0.2, 1.0) * pow(max(riftMask - 0.55, 0.0), 2.0) * 0.8;

      // time dilation: cool, slightly milky, with a soft pulse at the edges
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col, vec3(lum) * vec3(0.78, 0.92, 1.25) + vec3(0.02, 0.03, 0.07), uDilate * 0.45);
      col *= 1.0 - uDilate * 0.16 * smoothstep(0.3, 0.9, length(c) * 1.4) * (0.7 + 0.3 * sin(uTime * 6.0));

      // damage flash at the edges
      col += vec3(0.55, 0.0, 0.06) * uHurt * smoothstep(0.15, 0.9, length(c) * 1.7);

      // weapon-spawn dim and Mend Dome flash
      col *= 1.0 - uDim * 0.5 * (0.45 + smoothstep(0.1, 0.8, length(c)));
      col += uSunCol * uPulse * 0.22;

      // vignette tightens as time runs out
      float v = smoothstep(0.3 + 0.25 * (1.0 - d), 0.95, length(c) * 1.2);
      col *= 1.0 - v * (0.35 + d * 0.35);

      // film grain
      col += (hash(uv * vec2(1920.0, 1080.0) + uTime) - 0.5) * (0.012 + 0.035 * d);

      // backlash strobe
      col = mix(col, vec3(1.0) - col, bl * step(0.5, fract(uTime * 18.0)) * 0.85);

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export interface HauntParams {
  time: number;
  debt: number;
  glitch: number;
  backlash: number;
  hurt: number;
  dilate: number;
  tint: THREE.Color;
  sat: number;
  dim: number;
  pulse: number;
  sunUv: THREE.Vector2;
  sunVisible: boolean;
  sunColor: THREE.Color;
  god: number;
  aspect: number;
  riftDesat: number;
}

export class HauntPass extends ShaderPass {
  constructor() {
    super(HauntShader);
  }

  set(p: HauntParams): void {
    const u = this.uniforms;
    u.uTime.value = p.time;
    u.uDebt.value = p.debt;
    u.uGlitch.value = p.glitch;
    u.uBacklash.value = p.backlash;
    u.uHurt.value = p.hurt;
    u.uDilate.value = p.dilate;
    (u.uTint.value as THREE.Color).copy(p.tint);
    u.uSat.value = p.sat;
    u.uDim.value = p.dim;
    u.uPulse.value = p.pulse;
    (u.uSun.value as THREE.Vector3).set(p.sunUv.x, p.sunUv.y, p.sunVisible ? 1 : 0);
    (u.uSunCol.value as THREE.Color).copy(p.sunColor);
    u.uGod.value = p.god;
    u.uAspect.value = p.aspect;
    u.uRiftDesat.value = p.riftDesat;
  }

  /** Slot i of the rift distortion: ellipse centre (uv), half-sizes (uv) and strength 0..1. */
  setRift(i: number, cx: number, cy: number, rx: number, ry: number, strength: number): void {
    (this.uniforms.uRiftA.value as THREE.Vector4[])[i].set(cx, cy, rx, ry);
    (this.uniforms.uRiftB.value as number[])[i] = strength;
  }
}
