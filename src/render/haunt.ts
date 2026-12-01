import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/**
 * The haunting layer. One full-screen pass whose strength is driven by Time Debt:
 * chromatic split, band glitch, desaturation, a sick red cast, grain and a closing vignette.
 */
const HauntShader = {
  name: 'HauntShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uDebt: { value: 0 },
    uGlitch: { value: 0 },
    uBacklash: { value: 0 },
    uHurt: { value: 0 },
    uDilate: { value: 0 },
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
    uniform float uTime, uDebt, uGlitch, uBacklash, uHurt, uDilate;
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

      // chromatic aberration grows with debt
      vec2 c = uv - 0.5;
      float ca = 0.0007 + d * d * 0.006 + bl * 0.02 + g * 0.012 + uDilate * 0.0035 * length(c) * 2.0;
      vec3 col;
      col.r = texture2D(tDiffuse, uv + c * ca).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - c * ca).b;

      // the world drains of colour, then turns sickly
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      float sat = 1.0 - smoothstep(0.25, 1.0, d) * 0.7;
      col = mix(vec3(l), col, sat);
      col = mix(col, col * vec3(1.3, 0.72, 0.8), smoothstep(0.55, 1.0, d) * 0.6);

      // time dilation: cool, slightly milky, with a soft pulse at the edges
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col, vec3(lum) * vec3(0.78, 0.92, 1.25) + vec3(0.02, 0.03, 0.07), uDilate * 0.45);
      col *= 1.0 - uDilate * 0.16 * smoothstep(0.3, 0.9, length(c) * 1.4) * (0.7 + 0.3 * sin(uTime * 6.0));

      // damage flash at the edges
      col += vec3(0.55, 0.0, 0.06) * uHurt * smoothstep(0.15, 0.9, length(c) * 1.7);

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

export class HauntPass extends ShaderPass {
  constructor() {
    super(HauntShader);
  }
  set(time: number, debt: number, glitch: number, backlash: number, hurt: number, dilate = 0): void {
    const u = this.uniforms;
    u.uTime.value = time;
    u.uDebt.value = debt;
    u.uGlitch.value = glitch;
    u.uBacklash.value = backlash;
    u.uHurt.value = hurt;
    u.uDilate.value = dilate;
  }
}
