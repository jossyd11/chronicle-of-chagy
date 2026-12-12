import * as THREE from 'three';

/**
 * Studio-only props for card art: the BIGBANG demolition robot, the Mend Dome, a Rift Cage, a
 * stasis bubble. They are card-art proposals built from primitives; none of them is in the shipped
 * game (the game has no BIGBANG model). They are recorded as such in the cards' todos.
 */

/** Seeded generator, so every capture is identical. */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const metal = (color: number, rough = 0.38, metalness = 0.75): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, metalness, roughness: rough });
export const glow = (color: number, strength = 3): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color: 0x050608, emissive: color, emissiveIntensity: strength, roughness: 0.6 });

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** A translucent shell that is bright at the rim and almost clear facing the camera. */
export function fresnelShell(radius: number, color: number, power = 2.2, strength = 1.4, opacity = 0.9): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(color) }, uPower: { value: power }, uStrength: { value: strength }, uOpacity: { value: opacity } },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uPower; uniform float uStrength; uniform float uOpacity;
      varying vec3 vN; varying vec3 vV;
      void main() {
        float f = pow(1.0 - clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0), uPower);
        gl_FragColor = vec4(uColor * (0.08 + f * uStrength), (0.06 + f) * uOpacity);
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 32), mat);
  m.renderOrder = 5;
  return m;
}

/** BIGBANG, the demolition robot that deletes time anomalies by exploding them (story bible, chapter 7). */
export function buildBigBang(): THREE.Group {
  const g = new THREE.Group();
  const hull = metal(0x2b2f38, 0.45, 0.7);
  const plate = metal(0x6a6f7a, 0.35, 0.8);
  const hazard = metal(0xc98a12, 0.5, 0.5);
  const amber = 0xffa733;
  const add = (o: THREE.Object3D): void => { g.add(o); };

  // legs and feet
  for (const s of [-1, 1]) {
    add(mesh(new THREE.BoxGeometry(0.46, 0.9, 0.5), hull, s * 0.42, 0.75, 0));
    add(mesh(new THREE.BoxGeometry(0.58, 0.22, 0.85), plate, s * 0.42, 0.11, 0.1));
    add(mesh(new THREE.BoxGeometry(0.5, 0.1, 0.52), hazard, s * 0.42, 0.62, 0.0));
  }
  // pelvis and torso
  add(mesh(new THREE.BoxGeometry(1.2, 0.3, 0.7), plate, 0, 1.28, 0));
  add(mesh(new THREE.BoxGeometry(1.5, 1.35, 0.95), hull, 0, 2.05, 0));
  add(mesh(new THREE.BoxGeometry(1.2, 0.18, 0.1), hazard, 0, 1.55, 0.5));
  // chest countdown core
  add(mesh(new THREE.BoxGeometry(0.8, 0.5, 0.08), glow(amber, 3.2), 0, 2.2, 0.5));
  add(mesh(new THREE.TorusGeometry(0.32, 0.04, 8, 32), glow(0xfff0c0, 3), 0, 2.2, 0.55));
  for (let i = 0; i < 6; i++) add(mesh(new THREE.BoxGeometry(0.06, 0.18, 0.06), glow(0x05080c, 0.0), -0.3 + i * 0.12, 2.2, 0.56));
  // shoulders and arms, one raised fist
  for (const s of [-1, 1]) {
    add(mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.5, 20).rotateZ(Math.PI / 2), plate, s * 0.98, 2.55, 0));
    add(mesh(new THREE.BoxGeometry(0.4, 0.95, 0.45), hull, s * 1.1, 1.85, 0.05));
    add(mesh(new THREE.SphereGeometry(0.44, 20, 14), plate, s * 1.12, 1.15, 0.12));
    add(mesh(new THREE.TorusGeometry(0.45, 0.06, 8, 24), hazard, s * 1.12, 1.15, 0.12));
  }
  // head: a squat sensor block with one amber visor slit
  add(mesh(new THREE.BoxGeometry(0.7, 0.45, 0.62), plate, 0, 2.98, 0.04));
  add(mesh(new THREE.BoxGeometry(0.5, 0.07, 0.06), glow(amber, 4.5), 0, 3.0, 0.38));
  add(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 6), plate, 0.28, 3.4, 0));
  add(mesh(new THREE.SphereGeometry(0.05, 8, 6), glow(0xff3b5c, 4), 0.28, 3.66, 0));
  // back charge pack
  for (const s of [-1, 1]) add(mesh(new THREE.CylinderGeometry(0.2, 0.2, 1.0, 16), glow(amber, 1.6), s * 0.45, 2.2, -0.62));
  add(mesh(new THREE.BoxGeometry(1.3, 0.14, 0.2), plate, 0, 2.7, -0.62));
  add(mesh(new THREE.BoxGeometry(1.3, 0.14, 0.2), plate, 0, 1.7, -0.62));

  // the frozen blast: a burst of amber shards and a hot core caught mid-detonation behind it
  const r = rng(7);
  const blast = new THREE.Group();
  blast.position.set(0, 2.2, -1.3);
  blast.add(mesh(new THREE.IcosahedronGeometry(0.75, 2), glow(0xfff2c8, 3.4)));
  blast.add(fresnelShell(1.15, amber, 1.6, 2.2));
  for (let i = 0; i < 28; i++) {
    const a = r() * Math.PI * 2;
    const e = (r() - 0.5) * Math.PI;
    const d = 1.2 + r() * 1.4;
    const s = new THREE.Mesh(new THREE.TetrahedronGeometry(0.1 + r() * 0.2), glow(i % 3 ? amber : 0xfff0c0, 2.4));
    s.position.set(Math.cos(a) * Math.cos(e) * d, Math.sin(e) * d, Math.sin(a) * Math.cos(e) * d);
    s.rotation.set(r() * 6, r() * 6, r() * 6);
    blast.add(s);
  }
  add(blast);
  return g;
}

