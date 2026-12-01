import * as THREE from 'three';
import { ARENA_RADIUS } from '../game/constants';
import { PILLARS } from '../game/constants';
import { Rng } from '../core/rng';

/** Limp City at dusk: scrap ruins, crystal towers, the unfinished Mend Dome and MARU's signal on the horizon. */
export class Stage {
  readonly group = new THREE.Group();
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  readonly lamp: THREE.PointLight;
  private readonly groundMat: THREE.ShaderMaterial;
  private readonly signal: THREE.Mesh;
  private readonly signalGlow: THREE.Mesh;
  private readonly towerMat: THREE.MeshStandardMaterial;
  private readonly rim: THREE.Mesh;
  private readonly runes: THREE.MeshBasicMaterial[] = [];
  private readonly dust: THREE.Points;
  private readonly dome: THREE.Group;
  private readonly sky: THREE.ShaderMaterial;
  private readonly fog: THREE.FogExp2;

  constructor(scene: THREE.Scene) {
    this.fog = new THREE.FogExp2(0x061a20, 0.011);
    scene.fog = this.fog;
    scene.background = new THREE.Color(0x02060a);
    scene.add(this.group);

    this.hemi = new THREE.HemisphereLight(0x6fe5dc, 0x1a2430, 1.1);
    this.sun = new THREE.DirectionalLight(0xbfe9ff, 1.35);
    this.sun.position.set(-14, 28, 12);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -28; sc.right = 28; sc.top = 28; sc.bottom = -28; sc.near = 1; sc.far = 80;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    this.lamp = new THREE.PointLight(0x6ff7ff, 18, 14, 1.6);
    this.lamp.position.set(0, 3, 0);
    this.group.add(this.hemi, this.sun, this.sun.target, this.lamp);

    // --- sky ---
    this.sky = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { uDebt: { value: 0 }, uTime: { value: 0 } },
      vertexShader: /* glsl */ `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: /* glsl */ `
        varying vec3 vD; uniform float uDebt, uTime;
        float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164)))*43758.5453); }
        void main(){
          float y = clamp(vD.y, -0.2, 1.0);
          vec3 horizon = mix(vec3(0.02,0.16,0.19), vec3(0.22,0.04,0.09), uDebt);
          vec3 zenith = vec3(0.004,0.008,0.02);
          vec3 col = mix(horizon, zenith, pow(smoothstep(0.0, 0.7, y), 0.6));
          // MARU's glow bleeding up from the horizon on the far side
          float s = pow(max(dot(normalize(vD.xz), normalize(vec2(0.55,-0.83))), 0.0), 6.0) * (1.0 - smoothstep(0.0, 0.5, y));
          col += vec3(0.5,0.05,0.1) * s * (0.5 + 0.2*sin(uTime*1.3));
          // stars
          vec3 q = floor(vD * 220.0);
          float st = step(0.9965, h(q)) * smoothstep(0.1, 0.5, y);
          col += vec3(0.8,0.95,1.0) * st * (0.6 + 0.4*sin(uTime*2.0 + h(q)*40.0));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), this.sky);
    sky.renderOrder = -10;
    this.group.add(sky);

    // --- ground ---
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(260, 48).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x080d12, roughness: 0.95, metalness: 0.1 }),
    );
    floor.position.y = -0.08;
    floor.receiveShadow = true;
    this.group.add(floor);

    this.groundMat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: { uTime: { value: 0 }, uDebt: { value: 0 }, uR: { value: ARENA_RADIUS } },
      vertexShader: /* glsl */ `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        varying vec3 vW; uniform float uTime, uDebt, uR;
        void main(){
          vec2 p = vW.xz; float r = length(p);
          vec2 gp = p / 2.0;
          vec2 g = abs(fract(gp - 0.5) - 0.5) / fwidth(gp);
          float line = 1.0 - min(min(g.x, g.y), 1.0);
          float ringLine = 1.0 - min(abs(fract(r / 5.5) - 0.5) * 2.0 / max(fwidth(r / 5.5) * 2.0, 0.0001), 1.0);
          ringLine = smoothstep(0.0, 1.0, 1.0 - abs(fract(r/5.5 + 0.5) - 0.5) / max(fwidth(r/5.5)*1.5, 0.0001));
          vec3 teal = mix(vec3(0.1, 0.9, 0.8), vec3(1.0, 0.18, 0.3), uDebt);
          float wave = 0.5 + 0.5 * sin(r * 0.55 - uTime * 1.6);
          float fade = 1.0 - smoothstep(uR - 2.0, uR + 0.4, r);
          vec3 col = vec3(0.012, 0.03, 0.042);
          col += teal * line * (0.1 + 0.12 * wave);
          col += teal * ringLine * 0.5;
          col += teal * smoothstep(uR - 0.5, uR, r) * 0.9 * (1.0 - smoothstep(uR, uR + 0.35, r));
          float a = (0.88 * fade + (1.0 - fade) * 0.0) * (1.0 - smoothstep(uR, uR + 0.5, r));
          gl_FragColor = vec4(col, a);
        }
      `,
    });
    const ground = new THREE.Mesh(new THREE.CircleGeometry(ARENA_RADIUS + 0.6, 96).rotateX(-Math.PI / 2), this.groundMat);
    ground.position.y = 0.01;
    this.group.add(ground);
    const shadowCatch = new THREE.Mesh(new THREE.CircleGeometry(ARENA_RADIUS + 1, 64).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.5 }));
    shadowCatch.position.y = 0.02;
    shadowCatch.receiveShadow = true;
    this.group.add(shadowCatch);

    // rim
    this.rim = new THREE.Mesh(
      new THREE.TorusGeometry(ARENA_RADIUS + 0.15, 0.1, 8, 128).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0x19e3c9).multiplyScalar(1.1) }),
    );
    this.rim.position.y = 0.1;
    this.group.add(this.rim);
    const post = new THREE.BoxGeometry(0.3, 1.2, 0.3);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x1a232c, metalness: 0.8, roughness: 0.4 });
    const posts = new THREE.InstancedMesh(post, postMat, 32);
    const mtx = new THREE.Matrix4();
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      mtx.makeTranslation(Math.cos(a) * (ARENA_RADIUS + 0.6), 0.6, Math.sin(a) * (ARENA_RADIUS + 0.6));
      posts.setMatrixAt(i, mtx);
    }
    posts.castShadow = true;
    this.group.add(posts);

    // --- pillars ---
    const stone = new THREE.MeshStandardMaterial({ color: 0x566474, roughness: 0.92, metalness: 0.05 });
    const rng = new Rng(7);
    for (const p of PILLARS) {
      const h = 3 + rng.next() * 1.4;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(p.r * 0.82, p.r, h, 10), stone);
      col.position.set(p.x, h / 2, p.z);
      col.castShadow = true;
      col.receiveShadow = true;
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
      this.group.add(col, cap, rune, rubble);
    }

    // --- ancient ruins ring + arches ---
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.3;
      const r = 30 + rng.next() * 8;
      const h = 4 + rng.next() * 6;
      const c = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, h, 8), stone);
      c.position.set(Math.cos(a) * r, h / 2, Math.sin(a) * r);
      c.rotation.z = (rng.next() - 0.5) * 0.12;
      c.castShadow = true;
      this.group.add(c);
    }
    for (let i = 0; i < 3; i++) {
      const a = 0.9 + i * 2.1;
      const r = 36;
      const arch = new THREE.Group();
      arch.add(new THREE.Mesh(new THREE.BoxGeometry(1.8, 11, 1.8), stone));
      const b = new THREE.Mesh(new THREE.BoxGeometry(1.8, 11, 1.8), stone);
      b.position.x = 7;
      arch.add(b);
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(10, 1.6, 2.2), stone);
      lintel.position.set(3.5, 11.4, 0);
      arch.add(lintel);
      arch.children.forEach((c) => (c.position.y += c === lintel ? 0 : 5.5));
      arch.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      arch.rotation.y = -a + Math.PI / 2;
      this.group.add(arch);
    }

    // --- crystal towers (instanced, procedural window emissive map) ---
    const cv = document.createElement('canvas');
    cv.width = 64; cv.height = 256;
    const cx = cv.getContext('2d')!;
    cx.fillStyle = '#000'; cx.fillRect(0, 0, 64, 256);
    for (let y = 0; y < 256; y += 8) for (let x = 0; x < 64; x += 8) {
      if (rng.next() > 0.55) { cx.fillStyle = rng.next() > 0.9 ? '#ffffff' : '#35e8d2'; cx.fillRect(x + 1, y + 1, 5, 5); }
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    this.towerMat = new THREE.MeshStandardMaterial({ color: 0x0b1a22, metalness: 0.9, roughness: 0.15, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 1.3 });
    const towers = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.towerMat, 34);
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const pos = new THREE.Vector3();
    for (let i = 0; i < 34; i++) {
      const a = (i / 34) * Math.PI * 2 + rng.range(-0.08, 0.08);
      const r = rng.range(52, 95);
      const w = rng.range(4, 9);
      const h = rng.range(14, 55);
      pos.set(Math.cos(a) * r, h / 2, Math.sin(a) * r);
      s.set(w, h, w * rng.range(0.7, 1.2));
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a + rng.range(-0.2, 0.2));
      mtx.compose(pos, q, s);
      towers.setMatrixAt(i, mtx);
    }
    this.group.add(towers);

    // --- Mend Dome: unfinished, scaffolded ---
    this.dome = new THREE.Group();
    const geo = new THREE.IcosahedronGeometry(15, 2);
    const wire = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 1), new THREE.LineBasicMaterial({ color: new THREE.Color(0x19e3c9).multiplyScalar(1.8), transparent: true, opacity: 0.8 }));
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(14.8, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.45),
      new THREE.MeshBasicMaterial({ color: 0x19e3c9, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    this.dome.add(wire, shell);
    const scaf = new THREE.MeshStandardMaterial({ color: 0x2a3640, metalness: 0.7, roughness: 0.5 });
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const h = 8 + rng.next() * 14;
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.25, h, 0.25), scaf);
      pole.position.set(Math.cos(a) * 17.5, h / 2, Math.sin(a) * 17.5);
      this.dome.add(pole);
    }
    for (let k = 1; k <= 3; k++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(17.5, 0.12, 6, 48).rotateX(Math.PI / 2), scaf);
      ring.position.y = k * 5.5;
      ring.scale.setScalar(1 - k * 0.03);
      this.dome.add(ring);
    }
    this.dome.position.set(-8, 0, -88);
    this.group.add(this.dome);

    // --- MARU's signal ---
    this.signal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.8, 2.6, 260, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff3b5c).multiplyScalar(2), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
    );
    this.signal.position.set(60, 130, -100);
    this.signalGlow = new THREE.Mesh(
      new THREE.SphereGeometry(8, 16, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff3b5c).multiplyScalar(2.5), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
    );
    this.signalGlow.position.set(60, 4, -100);
    this.group.add(this.signal, this.signalGlow);

    // --- dust motes ---
    const n = 360;
    const dp = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = rng.next() * Math.PI * 2, r = Math.sqrt(rng.next()) * 34;
      dp[i * 3] = Math.cos(a) * r; dp[i * 3 + 1] = rng.next() * 9; dp[i * 3 + 2] = Math.sin(a) * r;
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
    this.dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0x8ffff0, size: 0.09, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.group.add(this.dust);
  }

  /** Follow the player with lights so shadows stay sharp near the action. */
  follow(x: number, z: number): void {
    this.sun.position.set(x - 14, 28, z + 12);
    this.sun.target.position.set(x, 0, z);
    this.lamp.position.set(x, 3.2, z);
  }

  update(time: number, debt01: number, stage: number): void {
    this.groundMat.uniforms.uTime.value = time;
    this.groundMat.uniforms.uDebt.value = debt01;
    this.sky.uniforms.uTime.value = time;
    this.sky.uniforms.uDebt.value = debt01;
    const teal = new THREE.Color(0x19e3c9);
    const red = new THREE.Color(0xff3b5c);
    const rimColor = teal.clone().lerp(red, debt01).multiplyScalar(1.1);
    (this.rim.material as THREE.MeshBasicMaterial).color.copy(rimColor);
    for (const r of this.runes) r.color.copy(rimColor).multiplyScalar(0.9 + 0.1 * Math.sin(time * 3 + r.id));
    this.fog.color.setRGB(0.024 + 0.07 * debt01, 0.1 - 0.07 * debt01, 0.125 - 0.08 * debt01);
    this.fog.density = 0.011 + 0.006 * debt01;
    this.hemi.color.set(0x5fd9d0).lerp(new THREE.Color(0xff6a7a), debt01 * 0.8);
    this.hemi.intensity = 1.1 - 0.3 * debt01;
    this.lamp.color.set(0x6ff7ff).lerp(new THREE.Color(0xff5a70), debt01);
    this.lamp.intensity = 18 * (stage >= 2 ? 0.7 + 0.3 * Math.sin(time * 21) * Math.sin(time * 7) : 1);
    this.towerMat.emissiveIntensity = 1.3 * (stage >= 1 ? 0.75 + 0.25 * Math.sin(time * 5.5) * Math.sin(time * 13.1) : 1);
    (this.signal.material as THREE.MeshBasicMaterial).opacity = 0.4 + 0.2 * Math.sin(time * 1.7) + debt01 * 0.2;
    this.signalGlow.scale.setScalar(1 + 0.15 * Math.sin(time * 2.1) + debt01 * 0.5);
    this.dome.rotation.y = Math.sin(time * 0.05) * 0.02;
    this.dust.rotation.y = time * 0.01;
    this.dust.position.y = Math.sin(time * 0.3) * 0.3;
  }
}
