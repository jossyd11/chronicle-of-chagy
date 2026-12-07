import * as THREE from 'three';
import { addOcclusionFade } from './occlusionFade';
import type { Layout } from '../core/map';
import { CAMPUS, COAST_X, LAIR, WORLD_HALF } from '../core/map';
import { Rng } from '../core/rng';
import { makeGlassMaterial } from './glass';
import { PortalDisc } from './rift';
import { groundY } from '../core/terrain';

const CHUNK = 64;
const DRAW_RANGE = 96;

interface Item {
  x: number;
  y: number;
  z: number;
  rot: number;
  sx: number;
  sy: number;
  sz: number;
  color?: THREE.Color;
}

/**
 * Instanced props grouped into 64 m chunks. Each chunk is its own InstancedMesh, so the
 * renderer culls whole chunks against the camera and we hide the ones far outside the fog.
 */
class Chunked {
  private readonly meshes: { mesh: THREE.InstancedMesh; cx: number; cz: number }[] = [];

  constructor(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, items: Item[], opts: { cast?: boolean; receive?: boolean } = {}) {
    const groups = new Map<string, Item[]>();
    for (const it of items) {
      const k = `${Math.floor((it.x + WORLD_HALF + 40) / CHUNK)},${Math.floor((it.z + WORLD_HALF + 40) / CHUNK)}`;
      const g = groups.get(k);
      if (g) g.push(it);
      else groups.set(k, [it]);
    }
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    for (const list of groups.values()) {
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      let sx = 0;
      let sz = 0;
      list.forEach((it, i) => {
        q.setFromAxisAngle(up, it.rot);
        m.compose(p.set(it.x, it.y, it.z), q, s.set(it.sx, it.sy, it.sz));
        mesh.setMatrixAt(i, m);
        if (it.color) mesh.setColorAt(i, it.color);
        sx += it.x;
        sz += it.z;
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = !!opts.cast;
      mesh.receiveShadow = !!opts.receive;
      mesh.computeBoundingSphere();
      parent.add(mesh);
      this.meshes.push({ mesh, cx: sx / list.length, cz: sz / list.length });
    }
  }

  update(px: number, pz: number): void {
    for (const c of this.meshes) {
      const bs = c.mesh.boundingSphere;
      const r = bs ? bs.radius : CHUNK;
      const cx = bs ? bs.center.x : c.cx;
      const cz = bs ? bs.center.z : c.cz;
      c.mesh.visible = Math.hypot(cx - px, cz - pz) - r < DRAW_RANGE;
    }
  }
}

/**
 * Everything solid that fills the open world: ruin pillars, baobabs, rocks, glass buildings,
 * street lamps, neon signs, the campus's crashed time machine and the coast's frozen waves.
 */
export class WorldProps {
  readonly group = new THREE.Group();
  /** Rune materials so the stage can recolour them with the Time Debt. */
  readonly runeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x19e3c9).multiplyScalar(2) });
  private readonly chunks: Chunked[] = [];
  private readonly signMat: THREE.MeshBasicMaterial;
  private readonly lampMat: THREE.MeshBasicMaterial;
  private readonly lampGlow: THREE.MeshBasicMaterial;
  private readonly machineMat: THREE.MeshBasicMaterial;
  /** The time machine's portal: the rifts' own shader, standing in its ring. */
  private readonly machinePortal: PortalDisc;
  private readonly floaters: { mesh: THREE.Mesh; x: number; y: number; z: number; ph: number }[] = [];
  private readonly crystalMat: THREE.MeshStandardMaterial;

  constructor(layout: Layout) {
    const rng = new Rng(77);
    const stone = addOcclusionFade(new THREE.MeshStandardMaterial({ color: 0x6a5a4c, roughness: 0.92, metalness: 0.05, flatShading: true }));
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, items: Item[], opts?: { cast?: boolean; receive?: boolean }): void => {
      if (items.length) this.chunks.push(new Chunked(this.group, geo, mat, items, opts));
    };

    // ---- ruin pillars: column, cap and a glowing rune ----
    const col = new THREE.CylinderGeometry(0.82, 1, 1, 10);
    col.translate(0, 0.5, 0);
    const cap = new THREE.BoxGeometry(2.3, 0.35, 2.3);
    const rune = new THREE.BoxGeometry(0.1, 1, 0.06);
    rune.translate(0, 0.5, 0);
    const pCol: Item[] = [];
    const pCap: Item[] = [];
    const pRune: Item[] = [];
    for (const c of layout.pillars) {
      const h = 3 + rng.next() * 1.6;
      pCol.push({ x: c.x, y: 0, z: c.z, rot: 0, sx: c.r, sy: h, sz: c.r });
      pCap.push({ x: c.x + 0.1, y: h + 0.1, z: c.z, rot: rng.next() * 3, sx: c.r, sy: 1, sz: c.r });
      pRune.push({ x: c.x, y: 0, z: c.z + c.r * 0.86, rot: 0, sx: 1, sy: h * 0.7, sz: 1 });
    }
    add(col, stone, pCol, { cast: true, receive: true });
    add(cap, stone, pCap, { cast: true });
    add(rune, this.runeMat, pRune);

    // Baobabs used to be a simple instanced trunk-cylinder-plus-canopy-icosahedron pair here.
    // They are now built by trees.ts (real bottle-trunk geometry, wind sway, player push) and
    // added directly by Stage, which owns the Grass/wind field they share. See Stage's
    // constructor for the `createForest`/`scatterPlacements` call using `layout.baobabs`.

    // ---- flowering trees: slim trunk, a rounded green canopy, and a scatter of blossom
    //      puffs tucked into the foliage. Canopy and blossoms are white-base materials so
    //      InstancedMesh per-instance colour (below) gives the true hue per tree. ----
    const bloomTrunkMat = addOcclusionFade(new THREE.MeshStandardMaterial({ color: 0x5a4330, roughness: 1 }));
    const bloomCanopyMat = addOcclusionFade(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, flatShading: true }));
    const blossomMat = addOcclusionFade(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, flatShading: true }));
    const BLOSSOM_HUE: Record<string, THREE.Color> = {
      pink: new THREE.Color(0xff8fc6),
      yellow: new THREE.Color(0xffd84d),
      purple: new THREE.Color(0xb27aff),
    };
    const CANOPY_GREEN = new THREE.Color(0x3f7d3a);
    const bloomTrunk = new THREE.CylinderGeometry(0.28, 0.42, 1, 8);
    bloomTrunk.translate(0, 0.5, 0);
    const bloomCanopy = new THREE.IcosahedronGeometry(1, 1);
    const blossomPuff = new THREE.IcosahedronGeometry(1, 0);
    const trunkItems: Item[] = [];
    const canopyItems: Item[] = [];
    const blossomItems: Item[] = [];
    // a few fixed offsets around the canopy, scaled with the tree, so blossoms read as
    // clusters nestled in the foliage rather than a ring floating around it
    const BLOSSOM_OFFSETS: [number, number, number][] = [
      [0.95, 0.35, 0], [-0.8, 0.1, 0.55], [0.1, 0.5, -0.9], [-0.35, -0.2, 0.85], [0.6, -0.1, -0.7],
    ];
    for (const t of layout.flowerTrees) {
      const trunkH = 3.4 * t.s;
      const canopyY = trunkH + 1.1 * t.s;
      trunkItems.push({ x: t.x, y: 0, z: t.z, rot: t.rot, sx: 1 * t.s, sy: trunkH, sz: 1 * t.s });
      canopyItems.push({ x: t.x, y: canopyY, z: t.z, rot: t.rot, sx: 1.9 * t.s, sy: 1.6 * t.s, sz: 1.9 * t.s, color: CANOPY_GREEN });
      const hue = BLOSSOM_HUE[t.color];
      for (const [ox, oy, oz] of BLOSSOM_OFFSETS) {
        blossomItems.push({
          x: t.x + ox * 1.7 * t.s, y: canopyY + oy * 1.4 * t.s, z: t.z + oz * 1.7 * t.s,
          rot: t.rot, sx: 0.42 * t.s, sy: 0.42 * t.s, sz: 0.42 * t.s, color: hue,
        });
      }
    }
    add(bloomTrunk, bloomTrunkMat, trunkItems, { cast: true, receive: true });
    add(bloomCanopy, bloomCanopyMat, canopyItems, { cast: true });
    add(blossomPuff, blossomMat, blossomItems, { cast: false });

    // ---- rocks ----
    const rock = new THREE.DodecahedronGeometry(1, 0);
    add(rock, stone, layout.rocks.map((r) => ({ x: r.x, y: 0.25 * r.s, z: r.z, rot: r.rot, sx: r.s, sy: r.s * 0.62, sz: r.s * 0.85 })), { cast: true, receive: true });

    // ---- glass buildings ----
    // the Mesa's cliff walls are also pushed into layout.buildings (for the same box collider),
    // so skip them here and give them a rock face instead, below.
    const cliffKeys = new Set(layout.cliffs.map((c) => `${c.x.toFixed(2)},${c.z.toFixed(2)}`));
    const box = new THREE.BoxGeometry(1, 1, 1);
    box.translate(0, 0.5, 0);
    const glassBuildings = layout.buildings.filter((b) => !cliffKeys.has(`${b.x.toFixed(2)},${b.z.toFixed(2)}`));
    add(box, makeGlassMaterial({ windows: true, transparent: false }), glassBuildings.map((b) => ({ x: b.x, y: 0, z: b.z, rot: b.rot, sx: b.hw * 2, sy: b.h, sz: b.hd * 2 })));

    // ---- the Mesa's cliff ring: sheer sandstone walls, striated and sun-baked ----
    // pale sandstone, lit well above the dark savanna dirt so a sheer wall reads as a wall
    // even from near-top-down, with a warm sunset-coloured emissive rim to sell "cliff face"
    const cliffMat = new THREE.MeshStandardMaterial({ color: 0xcaa876, emissive: 0x6b4420, emissiveIntensity: 0.35, roughness: 0.92, flatShading: true });
    add(box, cliffMat, layout.cliffs.map((c) => ({ x: c.x, y: 0, z: c.z, rot: c.rot, sx: c.hw * 2, sy: c.h, sz: c.hd * 2 })), { cast: true, receive: true });

    // ---- desert dunes: long low ridges, a lighter sand-coloured mound sunk slightly into
    //      the ground so it reads as a rise rather than a floating rock ----
    const duneMat = new THREE.MeshStandardMaterial({ color: 0xcf9f5e, emissive: 0x4a3012, emissiveIntensity: 0.25, roughness: 1, flatShading: true });
    const dune = new THREE.SphereGeometry(1, 10, 6);
    add(dune, duneMat, layout.dunes.map((d) => ({ x: d.x, y: -0.4 * d.s, z: d.z, rot: d.rot, sx: d.len * d.s, sy: 1.1 * d.s, sz: 3.2 * d.s })), { cast: true, receive: true });

    // ---- the Rustworks: storage tanks, pipe runs and bare girders ----
    const rustMat = addOcclusionFade(new THREE.MeshStandardMaterial({ color: 0x8a5a32, emissive: 0x5a2c10, emissiveIntensity: 0.3, roughness: 0.8, metalness: 0.5, flatShading: true }));
    const girderMat = addOcclusionFade(new THREE.MeshStandardMaterial({ color: 0x4a443a, emissive: 0x19e3c9, emissiveIntensity: 0.05, roughness: 0.7, metalness: 0.6, flatShading: true }));
    const tankGeo = new THREE.CylinderGeometry(1, 1, 1, 14);
    const pipeGeo = new THREE.CylinderGeometry(1, 1, 1, 8);
    const girderGeo = new THREE.BoxGeometry(1, 1, 1);
    girderGeo.translate(0, 0.5, 0);
    const tanks = layout.industrialProps.filter((p) => p.kind === 'tank');
    const pipes = layout.industrialProps.filter((p) => p.kind === 'pipe');
    const girders = layout.industrialProps.filter((p) => p.kind === 'girder');
    add(tankGeo, rustMat, tanks.map((t) => ({ x: t.x, y: 2.8 * t.s, z: t.z, rot: t.rot, sx: 1.8 * t.s, sy: 5.6 * t.s, sz: 1.8 * t.s })), { cast: true, receive: true });
    add(pipeGeo, girderMat, pipes.map((t) => ({ x: t.x, y: 1.1 * t.s, z: t.z, rot: Math.PI / 2, sx: 0.5 * t.s, sy: 5.5 * t.s, sz: 0.5 * t.s })), { cast: true });
    add(girderGeo, girderMat, girders.map((t) => ({ x: t.x, y: 0, z: t.z, rot: t.rot, sx: 0.4 * t.s, sy: 3 + 2 * t.s, sz: 0.4 * t.s })), { cast: true, receive: true });

    // ---- neon signs on building faces (blaze at night) ----
    this.signMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const plane = new THREE.PlaneGeometry(1, 1);
    const neon = [0xff2d9a, 0x19e3c9, 0xffb347, 0x7a5cff, 0xff3b5c];
    const signs: Item[] = [];
    for (const b of layout.buildings) {
      if (b.h < 14 || !rng.chance(0.8)) continue;
      const side = rng.chance(0.5) ? 1 : -1;
      const w = rng.range(2.4, 5);
      signs.push({ x: b.x + side * (b.hw + 0.06), y: rng.range(3.4, Math.min(9, b.h - 2)), z: b.z + rng.range(-b.hd * 0.5, b.hd * 0.5), rot: Math.PI / 2, sx: w, sy: rng.range(0.9, 2.2), sz: 1, color: new THREE.Color(rng.pick(neon)).multiplyScalar(1.6) });
    }
    add(plane, this.signMat, signs);

    // ---- street lamps ----
    this.lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.8, 0.5).multiplyScalar(1.2) });
    this.lampGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.75, 0.4), transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false });
    const pole = new THREE.CylinderGeometry(0.07, 0.1, 1, 6);
    pole.translate(0, 0.5, 0);
    const head = new THREE.SphereGeometry(0.28, 8, 6);
    const glow = new THREE.SphereGeometry(1.6, 10, 8);
    add(pole, stone, layout.lamps.map((l) => ({ x: l.x, y: 0, z: l.z, rot: 0, sx: 1, sy: 4.6, sz: 1 })));
    add(head, this.lampMat, layout.lamps.map((l) => ({ x: l.x, y: 4.7, z: l.z, rot: 0, sx: 1, sy: 1, sz: 1 })));
    add(glow, this.lampGlow, layout.lamps.map((l) => ({ x: l.x, y: 4.7, z: l.z, rot: 0, sx: 1, sy: 1, sz: 1 })));

    // ---- the campus: a crashed time machine, half buried and still humming ----
    this.machineMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x19e3c9).multiplyScalar(1.8) });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(7, 0.55, 10, 40), this.machineMat);
    // seated on the terrain (half buried in it), not at a fixed height
    const mx = CAMPUS.x - 30;
    const mz = CAMPUS.z + 8;
    ring.position.set(mx, groundY(mx, mz) + 3.2, mz);
    ring.rotation.set(0.5, 0.4, 0.2);
    this.machinePortal = new PortalDisc(6.3, 3.1);
    ring.add(this.machinePortal.mesh);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(4.6, 0.32, 8, 32), this.machineMat);
    ring2.position.copy(ring.position);
    ring2.rotation.set(0.9, -0.3, 0.5);
    const hull = new THREE.Mesh(new THREE.IcosahedronGeometry(2.4, 1), new THREE.MeshStandardMaterial({ color: 0x3a3f4a, metalness: 0.7, roughness: 0.4, flatShading: true }));
    hull.position.copy(ring.position);
    hull.castShadow = true;
    this.group.add(ring, ring2, hull);

    // ---- the coast: frozen waves and wreckage hanging in the air ----
    this.crystalMat = new THREE.MeshStandardMaterial({ color: 0x9fe8ff, emissive: 0x2a8fb0, emissiveIntensity: 0.55, roughness: 0.15, metalness: 0.1, flatShading: true, transparent: true, opacity: 0.82 });
    const spike = new THREE.ConeGeometry(1, 1, 5);
    spike.translate(0, 0.5, 0);
    const waves: Item[] = [];
    for (let i = 0; i < 70; i++) {
      const x = rng.range(COAST_X + 6, WORLD_HALF - 2);
      const z = rng.range(-WORLD_HALF + 8, WORLD_HALF - 8);
      if (Math.hypot(x - LAIR.x, z - LAIR.z) < 12) continue;
      const h = rng.range(2.5, 9);
      waves.push({ x, y: 0, z, rot: rng.next() * 6, sx: rng.range(1, 2.4), sy: h, sz: rng.range(1, 2.4) });
    }
    add(spike, this.crystalMat, waves, { cast: true });
    const junk = new THREE.BoxGeometry(1, 1, 1);
    const junkMat = addOcclusionFade(new THREE.MeshStandardMaterial({ color: 0x444a55, metalness: 0.6, roughness: 0.5, flatShading: true }));
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(junk, junkMat);
      const s = rng.range(0.6, 2.2);
      m.scale.set(s * 1.5, s * 0.5, s);
      const x = rng.range(COAST_X + 4, WORLD_HALF - 4);
      const z = rng.range(-WORLD_HALF + 10, WORLD_HALF - 10);
      const y = rng.range(2, 7);
      m.position.set(x, y, z);
      m.rotation.set(rng.next(), rng.next() * 6, rng.next());
      this.group.add(m);
      this.floaters.push({ mesh: m, x, y, z, ph: rng.next() * 6 });
    }
  }

  /** Per frame: hide far chunks, light the night and drift the frozen wreckage. */
  update(px: number, pz: number, time: number, night: number, rune: THREE.Color): void {
    for (const c of this.chunks) c.update(px, pz);
    this.signMat.opacity = 0.16 + night * 0.7;
    this.lampMat.color.setRGB(1.0, 0.8, 0.5).multiplyScalar(0.7 + night * 2.2);
    this.lampGlow.opacity = 0.04 + night * 0.22;
    this.runeMat.color.copy(rune).multiplyScalar(1.6 + 0.2 * Math.sin(time * 3));
    this.machineMat.color.setRGB(0.1, 0.89, 0.79).multiplyScalar(1.4 + 0.5 * Math.sin(time * 1.7) + night * 1.2);
    this.machinePortal.update(time, 0.85 + 0.15 * Math.sin(time * 1.7));
    this.crystalMat.emissiveIntensity = 0.4 + night * 0.9;
    for (const f of this.floaters) {
      if (Math.abs(f.x - px) > 80 || Math.abs(f.z - pz) > 80) continue;
      f.mesh.position.y = f.y + Math.sin(time * 0.5 + f.ph) * 0.35;
      f.mesh.rotation.y += 0.0015;
    }
  }
}
