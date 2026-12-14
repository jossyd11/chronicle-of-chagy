import * as THREE from 'three';
import type { WeaponId } from '../core/weapons';
import { WEAPONS } from '../core/weapons';
import { fresnelShell, glow, metal, rng } from './props';

/**
 * Studio-only detail for the trading cards: display stages and signature effects for the weapons, and the
 * five power-up effects. Nothing here is in the game bundle (the card studio is its own build), so the
 * weapon models the game draws keep their small draw-call budget while the cards get the detail.
 * Everything is seeded and fixed, so a capture repeats exactly. Facing is +Z, like the game's models.
 */

const add = (g: THREE.Object3D, ...o: THREE.Object3D[]): void => { for (const x of o) g.add(x); };
const put = <T extends THREE.Object3D>(g: THREE.Object3D, o: T, at: THREE.Vector3): T => { o.position.copy(at); g.add(o); return o; };

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = false;
  return m;
}

/** Additive translucent light, for beams, trails and rings that should bloom without a hard edge. */
export function light(color: number, opacity = 0.8): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
}

/** A thin glowing bolt from `a` to `b`, tapering to a point at `b`. */
export function bolt(a: THREE.Vector3, b: THREE.Vector3, radius: number, color: number, strength = 3.2): THREE.Group {
  const g = new THREE.Group();
  const len = a.distanceTo(b);
  const dir = b.clone().sub(a).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  const core = mesh(new THREE.CylinderGeometry(radius * 0.25, radius, len, 10, 1, true).translate(0, len / 2, 0), glow(0xffffff, strength * 1.4));
  const halo = mesh(new THREE.CylinderGeometry(radius * 0.8, radius * 3, len, 12, 1, true).translate(0, len / 2, 0), light(color, 0.42));
  for (const m of [core, halo]) { m.quaternion.copy(q); m.position.copy(a); g.add(m); }
  return g;
}

/** A ring in the XZ plane (turn it for other planes). */
export function ring(radius: number, thickness: number, color: number, strength = 2.4): THREE.Mesh {
  return mesh(new THREE.TorusGeometry(radius, thickness, 10, 96).rotateX(Math.PI / 2), glow(color, strength));
}

function softRing(radius: number, thickness: number, color: number, opacity: number): THREE.Mesh {
  return mesh(new THREE.TorusGeometry(radius, thickness, 12, 96).rotateX(Math.PI / 2), light(color, opacity));
}

function sparks(g: THREE.Group, seed: number, count: number, center: THREE.Vector3, rMin: number, rMax: number, color: number, size = 0.035): void {
  const r = rng(seed);
  for (let i = 0; i < count; i++) {
    const a = r() * Math.PI * 2;
    const e = (r() - 0.5) * Math.PI;
    const d = rMin + r() * (rMax - rMin);
    const s = size * (0.5 + r() * 1.5);
    const m = mesh(new THREE.OctahedronGeometry(s, 0), glow(i % 4 ? color : 0xffffff, 3.2));
    m.position.set(center.x + Math.cos(a) * Math.cos(e) * d, center.y + Math.sin(e) * d, center.z + Math.sin(a) * Math.cos(e) * d);
    m.rotation.set(r() * 6, r() * 6, r() * 6);
    g.add(m);
  }
}

/** The display stage under a weapon: a faceted plinth, an inlaid light ring with tick marks, a rising projector cone. */
function stage(color: number, radius: number, y: number, zc: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(0, y, zc);
  const dark = metal(0x161a24, 0.35, 0.85);
  const steel = metal(0x4a5568, 0.3, 0.9);
  add(g,
    mesh(new THREE.CylinderGeometry(radius, radius * 1.12, 0.05, 6), dark, 0, 0, 0),
    mesh(new THREE.CylinderGeometry(radius * 0.86, radius * 0.9, 0.04, 6), steel, 0, 0.045, 0),
    ring(radius * 0.72, 0.012, color, 3.4),
    ring(radius * 0.52, 0.008, color, 2.2));
  g.children[2].position.y = 0.075;
  g.children[3].position.y = 0.075;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const t = mesh(new THREE.BoxGeometry(0.012, 0.012, i % 6 === 0 ? 0.11 : 0.05), glow(color, i % 6 === 0 ? 3.6 : 1.8), Math.cos(a) * radius * 0.82, 0.075, Math.sin(a) * radius * 0.82);
    t.rotation.y = -a + Math.PI / 2;
    g.add(t);
  }
  const cone = mesh(new THREE.CylinderGeometry(radius * 0.7, radius * 0.3, 0.9, 48, 1, true).translate(0, 0.45, 0), light(color, 0.1));
  g.add(cone);
  return g;
}

