import * as THREE from 'three';
import { FALLS, PulseEmitter, type WaterLayout } from '../../core/water';
import { Rng } from '../../core/rng';
import { WATER_GLSL, type WaterLook, type WaterUniforms } from './waterShared';

/** Particle caps per tier. Zero everywhere draws nothing. */
export interface WaterParticleCaps {
  /** Spray thrown off the falls' impact. */
  falls: number;
  /** Dives, landings and wading. */
  player: number;
  /** Foam flecks and landing rings on the water. */
  foam: number;
  mist: number;
  /** Average falls spray per second. */
  fallsRate: number;
}

const DROP = 0, FOAM = 1, RING = 2, MIST = 3;

/** A fixed-size pool of particles (struct of arrays); dead ones are swapped out, nothing is allocated. */
class Pool {
  n = 0;
  readonly px: Float32Array; readonly py: Float32Array; readonly pz: Float32Array;
  readonly vx: Float32Array; readonly vy: Float32Array; readonly vz: Float32Array;
  readonly s0: Float32Array; readonly s1: Float32Array; readonly age: Float32Array; readonly life: Float32Array;
  readonly seed: Float32Array; readonly str: Float32Array; readonly kind: Uint8Array;
  constructor(public cap: number, readonly max: number) {
    const f = () => new Float32Array(max);
    this.px = f(); this.py = f(); this.pz = f(); this.vx = f(); this.vy = f(); this.vz = f();
    this.s0 = f(); this.s1 = f(); this.age = f(); this.life = f(); this.seed = f(); this.str = f();
    this.kind = new Uint8Array(max);
  }
  add(kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, s0: number, s1: number, life: number, str: number, seed: number): number {
    if (this.n >= this.cap) return -1;
    const i = this.n++;
    this.kind[i] = kind; this.px[i] = x; this.py[i] = y; this.pz[i] = z;
    this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz; this.s0[i] = s0; this.s1[i] = s1;
    this.age[i] = 0; this.life[i] = life; this.str[i] = str; this.seed[i] = seed;
    return i;
  }
  kill(i: number): void {
    const j = --this.n;
    if (i === j) return;
    this.kind[i] = this.kind[j]; this.px[i] = this.px[j]; this.py[i] = this.py[j]; this.pz[i] = this.pz[j];
    this.vx[i] = this.vx[j]; this.vy[i] = this.vy[j]; this.vz[i] = this.vz[j]; this.s0[i] = this.s0[j]; this.s1[i] = this.s1[j];
    this.age[i] = this.age[j]; this.life[i] = this.life[j]; this.str[i] = this.str[j]; this.seed[i] = this.seed[j];
  }
}

/**
 * Spray, foam, rings and mist for the Mesa's water in one instanced mesh (one draw call).
 * Premultiplied blending lets light sparkles add while mist and foam blend over.
 * - Droplets are cards stretched along their velocity on ballistic arcs. The falls throw them in
 *   pulses; a larger droplet that lands in the pool leaves a ring and sometimes a foam fleck.
 * - Foam flecks lie on the water, spread from the impact and dissolve.
 * - Mist is soft and lit (never additive), drifts with the wind, stays below the cliff top and
 *   fades where it meets the pool or the cliff face.
 * The falls and the player have separate pools, so a dive never steals the falls' spray.
 */
export class WaterParticles {
  readonly mesh: THREE.Mesh;
  private readonly geo: THREE.InstancedBufferGeometry;
  private readonly aPos: THREE.InstancedBufferAttribute;
  private readonly aVel: THREE.InstancedBufferAttribute;
  private readonly aDat: THREE.InstancedBufferAttribute;
  private readonly falls: Pool;
  private readonly player: Pool;
  private readonly foam: Pool;
  private readonly mist: Pool;
  private readonly pools: Pool[];
  private readonly total: number;
  private readonly rng = new Rng(4242);
  private readonly sprayEmit = new PulseEmitter(0, 7);
  private foamAcc = 0;
  private ringAcc = 0;
  private mistAcc = 0;
  private rate = 0;
  private readonly side: { x: number; z: number };

