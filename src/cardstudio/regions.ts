import * as THREE from 'three';
import { glow, metal, rng } from './props';
import { bolt, light, ring } from './fx';

/**
 * Landmarks for the region cards: one recognisable set piece per region, built from primitives behind the character the card is about.
 * They are card-art proposals (the game has no scenes for most of these regions yet), recorded as such in the cards' todos.
 * Everything is seeded; the character stands at the origin facing +Z and the landmark sits behind and to the sides (negative Z).
 */
const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh => {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
};
const add = (g: THREE.Object3D, ...o: THREE.Object3D[]): THREE.Group => { for (const x of o) g.add(x); return g as THREE.Group; };

function motes(g: THREE.Group, seed: number, n: number, color: number, spread: number, height: number, z = -2): void {
  const r = rng(seed);
  for (let i = 0; i < n; i++) g.add(mesh(new THREE.OctahedronGeometry(0.02 + r() * 0.035, 0), glow(i % 4 ? color : 0xffffff, 3.2), (r() - 0.5) * spread, 0.2 + r() * height, z + (r() - 0.5) * spread * 0.6));
}

/** Biochemical Campus: glass culture tanks of glowing green fluid, joined by pipes. */
function campus(): THREE.Group {
  const g = new THREE.Group();
  const c = 0x5dffb0;
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xbfffe6, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0, clearcoat: 1, depthWrite: false });
  const steel = metal(0x39414f, 0.35, 0.85);
  [-3.2, -1.1, 1.2, 3.3].forEach((x, i) => {
    const h = 2.6 + (i % 2) * 0.8;
    add(g,
      mesh(new THREE.CylinderGeometry(0.62, 0.62, h, 28, 1, true), glass, x, h / 2 + 0.2, -3.6 - (i % 2) * 0.8),
      mesh(new THREE.CylinderGeometry(0.56, 0.56, h * 0.78, 28), glow(c, 0.9 + i * 0.25), x, h * 0.39 + 0.25, -3.6 - (i % 2) * 0.8),
      mesh(new THREE.CylinderGeometry(0.72, 0.8, 0.22, 28), steel, x, 0.11, -3.6 - (i % 2) * 0.8),
      mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.16, 28), steel, x, h + 0.28, -3.6 - (i % 2) * 0.8));
    const r = rng(300 + i);
    for (let b = 0; b < 9; b++) g.add(mesh(new THREE.SphereGeometry(0.03 + r() * 0.04, 8, 6), glow(0xffffff, 3), x + (r() - 0.5) * 0.7, 0.5 + r() * h * 0.7, -3.6 - (i % 2) * 0.8 + (r() - 0.5) * 0.4));
  });
  const pipe = new THREE.CatmullRomCurve3([new THREE.Vector3(-3.2, 3.0, -3.6), new THREE.Vector3(-1.5, 3.6, -4.2), new THREE.Vector3(1.2, 3.0, -4.4), new THREE.Vector3(3.3, 3.4, -3.6)]);
  g.add(mesh(new THREE.TubeGeometry(pipe, 40, 0.06, 8), steel));
  g.add(mesh(new THREE.TubeGeometry(pipe, 40, 0.018, 6), glow(c, 3)));
  motes(g, 311, 40, c, 9, 3.5, -3.5);
  return g;
}

/** Golden Savanna: a caravan wagon on the plain, mesa on the horizon and tall grass. */
function savanna(): THREE.Group {
  const g = new THREE.Group();
  const wood = metal(0x6b4a2a, 0.8, 0.1);
  const cloth = metal(0xd9a54a, 0.9, 0.0);
  add(g,
    mesh(new THREE.BoxGeometry(2.2, 0.12, 1.2), wood, -2.6, 0.75, -3.4),
    mesh(new THREE.BoxGeometry(2.0, 0.9, 1.0), wood, -2.6, 1.3, -3.4),
    mesh(new THREE.CylinderGeometry(0.62, 0.62, 2.1, 16, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), cloth, -2.6, 1.8, -3.4));
  for (const [dx, dz] of [[-0.8, 0.62], [0.8, 0.62], [-0.8, -0.62], [0.8, -0.62]]) g.add(mesh(new THREE.TorusGeometry(0.42, 0.07, 8, 24), wood, -2.6 + dx, 0.45, -3.4 + dz));
  g.add(mesh(new THREE.SphereGeometry(0.12, 12, 8), glow(0xffc060, 4), -1.4, 2.1, -3.4)); // lantern
  const mesa = metal(0x8a5a3a, 0.9, 0.0);
  add(g, mesh(new THREE.CylinderGeometry(1.6, 2.4, 1.8, 7), mesa, 3.6, 0.9, -7.5), mesh(new THREE.CylinderGeometry(1.1, 1.5, 1.2, 7), mesa, 5.8, 0.6, -8.2));
  const r = rng(321);
  for (let i = 0; i < 70; i++) {
    const x = (r() - 0.5) * 10, z = -1.5 - r() * 5;
    const m = mesh(new THREE.ConeGeometry(0.025, 0.5 + r() * 0.6, 4), metal(0xc89b3c, 0.9, 0), x, 0.3, z);
    m.rotation.z = (r() - 0.5) * 0.4;
    g.add(m);
  }
  motes(g, 323, 30, 0xffd27a, 9, 2.5, -3);
  return g;
}