/** A frozen hit-spark burst at a point. */
function burst(g: THREE.Group, at: THREE.Vector3, color: number, seed: number, n = 14, len = 0.42): void {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2;
    const e = (r() - 0.5) * Math.PI * 0.9;
    const d = new THREE.Vector3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
    const l = len * (0.5 + r());
    g.add(bolt(at.clone().addScaledVector(d, 0.1), at.clone().addScaledVector(d, l), 0.012, color, 3));
  }
  g.add(mesh(new THREE.SphereGeometry(0.07, 14, 10), glow(0xffffff, 6), at.x, at.y, at.z));
  g.add(mesh(new THREE.SphereGeometry(0.2, 18, 12), light(color, 0.35), at.x, at.y, at.z));
}

/**
 * Detail around a weapon model: its stage, and an effect that shows what the weapon does (a spread of 7 pellets for the
 * Scatter Coil, a piercing bolt for the Lance, a shockwave for the Hammer, a homing arc for the Seeker, a rail tracer for the Rail).
 */
export function weaponDetail(id: WeaponId, weapon: THREE.Object3D): THREE.Group {
  const g = new THREE.Group();
  const color = WEAPONS[id].color;
  const box = new THREE.Box3().setFromObject(weapon);
  const zc = (box.min.z + box.max.z) / 2;
  const front = box.max.z;
  const muzzle = new THREE.Vector3(0, (box.min.y + box.max.y) / 2, front + 0.02);
  g.add(stage(color, Math.max(0.75, (box.max.z - box.min.z) * 0.62), box.min.y - 0.22, zc));

  switch (id) {
    case 'pistol': {
      burst(g, muzzle.clone().add(new THREE.Vector3(0, 0, 0.12)), color, 5, 12, 0.34);
      for (let i = 0; i < 3; i++) g.add(bolt(muzzle.clone().add(new THREE.Vector3(0.05 * (i - 1), 0.02 * i, 0.5 + i * 0.5)), muzzle.clone().add(new THREE.Vector3(0.05 * (i - 1), 0.02 * i, 0.78 + i * 0.5)), 0.016, color, 3.6));
      for (let i = 0; i < 3; i++) { const r = softRing(0.1 + i * 0.07, 0.006, color, 0.7 - i * 0.18); r.rotation.x = Math.PI / 2; r.position.copy(muzzle).add(new THREE.Vector3(0, 0, 0.3 + i * 0.16)); g.add(r); }
      break;
    }
    case 'scatter': {
      // pellets: 7, from WEAPONS.scatter.pellets, fanned across its spread
      const n = WEAPONS.scatter.pellets;
      for (let i = 0; i < n; i++) {
        const a = ((i / (n - 1)) - 0.5) * 0.55;
        const e = Math.sin(i * 2.4) * 0.08;
        const dir = new THREE.Vector3(Math.sin(a), e, Math.cos(a));
        g.add(bolt(muzzle.clone().addScaledVector(dir, 0.35 + (i % 2) * 0.15), muzzle.clone().addScaledVector(dir, 1.6 + (i % 3) * 0.25), 0.02, color, 3.4));
      }
      const flare = mesh(new THREE.ConeGeometry(0.34, 0.55, 28, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 0.27), light(color, 0.38));
      flare.position.copy(muzzle);
      g.add(flare);
      sparks(g, 31, 22, muzzle.clone().add(new THREE.Vector3(0, 0, 0.7)), 0.2, 0.9, color);
      break;
    }
    case 'lance': {
      const tail = muzzle.clone().add(new THREE.Vector3(0, 0, 0.3));
      const tip = muzzle.clone().add(new THREE.Vector3(0, 0, 2.7));
      g.add(bolt(tail, tip, 0.035, color, 4));
      // it pierces (pierce 99): ripples of time spread along its path
      for (let i = 0; i < 6; i++) {
        const r = softRing(0.1 + i * 0.045, 0.007, color, 0.8 - i * 0.1);
        r.rotation.x = Math.PI / 2;
        r.position.copy(muzzle).add(new THREE.Vector3(0, 0, 0.55 + i * 0.36));
        g.add(r);
      }
      sparks(g, 17, 26, muzzle.clone().add(new THREE.Vector3(0, 0, 1.4)), 0.25, 1.0, color);
      break;
    }
    case 'hammer': {
      // a shockwave on the ground in front, cracks, and chunks thrown up
      const base = new THREE.Vector3(0, box.min.y - 0.2, front + 0.9);
      for (let i = 0; i < 4; i++) { const r = softRing(0.35 + i * 0.3, 0.02 - i * 0.003, color, 0.9 - i * 0.2); r.position.copy(base); g.add(r); }
      const r = rng(41);
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        const l = 0.5 + r() * 0.9;
        g.add(bolt(base.clone().add(new THREE.Vector3(Math.cos(a) * 0.15, 0.02, Math.sin(a) * 0.15)), base.clone().add(new THREE.Vector3(Math.cos(a) * l, 0.02, Math.sin(a) * l)), 0.014, color, 3));
      }
      for (let i = 0; i < 16; i++) {
        const a = r() * Math.PI * 2;
        const d = 0.3 + r() * 1.1;
        const s = 0.025 + r() * 0.06;
        const m = mesh(new THREE.BoxGeometry(s, s * (0.6 + r()), s * (0.7 + r())), metal(0x3a3228, 0.7, 0.2), base.x + Math.cos(a) * d, base.y + 0.15 + r() * 1.1, base.z + Math.sin(a) * d);
        m.rotation.set(r() * 6, r() * 6, r() * 6);
        g.add(m);
      }
      sparks(g, 43, 18, base.clone().add(new THREE.Vector3(0, 0.6, 0)), 0.2, 0.9, color);
      break;
    }
    case 'seeker': {
      // a bolt that curves toward its target in flight
      const pts = [0, 1, 2, 3, 4, 5].map((i) => muzzle.clone().add(new THREE.Vector3(Math.sin(i * 0.7) * 0.45 * (i / 5), 0.1 + Math.sin(i * 0.55) * 0.35, 0.3 + i * 0.5)));
      const curve = new THREE.CatmullRomCurve3(pts);
      g.add(mesh(new THREE.TubeGeometry(curve, 48, 0.018, 8), glow(color, 3.4)));
      g.add(mesh(new THREE.TubeGeometry(curve, 48, 0.07, 10), light(color, 0.22)));
      const head = curve.getPoint(1);
      g.add(mesh(new THREE.SphereGeometry(0.075, 16, 12), glow(0xffffff, 6), head.x, head.y, head.z));
      g.add(mesh(new THREE.SphereGeometry(0.2, 18, 14), light(color, 0.35), head.x, head.y, head.z));
      for (let i = 1; i < 5; i++) { const p = curve.getPoint(i / 5); const rr = softRing(0.09 + i * 0.012, 0.006, color, 0.55); rr.position.copy(p); rr.rotation.x = Math.PI / 2 + 0.4; g.add(rr); }
      sparks(g, 59, 24, curve.getPoint(0.6), 0.1, 0.7, color);
      break;
    }
    case 'sniper': {
      const tail = muzzle.clone().add(new THREE.Vector3(0, 0, 0.3));
      g.add(bolt(tail, muzzle.clone().add(new THREE.Vector3(0, 0, 3.2)), 0.02, color, 4));
      for (let i = 0; i < 5; i++) { const r = softRing(0.07 + i * 0.03, 0.005, color, 0.75 - i * 0.12); r.rotation.x = Math.PI / 2; r.position.copy(muzzle).add(new THREE.Vector3(0, 0, 0.5 + i * 0.5)); g.add(r); }
      sparks(g, 71, 16, muzzle.clone().add(new THREE.Vector3(0, 0, 1.6)), 0.15, 0.8, color, 0.028);
      break;
    }
    default:
      break;
  }
  return g;
}

