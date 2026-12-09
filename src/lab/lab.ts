import * as THREE from 'three';
import { getTerrain } from '../core/terrain';
import { sunState } from '../core/environment/sunState';
import { bandRun, horizonStep, lumaAt, meanAbsDiff, type Img } from './measure';
import { layerOf } from '../render/layers';
import { buildRig, RIG_AT, type Rig } from './rig';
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

  constructor(private readonly h: LabHooks) {
    const scene = h.gr.scene;
    const render = h.gr.render.bind(h.gr);
    h.gr.render = (): void => {
      for (const o of scene.children) o.visible = o === h.stage.group || o === this.rig?.group;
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
    } else if (view === 'shadow') {
      this.cam.pos.copy(this.rigPoint(0, 40, -5));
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
    h.debug.teleport(this.cam.pos.x, this.cam.pos.z);
    const showRig = cfg.view !== 'horizon' && cfg.view !== 'sky';
    // the neon edge-of-world curtain is a deliberate boundary; the horizon and sky views look past it
    const hideCurtain = cfg.view === 'horizon' || cfg.view === 'sky';
    h.stage.group.traverse((o) => { if (o.name === 'edge-curtain') o.userData.labHidden = hideCurtain; });
    this.grain(cfg.view === 'sky' && this.noGrain ? 0 : 1);
    if (this.rig) {
      this.rig.group.visible = showRig;
      this.rig.glow.visible = false;
      this.rig.wall.visible = cfg.view === 'layer';
      this.rig.pole.visible = cfg.view === 'shadow';
      if (cfg.view === 'layer') this.rig.glow.visible = true;
    }
    await frames(SETTLE_FRAMES);
    h.gr.renderer.info.autoReset = true;
    const img = this.read();
    const calls = h.gr.renderer.info.render.calls;
    this.last = { data: new Uint8ClampedArray(img.data), width: img.width, height: img.height };
    const metrics: LabMetrics = {};
    if (cfg.view === 'horizon') metrics.horizonStep = horizonStep(img, Math.floor(img.height / 2));
    else if (cfg.view === 'sky') metrics.bandRun = bandRun(img, 40, 20, img.width - 40, Math.floor(img.height * 0.62));
    else if (cfg.view === 'shadow') metrics.shadow = this.shadowCheck(img, cfg);
    else if (cfg.view === 'layer') metrics.layerLeak = this.layerCheck(img);
    const jpeg = this.canvas2d.toDataURL('image/jpeg', 0.72);
    return { jpeg, metrics, width: img.width, height: img.height, calls };
  }

  private shadowCheck(img: Img, cfg: LabConfig): NonNullable<LabMetrics['shadow']> {
    const sun = sunState(cfg.time);
    const base = { expectedDir: [0, 0] as [number, number], expectedLen: 0, ratioAlong: 1, ratioOpposite: 1, ok: true };
    if (cfg.tier === 'low') return { ...base, skipped: 'low tier has no shadow map' };
    if (sun.moon > 0.05 || sun.sunElevation < 6) return { ...base, skipped: 'sun too low or moon is the key light' };
    const l = this.h.stage.sunState.light;
    const horiz = Math.hypot(l[0], l[2]);
    const len = (3 * horiz) / Math.max(0.05, l[1]);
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
    return { expectedDir: dir, expectedLen: len, ratioAlong: inside, ratioOpposite: dev, ok: inside < 0.96 && inside < Math.min(...off) - 0.03 && dev < 0.06 };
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