/** The Mend Dome: a glass dome on a ribbed frame, unfinished on one side where scaffolding still stands. */
export function buildMendDome(): THREE.Group {
  const g = new THREE.Group();
  const R = 4;
  const frame = metal(0xc9b48a, 0.35, 0.8);
  const rib = metal(0x8e9aa8, 0.3, 0.85);
  const gold = 0xffc060;
  // plinth
  g.add(mesh(new THREE.CylinderGeometry(R + 0.8, R + 1.1, 0.45, 48), metal(0x3a3f4a, 0.55, 0.5), 0, 0.22, 0));
  g.add(mesh(new THREE.TorusGeometry(R + 0.2, 0.12, 8, 64).rotateX(Math.PI / 2), glow(gold, 2.2), 0, 0.5, 0));
  // finished glass: three quarters of the dome
  const glass = new THREE.Mesh(new THREE.SphereGeometry(R, 48, 24, 0.5, Math.PI * 1.45, 0, Math.PI / 2), new THREE.MeshPhysicalMaterial({
    color: 0x9fe8ff, metalness: 0.1, roughness: 0.08, transparent: true, opacity: 0.32, side: THREE.DoubleSide, clearcoat: 1, emissive: 0x2a6a80, emissiveIntensity: 0.35, depthWrite: false,
  }));
  glass.position.y = 0.45;
  glass.renderOrder = 4;
  g.add(glass);
  // ribs: every meridian, finished or not
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    // the torus arc starts at +x and sweeps up through the XY plane; turn it about Y
    const m = mesh(new THREE.TorusGeometry(R, 0.06, 6, 40, Math.PI / 2), rib, 0, 0.45, 0);
    m.rotation.y = a;
    g.add(m);
  }
  for (const lat of [0.35, 0.7, 1.0]) {
    const rr = R * Math.cos(lat);
    g.add(mesh(new THREE.TorusGeometry(rr, 0.05, 6, 56).rotateX(Math.PI / 2), frame, 0, 0.45 + R * Math.sin(lat), 0));
  }
  // oculus and crown light
  g.add(mesh(new THREE.TorusGeometry(0.5, 0.08, 8, 28).rotateX(Math.PI / 2), frame, 0, 0.45 + R - 0.02, 0));
  g.add(mesh(new THREE.SphereGeometry(0.22, 16, 12), glow(gold, 3.2), 0, 0.45 + R + 0.1, 0));
  // scaffolding on the unfinished quarter
  const poleM = metal(0x7a7f88, 0.5, 0.6);
  for (let i = 0; i < 6; i++) {
    const a = -0.6 + i * 0.22;
    const x = Math.cos(a) * (R + 0.55);
    const z = Math.sin(a) * (R + 0.55);
    g.add(mesh(new THREE.CylinderGeometry(0.04, 0.04, 3.2 - Math.abs(i - 2.5) * 0.3, 6), poleM, x, 1.9, z));
    for (const y of [1.0, 2.0, 2.9]) g.add(mesh(new THREE.BoxGeometry(0.5, 0.04, 0.04), poleM, x, y, z).rotateY(-a));
  }
  return g;
}

