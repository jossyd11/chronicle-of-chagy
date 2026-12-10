import * as THREE from 'three';
import { getTerrain } from '../core/terrain';
import { sunState } from '../core/environment/sunState';
import { bandRun, horizonStep, lumaAt, meanAbsDiff, type Img } from './measure';
import { layerOf } from '../render/layers';
import { cloudUniforms } from '../render/clouds';
import { buildRig, FADE_DISTANCES, RIG_AT, type Rig } from './rig';
import type { LabConfig, LabHooks, LabMetrics, LabWeather } from './types';

/** The horizon view stands this far out toward a world edge and looks outward (the edge is at 130). */
const EDGE_STAND = 118;
const SETTLE_FRAMES = 10;

interface Cam { pos: THREE.Vector3; look: THREE.Vector3; up: THREE.Vector3 }

const frames = (n: number): Promise<void> => new Promise((res) => {
  const tick = (k: number): void => { if (k <= 0) res(); else requestAnimationFrame(() => tick(k - 1)); };
  tick(n);
});

/**
 * The Lighting Lab (`?lab`): fixed cameras, fixed times and weathers, a rig of probe objects, and
 * measurements. It drives the real renderer, so what it measures is what players see. Only the
 * sky, ground, trees, props and lights are drawn; characters and enemies are hidden.
 */