  constructor(private readonly L: WaterLayout, shared: WaterUniforms, private readonly ground: (x: number, z: number) => number, max: WaterParticleCaps) {
    this.side = { x: L.dir.z, z: -L.dir.x };
    this.falls = new Pool(0, max.falls);
    this.player = new Pool(0, max.player);
    this.foam = new Pool(0, max.foam);
    this.mist = new Pool(0, max.mist);
    this.pools = [this.mist, this.foam, this.falls, this.player];
    this.total = max.falls + max.player + max.foam + max.mist;

    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const mk = () => { const a = new THREE.InstancedBufferAttribute(new Float32Array(this.total * 4), 4); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.aPos = mk(); this.aVel = mk(); this.aDat = mk();
    g.setAttribute('iPos', this.aPos);
    g.setAttribute('iVel', this.aVel);
    g.setAttribute('iDat', this.aDat);
    g.instanceCount = 0;
    // culled as a whole: a sphere round the base of the falls and the pool
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(L.impact.x, L.impact.y + 4, L.impact.z - L.dir.z * 2), 16);
    this.geo = g;

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      // flat foam and rings are seen from either side
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: {
        ...shared,
        uLip: { value: new THREE.Vector3(L.lip.x, L.lip.y, L.lip.z) },
        uDir: { value: new THREE.Vector2(L.dir.x, L.dir.z) },
        uPoolY: { value: L.pool.y },
      },
      vertexShader: /* glsl */ `
        attribute vec4 iPos, iVel, iDat;
        varying vec2 vC; varying float vKind, vAge, vSeed, vStr; varying vec3 vW;
        void main(){
          float kind = iVel.w; float size = iPos.w;
          vC = position.xy; vKind = kind; vAge = iDat.x; vSeed = iDat.y; vStr = iDat.z;
          vec3 wp = iPos.xyz;
          if (kind > 0.5 && kind < 2.5) {
            // foam and rings lie flat on the water, turned by their seed
            float a = iDat.y * 6.2831;
            vec2 c = mat2(cos(a), -sin(a), sin(a), cos(a)) * position.xy * size;
            wp += vec3(c.x, 0.0, c.y);
            vW = wp;
            gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
            return;
          }
          // camera right and up in world space, so billboards are built in the world
          vec3 cr = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 cu = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          vec2 off;
          if (kind < 0.5) {
            // droplets stretch along their motion on screen
            vec2 vv = vec2(dot(iVel.xyz, cr), dot(iVel.xyz, cu));
            float l = length(vv);
            vec2 ax = l > 1e-4 ? vv / l : vec2(0.0, 1.0);
            vec2 px = vec2(ax.y, -ax.x);
            float len = size + l * 0.05;
            off = ax * position.y * len + px * position.x * size;
          } else {
            off = position.xy * size;
          }
          wp += cr * off.x + cu * off.y;
          vW = wp;
          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uLip; uniform vec2 uDir; uniform float uPoolY;
        varying vec2 vC; varying float vKind, vAge, vSeed, vStr; varying vec3 vW;
        ${WATER_GLSL}
        void main(){
          vec3 up = vec3(0.0, 1.0, 0.0);
          vec3 v = normalize(cameraPosition - vW);
          float r = length(vC) * 2.0;
          vec3 col; float a;
          if (vKind < 0.5) {
            // droplet: a soft capsule, bright where it catches the sun
            a = (1.0 - smoothstep(0.35, 1.0, r)) * vStr * (1.0 - vAge * vAge);
            float sun = pow(max(dot(-v, uSunDir), 0.0), 6.0);
            col = vec3(0.92, 0.97, 1.0) * waterLight(v) * 1.7 + uSunCol * sun * 1.1 * (1.0 - uNight);
          } else if (vKind < 1.5) {
            // foam fleck: a noisy patch that thins out and dissolves
            float n = wn(vC * 5.0 + vSeed * 31.0) * 0.6 + wn(vC * 13.0 - vSeed * 17.0) * 0.4;
            float body = 1.0 - smoothstep(0.45, 1.0, r + (n - 0.5) * 0.5);
            a = body * smoothstep(vAge * 0.85, vAge * 0.85 + 0.22, n) * vStr;
            col = vec3(0.92, 0.96, 0.98) * waterLight(up) * 1.55;
          } else if (vKind < 2.5) {
            // landing ring: a thin bright circle that widens and fades
            float ring = exp(-pow((r - 0.82) / 0.07, 2.0));
            a = ring * (1.0 - vAge) * vStr;
            col = mix(waterSky(reflect(-v, up)) * 1.2, vec3(0.92, 0.96, 0.98) * waterLight(up) * 1.5, 0.6);
          } else {
            // mist: soft, lumpy, lit from the sun side, never additive
            float n = wn(vC * 2.6 + vSeed * 19.0 + vAge * 0.8);
            float blob = 1.0 - smoothstep(0.15, 1.0, r + (n - 0.5) * 0.45);
            a = blob * blob * vStr * sin(3.14159 * clamp(vAge, 0.0, 1.0));
            // fades where it meets the pool surface and the cliff face, and below the cliff top
            float along = dot(vW.xz - uLip.xz, uDir);
            a *= smoothstep(0.0, 0.9, vW.y - uPoolY) * smoothstep(0.2, 1.6, along) * (1.0 - smoothstep(uLip.y - 3.5, uLip.y - 0.8, vW.y));
            float fwd = pow(max(dot(-v, uSunDir), 0.0), 3.0);
            // water mist is pale and cool: take the light's brightness, mostly not its colour
            vec3 lit = uHemiSky * 0.8 + uSunCol * (0.35 + fwd * 0.6);
            float lum = dot(lit, vec3(0.3, 0.59, 0.11));
            col = mix(vec3(lum), lit, 0.3) * vec3(0.93, 0.97, 1.03) * 1.05 * mix(1.0, 0.25, uNight);
          }
          // anything right in front of the lens fades, or a droplet becomes a big bright smear
          a *= smoothstep(1.2, 4.0, length(cameraPosition - vW));
          if (a < 0.003) discard;
          col = waterFog(col, vW);
          gl_FragColor = vec4(col * a, a);
        }`,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.name = 'water-particles';
    this.mesh.renderOrder = 4;
    this.setCaps(max);
  }

