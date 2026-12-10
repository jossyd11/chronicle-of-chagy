import * as THREE from 'three';
import { castsInFarCascade } from '../core/shadow/farCascade';

/**
 * Leaves small casters out of the far shadow cascade (policy in core/shadow/farCascade.ts).
 *
 * three.js asks each mesh `intersectsFrustum(frustum)` once per shadow cascade, with that cascade's own
 * frustum, and skips the mesh when it answers no. So answering no for the far cascade's frustum only is a
 * clean way to drop it from that one pass without touching the near cascade or the main view (which pass
 * their own frustums). The patch is installed only while the cascades are on (high tier, not `?safe`) and
 * removed when they go off, so medium and low never run it.
 */
let installed = false;
let farFrustum: THREE.Frustum | null = null;
let viewCamera: THREE.Camera | null = null;
let original: ((this: THREE.Mesh, f: THREE.Frustum) => boolean) | null = null;
/** Counters for the probes: far-cascade tests answered no, and kept. */
export const farCascadeStats = { skipped: 0, kept: 0 };

function patched(this: THREE.Mesh, f: THREE.Frustum): boolean {
  if (f === farFrustum) {
    const g = this.geometry;
    let radius = -1;
    // the mesh's own radius, or for an instanced set the radius of one instance (its geometry)
    if (g.boundingSphere === null) g.computeBoundingSphere();
    if (g.boundingSphere) radius = g.boundingSphere.radius * this.matrixWorld.getMaxScaleOnAxis();
    let distance = 0;
    if (viewCamera) {
      const e = this.matrixWorld.elements;
      const p = viewCamera.position;
      distance = Math.max(0, Math.hypot(e[12] - p.x, e[13] - p.y, e[14] - p.z) - Math.max(0, radius));
    }
    const keep = castsInFarCascade({
      distance,
      skinned: (this as THREE.SkinnedMesh).isSkinnedMesh === true,
      instanced: (this as THREE.InstancedMesh).isInstancedMesh === true,
      radius,
      optOut: this.userData.farShadow === false,
    });
    if (!keep) { farCascadeStats.skipped++; return false; }
    farCascadeStats.kept++;
  }
  return original!.call(this, f);
}

/** Turn the far-cascade filter on for this cascade frustum, or off with null. */
export function setFarCascadeFrustum(f: THREE.Frustum | null, camera: THREE.Camera | null = null): void {
  farFrustum = f;
  viewCamera = camera;
  if (f && !installed) {
    original = THREE.Mesh.prototype.intersectsFrustum as typeof original;
    THREE.Mesh.prototype.intersectsFrustum = patched as typeof THREE.Mesh.prototype.intersectsFrustum;
    installed = true;
  } else if (!f && installed) {
    THREE.Mesh.prototype.intersectsFrustum = original as typeof THREE.Mesh.prototype.intersectsFrustum;
    installed = false;
  }
}