export class Lab {
  private rig: Rig | null = null;
  private cam: Cam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0) };
  private last: Img | null = null;
  private readonly canvas2d = document.createElement('canvas');
  private groundY = 0;
  private noGrain = false;
  private dither = true;
  private fadeR: [number, number] = [-1, 0];

  constructor(private readonly h: LabHooks) {
    const scene = h.gr.scene;
    const render = h.gr.render.bind(h.gr);
    h.gr.render = (): void => {
      for (const o of scene.children) o.visible = o === h.stage.group || o === this.rig?.group || (o as THREE.Light).isLight === true || o.name === 'blob-shadows';
      h.stage.group.traverse((o) => { if (o.name === 'edge-curtain') o.visible = !o.userData.labHidden; });
      const c = h.gr.camera;
      c.position.copy(this.cam.pos);
      c.up.copy(this.cam.up);
      c.lookAt(this.cam.look);
      render();
    };
    this.groundY = getTerrain().heightAt(RIG_AT.x, RIG_AT.z);
    this.rig = buildRig(this.groundY);
    scene.add(this.rig.group);
  }

  private setWeather(w: LabWeather): void {
    const d = this.h.debug;
    d.storm(w === 'storm' ? 'peak' : 'clear');
    if (w === 'rain') d.weather(1, 0, 1);
    else if (w === 'dust') d.weather(0, 1, 0);
    else if (w === 'storm') d.weather(0.7, 0.1, 0.8);
    else d.weather(0, 0, 0);
  }

  private rigPoint(x: number, y: number, z: number): THREE.Vector3 {
    return new THREE.Vector3(RIG_AT.x + x, this.groundY + y, RIG_AT.z + z);
  }

  /** The outward axis (+x, -x, +z, -z) closest to the sun's (or moon's) azimuth: the hardest horizon to hide. */
  private edgeAxis(time: number): { x: number; z: number } {
    const d = sunState(time).disc;
    return Math.abs(d[0]) > Math.abs(d[2]) ? { x: Math.sign(d[0]) || 1, z: 0 } : { x: 0, z: Math.sign(d[2]) || 1 };
  }

  private frame(view: LabConfig['view'], time: number): void {
    const up = this.cam.up.set(0, 1, 0);
    if (view === 'rig') {
      this.cam.pos.copy(this.rigPoint(0.4, 1.7, -6));
      this.cam.look.copy(this.rigPoint(0.4, 0.8, 0));
    } else if (view === 'horizon' || view === 'sky') {
      const a = this.edgeAxis(time);
      const gy = getTerrain().heightAt(a.x * EDGE_STAND, a.z * EDGE_STAND);
      this.cam.pos.set(a.x * EDGE_STAND, gy + 2.2, a.z * EDGE_STAND);
      const pitch = view === 'sky' ? (12 * Math.PI) / 180 : 0;
      this.cam.look.copy(this.cam.pos).add(new THREE.Vector3(a.x * Math.cos(pitch), Math.sin(pitch), a.z * Math.cos(pitch)));
    } else if (view === 'shadowFade') {
      // poles stand along the light's own right-hand axis, so each is exactly its distance from the
      // centre of the shadow box; the camera looks straight down with the shadow direction up the screen
      const l = sunState(time).light;
      const hz = Math.hypot(l[0], l[2]) || 1;
      const dir: [number, number] = [-l[0] / hz, -l[2] / hz];
      this.fadeR = [-dir[1], dir[0]];
      this.rig?.fadePoles.forEach((m, i) => m.position.set(this.fadeR[0] * FADE_DISTANCES[i], 1.5, -5 + this.fadeR[1] * FADE_DISTANCES[i]));
      this.cam.pos.copy(this.rigPoint(this.fadeR[0] * 14.75, 45, -5 + this.fadeR[1] * 14.75));
      this.cam.look.copy(this.rigPoint(this.fadeR[0] * 14.75, 0, -5 + this.fadeR[1] * 14.75));
      up.set(dir[0], 0, dir[1]);
    } else if (view === 'terrain') {
      // the Mesa's eastern wall from the open ground beside it
      const gy = this.groundAt(-56, -4);
      this.cam.pos.set(-56, gy + 5, -4);
      this.cam.look.set(-70, gy + 5.5, -4);
    } else if (view === 'canopy') {
      const t = this.nearestTree();
      this.cam.pos.set(t.x, this.groundAt(t.x, t.z) + 28, t.z);
      this.cam.look.set(t.x, this.groundAt(t.x, t.z), t.z);
      up.set(0, 0, 1);
    } else if (view === 'cloud') {
      this.cam.pos.copy(this.rigPoint(0, 45, -5));
      this.cam.look.copy(this.rigPoint(0, 0, -5));
      up.set(0, 0, 1);
    } else if (view === 'shadowFar') {
      this.cam.pos.copy(this.rigPoint(0, 60, -5));
      this.cam.look.copy(this.rigPoint(0, 0, -5));
      up.set(0, 0, 1);
    } else if (view === 'shadow') {
      // 30 m up: the pole is then inside the band where the far cascade still draws small casters (core/shadow/farCascade.ts);
      // the game's own camera is about 22 m from the player
      this.cam.pos.copy(this.rigPoint(0, 30, -5));
      this.cam.look.copy(this.rigPoint(0, 0, -5));
      up.set(0, 0, 1);
    } else {
      this.cam.pos.copy(this.rigPoint(0, 2.2, 8));
      this.cam.look.copy(this.rigPoint(0, 2.2, 12));
    }
  }

  private read(): Img {
    const src = this.h.gr.domElement;
    const c = this.canvas2d;
    c.width = src.width;
    c.height = src.height;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    this.h.gr.render();
    ctx.drawImage(src, 0, 0); // same task as the render: the drawing buffer is still valid
    const d = ctx.getImageData(0, 0, c.width, c.height);
    return { data: d.data, width: d.width, height: d.height };
  }

  /** Shoot one configuration and measure what that view measures. */
  async capture(cfg: LabConfig): Promise<{ jpeg: string; metrics: LabMetrics; width: number; height: number; calls: number }> {
    const h = this.h;
    h.hold();
    h.setQuality(cfg.tier);
    h.gr.finish.setDither(this.dither); // a tier change rebuilds the passes
    h.debug.setTime(cfg.time);
    this.setWeather(cfg.weather);
    this.frame(cfg.view, cfg.time);
    // the player stands at the pole (the shadow box follows him); the fade view's camera is off to one side
    if (cfg.view === 'shadowFade') { const at = this.rigPoint(0, 0, -5); h.debug.teleport(at.x, at.z); } else h.debug.teleport(this.cam.pos.x, this.cam.pos.z);
    const showRig = cfg.view !== 'horizon' && cfg.view !== 'sky';
    // the neon edge-of-world curtain is a deliberate boundary; the horizon and sky views look past it
    const hideCurtain = cfg.view === 'horizon' || cfg.view === 'sky';
    h.stage.group.traverse((o) => { if (o.name === 'edge-curtain') o.userData.labHidden = hideCurtain; });
    this.grain(cfg.view === 'sky' && this.noGrain ? 0 : 1);
    if (this.rig) {
      this.rig.group.visible = showRig;
      this.rig.glow.visible = false;
      this.rig.wall.visible = cfg.view === 'layer';
      if (cfg.view === 'cloud') this.rig.group.visible = false;
      this.rig.pole.visible = cfg.view === 'shadow' || cfg.view === 'shadowFar' || cfg.view === 'shadowFade';
      for (const f of this.rig.fadePoles) f.visible = cfg.view === 'shadowFade';
      // far cascade test: a 3x pole, so its shadow is big enough to measure from 100 m up
      this.rig.pole.scale.setScalar(cfg.view === 'shadowFar' ? 3 : 1);
      if (cfg.view === 'layer') this.rig.glow.visible = true;
    }
    // a bare patch of ground with a decal source on it, to see the tier's decals (none on high)
    h.extraBlobs.length = 0;
    if (cfg.view === 'shadow') h.extraBlobs.push({ x: this.rigPoint(5, 0, -5).x, z: this.rigPoint(5, 0, -5).z, radius: 1.2 });
    await frames(SETTLE_FRAMES);
    h.gr.renderer.info.autoReset = true;
    const img = this.read();
    const calls = h.gr.renderer.info.render.calls;
    this.last = { data: new Uint8ClampedArray(img.data), width: img.width, height: img.height };
    const metrics: LabMetrics = {};
    if (cfg.view === 'horizon') metrics.horizonStep = horizonStep(img, Math.floor(img.height / 2));
    else if (cfg.view === 'sky') metrics.bandRun = bandRun(img, 40, 20, img.width - 40, Math.floor(img.height * 0.62));
    else if (cfg.view === 'shadow') { metrics.shadow = this.shadowCheck(img, cfg); metrics.blob = this.blobCheck(img, cfg); }
    else if (cfg.view === 'shadowFar') metrics.shadow = this.shadowCheck(img, cfg);
    else if (cfg.view === 'terrain') metrics.terrain = this.terrainCheck(img);
    else if (cfg.view === 'canopy') metrics.canopy = this.canopyCheck(cfg);
    else if (cfg.view === 'cloud') metrics.cloud = this.cloudCheck(img, cfg)
    else if (cfg.view === 'shadowFade') metrics.fade = this.fadeCheck(img, cfg);
    else if (cfg.view === 'layer') metrics.layerLeak = this.layerCheck(img);
    const jpeg = this.canvas2d.toDataURL('image/jpeg', 0.72);
    return { jpeg, metrics, width: img.width, height: img.height, calls };
  }

  private shadowCheck(img: Img, cfg: LabConfig): NonNullable<LabMetrics['shadow']> {
    const sun = sunState(cfg.time);
    const base = { expectedDir: [0, 0] as [number, number], expectedLen: 0, ratioAlong: 1, ratioOpposite: 1, ok: true };
    if (cfg.tier === 'low') return { ...base, skipped: 'low tier has no shadow map' };
    if (cfg.view === 'shadowFar' && cfg.tier !== 'high') return { ...base, skipped: 'only the high tier has a far cascade' };
    if (sun.moon > 0.05 || sun.sunElevation < 6) return { ...base, skipped: 'sun too low or moon is the key light' };
    const l = this.h.stage.sunState.light;
    const horiz = Math.hypot(l[0], l[2]);
    const len = (3 * this.rig!.pole.scale.y * horiz) / Math.max(0.05, l[1]);
    const dir: [number, number] = [-l[0] / horiz, -l[2] / horiz];
    const cam = this.h.gr.camera;
    cam.updateMatrixWorld();
    // the same frame without the pole: dividing by it cancels the ground's own texture and lighting
    const pole = this.rig!.pole;
    pole.visible = false;
    const without = this.read();
    pole.visible = true;
    // mean luma of a 7x7 patch at a ground point, in rig-local metres; the pole stands at (0, -5)
    const patch = (im: Img, wx: number, wz: number): number => {
      const v = this.rigPoint(wx, 0, wz).project(cam);
      const cx = ((v.x + 1) / 2) * im.width;
      const cy = ((1 - v.y) / 2) * im.height;
      let sum = 0;
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) sum += lumaAt(im, cx + dx, cy + dy);
      return sum / 49;
    };
    const ratio = (d: [number, number], t: number): number => patch(img, d[0] * len * t, -5 + d[1] * len * t) / Math.max(1e-3, patch(without, d[0] * len * t, -5 + d[1] * len * t));
    const perp: [number, number] = [-dir[1], dir[0]];
    const inside = (ratio(dir, 0.35) + ratio(dir, 0.6)) / 2;
    const off = [ratio([-dir[0], -dir[1]], 0.5), ratio(perp, 0.5), ratio([-perp[0], -perp[1]], 0.5), ratio(dir, 1.4)];
    const dev = Math.max(...off.map((r) => Math.abs(r - 1)));
    return { expectedDir: dir, expectedLen: len, ratioAlong: inside, ratioOpposite: dev, ok: inside < 0.97 && inside < Math.min(...off) - 0.03 && dev < 0.06 };
  }

  /** Terrain detail on and off in the same frame: it must add texture without shifting the colour. */
  private terrainCheck(img: Img): NonNullable<LabMetrics['terrain']> {
    const stats = (im: Img): { mean: number; grad: number } => {
      let s = 0, g = 0, n = 0;
      for (let y = 1; y < im.height - 1; y += 2) {
        for (let x = 1; x < im.width - 1; x += 2) {
          const l = lumaAt(im, x, y);
          s += l; g += Math.abs(l - lumaAt(im, x + 1, y)) + Math.abs(l - lumaAt(im, x, y + 1)); n++;
        }
      }
      return { mean: s / n, grad: g / n };
    };
    const detail = this.h.stage.terrainMeshes.detail.uniforms.uDetailAmt;
    const amt = detail.value;
    const on = stats(img);
    detail.value = 0;
    const off = stats(this.read());
    detail.value = amt;
    const ratio = on.mean / Math.max(1e-3, off.mean);
    const contrast = on.grad / Math.max(1e-4, off.grad);
    return { ratio, contrast, ok: amt > 0 && ratio > 0.92 && ratio < 1.08 && contrast > 1.03 };
  }

  /** What `?safe` switched off: the sky environment, cascades, terrain detail, cloud shadows. */
  safeState(): { detail: number; environment: boolean; cascades: boolean; cloud: number } {
    return {
      detail: this.h.stage.terrainMeshes.detail.uniforms.uDetailAmt.value,
      environment: !!this.h.gr.scene.environment,
      cascades: !!this.h.gr.scene.getObjectByName('sun-cascades'),
      cloud: cloudUniforms.uCloud.value.w,
    };
  }

  private groundAt(x: number, z: number): number {
    return getTerrain().heightAt(x, z);
  }

  /** The tree nearest the rig that is big enough to read from above. */
  private nearestTree(): { x: number; z: number; scale: number } {
    let best = { x: RIG_AT.x, z: RIG_AT.z, scale: 1 };
    let bd = Infinity;
    for (const t of this.h.stage.treeSpots) {
      if (t.scale < 0.9) continue;
      const d = Math.hypot(t.x - RIG_AT.x, t.z - RIG_AT.z);
      if (d < bd) { bd = d; best = t; }
    }
    return best;
  }

  /** The canopy must throw a shadow on the ground beside the tree: compare with the canopies switched off. */
  private canopyCheck(cfg: LabConfig): NonNullable<LabMetrics['canopy']> {
    const sun = sunState(cfg.time);
    if (cfg.tier !== 'high' || sun.moon > 0.05 || sun.sunElevation < 6) return { ratio: 1, ok: true, skipped: 'high tier, sun up only' };
    const l = this.h.stage.sunState.light;
    const horiz = Math.hypot(l[0], l[2]) || 1;
    const dir: [number, number] = [-l[0] / horiz, -l[2] / horiz];
    // a tree can stand beside a building or in a fogged corner, so look at the six nearest big ones
    // and keep the clearest result: the claim is that canopies cast, not that every tree is visible from above
    const trees = this.h.stage.treeSpots.filter((t) => t.scale >= 0.9).map((t) => ({ t, d: Math.hypot(t.x - RIG_AT.x, t.z - RIG_AT.z) })).sort((a, b) => a.d - b.d).slice(0, 6).map((x) => x.t);
    let best = 1;
    for (const tree of trees) {
      const gy = this.groundAt(tree.x, tree.z);
      this.cam.pos.set(tree.x, gy + 28, tree.z);
      this.cam.look.set(tree.x, gy, tree.z);
      this.cam.up.set(0, 0, 1);
      const len = (4.5 * tree.scale * horiz) / Math.max(0.05, l[1]);
      const spots = [0.5, 0.7, 0.9].map((t) => new THREE.Vector3(tree.x + dir[0] * len * t, gy, tree.z + dir[1] * len * t));
      const cam = this.h.gr.camera;
      const patch = (im: Img): number => {
        let sum = 0;
        for (const p of spots) {
          const v = p.clone().project(cam);
          const cx = ((v.x + 1) / 2) * im.width;
          const cy = ((1 - v.y) / 2) * im.height;
          for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) sum += lumaAt(im, cx + dx, cy + dy);
        }
        return sum / (spots.length * 49);
      };
      this.h.stage.setCanopyShadows(true);
      const on = this.read();
      cam.updateMatrixWorld();
      const withCanopy = patch(on);
      this.h.stage.setCanopyShadows(false);
      const without = patch(this.read());
      this.h.stage.setCanopyShadows(true);
      best = Math.min(best, withCanopy / Math.max(1e-3, without));
    }
    return { ratio: best, ok: best < 0.96 };
  }

  /** Ground luma with the cloud shadows over without them, in the same frame. Only checked by day. */
  private cloudCheck(img: Img, cfg: LabConfig): NonNullable<LabMetrics['cloud']> {
    const mean = (im: Img): number => { let s = 0; for (let y = 0; y < im.height; y += 3) for (let x = 0; x < im.width; x += 3) s += lumaAt(im, x, y); return s / (Math.ceil(im.height / 3) * Math.ceil(im.width / 3)); };
    const day = sunState(cfg.time).moon < 0.05 && sunState(cfg.time).sunElevation > 6;
    const u = cloudUniforms.uCloud.value;
    const w = u.w;
    const withClouds = mean(img);
    u.w = 0;
    const without = mean(this.read());
    u.w = w;
    const ratio = withClouds / Math.max(1e-3, without);
    return { ratio, ok: day ? ratio < 0.985 && ratio > 0.6 : ratio > 0.995 };
  }

  /** The decal source at rig-local (5, -5) must darken bare ground on the tiers that have decals. */
  private blobCheck(img: Img, cfg: LabConfig): NonNullable<LabMetrics['blob']> {
    const cam = this.h.gr.camera;
    cam.updateMatrixWorld();
    const mesh = this.h.gr.scene.getObjectByName('blob-shadows');
    const v = this.rigPoint(5, 0, -5).project(cam);
    const cx = ((v.x + 1) / 2) * img.width;
    const cy = ((1 - v.y) / 2) * img.height;
    const at = (im: Img): number => { let s = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) s += lumaAt(im, cx + dx, cy + dy); return s / 25; };
    const withBlob = at(img);
    if (mesh) mesh.visible = false;
    // the wrapper shows the decals again next frame; hide for this one read by clearing the sources
    const keep = this.h.extraBlobs.splice(0);
    const saved = (mesh as THREE.InstancedMesh | null)?.count ?? 0;
    if (mesh) (mesh as THREE.InstancedMesh).count = 0;
    const without = at(this.read());
    if (mesh) (mesh as THREE.InstancedMesh).count = saved;
    this.h.extraBlobs.push(...keep);
    const ratio = withBlob / Math.max(1e-3, without);
    const expected = cfg.tier !== 'high';
    return { ratio, expected, ok: expected ? ratio < 0.9 : ratio > 0.98 };
  }

  /** Poles at growing distance from the player: the shadows must fade toward the edge of the map, not end in a line. */
  private fadeCheck(img: Img, cfg: LabConfig): NonNullable<LabMetrics['fade']> {
    const out = { distances: [...FADE_DISTANCES] as number[], ratios: [] as number[], ok: true };
    const sun = sunState(cfg.time);
    if (cfg.tier !== 'medium' || sun.moon > 0.05 || sun.sunElevation < 6) return out;
    const rig = this.rig!;
    const l = this.h.stage.sunState.light;
    const horiz = Math.hypot(l[0], l[2]);
    const len = (3 * horiz) / Math.max(0.05, l[1]);
    const dir: [number, number] = [-l[0] / horiz, -l[2] / horiz];
    const cam = this.h.gr.camera;
    cam.updateMatrixWorld();
    rig.pole.visible = false;
    for (const f of rig.fadePoles) f.visible = false;
    const without = this.read();
    for (const f of rig.fadePoles) f.visible = true;
    const patch = (im: Img, wx: number, wz: number): number => {
      const v = this.rigPoint(wx, 0, wz).project(cam);
      const cx = ((v.x + 1) / 2) * im.width;
      const cy = ((1 - v.y) / 2) * im.height;
      let sum = 0;
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) sum += lumaAt(im, cx + dx, cy + dy);
      return sum / 49;
    };
    for (const d of FADE_DISTANCES) {
      const at = (t: number): number => patch(img, this.fadeR[0] * d + dir[0] * len * t, -5 + this.fadeR[1] * d + dir[1] * len * t) / Math.max(1e-3, patch(without, this.fadeR[0] * d + dir[0] * len * t, -5 + this.fadeR[1] * d + dir[1] * len * t));
      out.ratios.push((at(0.35) + at(0.6)) / 2);
    }
    // darkest near the player, then rising: allow a little noise between neighbours, but no step
    const r = out.ratios;
    const half = r.length >> 1;
    const avg = (a: number[]): number => a.reduce((x, y) => x + y, 0) / a.length;
    const rises = avg(r.slice(half)) > avg(r.slice(0, half)) + 0.04 && r.every((v, i) => i === 0 || v >= r[i - 1] - 0.06);
    const biggestStep = Math.max(...r.map((v, i) => (i === 0 ? 0 : Math.abs(v - r[i - 1]))));
    out.ok = r[0] < 0.96 && r[r.length - 1] > 0.97 && rises && biggestStep < 0.3;
    return out;
  }

  /** Render with and without the additive glow; the wall in front must hide it completely. */
  private layerCheck(withGlow: Img): number {
    const rig = this.rig!;
    const rect = (a: Img, b: Img): number => {
      const w = a.width, hh = a.height;
      const crop = (i: Img): Img => {
        const x0 = Math.floor(w * 0.35), x1 = Math.floor(w * 0.65), y0 = Math.floor(hh * 0.35), y1 = Math.floor(hh * 0.65);
        const out = new Uint8ClampedArray((x1 - x0) * (y1 - y0) * 4);
        let o = 0;
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const s = (y * w + x) * 4; out.set(i.data.subarray(s, s + 4), o); o += 4; }
        return { data: out, width: x1 - x0, height: y1 - y0 };
      };
      return meanAbsDiff(crop(a), crop(b));
    };
    rig.glow.visible = false;
    const without = this.read();
    const leak = rect(withGlow, without);
    // positive control: with the wall gone the same glow must show, or the check proves nothing
    rig.wall.visible = false;
    rig.glow.visible = true;
    const open = this.read();
    const control = rect(open, without);
    rig.wall.visible = true;
    rig.glow.visible = true;
    return control < 0.01 ? Number.NaN : leak;
  }

  /** Compare the last capture with a stored picture (a data URL); mean absolute difference, 0..1. */
  async compareWith(golden: string): Promise<number> {
    if (!this.last) return 1;
    const im = new Image();
    im.src = golden;
    await im.decode();
    const c = document.createElement('canvas');
    c.width = im.naturalWidth;
    c.height = im.naturalHeight;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(im, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height);
    return meanAbsDiff(this.last, { data: d.data, width: d.width, height: d.height });
  }

  /** Static scan of every material in the scene for layer-rule violations. */
  audit(): { total: number; additiveWritesDepth: string[]; transparentWritesDepth: string[]; renderOrders: Record<string, number>; layers: Record<string, number>; offTable: string[] } {
    const out = { total: 0, additiveWritesDepth: [] as string[], transparentWritesDepth: [] as string[], renderOrders: {} as Record<string, number>, layers: {} as Record<string, number>, offTable: [] as string[] };
    this.h.gr.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (!m || o === this.rig?.group) return;
      for (const mat of Array.isArray(m) ? m : [m]) {
        out.total++;
        const key = String(o.renderOrder);
        out.renderOrders[key] = (out.renderOrders[key] ?? 0) + 1;
        const name = `${o.name || o.type}/${mat.name || mat.type}`;
        const layer = layerOf(o.renderOrder);
        out.layers[layer] = (out.layers[layer] ?? 0) + 1;
        if (layer === 'UNKNOWN') out.offTable.push(`${name}@${o.renderOrder}`);
        if (mat.blending === THREE.AdditiveBlending && mat.depthWrite) out.additiveWritesDepth.push(name);
        else if (mat.transparent && mat.depthWrite && mat.alphaTest === 0) out.transparentWritesDepth.push(name);
      }
    });
    return out;
  }

  private grain(k: number): void {
    (this.h.gr.haunt.uniforms.uGrain as { value: number }).value = k;
  }

  /** Banding test mode: film grain off, so only the finishing pass's dither can hide steps. */
  setGrainOff(off: boolean): void {
    this.noGrain = off;
  }

  /** The finishing pass's dither amount: on by default; the Lab turns it off to measure banding. */
  setDither(on: boolean): void {
    this.dither = on;
    this.h.gr.finish.setDither(on);
  }
}

export function installLab(h: LabHooks): Lab {
  const lab = new Lab(h);
  (window as unknown as { __lab: Lab }).__lab = lab;
  return lab;
}