// ---------------------------------------------------------------------------------------------------
// Power-up effects. Each is built around the origin (the character's feet), facing +Z, in the power-up's own colour.
// ---------------------------------------------------------------------------------------------------

const PU = { dilation: 0xb18cff, overclock: 0xffb347, aegis: 0x4da3ff, slipstream: 0x6dff9c, nova: 0xff6a4d } as const;

/** TIME DILATION: shots hanging in the air, a clock of rings, and arcs of slowed light. */
export function fxDilation(): THREE.Group {
  const g = new THREE.Group();
  const c = PU.dilation;
  const center = new THREE.Vector3(0, 1.15, 0.9);
  // the clock: nested rings tilted toward the camera, with hour ticks
  for (let i = 0; i < 4; i++) {
    const rr = 0.9 + i * 0.38;
    const r = mesh(new THREE.TorusGeometry(rr, 0.014 + (i === 0 ? 0.01 : 0), 10, 120), glow(c, 2.6 - i * 0.3));
    r.position.copy(center); r.rotation.set(0.25, 0, i * 0.25); g.add(r);
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const len = i % 3 === 0 ? 0.2 : 0.09;
    const t = mesh(new THREE.BoxGeometry(0.02, len, 0.02), glow(0xffffff, 3.4), Math.cos(a) * 1.62, Math.sin(a) * 1.62, 0);
    t.rotation.z = a - Math.PI / 2;
    const holder = new THREE.Group(); holder.position.copy(center); holder.rotation.set(0.25, 0, 0.75); holder.add(t); g.add(holder);
  }
  // clock hands
  const hand = (len: number, ang: number, w: number): void => {
    const h = new THREE.Group(); h.position.copy(center); h.rotation.set(0.25, 0, 0.0);
    h.add(mesh(new THREE.BoxGeometry(w, len, w).translate(0, len / 2, 0), glow(0xffffff, 3.6)));
    h.children[0].rotation.z = ang; g.add(h);
  };
  hand(0.8, 2.2, 0.03); hand(1.15, -0.5, 0.02);
  // suspended shots: each a short bolt with a trail of fading ghosts, all hanging in the slowed air
  const r = rng(77);
  for (let i = 0; i < 9; i++) {
    const p = new THREE.Vector3((r() - 0.5) * 2.4, 0.5 + r() * 1.6, 0.9 + r() * 1.6);
    g.add(bolt(p, p.clone().add(new THREE.Vector3(0, 0, 0.32)), 0.022, c, 3.6));
    for (let k = 1; k <= 3; k++) g.add(mesh(new THREE.SphereGeometry(0.03 / k, 8, 6), light(c, 0.5 / k), p.x, p.y, p.z - k * 0.12));
  }
  g.add(mesh(new THREE.SphereGeometry(1.9, 40, 28), light(c, 0.05), center.x, center.y, center.z));
  put(g, fresnelShell(2.1, c, 2.4, 1.4, 0.8), center);
  sparks(g, 101, 40, center, 0.8, 2.3, c);
  return g;
}

