import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { ALLY_MODELS, type AllyModelId } from './ally/allyModelConfig';
import { buildFallbackAlly } from './ally/allyFallback';
import { CHAGY_HEIGHT } from './chagy';

/**
 * Loads an ally model once, caches it, and never rejects: a missing or broken GLB resolves to a
 * procedural fallback so one bad file cannot blank the game (see requirement G3). Callers clone
 * `scene` with `SkeletonUtils.clone`, which shares geometry (and, unless they replace them,
 * materials) across every clone.
 */
export interface AllyAsset {
  id: AllyModelId;
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  /** `fallback` means the procedural placeholder is in use (no clips; poses are procedural). */
  source: 'glb' | 'fallback';
}

const cache = new Map<AllyModelId, Promise<AllyAsset>>();
let loader: GLTFLoader | null = null;

function getLoader(): GLTFLoader {
  loader ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  return loader;
}

function fallback(id: AllyModelId): AllyAsset {
  return { id, scene: buildFallbackAlly(id, ALLY_MODELS[id].bulk), animations: [], source: 'fallback' };
}

async function load(id: AllyModelId): Promise<AllyAsset> {
  const cfg = ALLY_MODELS[id];
  if (!cfg.url) {
    // optional asset that is simply not in the repository: expected, so not an error
    console.info(`[allies] no ${id} model file present; using the procedural placeholder`);
    return fallback(id);
  }
  try {
    const gltf = await getLoader().loadAsync(cfg.url);
    return { id, scene: gltf.scene, animations: gltf.animations, source: 'glb' };
  } catch (err) {
    console.error(`[allies] failed to load ${id} model; using the procedural placeholder`, err);
    return fallback(id);
  }
}

/**
 * Like `loadAllyAsset`, but gives up waiting after `ms` and resolves to the procedural placeholder,
 * so a stalled download on a slow connection cannot hold the loading screen forever.
 */
export function loadAllyAssetWithin(id: AllyModelId, ms: number): Promise<AllyAsset> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      console.warn(`[allies] ${id} model still loading after ${ms / 1000}s; using the procedural placeholder`);
      resolve(fallback(id));
    }, ms);
    void loadAllyAsset(id).then((a) => { clearTimeout(timer); resolve(a); });
  });
}

export function loadAllyAsset(id: AllyModelId): Promise<AllyAsset> {
  let p = cache.get(id);
  if (!p) {
    p = load(id);
    cache.set(id, p);
  }
  return p;
}

/**
 * Scale and ground offset that stand `asset` at `heightVsChagy` times CHAGY's height with its
 * feet on y = 0. Measured from the template's bounding box, so it works for any export scale.
 */
export function normaliseAlly(asset: AllyAsset): { scale: number; yOffset: number } {
  const box = new THREE.Box3().setFromObject(asset.scene);
  const h = Math.max(box.max.y - box.min.y, 0.001);
  const scale = (CHAGY_HEIGHT * ALLY_MODELS[asset.id].heightVsChagy) / h;
  return { scale, yOffset: -box.min.y * scale };
}

/** Drops cached assets (tests, or a full teardown). Does not dispose geometry other actors use. */
export function clearAllyCache(): void {
  cache.clear();
}