/** Burrow Labs: a round tunnel mouth ringed with violet lamps, terminals inside. */
function burrow(): THREE.Group {
  const g = new THREE.Group();
  const v = 0xb24ae0;
  const rock = metal(0x2a2236, 0.85, 0.1);
  for (let i = 0; i < 5; i++) {
    const r = 3.1 - i * 0.42;
    add(g, mesh(new THREE.TorusGeometry(r, 0.16 + i * 0.01, 10, 64), i % 2 ? rock : metal(0x433a55, 0.5, 0.6), 0, 2.2, -3.0 - i * 0.9), mesh(new THREE.TorusGeometry(r - 0.2, 0.025, 8, 64), glow(v, 2.2 + i * 0.5), 0, 2.2, -3.0 - i * 0.9 + 0.02));
  }
  g.add(mesh(new THREE.CircleGeometry(1.2, 40), glow(0xff9aef, 1.1), 0, 2.2, -7.4));
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.add(mesh(new THREE.SphereGeometry(0.07, 10, 8), glow(0xffd2ff, 5), Math.cos(a) * 3.3, 2.2 + Math.sin(a) * 3.3, -2.9));
  }
  g.add(mesh(new THREE.PlaneGeometry(9, 5.5), light(v, 0.07), 0, 2.2, -2.8));
  motes(g, 331, 34, v, 7, 4.5, -3.2);
  return g;
}

/** Acorn Spire: a tall acorn-shaped tower, its cap ringed with spiralling lights. */
function acornSpire(): THREE.Group {
  const g = new THREE.Group();
  const gold = 0xffc060;
  const body = metal(0x7a5230, 0.5, 0.5);
  add(g,
    mesh(new THREE.SphereGeometry(1.5, 32, 24, 0, Math.PI * 2, Math.PI * 0.35, Math.PI * 0.65), body, 0, 2.6, -4.6),
    mesh(new THREE.SphereGeometry(1.62, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.42), metal(0x3c2a1c, 0.7, 0.3), 0, 3.0, -4.6),
    mesh(new THREE.CylinderGeometry(0.1, 0.18, 1.0, 10), body, 0, 4.9, -4.6),
    mesh(new THREE.CylinderGeometry(1.6, 2.4, 1.1, 24), metal(0x2b2f3a, 0.45, 0.7), 0, 0.55, -4.6),
    mesh(new THREE.SphereGeometry(0.16, 14, 10), glow(gold, 6), 0, 5.5, -4.6));
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 60; i++) { const t = i / 60; pts.push(new THREE.Vector3(Math.cos(t * 18) * (1.7 - t * 0.4), 0.9 + t * 4.2, -4.6 + Math.sin(t * 18) * (1.7 - t * 0.4))); }
  const curve = new THREE.CatmullRomCurve3(pts);
  g.add(mesh(new THREE.TubeGeometry(curve, 160, 0.02, 6), glow(gold, 3.6)));
  g.add(mesh(new THREE.TubeGeometry(curve, 160, 0.08, 8), light(gold, 0.2)));
  motes(g, 341, 36, gold, 7, 5.5, -4.2);
  return g;
}

