import * as THREE from 'three';
import { DETAIL_LAYERS, detailTile, meanOfRgba, type DetailLayer } from '../../core/noise/detailNoise';
import { SAFE_MODE } from '../flags';

/** Pixels per side of every layer. Real textures are resized to this. */
export const DETAIL_SIZE = 256;

/** Detail strength by tier (0 turns the layer off); `?safe` forces 0. */
export const DETAIL_AMOUNT = { high: 0.9, medium: 0.75, low: 0.5 } as const;

/** Textures the owner drops in `src/assets/terrain/<layer>.webp` (or .png, .jpg). None ships yet. */
const REAL = import.meta.glob('../../assets/terrain/*.{webp,png,jpg}', { query: '?url', import: 'default' }) as Record<string, () => Promise<string>>;

/**
 * The terrain's detail texture array: one 256 x 256 layer each for soil, sand, rock and snow.
 * It starts neutral (every pixel at the mean, so the terrain looks exactly as before), fills
 * with procedural placeholders on the first idle moment after start, and then swaps in any real
 * Material Maker texture that was dropped in the assets folder. The shader multiplies the
 * terrain colour by `texel / layer mean`, so detail never changes the overall colour.
 */
export class DetailArray {
  readonly texture: THREE.DataArrayTexture;
  readonly uniforms = {
    uDetail: { value: null as THREE.DataArrayTexture | null },
    uDetailMean: { value: DETAIL_LAYERS.map(() => new THREE.Vector3(1, 1, 1)) },
    uDetailAmt: { value: 0 },
  };
  private amount: number = DETAIL_AMOUNT.high;
  private ready = false;
  private disposed = false;

  constructor() {
    const data = new Uint8Array(DETAIL_SIZE * DETAIL_SIZE * 4 * DETAIL_LAYERS.length).fill(128);
    this.texture = new THREE.DataArrayTexture(data, DETAIL_SIZE, DETAIL_SIZE, DETAIL_LAYERS.length);
    this.texture.format = THREE.RGBAFormat;
    this.texture.type = THREE.UnsignedByteType;
    this.texture.wrapS = this.texture.wrapT = THREE.RepeatWrapping;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = true;
    this.texture.anisotropy = 4;
    this.texture.needsUpdate = true;
    this.uniforms.uDetail.value = this.texture;
  }

  /** Fill the placeholders, then look for real textures. Call once, after the first frame. */
  start(): void {
    if (this.ready || this.disposed || SAFE_MODE) return;
    this.ready = true;
    const run = (): void => {
      if (this.disposed) return;
      DETAIL_LAYERS.forEach((layer, i) => {
        const t = detailTile(layer, DETAIL_SIZE);
        this.write(i, t.rgba, t.mean);
      });
      this.applyAmount();
      void this.loadReal();
    };
    const ric = (globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
    if (ric) ric(run, { timeout: 2000 });
    else setTimeout(run, 50);
  }

  private write(layer: number, rgba: Uint8Array, mean: [number, number, number]): void {
    (this.texture.image.data as Uint8Array).set(rgba, layer * DETAIL_SIZE * DETAIL_SIZE * 4);
    this.texture.addLayerUpdate(layer);
    this.texture.needsUpdate = true;
    this.uniforms.uDetailMean.value[layer].set(mean[0], mean[1], mean[2]);
  }

  private async loadReal(): Promise<void> {
    for (const [path, load] of Object.entries(REAL)) {
      const name = path.slice(path.lastIndexOf('/') + 1).replace(/\.\w+$/, '') as DetailLayer;
      const layer = DETAIL_LAYERS.indexOf(name);
      if (layer < 0) continue;
      try {
        const blob = await (await fetch(await load())).blob();
        const bmp = await createImageBitmap(blob, { resizeWidth: DETAIL_SIZE, resizeHeight: DETAIL_SIZE, resizeQuality: 'high' });
        const c = document.createElement('canvas');
        c.width = c.height = DETAIL_SIZE;
        const ctx = c.getContext('2d', { willReadFrequently: true })!;
        ctx.drawImage(bmp, 0, 0);
        const px = ctx.getImageData(0, 0, DETAIL_SIZE, DETAIL_SIZE).data;
        if (this.disposed) return;
        this.write(layer, new Uint8Array(px.buffer.slice(0)), meanOfRgba(px));
      } catch {
        // a bad file keeps the placeholder for that layer; the terrain never goes blank
      }
    }
  }

  /** The tier's strength; takes effect once the placeholders are in. */
  setTier(tier: keyof typeof DETAIL_AMOUNT): void {
    this.amount = SAFE_MODE ? 0 : DETAIL_AMOUNT[tier];
    this.applyAmount();
  }

  private applyAmount(): void {
    this.uniforms.uDetailAmt.value = this.ready ? this.amount : 0;
  }

  dispose(): void {
    this.disposed = true;
    this.texture.dispose();
  }
}

/** GLSL for the terrain shader: layer weights from slope, snow and sand, planar sampling on flat ground, triplanar on cliffs. */
export const DETAIL_GLSL = /* glsl */ `
  uniform highp sampler2DArray uDetail;
  uniform vec3 uDetailMean[4];
  uniform float uDetailAmt;
  varying vec3 vWN;
  vec3 detailSample(vec3 uvw) { return texture(uDetail, uvw).rgb / uDetailMean[int(uvw.z + 0.5)]; }
  // soil, sand, rock, snow weights -> one detail multiplier around 1.0
  vec3 terrainDetail(vec3 wp, float steep, float snow, float sand) {
    float wRock = smoothstep(0.35, 0.8, steep);
    float wSnow = clamp(snow, 0.0, 1.0);
    float wSand = clamp(sand, 0.0, 1.0) * (1.0 - wRock);
    float wSoil = max(0.0, 1.0 - wRock - wSnow - wSand);
    vec3 d = vec3(0.0);
    d += wSoil * detailSample(vec3(wp.xz * 0.37, 0.0));
    d += wSand * detailSample(vec3(wp.xz * 0.21, 1.0));
    d += wSnow * detailSample(vec3(wp.xz * 0.3, 3.0));
    if (wRock > 0.001) {
      // triplanar: the face that looks most at each axis supplies that axis' projection
      vec3 n = pow(abs(normalize(vWN)), vec3(4.0));
      n /= n.x + n.y + n.z + 1e-4;
      vec3 r = detailSample(vec3(wp.zy * 0.22, 2.0)) * n.x + detailSample(vec3(wp.xz * 0.22, 2.0)) * n.y + detailSample(vec3(wp.xy * 0.22, 2.0)) * n.z;
      d += wRock * r;
    }
    float w = wSoil + wSand + wSnow + wRock;
    return mix(vec3(1.0), d / max(w, 1e-3), uDetailAmt);
  }
`;
