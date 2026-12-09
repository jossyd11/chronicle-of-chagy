import * as THREE from 'three';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { OutputShader } from 'three/examples/jsm/shaders/OutputShader.js';
import { BLUE_NOISE_SIZE, blueNoiseTile } from './blueNoiseTile';

let tileTexture: THREE.DataTexture | null = null;

/** One shared 64 x 64 blue-noise texture (never disposed: it is 4 kB and every rebuild reuses it). */
function noiseTexture(): THREE.DataTexture {
  if (!tileTexture) {
    tileTexture = new THREE.DataTexture(blueNoiseTile(), BLUE_NOISE_SIZE, BLUE_NOISE_SIZE, THREE.RedFormat, THREE.UnsignedByteType);
    tileTexture.wrapS = tileTexture.wrapT = THREE.RepeatWrapping;
    tileTexture.magFilter = tileTexture.minFilter = THREE.NearestFilter;
    tileTexture.needsUpdate = true;
  }
  return tileTexture;
}

/**
 * The finishing pass: tone mapping and the sRGB encode (what `OutputPass` does) followed by
 * blue-noise dithering, last of all, on every tier. The dither is a triangular-distribution
 * offset of one 8-bit level, taken from a blue-noise tile that shifts a little every frame, so
 * smooth gradients (the sky, fog, bloom falloff) lose their visible steps without showing a pattern.
 *
 * Order of the whole chain (docs/LAYERS.md): scene, bloom, haunt grade (debt, grain, vignette),
 * then this pass. It must stay last: dithering has to happen after the 8-bit encode.
 */
export class FinishPass extends OutputPass {
  private frame = 0;

  constructor() {
    super();
    const u = this.uniforms as Record<string, THREE.IUniform>;
    u.tNoise = { value: noiseTexture() };
    u.uDither = { value: 1 };
    u.uOffset = { value: new THREE.Vector2() };
    const src = OutputShader.fragmentShader;
    const end = src.lastIndexOf('}');
    const body = src.slice(0, end) +
      `
			// blue-noise dither, after the sRGB encode: triangular distribution, one 8-bit level
			float n = texture2D( tNoise, ( gl_FragCoord.xy + uOffset ) / ${BLUE_NOISE_SIZE.toFixed(1)} ).r * 2.0 - 1.0;
			float tri = sign( n ) * ( 1.0 - sqrt( max( 0.0, 1.0 - abs( n ) ) ) );
			gl_FragColor.rgb += tri * uDither / 255.0;

		}`;
    (this.material as THREE.RawShaderMaterial).fragmentShader = body.replace('varying vec2 vUv;', 'varying vec2 vUv;\n\t\tuniform sampler2D tNoise;\n\t\tuniform float uDither;\n\t\tuniform vec2 uOffset;');
    this.material.needsUpdate = true;
  }

  /** Off only for measurements (the Lighting Lab); the shipped game always dithers. */
  setDither(on: boolean): void {
    (this.uniforms as Record<string, THREE.IUniform>).uDither.value = on ? 1 : 0;
  }

  override render(...args: Parameters<OutputPass['render']>): void {
    // a new offset each frame (a low-discrepancy step), so the pattern never sits still
    this.frame = (this.frame + 1) | 0;
    const off = (this.uniforms as Record<string, THREE.IUniform>).uOffset.value as THREE.Vector2;
    off.set((this.frame * 37) % BLUE_NOISE_SIZE, (this.frame * 23) % BLUE_NOISE_SIZE);
    super.render(...args);
  }
}