/** Mercenary Row: a street of contract gates and stacked crates, banner lights over the road. */
function mercRow(): THREE.Group {
  const g = new THREE.Group();
  const c = 0xffc14d;
  const dark = metal(0x2a2f3a, 0.45, 0.75);
  [-3.6, -1.2, 1.2, 3.6].forEach((x, i) => {
    add(g, mesh(new THREE.BoxGeometry(0.34, 3.0 + (i % 2) * 0.5, 0.34), dark, x, 1.5, -3.8), mesh(new THREE.BoxGeometry(0.4, 0.12, 0.4), glow(c, 3.2), x, 3.1 + (i % 2) * 0.5, -3.8));
  });
  g.add(bolt(new THREE.Vector3(-3.6, 3.0, -3.8), new THREE.Vector3(3.6, 3.0, -3.8), 0.03, c, 3));
  g.add(mesh(new THREE.BoxGeometry(5.6, 0.7, 0.06), glow(c, 0.9), 0, 2.55, -3.82));
  const r = rng(351);
  for (let i = 0; i < 9; i++) {
    const m = mesh(new THREE.BoxGeometry(0.7, 0.7, 0.7), metal(0x4a3f2c, 0.7, 0.3), -5 + (i % 5) * 0.8 + (i > 4 ? 0.4 : 0), 0.35 + (i > 4 ? 0.7 : 0), -2.6 - r() * 0.4);
    m.rotation.y = (r() - 0.5) * 0.4;
    g.add(m);
  }
  motes(g, 353, 26, c, 9, 3.2, -3);
  return g;
}

/** Paradox Market: stalls under floating clock rings, each stall mirrored upside down above itself. */
function paradoxMarket(): THREE.Group {
  const g = new THREE.Group();
  const c = 0xb18cff;
  const awn = [0xe6538a, 0x4da3ff, 0xffc060];
  [-3.4, 0, 3.4].forEach((x, i) => {
    for (const flip of [1, -1]) {
      const y0 = flip > 0 ? 0 : 5.4;
      const s = new THREE.Group();
      s.position.set(x, y0, -3.8 - (i % 2) * 0.8);
      s.scale.y = flip;
      add(s, mesh(new THREE.BoxGeometry(1.8, 0.9, 0.9), metal(0x3a3340, 0.6, 0.4), 0, 0.45, 0), mesh(new THREE.BoxGeometry(2.1, 0.12, 1.2), glow(awn[i], 1.4), 0, 2.0, 0), mesh(new THREE.BoxGeometry(0.06, 2.0, 0.06), metal(0x7a7f88, 0.4, 0.8), -0.95, 1.0, 0.5), mesh(new THREE.BoxGeometry(0.06, 2.0, 0.06), metal(0x7a7f88, 0.4, 0.8), 0.95, 1.0, 0.5));
      g.add(s);
    }
    const r = ring(0.75, 0.02, c, 3);
    r.rotation.z = Math.PI / 2; r.rotation.y = 0.3;
    r.position.set(x, 2.7, -3.8 - (i % 2) * 0.8);
    g.add(r);
    g.add(mesh(new THREE.BoxGeometry(0.03, 0.55, 0.03), glow(0xffffff, 4), x, 2.7, -3.8 - (i % 2) * 0.8));
  });
  motes(g, 361, 40, c, 9, 5.2, -3.5);
  return g;
}

/** Singularity Fields: a dark sphere with a lensed accretion ring and debris caught in orbit. */
function singularity(): THREE.Group {
  const g = new THREE.Group();
  const c = 0xb18cff;
  const centre = new THREE.Vector3(0, 2.6, -4.6);
  g.add(mesh(new THREE.SphereGeometry(0.85, 40, 28), new THREE.MeshBasicMaterial({ color: 0x000000 }), centre.x, centre.y, centre.z));
  for (let i = 0; i < 4; i++) {
    const t = mesh(new THREE.TorusGeometry(1.25 + i * 0.4, 0.05 - i * 0.008, 12, 120), glow(i === 0 ? 0xffe0c8 : c, 3.2 - i * 0.5), centre.x, centre.y, centre.z);
    t.rotation.set(1.15, 0.2, i * 0.15);
    g.add(t);
  }
  const lens = mesh(new THREE.TorusGeometry(1.0, 0.04, 10, 100), glow(0xffffff, 5), centre.x, centre.y, centre.z);
  g.add(lens);
  const r = rng(371);
  for (let i = 0; i < 40; i++) {
    const a = r() * Math.PI * 2, d = 1.6 + r() * 2.8, s = 0.04 + r() * 0.12;
    const m = mesh(new THREE.BoxGeometry(s, s * (0.5 + r()), s), metal(0x2f2740, 0.6, 0.4), centre.x + Math.cos(a) * d, centre.y + Math.sin(a) * d * 0.35, centre.z + Math.sin(a) * d * 0.8);
    m.rotation.set(r() * 6, r() * 6, r() * 6);
    g.add(m);
  }
  motes(g, 373, 40, c, 9, 5, -4);
  return g;
}

