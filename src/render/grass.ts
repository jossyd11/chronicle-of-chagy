import * as THREE from 'three';
import { Rng } from '../core/rng';
import { MESA } from '../core/map';
import { REGION_GLSL } from './regionGlsl';
import { TERRAIN_GLSL } from './terrain/heightTexture';

/** Side of the square patch of grass that follows the player. */
export const GRASS_TILE = 76;

export const MAX_PUSH = 6;
export const MAX_BURN = 40;

export interface Pusher {
  x: number;
  z: number;
  r: number;
  s: number;
}

/**
 * Living grass. Thousands of instanced blades sway in a vertex-shader wind field, bend away from
 * anything that moves through them (a small push-uniform array), and shrink and char where lasers
 * and explosions have burned. Burn points also feed the ground shader so the scar is continuous.
 */
export class Grass {
  readonly mesh: THREE.Mesh;
  /** Shared with the ground shader. xyz = (x, z, radius), w = heat 0..1. */
  readonly burnUniform: { value: THREE.Vector4[] };
  private readonly pushUniform: { value: THREE.Vector4[] };
  private readonly uniforms: Record<string, THREE.IUniform>;
  private readonly burns: { x: number; z: number; r: number; heat: number; age: number }[] = [];
  private spreadT = 0;
  private readonly total: number;
  private readonly rng = new Rng(77);
  /** Called when a fire spreads or smoulders so the game can add embers. */
  onEmber: ((x: number, z: number) => void) | null = null;

  constructor(count: number, terrain: Record<string, THREE.IUniform>) {
    const rng = new Rng(5);
    this.total = count;
    // one blade: five vertices, tapering to a tip
    const geo = new THREE.InstancedBufferGeometry();
    const pos = new Float32Array([-0.5, 0, 0, 0.5, 0, 0, -0.32, 0.5, 0, 0.32, 0.5, 0, 0, 1, 0]);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
    const offs = new Float32Array(count * 2);
    const rand = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      offs[i * 2] = rng.next() * GRASS_TILE;
      offs[i * 2 + 1] = rng.next() * GRASS_TILE;
      rand[i * 4] = rng.next() * Math.PI * 2; // yaw
      rand[i * 4 + 1] = 0.5 + rng.next() * 0.45; // height
      rand[i * 4 + 2] = rng.next(); // tint
      rand[i * 4 + 3] = rng.next(); // wind phase
    }
    geo.setAttribute('aPos', new THREE.InstancedBufferAttribute(offs, 2));
    geo.setAttribute('aRand', new THREE.InstancedBufferAttribute(rand, 4));
    geo.instanceCount = count;