/** OVERCLOCK: arcs of amber current, a heat halo and flying sparks. Centered on the figure's torso. */
export function fxOverclock(): THREE.Group {
  const g = new THREE.Group();
  const c = PU.overclock;
  const r = rng(113);
  const center = new THREE.Vector3(0, 0.85, 0);
  for (let i = 0; i < 14; i++) {
    // a jagged arc: random walk outward from the body
    const a = (i / 14) * Math.PI * 2 + r() * 0.3;
    const pts: THREE.Vector3[] = [];
    let p = center.clone().add(new THREE.Vector3(Math.cos(a) * 0.3, (r() - 0.5) * 1.1, Math.sin(a) * 0.3));
    for (let k = 0; k < 7; k++) {
      pts.push(p.clone());
      p = p.clone().add(new THREE.Vector3(Math.cos(a) * 0.22 + (r() - 0.5) * 0.18, (r() - 0.5) * 0.3 + 0.02, Math.sin(a) * 0.22 + (r() - 0.5) * 0.18));
    }
    const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.15);
    g.add(mesh(new THREE.TubeGeometry(curve, 30, 0.012, 6), glow(0xffffff, 5)));
    g.add(mesh(new THREE.TubeGeometry(curve, 30, 0.045, 8), light(c, 0.35)));
  }
  // heat rings climbing the body
  for (let i = 0; i < 5; i++) g.add(mesh(new THREE.TorusGeometry(0.55 + i * 0.05, 0.01, 8, 80).rotateX(Math.PI / 2), glow(c, 2.8 - i * 0.3), 0, 0.2 + i * 0.32, 0));
  put(g, fresnelShell(1.25, c, 2.2, 1.7, 0.9), center);
  g.add(mesh(new THREE.CylinderGeometry(1.0, 1.15, 0.05, 40), light(c, 0.35), 0, 0.03, 0));
  sparks(g, 117, 60, center, 0.4, 1.8, c, 0.03);
  return g;
}