  setCaps(c: WaterParticleCaps): void {
    const set = (p: Pool, cap: number) => { p.cap = Math.min(cap, p.max); while (p.n > p.cap) p.kill(p.n - 1); };
    set(this.falls, c.falls); set(this.player, c.player); set(this.foam, c.foam); set(this.mist, c.mist);
    this.rate = c.fallsRate;
    this.sprayEmit.rate = c.falls > 0 ? c.fallsRate : 0;
  }

  /**
   * A splash on the water at (x, z): a crown of droplets thrown up and out, a column for big
   * ones, rings and a burst of foam. `count` and `power` as the old API (dives: 30 to 90, 1 to 2.5).
   */
  splash(x: number, z: number, count: number, power = 1): void {
    const P = this.player;
    const y = this.L.pool.y + 0.04;
    const n = Math.min(count, P.cap);
    const crown = Math.round(n * 0.75);
    for (let i = 0; i < n; i++) {
      const a = this.rng.next() * Math.PI * 2;
      if (i < crown) {
        const out = (1.2 + this.rng.next() * 1.8) * power * 0.8;
        const upv = (2.2 + this.rng.next() * 2.8) * power;
        const r0 = 0.35 + this.rng.next() * 0.2;
        P.add(DROP, x + Math.cos(a) * r0, y, z + Math.sin(a) * r0, Math.cos(a) * out, upv, Math.sin(a) * out, this.rng.range(0.05, 0.1) * (0.8 + power * 0.25), 0, 9, this.rng.range(0.85, 1), this.rng.next());
      } else {
        // the column: a few heavy droplets nearly straight up
        const s = 0.5 * power;
        P.add(DROP, x + (this.rng.next() - 0.5) * 0.3, y, z + (this.rng.next() - 0.5) * 0.3, Math.cos(a) * s, (4 + this.rng.next() * 3.5) * power * 0.85, Math.sin(a) * s, this.rng.range(0.08, 0.14), 0, 9, 1, this.rng.next());
      }
    }
    // rings and foam
    const rings = power > 1.6 ? 3 : 2;
    for (let i = 0; i < rings; i++) this.foam.add(RING, x, y, z, 0, 0, 0, 0.3 + i * 0.15, 3 + power * 1.6 + i, 1.1 + i * 0.35, 0.55 - i * 0.12, this.rng.next());
    const flecks = Math.round(4 + power * 4);
    for (let i = 0; i < flecks; i++) {
      const a = this.rng.next() * Math.PI * 2;
      const s = this.rng.range(0.3, 1.1) * power;
      this.foam.add(FOAM, x + Math.cos(a) * 0.4, y, z + Math.sin(a) * 0.4, Math.cos(a) * s, 0, Math.sin(a) * s, 0.4, this.rng.range(1, 1.8) * (0.7 + power * 0.3), this.rng.range(2.2, 3.6), 0.8, this.rng.next());
    }
  }

