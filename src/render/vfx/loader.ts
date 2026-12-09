import type * as THREE from 'three';
import type { EffekseerBackend, EffekseerPass } from './effekseerBackend';

/** The only place the Effekseer runtime is imported: a separate chunk, fetched when first needed. */
export async function loadEffekseer(
  renderer: THREE.WebGLRenderer,
  camera: THREE.Camera,
  instances: number,
): Promise<{ backend: EffekseerBackend; pass: EffekseerPass }> {
  const m = await import('./effekseerBackend');
  const backend = await m.EffekseerBackend.create(renderer, { instances });
  return { backend, pass: new m.EffekseerPass(camera, backend) };
}
