import * as THREE from 'three';
import { Pass } from 'three/examples/jsm/postprocessing/Pass.js';
// The runtime is an ordinary script that defines a global `effekseer`; it is loaded by URL, on demand,
// so none of it is in the main bundle. (MIT, see src/vendor/effekseer/LICENSE and docs/THIRD_PARTY.md.)
import runtimeJs from '../../vendor/effekseer/effekseer.js?url';
import runtimeWasm from '../../vendor/effekseer/effekseer.wasm?url';

/** Authored effects: `src/assets/vfx/<name>.efkefc` plus its textures. Empty until the owner adds some. */
const AUTHORED = import.meta.glob('../../assets/vfx/**/*', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

/** Maps a path inside an effect (a texture, a model) to the built asset that holds it. */
function redirect(path: string): string {
  const clean = path.replace(/^\.?\//, '');
  for (const [k, url] of Object.entries(AUTHORED)) {
    if (k.endsWith('/' + clean) || k.endsWith(clean)) return url;
  }
  return path;
}

/** Draws the effects into the scene's render target, after the scene and before bloom. */
export class EffekseerPass extends Pass {
  constructor(private readonly camera: THREE.Camera, private readonly backend: EffekseerBackend) {
    super();
    this.needsSwap = false;
  }

  override render(renderer: THREE.WebGLRenderer, _write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget): void {
    if (!this.backend.hasLive()) return;
    renderer.setRenderTarget(this.renderToScreen ? null : read);
    this.backend.draw(this.camera);
    // Effekseer leaves GL state of its own behind: tell three.js to forget what it thought was bound
    renderer.resetState();
  }
}

function loadScript(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof effekseer !== 'undefined') return resolve();
    const s = document.createElement('script');
    s.src = url;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('effekseer.js failed to load'));
    document.head.appendChild(s);
  });
}

export interface BackendOptions {
  /** Particles alive at once, across all effects (the tier's budget). */
  instances: number;
}

/**
 * The Effekseer WebGL runtime, behind the few calls the game needs. Created lazily by `VfxHub`;
 * if anything fails (no WASM, no WebGL2 state, a blocked script), `create` rejects and the hub keeps
 * drawing the built-in cues.
 */
export class EffekseerBackend {
  private readonly effects = new Map<string, effekseer.EffekseerEffect>();
  private readonly handles: effekseer.EffekseerHandle[] = [];
  private lastCount = 0;

  private constructor(private readonly ctx: effekseer.EffekseerContext) {}

  static async create(renderer: THREE.WebGLRenderer, opts: BackendOptions): Promise<EffekseerBackend> {
    await loadScript(runtimeJs);
    await new Promise<void>((ok, bad) => effekseer.initRuntime(runtimeWasm, ok, bad));
    const ctx = effekseer.createContext();
    ctx.init(renderer.getContext() as WebGLRenderingContext, { instanceMaxCount: opts.instances, squareMaxCount: opts.instances * 2 });
    return new EffekseerBackend(ctx);
  }

  /** Loads an authored effect (cached). Resolves false when the file is missing or broken. */
  load(file: string, url?: string): Promise<boolean> {
    if (this.effects.has(file)) return Promise.resolve(true);
    const src = url ?? Object.entries(AUTHORED).find(([k]) => k.endsWith(`/${file}.efkefc`) || k.endsWith(`/${file}.efk`))?.[1];
    if (!src) return Promise.resolve(false);
    return new Promise((resolve) => {
      const eff = this.ctx.loadEffect(src, 1, () => { this.effects.set(file, eff); resolve(true); }, () => resolve(false), redirect);
    });
  }

  has(file: string): boolean {
    return this.effects.has(file);
  }

  play(file: string, x: number, y: number, z: number, scale = 1): boolean {
    const eff = this.effects.get(file);
    if (!eff) return false;
    const h = this.ctx.play(eff, x, y, z);
    if (!h) return false;
    if (scale !== 1) h.setScale(scale, scale, scale);
    this.handles.push(h);
    return true;
  }

  /** Advance by `frames` Effekseer frames (60 a second), already scaled by the world's time scale. */
  update(frames: number): void {
    if (frames > 0) this.ctx.update(frames);
    // handles that have finished report no existence; drop them so the list stays short
    for (let i = this.handles.length - 1; i >= 0; i--) if (!this.handles[i].exists) this.handles.splice(i, 1);
    this.lastCount = Number(this.ctx.getRestInstancesCount());
  }

  hasLive(): boolean {
    return this.handles.length > 0;
  }

  draw(camera: THREE.Camera): void {
    this.ctx.setProjectionMatrix(camera.projectionMatrix.elements as unknown as Float32Array);
    this.ctx.setCameraMatrix(camera.matrixWorldInverse.elements as unknown as Float32Array);
    this.ctx.draw();
  }

  stopAll(): void {
    this.ctx.stopAll();
    this.handles.length = 0;
  }

  stats(): { effects: number; live: number; restInstances: number; updateMs: number; drawMs: number } {
    return { effects: this.effects.size, live: this.handles.length, restInstances: this.lastCount, updateMs: Number(this.ctx.getUpdateTime()), drawMs: Number(this.ctx.getDrawTime()) };
  }

  dispose(): void {
    this.stopAll();
    for (const e of this.effects.values()) this.ctx.releaseEffect(e);
    this.effects.clear();
    effekseer.releaseContext(this.ctx);
  }
}