/** A Rift Cage: six glowing bars between two rings, violet (the Squirrel's colour). */
export function buildRiftCage(): THREE.Group {
  const g = new THREE.Group();
  const violet = 0xb24ae0;
  const R = 1.25;
  const H = 2.5;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    g.add(mesh(new THREE.CylinderGeometry(0.035, 0.035, H, 8), glow(violet, 2.6), Math.cos(a) * R, H / 2, Math.sin(a) * R));
  }
  for (const y of [0.05, H]) g.add(mesh(new THREE.TorusGeometry(R, 0.07, 8, 56).rotateX(Math.PI / 2), metal(0x1d1a26, 0.4, 0.8), 0, y, 0));
  g.add(mesh(new THREE.TorusGeometry(R + 0.35, 0.025, 8, 56).rotateX(Math.PI / 2), glow(0xff7ae0, 2.4), 0, 0.06, 0));
  g.add(mesh(new THREE.CylinderGeometry(R + 0.5, R + 0.6, 0.12, 40), metal(0x14121c, 0.5, 0.6), 0, -0.05, 0));
  return g;
}

/** Stasis bubble. `broken` scatters the shell into fragments for the Thaw. */
export function buildBubble(radius: number, broken: boolean): THREE.Group {
  const g = new THREE.Group();
  const gold = 0xffc857;
  if (!broken) {
    g.add(fresnelShell(radius, gold, 2.0, 1.8));
    g.add(fresnelShell(radius * 0.97, 0x6ff7ff, 3.0, 0.6, 0.6));
    return g;
  }
  const r = rng(11);
  for (let i = 0; i < 46; i++) {
    const a = r() * Math.PI * 2;
    const e = Math.asin(r() * 2 - 1);
    const out = radius * (1.0 + r() * 0.7);
    const shard = new THREE.Mesh(new THREE.TetrahedronGeometry(0.1 + r() * 0.22), glow(i % 4 ? gold : 0xfff4d0, 1.6));
    shard.position.set(Math.cos(a) * Math.cos(e) * out, Math.sin(e) * out * 0.9, Math.sin(a) * Math.cos(e) * out);
    shard.rotation.set(r() * 6, r() * 6, r() * 6);
    g.add(shard);
  }
  g.add(fresnelShell(radius * 0.55, gold, 1.4, 1.6, 0.5));
  return g;
}

/** Scrap, scaffolding and stone for the Yawa Zone floor. */
export function buildYawaDebris(): THREE.Group {
  const g = new THREE.Group();
  const r = rng(23);
  const stone = metal(0x6b5f52, 0.8, 0.1);
  const scrap = metal(0x4a505c, 0.55, 0.65);
  for (let i = 0; i < 18; i++) {
    const a = r() * Math.PI * 2;
    const d = 2.6 + r() * 3.2;
    const s = 0.2 + r() * 0.5;
    const m = mesh(new THREE.BoxGeometry(s, s * (0.5 + r()), s * (0.6 + r() * 0.8)), i % 3 ? scrap : stone, Math.cos(a) * d, s * 0.3, Math.sin(a) * d);
    m.rotation.y = r() * 3;
    g.add(m);
  }
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.4;
    g.add(mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.4 + r() * 1.4, 6), scrap, Math.cos(a) * 4.4, 1.4, Math.sin(a) * 4.4));
  }
  return g;
}