/** Fractured Coast: shelf ground split by a glowing seam, broken pillars and a bright sea behind. */
function coast(): THREE.Group {
  const g = new THREE.Group();
  const c = 0xffa060;
  const rock = metal(0x4a4f5c, 0.85, 0.1);
  for (let i = 0; i < 7; i++) {
    const w = 1.1 + (i % 3) * 0.5;
    const m = mesh(new THREE.BoxGeometry(w, 0.3 + (i % 2) * 0.2, 1.4), rock, -4.2 + i * 1.4, 0.15 + (i % 3) * 0.12, -3.3 - Math.abs(i - 3) * 0.2);
    m.rotation.set(0.05 * (i - 3), 0.12 * (i - 3), 0.06 * (i % 2 ? 1 : -1));
    g.add(m);
  }
  g.add(mesh(new THREE.BoxGeometry(9, 0.04, 0.12), glow(c, 3.4), 0, 0.28, -3.2));
  g.add(mesh(new THREE.PlaneGeometry(9, 0.9), light(c, 0.25), 0, 0.6, -3.2));
  [-3, -0.6, 2.4].forEach((x, i) => {
    const h = 2.2 - i * 0.5;
    const col = mesh(new THREE.CylinderGeometry(0.28, 0.34, h, 10), metal(0x6a6f7a, 0.7, 0.2), x, h / 2 + 0.3, -4.4);
    col.rotation.z = (i - 1) * 0.08;
    add(g, col, mesh(new THREE.CylinderGeometry(0.2, 0.28, 0.3, 10), glow(c, 1.5), x, h + 0.4, -4.4));
  });
  g.add(mesh(new THREE.PlaneGeometry(14, 3).rotateX(-Math.PI / 2), glow(0x2a6fa0, 0.5), 0, 0.02, -8));
  motes(g, 381, 30, c, 9, 3.2, -3.5);
  return g;
}

/** Glass Highway: an elevated road of lit lanes receding between glass pylons. */
function highway(): THREE.Group {
  const g = new THREE.Group();
  const c = 0x6ff7ff;
  g.add(mesh(new THREE.BoxGeometry(3.4, 0.14, 12), metal(0x1e2430, 0.3, 0.85), 0, 0.07, -8));
  for (const x of [-1.1, 1.1]) g.add(mesh(new THREE.BoxGeometry(0.05, 0.02, 12), glow(c, 2.4), x, 0.16, -8));
  for (let i = 0; i < 9; i++) {
    const z = -2.2 - i * 1.3;
    g.add(mesh(new THREE.BoxGeometry(0.5, 0.02, 0.35), glow(0xffffff, 3), 0, 0.16, z));
    for (const s of [-1, 1]) {
      const h = 2.6 - i * 0.14;
      add(g, mesh(new THREE.BoxGeometry(0.1, h, 0.1), new THREE.MeshPhysicalMaterial({ color: 0xbfefff, transparent: true, opacity: 0.4, roughness: 0.05, depthWrite: false }), s * 1.85, h / 2, z), mesh(new THREE.SphereGeometry(0.09, 10, 8), glow(c, 5), s * 1.85, h + 0.05, z));
    }
  }
  g.add(mesh(new THREE.PlaneGeometry(10, 5), light(c, 0.05), 0, 2.2, -6));
  motes(g, 391, 36, c, 9, 3.5, -5);
  return g;
}

/** MARU Foundry: smokestacks, a furnace mouth, and the MARU sigil hung over it. */
function foundry(): THREE.Group {
  const g = new THREE.Group();
  const c = 0xff5a3c;
  const iron = metal(0x2b2a30, 0.55, 0.7);
  [-3.4, -1.6, 3.2].forEach((x, i) => {
    const h = 5 - i * 0.7;
    add(g, mesh(new THREE.CylinderGeometry(0.4, 0.55, h, 14), iron, x, h / 2, -5 - (i % 2)), mesh(new THREE.TorusGeometry(0.42, 0.05, 8, 24).rotateX(Math.PI / 2), glow(c, 2.4), x, h, -5 - (i % 2)), mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.35, 14), glow(0xff9a3c, 2.6), x, h + 0.12, -5 - (i % 2)));
  });
  add(g, mesh(new THREE.BoxGeometry(3.4, 2.4, 1.2), iron, 0.9, 1.2, -4.6), mesh(new THREE.BoxGeometry(2.2, 1.4, 0.1), glow(0xff8a3c, 3.4), 0.9, 1.1, -3.98));
  const sig = mesh(new THREE.OctahedronGeometry(0.8, 0).scale(0.7, 1.4, 0.7), metal(0x120a10, 0.25, 0.9), 0.9, 4.0, -4.2);
  g.add(sig);
  const halo = ring(1.05, 0.03, c, 3.6); halo.rotation.x = Math.PI / 2 - 0.4; halo.position.set(0.9, 4.0, -4.2); g.add(halo);
  motes(g, 401, 50, 0xff8a3c, 9, 5.5, -3.5);
  return g;
}

