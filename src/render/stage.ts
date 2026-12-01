import * as THREE from 'three';
import { ARENA_RADIUS, PILLARS, SPIRES } from '../game/constants';
import { Rng } from '../core/rng';
import { gradeFor, type Grade, type RGB } from '../core/grade';
import { Grass, type Pusher } from './grass';
import { buildSkyline, glassShared, GlassSpire } from './glass';

const col = (c: RGB): THREE.Color => new THREE.Color(c[0], c[1], c[2]);

/** The current look, blended toward the target chapter's grade over a couple of seconds. */
class LiveGrade {
  horizon = new THREE.Color();
  zenith = new THREE.Color();
  sun = new THREE.Color();
  fog = new THREE.Color();
  hemiSky = new THREE.Color();
  hemiGround = new THREE.Color();
  key = new THREE.Color();
  grassBase = new THREE.Color();
  grassTip = new THREE.Color();
  tint = new THREE.Color();
  sat = 1;

  set(g: Grade): void {
    this.horizon.copy(col(g.horizon)); this.zenith.copy(col(g.zenith)); this.sun.copy(col(g.sun)); this.fog.copy(col(g.fog));
    this.hemiSky.copy(col(g.hemiSky)); this.hemiGround.copy(col(g.hemiGround)); this.key.copy(col(g.key));
    this.grassBase.copy(col(g.grassBase)); this.grassTip.copy(col(g.grassTip)); this.tint.copy(col(g.tint)); this.sat = g.sat;
  }

  toward(g: Grade, k: number): void {
    const t = (a: THREE.Color, b: RGB): void => { a.r += (b[0] - a.r) * k; a.g += (b[1] - a.g) * k; a.b += (b[2] - a.b) * k; };
    t(this.horizon, g.horizon); t(this.zenith, g.zenith); t(this.sun, g.sun); t(this.fog, g.fog);
    t(this.hemiSky, g.hemiSky); t(this.hemiGround, g.hemiGround); t(this.key, g.key);
    t(this.grassBase, g.grassBase); t(this.grassTip, g.grassTip); t(this.tint, g.tint);
    this.sat += (g.sat - this.sat) * k;
  }
}

const RED = new THREE.Color(1.0, 0.16, 0.28);

function sunTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.16, 'rgba(255,240,200,1)');
  grad.addColorStop(0.2, 'rgba(255,200,120,0.85)');
  grad.addColorStop(0.5, 'rgba(255,150,60,0.25)');
  grad.addColorStop(1, 'rgba(255,120,40,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Limp City at golden hour: a low molten sun and light shafts over a glass skyline, a savanna of
 * living grass, ancient stone and shatterable crystal spires inside the arena, and the Mend Dome
 * holding the horizon. Everything takes its colour from the current chapter's grade.
 */
export class Stage {
  readonly group = new THREE.Group();
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  readonly lamp: THREE.PointLight;
  readonly grass: Grass;
  readonly spires: GlassSpire[] = [];
  /** World position of the sun disc, for the god-ray pass. */
  readonly sunWorld = new THREE.Vector3();
  readonly live = new LiveGrade();
  private target: Grade = gradeFor(1);
  private wave = 1;
  private readonly fog: THREE.FogExp2;
  private readonly groundMat: THREE.ShaderMaterial;
  private readonly sky: THREE.ShaderMaterial;
  private readonly sunSprite: THREE.Sprite;
  private readonly shafts: THREE.Mesh[] = [];
  private readonly signal: THREE.Mesh;
  private readonly signalGlow: THREE.Mesh;
  private readonly rim: THREE.Mesh;
  private readonly runes: THREE.MeshBasicMaterial[] = [];
  private readonly dust: THREE.Points;
  private readonly dome: THREE.Group;
  private readonly domeMat: THREE.ShaderMaterial;
  private readonly domeRings: THREE.Mesh[] = [];
  private readonly domeMotes: THREE.ShaderMaterial;
  private readonly floorMat: THREE.MeshStandardMaterial;
  private pulseT = 0;
  private pulseOn = false;
  private px = 0;
  private pz = 0;
  private sunMat: THREE.SpriteMaterial;

  constructor(scene: THREE.Scene, grassCount = 26000) {
    this.live.set(this.target);
    this.fog = new THREE.FogExp2(0x5c3d24, 0.011);
    scene.fog = this.fog;
    scene.background = new THREE.Color(0x2a1810);
    scene.add(this.group);

    this.hemi = new THREE.HemisphereLight(0xffc080, 0x1a1414, 0.85);
    this.sun = new THREE.DirectionalLight(0xffd0a0, 1.25);
    this.sun.position.set(-14, 28, 12);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -28; sc.right = 28; sc.top = 28; sc.bottom = -28; sc.near = 1; sc.far = 80;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    this.lamp = new THREE.PointLight(0x6ff7ff, 14, 14, 1.6);
    this.lamp.position.set(0, 3, 0);
    this.group.add(this.hemi, this.sun, this.sun.target, this.lamp);

    // ---- sky (seen from the low title camera and past the skyline) ----
    this.sky = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { uH: { value: new THREE.Color() }, uZ: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(-0.3, 0.06, -1).normalize() }, uSunCol: { value: new THREE.Color() }, uTime: { value: 0 } },
      vertexShader: /* glsl */ `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: /* glsl */ `
        varying vec3 vD; uniform vec3 uH, uZ, uSunDir, uSunCol; uniform float uTime;
        float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164)))*43758.5453); }
        void main(){
          float y = clamp(vD.y, -0.3, 1.0);
          vec3 col = mix(uH, uZ, pow(smoothstep(0.0, 0.75, y), 0.55));
          float s = max(dot(normalize(vD), normalize(uSunDir)), 0.0);
          col += uSunCol * (pow(s, 6.0) * 0.55 + pow(s, 60.0) * 1.4 + pow(s, 600.0) * 4.0) * (1.0 - smoothstep(0.0, 0.5, y) * 0.5);
          // faint stars high up as dusk deepens
          float st = step(0.9975, h(floor(vD * 210.0))) * smoothstep(0.35, 0.8, y);
          col += vec3(0.9, 0.95, 1.0) * st * 0.6;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), this.sky);
    sky.renderOrder = -10;
    this.group.add(sky);

    // ---- the low, molten sun and its light shafts ----
    this.sunMat = new THREE.SpriteMaterial({ map: sunTexture(), color: new THREE.Color(1.2, 0.95, 0.65), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    this.sunSprite = new THREE.Sprite(this.sunMat);
    this.sunSprite.scale.set(30, 30, 1);
    this.group.add(this.sunSprite);
    const shaftGeo = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(
        shaftGeo,
        new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.75, 0.4), transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }),
      );
      m.renderOrder = 4;
      this.shafts.push(m);
      this.group.add(m);
    }

    // ---- savanna earth, neon grid, scorch, dome ripple ----
    this.floorMat = new THREE.MeshStandardMaterial({ color: 0x2a1a0e, roughness: 1, metalness: 0 });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(300, 48).rotateX(-Math.PI / 2), this.floorMat);
    floor.position.y = -0.08;
    floor.receiveShadow = true;
    this.group.add(floor);

    this.grass = new Grass(grassCount);
    this.groundMat = new THREE.ShaderMaterial({
      transparent: true,
      defines: { BURN_N: 40 },
      uniforms: {
        uTime: { value: 0 }, uDebt: { value: 0 }, uR: { value: ARENA_RADIUS },
        uEarth: { value: new THREE.Color(0.2, 0.12, 0.06) }, uNeon: { value: new THREE.Color(0.1, 0.9, 0.8) }, uGold: { value: new THREE.Color(1.0, 0.7, 0.25) },
        uBurn: this.grass.burnUniform, uPulseR: { value: 0 }, uPulseA: { value: 0 },
      },
      vertexShader: /* glsl */ `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        varying vec3 vW;
        uniform float uTime, uDebt, uR, uPulseR, uPulseA;
        uniform vec3 uEarth, uNeon, uGold;
        uniform vec4 uBurn[BURN_N];
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
          return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
        void main(){
          vec2 p = vW.xz; float r = length(p);
          float n = vnoise(p*0.45)*0.6 + vnoise(p*2.3)*0.4;
          vec3 col = uEarth * (0.55 + n * 1.1);
          vec3 neon = mix(uNeon, vec3(1.0,0.18,0.3), uDebt);
          vec2 gp = p / 2.0;
          vec2 g = abs(fract(gp - 0.5) - 0.5) / fwidth(gp);
          float line = 1.0 - min(min(g.x, g.y), 1.0);
          float ring = smoothstep(0.0, 1.0, 1.0 - abs(fract(r/5.5 + 0.5) - 0.5) / max(fwidth(r/5.5)*1.5, 0.0001));
          float wave = 0.5 + 0.5 * sin(r * 0.55 - uTime * 1.6);
          col += neon * (line * (0.05 + 0.06 * wave) + ring * 0.3);
          col += neon * smoothstep(uR - 0.5, uR, r) * 0.9 * (1.0 - smoothstep(uR, uR + 0.35, r));
          // scorch: lasers and explosions leave charred ground with a glowing rim
          for (int i = 0; i < BURN_N; i++) {
            vec4 b = uBurn[i];
            float d = length(p - b.xy);
            float k = smoothstep(b.z, b.z * 0.35, d) * step(0.001, b.w);
            col = mix(col, vec3(0.012, 0.009, 0.007), k * 0.85);
            float edge = smoothstep(b.z * 0.45, b.z * 0.8, d) * (1.0 - smoothstep(b.z * 0.8, b.z, d));
            col += vec3(1.5, 0.5, 0.1) * edge * b.w * b.w * step(0.001, b.w);
          }
          // Mend Dome shockwave rolling out across the city
          float pr = exp(-pow((r - uPulseR) / 3.2, 2.0)) * uPulseA;
          col += uGold * pr * 1.6;
          float a = 0.97 * (1.0 - smoothstep(uR, uR + 0.5, r));
          gl_FragColor = vec4(col, a);
        }
      `,
    });
    const ground = new THREE.Mesh(new THREE.CircleGeometry(ARENA_RADIUS + 0.6, 96).rotateX(-Math.PI / 2), this.groundMat);
    ground.position.y = 0.01;
    this.group.add(ground, this.grass.mesh);
    const shadowCatch = new THREE.Mesh(new THREE.CircleGeometry(ARENA_RADIUS + 1, 64).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.45 }));
    shadowCatch.position.y = 0.02;
    shadowCatch.receiveShadow = true;
    this.group.add(shadowCatch);

    this.rim = new THREE.Mesh(
      new THREE.TorusGeometry(ARENA_RADIUS + 0.15, 0.1, 8, 128).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0x19e3c9).multiplyScalar(1.1) }),
    );
    this.rim.position.y = 0.1;
    this.group.add(this.rim);

    // ---- ancient stone: the pillars you fight around ----
    const stone = new THREE.MeshStandardMaterial({ color: 0x6a5a4c, roughness: 0.92, metalness: 0.05 });
    const rng = new Rng(7);
    for (const p of PILLARS) {
      const h = 3 + rng.next() * 1.4;
      const colm = new THREE.Mesh(new THREE.CylinderGeometry(p.r * 0.82, p.r, h, 10), stone);
      colm.position.set(p.x, h / 2, p.z);
      colm.castShadow = true;
      colm.receiveShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(p.r * 2.3, 0.35, p.r * 2.3), stone);
      cap.position.set(p.x + 0.1, h + 0.1, p.z);
      cap.rotation.set(0.08, rng.next(), -0.1);
      cap.castShadow = true;
      const runeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x19e3c9).multiplyScalar(2) });
      this.runes.push(runeMat);
      const rune = new THREE.Mesh(new THREE.BoxGeometry(0.1, h * 0.7, 0.06), runeMat);
      rune.position.set(p.x, h * 0.5, p.z + p.r * 0.86);
      const rubble = new THREE.Mesh(new THREE.DodecahedronGeometry(0.5, 0), stone);
      rubble.position.set(p.x + p.r * 1.2, 0.25, p.z + 0.4);
      rubble.scale.set(1.2, 0.6, 1);
      this.group.add(colm, cap, rune, rubble);
    }
    // standing stones and arches out in the haze
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.3;
      const r = 27 + rng.next() * 6;
      const h = 4 + rng.next() * 6;
      const c = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, h, 8), stone);
      c.position.set(Math.cos(a) * r, h / 2, Math.sin(a) * r);
      c.rotation.z = (rng.next() - 0.5) * 0.12;
      c.castShadow = true;
      this.group.add(c);
    }

    // ---- crystal spires you can shatter ----
    SPIRES.forEach((sp, i) => {
      const spire = new GlassSpire(sp.x, sp.z, 72, 100 + i);
      this.spires.push(spire);
      this.group.add(spire.group);
    });

    // ---- the glass skyline ----
    this.group.add(buildSkyline(46));

    // ---- Mend Dome ----
    this.dome = new THREE.Group();
    this.domeMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      uniforms: { uTime: { value: 0 }, uPulse: { value: 0 }, uCol: { value: new THREE.Color(1.0, 0.75, 0.3) }, uDesat: { value: 0 } },
      vertexShader: /* glsl */ `varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vP = position; vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: /* glsl */ `
        varying vec3 vN; varying vec3 vV; varying vec3 vP;
        uniform float uTime, uPulse, uDesat; uniform vec3 uCol;
        void main(){
          float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
          float rings = smoothstep(0.06, 0.0, abs(fract(vP.y * 0.12 - uTime * 0.22) - 0.5) - 0.42);
          float lat = smoothstep(0.96, 1.0, max(abs(sin(vP.x * 0.5 + vP.z * 0.3)), abs(sin(vP.y * 0.45 + vP.x * 0.2))));
          float crack = step(0.985, fract(sin(floor(vP.x * 0.8) * 12.9 + floor(vP.y * 0.8) * 78.2) * 437.5)) * uDesat;
          float a = f * 0.55 + rings * 0.45 + lat * 0.2 + 0.05;
          a = a * (1.0 - crack) + uPulse * 0.8;
          gl_FragColor = vec4(mix(uCol, vec3(0.7), uDesat * 0.7) * (1.0 + uPulse * 2.0) * a, a);
        }
      `,
    });
    const shell = new THREE.Mesh(new THREE.SphereGeometry(20, 40, 24, 0, Math.PI * 2, 0, Math.PI / 2), this.domeMat);
    shell.scale.y = 0.72;
    const wire = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(20.2, 2), 12),
      new THREE.LineBasicMaterial({ color: new THREE.Color(1.0, 0.75, 0.3).multiplyScalar(1.6), transparent: true, opacity: 0.45, fog: false }),
    );
    wire.scale.y = 0.72;
    this.dome.add(shell, wire);
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(21 + i * 1.6, 0.18, 8, 96).rotateX(Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.75, 0.3).multiplyScalar(2), transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
      );
      ring.position.y = 0.3;
      this.domeRings.push(ring);
      this.dome.add(ring);
    }
    // motes drawn toward the dome, like moths
    const n = 160;
    const mp = new Float32Array(n * 3);
    const ms = new Float32Array(n);
    const mr = new Rng(21);
    for (let i = 0; i < n; i++) {
      const a = mr.next() * Math.PI * 2;
      const rad = 26 + mr.next() * 26;
      mp[i * 3] = Math.cos(a) * rad;
      mp[i * 3 + 1] = mr.next() * 14;
      mp[i * 3 + 2] = Math.sin(a) * rad;
      ms[i] = mr.next();
    }
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.BufferAttribute(mp, 3));
    mg.setAttribute('aSeed', new THREE.BufferAttribute(ms, 1));
    this.domeMotes = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      uniforms: { uTime: { value: 0 } },
      vertexShader: /* glsl */ `
        uniform float uTime; attribute float aSeed; varying float vA;
        void main(){
          float t = fract(uTime * 0.07 + aSeed);
          vec3 p = mix(position, vec3(0.0, 4.0, 0.0), t * t);
          vA = sin(t * 3.14159);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = 90.0 / max(-mv.z, 1.0) * (0.6 + aSeed);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `varying float vA; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.0, d) * vA; gl_FragColor = vec4(vec3(1.0, 0.8, 0.4) * a * 2.0, a); }`,
    });
    this.dome.add(new THREE.Points(mg, this.domeMotes));
    this.dome.position.set(10, 0, -54);
    this.group.add(this.dome);

    // ---- MARU's signal on the horizon ----
    this.signal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.8, 2.6, 260, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff3b5c).multiplyScalar(2), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
    );
    this.signal.position.set(-52, 130, -78);
    this.signalGlow = new THREE.Mesh(
      new THREE.SphereGeometry(6, 16, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff3b5c).multiplyScalar(2.5), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
    );
    this.signalGlow.position.set(-52, 3, -78);
    this.group.add(this.signal, this.signalGlow);

    // ---- drifting gold dust ----
    const dn = 360;
    const dp = new Float32Array(dn * 3);
    for (let i = 0; i < dn; i++) {
      const a = rng.next() * Math.PI * 2, r = Math.sqrt(rng.next()) * 34;
      dp[i * 3] = Math.cos(a) * r; dp[i * 3 + 1] = rng.next() * 9; dp[i * 3 + 2] = Math.sin(a) * r;
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
    this.dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0xffd590, size: 0.1, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.group.add(this.dust);
  }

  /** Which chapter's look to blend toward (waves 1 to 5). */
  setWave(wave: number): void {
    this.wave = wave;
    this.target = gradeFor(wave);
  }

  /** Snap to a chapter without blending (new run). */
  snapWave(wave: number): void {
    this.wave = wave;
    this.target = gradeFor(wave);
    this.live.set(this.target);
  }

  /** The Mend Dome was used: a shockwave rolls across the city. */
  pulse(): void {
    this.pulseT = 1;
    this.pulseOn = true;
  }

  get gradeSat(): number {
    return this.live.sat;
  }

  get gradeTint(): THREE.Color {
    return this.live.tint;
  }

  /** 0..1: strength of the dome shockwave flash right now. */
  get pulseAmount(): number {
    return this.pulseOn ? Math.max(0, Math.sin(Math.min(1, (1 - this.pulseT) * 3.2) * Math.PI) * (1 - (1 - this.pulseT) * 0.4)) : 0;
  }

  /** Follow the player: lights stay sharp near the action and the sun keeps its place in the frame. */
  follow(x: number, z: number): void {
    this.px = x;
    this.pz = z;
    this.sun.position.set(x - 14, 28, z + 12);
    this.sun.target.position.set(x, 0, z);
    this.lamp.position.set(x, 3.2, z);
    this.sunWorld.set(x * 0.9 - 26, 2.8, z - 56);
    this.sunSprite.position.copy(this.sunWorld);
    // shafts lean from the sun back across the arena
    this.shafts.forEach((m, i) => {
      const k = (i - 2) * 9;
      m.position.set(this.sunWorld.x * 0.8 + k * 0.5, 6, this.sunWorld.z + 8);
      m.lookAt(x, 6, z + 30);
      m.scale.set(3 + (i % 3) * 1.6, 34, 1);
    });
  }

  update(dt: number, time: number, debt01: number, stageIdx: number, inst: number, domeUses: number, pushers: readonly Pusher[]): void {
    this.live.toward(this.target, Math.min(1, dt * 0.9));
    const g = this.live;
    const strobe = this.wave === 5 ? 0.82 + 0.18 * Math.sin(time * 5.5) : 1;
    const horizon = g.horizon.clone().lerp(RED, debt01 * 0.65).multiplyScalar(strobe);
    const fogC = g.fog.clone().lerp(new THREE.Color(0.35, 0.05, 0.1), debt01 * 0.6);
    this.fog.color.copy(fogC);
    this.fog.density = 0.0105 + 0.006 * debt01 + 0.004 * inst;
    (this.group.parent as THREE.Scene | null)?.background && ((this.group.parent as THREE.Scene).background as THREE.Color).copy(fogC);

    // sky + sun
    this.sky.uniforms.uH.value.copy(horizon);
    this.sky.uniforms.uZ.value.copy(g.zenith);
    this.sky.uniforms.uSunCol.value.copy(g.sun);
    this.sky.uniforms.uTime.value = time;
    this.sunMat.color.copy(g.sun).multiplyScalar(1.15 + this.pulseAmount * 1.2);
    this.shafts.forEach((m, i) => {
      (m.material as THREE.MeshBasicMaterial).color.copy(g.sun);
      (m.material as THREE.MeshBasicMaterial).opacity = (0.011 + 0.008 * Math.sin(time * 0.6 + i * 1.7) + this.pulseAmount * 0.03 + inst * 0.01) * strobe;
    });

    // lights
    this.hemi.color.copy(g.hemiSky).lerp(RED, debt01 * 0.5).multiplyScalar(strobe);
    this.hemi.groundColor.copy(g.hemiGround);
    this.hemi.intensity = 0.85 - 0.25 * debt01;
    this.sun.color.copy(g.key);
    this.sun.intensity = 1.25 + this.pulseAmount * 0.7;
    this.lamp.color.set(0x6ff7ff).lerp(RED, debt01);
    this.lamp.intensity = 14 * (stageIdx >= 2 ? 0.7 + 0.3 * Math.sin(time * 21) * Math.sin(time * 7) : 1);

    // glass
    glassShared.uTime.value = time;
    glassShared.uSkyH.value.copy(horizon);
    glassShared.uSkyZ.value.copy(g.zenith);
    glassShared.uSunCol.value.copy(g.sun);
    glassShared.uSunDir.value.set(this.sunWorld.x - this.px, this.sunWorld.y - 12, this.sunWorld.z - this.pz - 18).normalize();
    glassShared.uFlicker.value = Math.min(1, inst * 0.9 + debt01 * 0.2);
    glassShared.uPulse.value = this.pulseAmount * 0.6;
    glassShared.uDesat.value = Math.min(1, domeUses * 0.14 + inst * 0.2);
    glassShared.uFogColor.value.copy(fogC);
    glassShared.uFogDensity.value = this.fog.density;

    // ground + grass
    const ground = this.groundMat.uniforms;
    ground.uTime.value = time;
    ground.uDebt.value = debt01;
    ground.uEarth.value.copy(g.grassBase).multiplyScalar(0.9).add(new THREE.Color(0.1, 0.06, 0.03));
    this.floorMat.color.copy(g.grassBase).multiplyScalar(0.55);
    if (this.pulseOn) {
      this.pulseT = Math.max(0, this.pulseT - dt / 2.4);
      ground.uPulseR.value = (1 - this.pulseT) * 80;
      ground.uPulseA.value = this.pulseT;
      if (this.pulseT <= 0) { this.pulseOn = false; ground.uPulseA.value = 0; }
    }
    this.grass.setColors(g.grassBase, g.grassTip, fogC, this.fog.density, Math.min(0.85, domeUses * 0.1 + inst * 0.25));
    this.grass.update(dt, time, pushers);

    // rim and runes
    const rimColor = new THREE.Color(0x19e3c9).lerp(RED, debt01).multiplyScalar(1.1);
    (this.rim.material as THREE.MeshBasicMaterial).color.copy(rimColor);
    for (const r of this.runes) r.color.copy(rimColor).multiplyScalar(1.6 + 0.2 * Math.sin(time * 3 + r.id));

    // dome
    this.domeMat.uniforms.uTime.value = time;
    this.domeMat.uniforms.uPulse.value = this.pulseAmount;
    this.domeMat.uniforms.uDesat.value = Math.min(1, domeUses * 0.14 + inst * 0.25);
    this.domeMotes.uniforms.uTime.value = time;
    this.domeRings.forEach((r, i) => {
      const k = (time * 0.18 + i / 3) % 1;
      r.position.y = k * 13;
      r.scale.setScalar(Math.sqrt(Math.max(0.02, 1 - Math.pow(k * 0.95, 2))) * (1 + this.pulseAmount * 0.15));
      (r.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.7 * (1 - Math.min(0.6, domeUses * 0.08));
    });
    this.dome.position.x = 10 + this.px * 0.15;

    // MARU's signal sharpens as the world frays
    (this.signal.material as THREE.MeshBasicMaterial).opacity = 0.35 + 0.15 * Math.sin(time * 1.7) + debt01 * 0.2 + (this.wave === 5 ? 0.25 : 0);
    this.signalGlow.scale.setScalar(1 + 0.15 * Math.sin(time * 2.1) + debt01 * 0.5);
    this.dust.rotation.y = time * 0.01;
    this.dust.position.y = Math.sin(time * 0.3) * 0.3;
    this.dust.position.x = this.px;
    this.dust.position.z = this.pz;
  }
}