  update(dt: number, look: WaterLook): void {
    if (!(dt > 0)) dt = 0;
    dt = Math.min(dt, 0.05);
    this.emit(dt);
    const wx = look.windX * look.windSpeed;
    const wz = look.windZ * look.windSpeed;
    this.stepDrops(this.falls, dt, wx, wz);
    this.stepDrops(this.player, dt, wx, wz);
    this.stepFlat(this.foam, dt);
    this.stepMist(dt, wx, wz);
    this.upload();
  }

  private emit(dt: number): void {
    const L = this.L;
    const sx = this.side.x, sz = this.side.z;
    const half = L.widthBottom * 0.5;
    // spray off the impact, in pulses
    const k = this.sprayEmit.step(dt);
    for (let i = 0; i < k; i++) {
      const u = (this.rng.next() * 2 - 1);
      const across = u * half * 0.95;
      const out = this.rng.range(-0.3, 0.6);
      const x = L.impact.x + sx * across + L.dir.x * out;
      const z = L.impact.z + sz * across + L.dir.z * out;
      const big = this.rng.chance(0.18);
      const vo = this.rng.range(0.4, 2.6);
      const vs = (this.rng.next() - 0.5) * 1.8 + u * 0.6;
      const vu = this.rng.range(2.2, 6.2) * (big ? 0.85 : 1);
      this.falls.add(DROP, x, L.pool.y + 0.1, z, L.dir.x * vo + sx * vs, vu, L.dir.z * vo + sz * vs, big ? this.rng.range(0.1, 0.16) : this.rng.range(0.045, 0.09), big ? 1 : 0, 9, this.rng.range(0.7, 1), this.rng.next());
    }
    if (this.rate <= 0) return;
    // churning foam spreading from the impact, and rings where the column lands
    this.foamAcc += dt * 7 * (this.foam.cap / 72);
    while (this.foamAcc >= 1) {
      this.foamAcc -= 1;
      const u = this.rng.next() * 2 - 1;
      const x = L.impact.x + sx * u * half + L.dir.x * this.rng.range(-0.2, 1.2);
      const z = L.impact.z + sz * u * half + L.dir.z * this.rng.range(-0.2, 1.2);
      const s = this.rng.range(0.25, 0.8);
      this.foam.add(FOAM, x, L.pool.y + 0.03, z, L.dir.x * s + sx * u * 0.3, 0, L.dir.z * s + sz * u * 0.3, this.rng.range(0.4, 0.8), this.rng.range(1.2, 2.4), this.rng.range(2.5, 4.5), this.rng.range(0.6, 0.9), this.rng.next());
    }
    this.ringAcc += dt * 3;
    while (this.ringAcc >= 1) {
      this.ringAcc -= 1;
      const u = this.rng.next() * 2 - 1;
      this.foam.add(RING, L.impact.x + sx * u * half, L.pool.y + 0.02, L.impact.z + sz * u * half + L.dir.z * 0.5, 0, 0, 0, 0.6, this.rng.range(2.5, 4), this.rng.range(1.2, 1.8), 0.32, this.rng.next());
    }
    if (this.mist.cap > 0) {
      this.mistAcc += dt * this.mist.cap / 5.5;
      while (this.mistAcc >= 1) {
        this.mistAcc -= 1;
        const u = this.rng.next() * 2 - 1;
        const out = this.rng.range(0.4, 1.8);
        this.mist.add(MIST, L.impact.x + sx * u * half * 1.1 + L.dir.x * out, L.pool.y + this.rng.range(0.4, 1.4), L.impact.z + sz * u * half * 1.1 + L.dir.z * out,
          L.dir.x * this.rng.range(0.25, 0.7), this.rng.range(0.22, 0.55), L.dir.z * this.rng.range(0.25, 0.7), this.rng.range(1.1, 1.8), this.rng.range(3, 4.6), this.rng.range(4, 7), this.rng.range(0.16, 0.26), this.rng.next());
      }
    }
  }