/** Ancient Ruins: broken arches and columns with a faint glyph circle on the ground. */
function ruins(): THREE.Group {
  const g = new THREE.Group();
  const c = 0x7affc0;
  const stone = metal(0x7a705c, 0.9, 0.05);
  [-3.4, 3.4].forEach((x, i) => {
    add(g, mesh(new THREE.CylinderGeometry(0.4, 0.46, 3.2 - i * 0.9, 12), stone, x, (3.2 - i * 0.9) / 2, -4.2), mesh(new THREE.BoxGeometry(1.0, 0.25, 1.0), stone, x, 3.3 - i * 0.9, -4.2));
  });
  const arch = mesh(new THREE.TorusGeometry(3.4, 0.28, 10, 40, Math.PI * 0.55), stone, 0, 3.3, -4.2);
  arch.rotation.z = Math.PI * 0.45;
  g.add(arch);
  const gl = ring(2.2, 0.02, c, 3); gl.position.set(0, 0.04, -2.6); g.add(gl);
  const gl2 = ring(1.6, 0.012, c, 2.2); gl2.position.set(0, 0.04, -2.6); g.add(gl2);
  const r = rng(411);
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    g.add(mesh(new THREE.BoxGeometry(0.05, 0.01, 0.16 + (i % 3) * 0.05), glow(c, 3.2), Math.cos(a) * 1.9, 0.045, -2.6 + Math.sin(a) * 1.9).rotateY(-a));
  }
  for (let i = 0; i < 12; i++) { const s = 0.1 + r() * 0.2; const m = mesh(new THREE.BoxGeometry(s, s * 0.7, s), stone, (r() - 0.5) * 8, s * 0.35, -2 - r() * 3); m.rotation.y = r() * 3; g.add(m); }
  motes(g, 413, 30, c, 9, 3.2, -3.5);
  return g;
}

/** The Knot: a great glowing torus knot over a ring of broken ground, with shards falling through it. */
function knot(): THREE.Group {
  const g = new THREE.Group();
  const c = 0xb18cff;
  const k = new THREE.TorusKnotGeometry(1.5, 0.18, 220, 20, 2, 3);
  g.add(mesh(k, glow(c, 1.1), 0, 3.3, -4.4));
  g.add(mesh(new THREE.TorusKnotGeometry(1.5, 0.42, 160, 12, 2, 3), light(c, 0.12), 0, 3.3, -4.4));
  g.add(mesh(new THREE.TorusKnotGeometry(1.5, 0.05, 220, 8, 2, 3), glow(0xe6dcff, 2.4), 0, 3.3, -4.4));
  const r = rng(421);
  for (let i = 0; i < 28; i++) {
    const m = mesh(new THREE.TetrahedronGeometry(0.06 + r() * 0.14), glow(i % 3 ? c : 0xffffff, 2.6), (r() - 0.5) * 5, 0.3 + r() * 5, -4.4 + (r() - 0.5) * 2.4);
    m.rotation.set(r() * 6, r() * 6, r() * 6);
    g.add(m);
  }
  const base = ring(2.6, 0.04, c, 3); base.position.set(0, 0.04, -4.4); g.add(base);
  motes(g, 423, 36, c, 9, 5.5, -4);
  return g;
}

export const REGION_LANDMARKS: Record<string, () => THREE.Group> = {
  'biochemical-campus': campus,
  'golden-savanna': savanna,
  'burrow-labs': burrow,
  'acorn-spire': acornSpire,
  'mercenary-row': mercRow,
  'paradox-market': paradoxMarket,
  'singularity-fields': singularity,
  'fractured-coast': coast,
  'glass-highway': highway,
  'maru-foundry': foundry,
  'ancient-ruins': ruins,
  'the-knot': knot,
};
