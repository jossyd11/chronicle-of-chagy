import * as THREE from 'three';
import type { Heightfield } from '../../core/terrain';
import { WATER, MESA_TERRAIN } from '../../core/terrain';
import { resample } from '../../core/terrain/buildTerrain';
import { Rng } from '../../core/rng';

/**
 * The Mesa's water (requirement T5): a plateau stream that runs to the lip, a waterfall that
 * pours off the cliff in a real ballistic arc, a rippling plunge pool, and foam, spray and mist
 * at the base. `splash()` lets gameplay throw water around (dives and wading).
 */

const GRAVITY = 9.8;
/** How fast the stream leaves the lip, m/s: sets how far the falls arc out from the face. */
const LIP_SPEED = 1.9;
const SPRAY_N = 220;
const MIST_N = 80;

const WATER_COMMON = /* glsl */ `
  float wh(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  float wn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
    return mix(mix(wh(i),wh(i+vec2(1,0)),f.x), mix(wh(i+vec2(0,1)),wh(i+vec2(1,1)),f.x), f.y); }
`;

export class MesaWater {
  readonly group = new THREE.Group();
  /** Where the falls hit the pool. */
  readonly impact = new THREE.Vector3();
  /** Pool centre and radius, and its surface height. */
  readonly pool = { x: WATER.pool.x, z: WATER.pool.z, r: WATER.pool.r, y: WATER.poolLevel };
  private readonly mats: THREE.ShaderMaterial[] = [];
  private readonly spray: THREE.Points;
  private readonly sprayVel: Float32Array;
  private readonly sprayLife: Float32Array;
  private readonly mist: THREE.Points;
  private readonly rng = new Rng(4242);
  private sprayCursor = 0;
  private emitAcc = 0;