/** AEGIS: a hexagon-tiled shield dome with bullets turned back off it. Centered on the figure. */
export function fxAegis(): THREE.Group {
  const g = new THREE.Group();
  const c = PU.aegis;
  const R = 1.55;
  const center = new THREE.Vector3(0, 0.95, 0);
  put(g, fresnelShell(R, c, 1.7, 2.0, 0.95), center);
  // hex lattice: an icosphere's edges read as a lattice of facets
  const ico = new THREE.IcosahedronGeometry(R * 1.005, 2);
  const wire = new THREE.LineSegments(new THREE.WireframeGeometry(ico), new THREE.LineBasicMaterial({ color: 0x9fd0ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
  wire.position.copy(center);
  g.add(wire);
  // an impact in front: bright flare, ripple rings across the shell, and rebounding tracers
  const hit = center.clone().add(new THREE.Vector3(0.5, 0.35, R * 0.9)).normalize().multiplyScalar(R).add(center);
  const hitN = hit.clone().sub(center).normalize();
  for (let i = 0; i < 4; i++) {
    const rr = softRing(0.12 + i * 0.11, 0.008, 0xffffff, 0.8 - i * 0.18);
    rr.lookAt(hitN); rr.rotateX(Math.PI / 2); rr.position.copy(hit); g.add(rr);
  }
  g.add(mesh(new THREE.SphereGeometry(0.12, 16, 12), glow(0xffffff, 8), hit.x, hit.y, hit.z));
  g.add(mesh(new THREE.SphereGeometry(0.34, 20, 14), light(c, 0.4), hit.x, hit.y, hit.z));
  const r = rng(131);
  for (let i = 0; i < 6; i++) {
    const out = hitN.clone().add(new THREE.Vector3((r() - 0.5) * 1.1, (r() - 0.2) * 0.8, 0.4 + r() * 0.5)).normalize();
    g.add(bolt(hit.clone().addScaledVector(out, 0.1), hit.clone().addScaledVector(out, 0.9 + r() * 0.8), 0.018, 0xff9a6d, 3.6));
  }
  for (let i = 0; i < 4; i++) {
    const from = hit.clone().add(new THREE.Vector3(-0.8 + i * 0.55, 0.4 - i * 0.2, 2.2 + i * 0.2));
    g.add(bolt(from, from.clone().lerp(hit, 0.35), 0.016, 0xff6a4d, 3.2));
  }
  g.add(mesh(new THREE.CylinderGeometry(R * 0.95, R * 1.0, 0.04, 6), light(c, 0.4), 0, 0.03, 0));
  sparks(g, 137, 32, center, R * 0.9, R * 1.5, c, 0.03);
  return g;
}

/** SLIPSTREAM: ribbons of green light streaming back from a running figure, and wind streaks. Centered on the figure, which runs toward +Z. */
export function fxSlipstream(): THREE.Group {
  const g = new THREE.Group();
  const c = PU.slipstream;
  const r = rng(151);
  for (let i = 0; i < 16; i++) {
    const y = 0.15 + r() * 1.55;
    const x = (r() - 0.5) * 1.1;
    const pts: THREE.Vector3[] = [];
    const len = 1.8 + r() * 2.4;
    for (let k = 0; k <= 8; k++) {
      const t = k / 8;
      pts.push(new THREE.Vector3(x + Math.sin(t * 5 + i) * 0.12 * t, y + Math.cos(t * 4 + i * 1.3) * 0.1 * t, -0.35 - t * len));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const w = 0.012 + r() * 0.02;
    g.add(mesh(new THREE.TubeGeometry(curve, 36, w, 6), glow(i % 3 ? c : 0xffffff, 3.8)));
    g.add(mesh(new THREE.TubeGeometry(curve, 36, w * 4, 8), light(c, 0.22)));
  }
  // dash echoes: faint ground chevrons behind the feet
  for (let i = 0; i < 5; i++) {
    const z = -0.6 - i * 0.55;
    const s = 0.5 - i * 0.05;
    g.add(bolt(new THREE.Vector3(-s, 0.03, z - 0.3), new THREE.Vector3(0, 0.03, z), 0.014, c, 3));
    g.add(bolt(new THREE.Vector3(s, 0.03, z - 0.3), new THREE.Vector3(0, 0.03, z), 0.014, c, 3));
  }
  g.add(mesh(new THREE.ConeGeometry(1.1, 4.4, 36, 1, true).rotateX(-Math.PI / 2).translate(0, 0.9, -2.6), light(c, 0.07)));
  sparks(g, 157, 50, new THREE.Vector3(0, 0.9, -1.8), 0.3, 2.0, c, 0.03);
  return g;
}

/** CHRONO NOVA: an expanding shockwave, debris and streaks hurled outward. Centered on the figure. */
export function fxNova(): THREE.Group {
  const g = new THREE.Group();
  const c = PU.nova;
  const r = rng(173);
  for (let i = 0; i < 5; i++) {
    const rr = softRing(0.9 + i * 0.7, 0.045 - i * 0.006, i === 0 ? 0xffe0c8 : c, 0.9 - i * 0.14);
    rr.position.y = 0.05 + i * 0.03; g.add(rr);
  }
  g.add(mesh(new THREE.CylinderGeometry(4.1, 4.1, 0.03, 64), light(c, 0.08), 0, 0.03, 0));
  // a dome of heat about the figure
  put(g, fresnelShell(1.7, c, 2.0, 1.9, 0.9), new THREE.Vector3(0, 0.9, 0));
  // radial streaks along the ground and up
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2 + r() * 0.1;
    const e = r() * 0.55;
    const d0 = 1.0 + r() * 0.5, d1 = d0 + 0.8 + r() * 1.5;
    const dir = new THREE.Vector3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
    g.add(bolt(new THREE.Vector3(0, 0.6, 0).addScaledVector(dir, d0), new THREE.Vector3(0, 0.6, 0).addScaledVector(dir, d1), 0.02 + r() * 0.015, i % 3 ? c : 0xffe0c8, 3.4));
  }
  // hurled debris
  for (let i = 0; i < 30; i++) {
    const a = r() * Math.PI * 2;
    const d = 1.4 + r() * 2.6;
    const s = 0.05 + r() * 0.16;
    const m = mesh(new THREE.BoxGeometry(s, s * (0.5 + r()), s * (0.6 + r())), metal(0x3a2f2a, 0.7, 0.3), Math.cos(a) * d, 0.2 + r() * 1.9, Math.sin(a) * d);
    m.rotation.set(r() * 6, r() * 6, r() * 6);
    g.add(m);
  }
  sparks(g, 179, 60, new THREE.Vector3(0, 0.9, 0), 1.0, 3.2, c, 0.032);
  return g;
}

export type PowerUpFx = keyof typeof PU;
export const POWERUP_FX: Record<PowerUpFx, () => THREE.Group> = { dilation: fxDilation, overclock: fxOverclock, aegis: fxAegis, slipstream: fxSlipstream, nova: fxNova };

// ---------------------------------------------------------------------------------------------------
// Mission set pieces for the ally cards.
// ---------------------------------------------------------------------------------------------------

/** Three holo terminals in an arc around the origin, the middle one being hacked (The Hack Heist). */
export function fxTerminals(): THREE.Group {
  const g = new THREE.Group();
  const c = 0x6ff7ff;
  const body = metal(0x1a2030, 0.4, 0.8);
  const r = rng(201);
  [-1, 0, 1].forEach((k, i) => {
    const t = new THREE.Group();
    const a = k * 0.85;
    t.position.set(Math.sin(a) * 2.4, 0, Math.cos(a) * 2.4 - 0.2);
    t.rotation.y = a + Math.PI;
    add(t,
      mesh(new THREE.BoxGeometry(0.7, 0.85, 0.5), body, 0, 0.42, 0),
      mesh(new THREE.BoxGeometry(0.62, 0.04, 0.44), glow(c, 2.4), 0, 0.86, 0),
      mesh(new THREE.BoxGeometry(0.56, 0.36, 0.03), glow(c, i === 1 ? 3.6 : 1.4), 0, 1.08, 0.12));
    t.children[2].rotation.x = -0.35;
    // floating holo panels and data motes over the active one
    if (i === 1) {
      for (let p = 0; p < 3; p++) add(t, mesh(new THREE.PlaneGeometry(0.5, 0.32), light(c, 0.28), (p - 1) * 0.55, 1.55 + p * 0.07, 0.22 + Math.abs(p - 1) * 0.12));
      for (let m = 0; m < 26; m++) add(t, mesh(new THREE.BoxGeometry(0.02, 0.02, 0.02), glow(m % 3 ? c : 0xffffff, 3.4), (r() - 0.5) * 1.6, 1.0 + r() * 1.0, 0.1 + r() * 0.5));
    }
    g.add(t);
  });
  // a data line from each terminal back to the hacker
  [-1, 1].forEach((k) => {
    const a = k * 0.85;
    const p0 = new THREE.Vector3(Math.sin(a) * 2.4, 0.9, Math.cos(a) * 2.4 - 0.2);
    const curve = new THREE.CatmullRomCurve3([p0, p0.clone().lerp(new THREE.Vector3(0, 0.9, 0), 0.5).add(new THREE.Vector3(0, 0.5, 0)), new THREE.Vector3(0.1, 0.85, 0.15)]);
    g.add(mesh(new THREE.TubeGeometry(curve, 24, 0.012, 6), glow(c, 3)));
  });
  return g;
}

/** A gate of two pylons with an energy line between them, and the sparks of a push against it (Hold the Line). */
export function fxBarrier(): THREE.Group {
  const g = new THREE.Group();
  const c = 0xffc14d;
  const body = metal(0x2a2f3a, 0.4, 0.8);
  for (const s of [-1, 1]) {
    add(g,
      mesh(new THREE.CylinderGeometry(0.18, 0.26, 2.3, 8), body, s * 2.0, 1.15, 1.6),
      mesh(new THREE.TorusGeometry(0.22, 0.03, 8, 24).rotateX(Math.PI / 2), glow(c, 3), s * 2.0, 2.3, 1.6),
      mesh(new THREE.SphereGeometry(0.15, 14, 10), glow(0xffffff, 6), s * 2.0, 2.45, 1.6));
  }
  for (let i = 0; i < 4; i++) {
    const y = 0.5 + i * 0.5;
    g.add(bolt(new THREE.Vector3(-2.0, y, 1.6), new THREE.Vector3(2.0, y, 1.6), 0.02, c, 3 - i * 0.3));
  }
  add(g, mesh(new THREE.PlaneGeometry(4.0, 2.0), light(c, 0.12), 0, 1.25, 1.6));
  burst(g, new THREE.Vector3(0.4, 1.1, 1.55), c, 211, 20, 0.7);
  for (let i = 0; i < 3; i++) { const r = softRing(0.25 + i * 0.2, 0.01, c, 0.7 - i * 0.2); r.rotation.x = Math.PI / 2; r.position.set(0.4, 1.1, 1.55); g.add(r); }
  sparks(g, 213, 30, new THREE.Vector3(0.4, 1.1, 1.4), 0.3, 1.4, c);
  return g;
}