    this.pushUniform = { value: Array.from({ length: MAX_PUSH }, () => new THREE.Vector4(0, 0, 0.001, 0)) };
    this.burnUniform = { value: Array.from({ length: MAX_BURN }, () => new THREE.Vector4(0, 0, 0.001, 0)) };
    this.uniforms = {
      uTime: { value: 0 },
      uCenter: { value: new THREE.Vector2() },
      uTile: { value: GRASS_TILE },
      uPush: this.pushUniform,
      uBurn: this.burnUniform,
      uBase: { value: new THREE.Color(0.28, 0.22, 0.06) },
      uTip: { value: new THREE.Color(0.95, 0.72, 0.22) },
      uDesat: { value: 0 },
      uFogColor: { value: new THREE.Color(0.36, 0.24, 0.14) },
      uFogDensity: { value: 0.011 },
      ...terrain,
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      side: THREE.DoubleSide,
      defines: { PUSH_N: MAX_PUSH, BURN_N: MAX_BURN },
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform vec2 uCenter;
        uniform float uTile;
        uniform vec4 uPush[PUSH_N];
        uniform vec4 uBurn[BURN_N];
        attribute vec2 aPos;
        attribute vec4 aRand;
        varying float vY;
        varying float vBurn;
        varying float vHeat;
        varying float vTint;
        varying float vFogDepth;
        ${REGION_GLSL}
        ${TERRAIN_GLSL}
        float hash12(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x), f.y); }
        void main() {
          // the tile of blades wraps around the player, so a small buffer covers the whole world
          vec2 rel = mod(aPos - uCenter + uTile * 0.5, uTile) - uTile * 0.5;
          vec2 wpos = uCenter + rel;
          vec4 rw = regionW(wpos);
          vec2 rw2 = regionW2(wpos);
          float density = (1.0 - max(max(rw.x, rw.y), rw.w)) * (1.0 - smoothstep(4.5, 3.0, riverD(wpos)) * 0.88) * (1.0 - rw.z * 0.8);
          density *= (1.0 - rw2.x) * (1.0 - rw2.y) * (1.0 - smoothstep(0.15, 0.7, winterW(wpos)));
          // terrain: grass climbs gentle slopes, thins out on rock, high ground and water, and
          // stays sparse on the Mesa's sandstone top
          float gh = terrainH(wpos);
          float gs = terrainSlope(wpos);
          float onMesa = step(abs(wpos.x - ${MESA.x.toFixed(2)}), ${MESA.hw.toFixed(2)}) * step(abs(wpos.y - ${MESA.z.toFixed(2)}), ${MESA.hd.toFixed(2)});
          density *= 1.0 - onMesa * 0.85 * step(2.0, gh);
          density *= 1.0 - smoothstep(0.5, 0.85, gs);
          density *= 1.0 - smoothstep(11.0, 19.0, gh) * 0.85;
          density *= step(-0.05, gh);
          density *= 0.5 + 0.7 * vn(wpos * 0.07);
          density *= step(max(abs(wpos.x), abs(wpos.y)), WORLD_HALF_F - 0.5);
          float edge = smoothstep(uTile * 0.5 - 7.0, uTile * 0.5 - 1.0, max(abs(rel.x), abs(rel.y)));
          if (hash12(aPos * 1.7) > density) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          float h = aRand.y * 0.95 * (1.0 - edge);
          float cs = cos(aRand.x), sn = sin(aRand.x);
          float w = 0.085 * (1.0 - position.y * 0.15);
          vec3 wp = vec3(wpos.x + position.x * w * cs, gh + position.y * h, wpos.y + position.x * w * sn);
          float bend = position.y * position.y;

          // wind rolls across the field in gusts
          float gust = sin(uTime * 1.4 + wpos.x * 0.28 + wpos.y * 0.19 + aRand.w * 6.28) * 0.5
                     + sin(uTime * 0.6 + wpos.x * 0.09 - wpos.y * 0.07) * 0.5;
          wp.xz += vec2(gust * 0.55, gust * 0.25) * bend * h;

          // anything that moves through the grass parts it
          for (int i = 0; i < PUSH_N; i++) {
            vec4 q = uPush[i];
            vec2 d = wpos - q.xy;
            float dist = length(d);
            float f = smoothstep(q.z, 0.0, dist) * q.w;
            wp.xz += (d / (dist + 0.0001)) * f * bend * h * 1.5;
            wp.y -= f * bend * h * 0.6;
          }

          // burnt blades shrink and char
          float burn = 0.0;
          float heat = 0.0;
          for (int i = 0; i < BURN_N; i++) {
            vec4 b = uBurn[i];
            float d = length(wpos - b.xy);
            float k = smoothstep(b.z, b.z * 0.45, d);
            burn = max(burn, k * step(0.001, b.w));
            heat = max(heat, k * b.w);
          }
          wp.y = gh + (wp.y - gh) * (1.0 - burn * 0.82);

          vY = position.y;
          vBurn = burn;
          vHeat = heat;
          vTint = aRand.z;
          vec4 mv = viewMatrix * vec4(wp, 1.0);
          vFogDepth = -mv.z;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uBase, uTip, uFogColor;
        uniform float uDesat, uFogDensity;
        varying float vY, vBurn, vHeat, vTint, vFogDepth;
        void main() {
          vec3 col = mix(uBase, uTip, smoothstep(0.0, 1.0, vY) * (0.7 + 0.3 * vTint));
          col *= 0.8 + 0.4 * vTint;
          float l = dot(col, vec3(0.3, 0.59, 0.11));
          col = mix(col, vec3(l), uDesat);
          // charred, with glowing embers while it is still hot
          vec3 char = vec3(0.02, 0.015, 0.012);
          col = mix(col, char, vBurn * 0.9);
          col += vec3(1.6, 0.55, 0.12) * vHeat * vHeat * (0.35 + vY) * 1.4;
          float f = 1.0 - exp(-pow(uFogDensity * vFogDepth, 2.0));
          gl_FragColor = vec4(mix(col, uFogColor, f), 1.0);
        }
      `,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  /** Centre the following patch of blades on a point. */
  setCenter(x: number, z: number): void {
    (this.uniforms.uCenter.value as THREE.Vector2).set(x, z);
  }

  setColors(base: THREE.Color, tip: THREE.Color, fog: THREE.Color, fogDensity: number, desat: number): void {
    (this.uniforms.uBase.value as THREE.Color).copy(base);
    (this.uniforms.uTip.value as THREE.Color).copy(tip);
    (this.uniforms.uFogColor.value as THREE.Color).copy(fog);
    this.uniforms.uFogDensity.value = fogDensity;
    this.uniforms.uDesat.value = desat;
  }

  /** Keep a fraction of the blades (the rest are uniformly spread, so any prefix is a fair sample). */
  setDensity(f: number): void {
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.max(1, Math.floor(this.total * f));
  }

  /** Scorch the ground. Skips spots that are already burning. */
  addBurn(x: number, z: number, r: number, heat = 1): void {
    for (const b of this.burns) {
      if (Math.hypot(b.x - x, b.z - z) < r * 0.6) {
        b.heat = Math.max(b.heat, heat);
        return;
      }
    }
    if (this.burns.length >= MAX_BURN) this.burns.shift();
    this.burns.push({ x, z, r, heat, age: 0 });
  }

  reset(): void {
    this.burns.length = 0;
    this.flush();
  }

  update(dt: number, time: number, pushers: readonly Pusher[]): void {
    this.uniforms.uTime.value = time;
    for (let i = 0; i < MAX_PUSH; i++) {
      const p = pushers[i];
      const v = this.pushUniform.value[i];
      if (p) v.set(p.x, p.z, p.r, p.s);
      else v.set(0, 0, 0.001, 0);
    }
    // fires cool, smoulder, and creep downwind
    this.spreadT += dt;
    const spread = this.spreadT > 0.9;
    if (spread) this.spreadT = 0;
    for (let i = this.burns.length - 1; i >= 0; i--) {
      const b = this.burns[i];
      b.age += dt;
      b.heat = Math.max(0.06, b.heat - dt * 0.12);
      if (b.heat > 0.55 && this.onEmber && this.rng.chance(dt * 3)) this.onEmber(b.x + (this.rng.next() - 0.5) * b.r, b.z + (this.rng.next() - 0.5) * b.r);
      if (spread && b.heat > 0.8 && this.burns.length < MAX_BURN - 6 && this.rng.chance(0.22)) {
        this.addBurn(b.x + 1.1 + this.rng.next() * 0.6, b.z + (this.rng.next() - 0.5) * 0.8, b.r * 0.85, b.heat - 0.2);
      }
    }
    this.flush();
  }

  private flush(): void {
    for (let i = 0; i < MAX_BURN; i++) {
      const b = this.burns[i];
      const v = this.burnUniform.value[i];
      if (b) v.set(b.x, b.z, b.r, b.heat);
      else v.set(0, 0, 0.001, 0);
    }
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