  private stepDrops(P: Pool, dt: number, wx: number, wz: number): void {
    const L = this.L;
    const pr2 = (L.pool.r + 0.3) * (L.pool.r + 0.3);
    for (let i = 0; i < P.n; i++) {
      P.vy[i] -= FALLS.gravity * dt;
      // light drag toward the wind
      P.vx[i] += (wx - P.vx[i]) * dt * 0.25;
      P.vz[i] += (wz - P.vz[i]) * dt * 0.25;
      P.px[i] += P.vx[i] * dt; P.py[i] += P.vy[i] * dt; P.pz[i] += P.vz[i] * dt;
      P.age[i] = Math.min(1, P.age[i] + dt / P.life[i]);
      if (P.vy[i] > 0) continue;
      const dx = P.px[i] - L.pool.x, dz = P.pz[i] - L.pool.z;
      const inPool = dx * dx + dz * dz < pr2;
      const floor = inPool ? L.pool.y : this.ground(P.px[i], P.pz[i]);
      if (P.py[i] > floor) continue;
      if (inPool) {
        // a larger droplet leaves a ring, now and then a fleck of foam
        const big = P.s0[i] > 0.095;
        if (big || this.rng.chance(0.22)) this.foam.add(RING, P.px[i], L.pool.y + 0.02, P.pz[i], 0, 0, 0, 0.12, big ? this.rng.range(0.7, 1.1) : this.rng.range(0.35, 0.6), this.rng.range(0.6, 0.9), big ? 0.5 : 0.32, this.rng.next());
        if (big && this.rng.chance(0.35)) this.foam.add(FOAM, P.px[i], L.pool.y + 0.03, P.pz[i], P.vx[i] * 0.05, 0, P.vz[i] * 0.05, 0.15, this.rng.range(0.35, 0.6), this.rng.range(1, 1.8), 0.6, this.rng.next());
      }
      P.kill(i); i--;
    }
  }

  private stepFlat(P: Pool, dt: number): void {
    const damp = Math.exp(-dt * 0.9);
    for (let i = 0; i < P.n; i++) {
      P.age[i] += dt / P.life[i];
      if (P.age[i] >= 1) { P.kill(i); i--; continue; }
      P.vx[i] *= damp; P.vz[i] *= damp;
      P.px[i] += P.vx[i] * dt; P.pz[i] += P.vz[i] * dt;
    }
  }

  private stepMist(dt: number, wx: number, wz: number): void {
    const P = this.mist;
    const top = this.L.lip.y - 1;
    for (let i = 0; i < P.n; i++) {
      P.age[i] += dt / P.life[i];
      if (P.age[i] >= 1) { P.kill(i); i--; continue; }
      P.vy[i] *= Math.exp(-dt * 0.35);
      P.vx[i] += (wx * 0.6 - P.vx[i]) * dt * 0.3;
      P.vz[i] += (wz * 0.6 - P.vz[i]) * dt * 0.3;
      P.px[i] += P.vx[i] * dt; P.py[i] = Math.min(top, P.py[i] + P.vy[i] * dt); P.pz[i] += P.vz[i] * dt;
    }
  }

  private upload(): void {
    const a = this.aPos.array as Float32Array;
    const b = this.aVel.array as Float32Array;
    const c = this.aDat.array as Float32Array;
    let o = 0;
    // mist first (furthest back, softest), then foam on the water, then droplets on top
    for (const P of this.pools) {
      for (let i = 0; i < P.n; i++, o += 4) {
        const t = P.age[i];
        const kind = P.kind[i];
        const size = kind === DROP ? P.s0[i] : P.s0[i] + (P.s1[i] - P.s0[i]) * (kind === RING ? Math.sqrt(t) : t);
        a[o] = P.px[i]; a[o + 1] = P.py[i]; a[o + 2] = P.pz[i]; a[o + 3] = size;
        b[o] = P.vx[i]; b[o + 1] = P.vy[i]; b[o + 2] = P.vz[i]; b[o + 3] = kind;
        c[o] = t; c[o + 1] = P.seed[i]; c[o + 2] = P.str[i]; c[o + 3] = 0;
      }
    }
    const count = o / 4;
    this.geo.instanceCount = count;
    this.mesh.visible = count > 0;
    if (count === 0) return;
    for (const attr of [this.aPos, this.aVel, this.aDat]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, o);
      attr.needsUpdate = true;
    }
  }

  dispose(): void {
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