  constructor(private readonly hf: Heightfield) {
    const lip = this.findLip();
    const fallTime = Math.sqrt((2 * (lip.y - WATER.poolLevel)) / GRAVITY);
    this.impact.set(lip.x, WATER.poolLevel, lip.z - LIP_SPEED * fallTime);

    this.group.add(this.buildFalls(lip, fallTime, 0, 1));
    this.group.add(this.buildFalls(lip, fallTime, 0.35, 0.6));
    this.group.add(this.buildPool());
    this.group.add(this.buildStream(lip));

    const sprayGeo = new THREE.BufferGeometry();
    sprayGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPRAY_N * 3), 3));
    sprayGeo.setAttribute('aLife', new THREE.BufferAttribute(new Float32Array(SPRAY_N), 1));
    this.sprayVel = new Float32Array(SPRAY_N * 3);
    this.sprayLife = new Float32Array(SPRAY_N);
    this.spray = new THREE.Points(sprayGeo, this.particleMat(0xe8fbff, 0.55, 26));
    this.spray.frustumCulled = false;
    this.group.add(this.spray);

    const mistGeo = new THREE.BufferGeometry();
    const mp = new Float32Array(MIST_N * 3);
    const ml = new Float32Array(MIST_N);
    for (let i = 0; i < MIST_N; i++) {
      this.placeMist(mp, i);
      mp[i * 3 + 1] = this.impact.y + this.rng.next() * 6;
      ml[i] = this.rng.next();
    }
    mistGeo.setAttribute('position', new THREE.BufferAttribute(mp, 3));
    mistGeo.setAttribute('aLife', new THREE.BufferAttribute(ml, 1));
    this.mist = new THREE.Points(mistGeo, this.particleMat(0xd8f4ff, 0.16, 150));
    this.mist.frustumCulled = false;
    this.group.add(this.mist);
  }

  /** The point where the stream spills over the north cliff: last stream point still on the top. */
  private findLip(): THREE.Vector3 {
    const pts = resample(WATER.stream, 0.25);
    let last = pts[0];
    for (const p of pts) {
      if (this.hf.heightAt(p.x, p.z) < MESA_TERRAIN.height - 2.5) break;
      last = p;
    }
    return new THREE.Vector3(last.x, this.hf.heightAt(last.x, last.z) + 0.3, last.z);
  }

  /** One sheet of the falls: a ribbon along the ballistic arc, wider at the bottom. `back`
   *  pushes a darker sheet toward the cliff for depth. */
  private buildFalls(lip: THREE.Vector3, fallTime: number, back: number, alpha: number): THREE.Mesh {
    const rows = 32;
    const cols = 12;
    const w = WATER.fallsWidth;
    const pos: number[] = [];
    const uv: number[] = [];
    for (let r = 0; r <= rows; r++) {
      const v = r / rows;
      const t = v * fallTime;
      const y = lip.y - 0.5 * GRAVITY * t * t;
      const z = lip.z - LIP_SPEED * t + back;
      const width = w * (1 + v * 0.45) * (1 - back * 0.25);
      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        pos.push(lip.x + (u - 0.5) * width, y, z);
        uv.push(u, v);
      }
    }
    const idx: number[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = r * (cols + 1) + c;
        idx.push(a, a + cols + 1, a + 1, a + 1, a + cols + 1, a + cols + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uAlpha: { value: alpha }, uLen: { value: lip.y - WATER.poolLevel } },
      vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform float uTime, uAlpha, uLen;
        ${WATER_COMMON}
        void main(){
          // water accelerates as it falls: the scroll speeds up toward the bottom
          float y = vUv.y * vUv.y * uLen;
          float flow = y * 0.9 - uTime * 3.2;
          float streaks = wn(vec2(vUv.x * 34.0, flow * 1.3)) * 0.65 + wn(vec2(vUv.x * 90.0, flow * 3.0)) * 0.35;
          float sheet = smoothstep(0.25, 0.85, streaks);
          float edge = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
          // the sheet breaks up into spray low down
          float breakup = smoothstep(0.55, 1.0, vUv.y) * wn(vec2(vUv.x * 18.0, flow * 4.0));
          float a = (0.42 + 0.5 * sheet) * edge * (1.0 - breakup * 0.7);
          vec3 deep = vec3(0.32, 0.62, 0.72);
          vec3 white = vec3(0.92, 0.98, 1.0);
          vec3 col = mix(deep, white, sheet * 0.75 + smoothstep(0.7, 1.0, vUv.y) * 0.5);
          // bright lip where the stream rolls over the edge
          col += white * smoothstep(0.06, 0.0, vUv.y) * 0.5;
          gl_FragColor = vec4(col, a * uAlpha);
        }`,
    });
    this.mats.push(mat);
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = 3;
    return m;
  }

  private buildPool(): THREE.Mesh {
    const geo = new THREE.CircleGeometry(WATER.pool.r + 0.6, 56).rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uTime: { value: 0 }, uImpact: { value: new THREE.Vector2(this.impact.x, this.impact.z) }, uCenter: { value: new THREE.Vector2(this.pool.x, this.pool.z) }, uR: { value: WATER.pool.r + 0.6 }, uSky: { value: new THREE.Color(1, 0.75, 0.5) } },
      vertexShader: /* glsl */ `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        varying vec3 vW; uniform float uTime, uR; uniform vec2 uImpact, uCenter; uniform vec3 uSky;
        ${WATER_COMMON}
        void main(){
          vec2 p = vW.xz;
          float d = length(p - uImpact);
          // rings racing outward from where the falls land, fading with distance
          float rings = sin(d * 5.0 - uTime * 7.0) * 0.5 + 0.5;
          rings *= exp(-d * 0.32);
          float chop = wn(p * 1.8 + vec2(uTime * 0.6, -uTime * 0.4)) * 0.5 + wn(p * 4.3 - uTime * 0.9) * 0.5;
          float foam = smoothstep(2.6, 0.0, d) * (0.55 + 0.45 * wn(p * 6.0 + uTime * 2.0));
          foam = max(foam, smoothstep(0.55, 0.95, chop) * exp(-d * 0.25) * 0.6);
          vec3 deep = vec3(0.03, 0.14, 0.17);
          vec3 shallow = vec3(0.1, 0.36, 0.38);
          float rim = length(p - uCenter) / uR;
          vec3 col = mix(deep, shallow, smoothstep(0.55, 1.0, rim));
          // sky glints on the moving surface
          col += uSky * (rings * 0.25 + smoothstep(0.7, 0.95, chop) * 0.22);
          // Fresnel: grazing views mirror the sky, steep views look down into the water
          vec3 vd = normalize(cameraPosition - vW);
          vec3 n = normalize(vec3((wn(p * 2.2 + uTime * 0.5) - 0.5) * 0.35 + rings * 0.08, 1.0, (wn(p * 2.6 - uTime * 0.4) - 0.5) * 0.35));
          float fres = pow(1.0 - max(dot(vd, n), 0.0), 3.0);
          col = mix(col, uSky * 0.75, clamp(0.12 + fres * 0.8, 0.0, 0.8));
          col = mix(col, vec3(0.9, 0.97, 1.0), foam);
          float a = mix(0.82, 0.55, smoothstep(0.8, 1.0, rim)) * (1.0 - smoothstep(0.96, 1.0, rim));
          gl_FragColor = vec4(col, a);
        }`,
    });
    this.mats.push(mat);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(this.pool.x, WATER.poolLevel, this.pool.z);
    m.renderOrder = 2;
    return m;
  }

  /** The plateau stream: a ribbon down the carved channel, flowing toward the lip. */
  private buildStream(lip: THREE.Vector3): THREE.Mesh {
    const pts = resample(WATER.stream, 0.5).filter((p) => p.z >= lip.z - 0.01 || Math.hypot(p.x - lip.x, p.z - lip.z) < 0.5);
    const half = WATER.streamHalfWidth * 0.78;
    const pos: number[] = [];
    const uv: number[] = [];
    let len = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      const tx = b.x - a.x;
      const tz = b.z - a.z;
      const tl = Math.hypot(tx, tz) || 1;
      const nx = -tz / tl;
      const nz = tx / tl;
      if (i > 0) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
      const y = this.hf.heightAt(pts[i].x, pts[i].z) + 0.32;
      pos.push(pts[i].x + nx * half, y, pts[i].z + nz * half, pts[i].x - nx * half, y, pts[i].z - nz * half);
      uv.push(len, 0, len, 1);
    }
    const idx: number[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uLen: { value: len }, uSky: { value: new THREE.Color(1, 0.75, 0.5) } },
      vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform float uTime, uLen; uniform vec3 uSky;
        ${WATER_COMMON}
        void main(){
          // faster near the lip
          float speed = 1.4 + 2.2 * smoothstep(uLen - 8.0, uLen, vUv.x);
          vec2 q = vec2(vUv.x * 1.2 - uTime * speed, vUv.y * 3.0);
          float ripple = wn(q * vec2(1.0, 1.4)) * 0.6 + wn(q * vec2(2.6, 3.1) + 7.0) * 0.4;
          float bank = smoothstep(0.32, 0.0, vUv.y) + smoothstep(0.68, 1.0, vUv.y);
          float foam = smoothstep(0.62, 0.9, ripple) * (0.4 + bank * 0.6) + smoothstep(uLen - 3.0, uLen, vUv.x) * 0.5;
          vec3 col = mix(vec3(0.05, 0.22, 0.25), vec3(0.16, 0.45, 0.48), ripple);
          col += uSky * smoothstep(0.75, 0.95, ripple) * 0.25;
          col = mix(col, vec3(0.9, 0.97, 1.0), clamp(foam, 0.0, 1.0) * 0.8);
          float a = 0.78 * smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.88, vUv.y);
          gl_FragColor = vec4(col, a);
        }`,
    });
    this.mats.push(mat);
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = 2;
    return m;
  }

  /** Soft round particles that shrink with distance. */
  private particleMat(color: number, opacity: number, size: number): THREE.ShaderMaterial {
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uCol: { value: new THREE.Color(color) }, uOpacity: { value: opacity }, uSize: { value: size } },
      vertexShader: /* glsl */ `
        attribute float aLife; varying float vLife; uniform float uSize;
        void main(){ vLife = aLife; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = uSize * (0.4 + 0.6 * aLife) / max(1.0, -mv.z) * 10.0; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uCol; uniform float uOpacity; varying float vLife;
        void main(){ vec2 c = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.0, length(c)); gl_FragColor = vec4(uCol, a * uOpacity * sin(vLife * 3.14159)); }`,
    });
    this.mats.push(mat);
    return mat;
  }

  private placeMist(arr: Float32Array, i: number): void {
    arr[i * 3] = this.impact.x + (this.rng.next() - 0.5) * 8;
    arr[i * 3 + 1] = this.impact.y + this.rng.next() * 0.5;
    arr[i * 3 + 2] = this.impact.z + (this.rng.next() - 0.5) * 5;
  }

  /** Throws `count` spray droplets up from a point on the water, e.g. a dive or wading. */
  splash(x: number, z: number, count: number, power = 1): void {
    const pos = this.spray.geometry.attributes.position as THREE.BufferAttribute;
    for (let n = 0; n < count; n++) {
      const i = this.sprayCursor;
      this.sprayCursor = (this.sprayCursor + 1) % SPRAY_N;
      const a = this.rng.next() * Math.PI * 2;
      const s = (0.6 + this.rng.next() * 1.8) * power;
      pos.setXYZ(i, x + Math.cos(a) * 0.3, WATER.poolLevel + 0.05, z + Math.sin(a) * 0.3);
      this.sprayVel[i * 3] = Math.cos(a) * s;
      this.sprayVel[i * 3 + 1] = (2.5 + this.rng.next() * 3.5) * power;
      this.sprayVel[i * 3 + 2] = Math.sin(a) * s;
      this.sprayLife[i] = 1;
    }
  }

  /** True if (x, z) is in the pool. */
  inPool(x: number, z: number): boolean {
    return Math.hypot(x - this.pool.x, z - this.pool.z) < this.pool.r;
  }

  update(dt: number, time: number, sky: THREE.Color): void {
    for (const m of this.mats) {
      if (m.uniforms.uTime) m.uniforms.uTime.value = time;
      if (m.uniforms.uSky) (m.uniforms.uSky.value as THREE.Color).copy(sky);
    }
    // the falls keep throwing spray off the impact point
    this.emitAcc += dt * 70;
    const emit = Math.floor(this.emitAcc);
    this.emitAcc -= emit;
    if (emit > 0) this.splash(this.impact.x + (this.rng.next() - 0.5) * WATER.fallsWidth, this.impact.z + (this.rng.next() - 0.5) * 1.2, emit, 0.75);

    const pos = this.spray.geometry.attributes.position as THREE.BufferAttribute;
    const life = this.spray.geometry.attributes.aLife as THREE.BufferAttribute;
    for (let i = 0; i < SPRAY_N; i++) {
      if (this.sprayLife[i] <= 0) { life.setX(i, 0); continue; }
      this.sprayLife[i] -= dt * 0.9;
      this.sprayVel[i * 3 + 1] -= GRAVITY * dt;
      pos.setXYZ(i, pos.getX(i) + this.sprayVel[i * 3] * dt, Math.max(WATER.poolLevel, pos.getY(i) + this.sprayVel[i * 3 + 1] * dt), pos.getZ(i) + this.sprayVel[i * 3 + 2] * dt);
      life.setX(i, Math.max(0, this.sprayLife[i]));
    }
    pos.needsUpdate = true;
    life.needsUpdate = true;

    // mist billows up and drifts away from the face, then recycles at the base
    const mp = this.mist.geometry.attributes.position as THREE.BufferAttribute;
    const ml = this.mist.geometry.attributes.aLife as THREE.BufferAttribute;
    const arr = mp.array as Float32Array;
    for (let i = 0; i < MIST_N; i++) {
      let l = ml.getX(i) + dt * 0.12;
      if (l >= 1) { l = 0; this.placeMist(arr, i); }
      arr[i * 3 + 1] += dt * (0.7 + l * 0.6);
      arr[i * 3 + 2] -= dt * 0.35;
      ml.setX(i, l);
    }
    mp.needsUpdate = true;
    ml.needsUpdate = true;
  }

  dispose(): void {
    this.group.traverse((o) => { const g = (o as THREE.Mesh).geometry; if (g) g.dispose(); });
    for (const m of this.mats) m.dispose();
  }
}
