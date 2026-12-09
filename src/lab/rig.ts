import * as THREE from 'three';

/** Where the rig stands (open ground near the spawn) and how each view frames it. */
export const RIG_AT = { x: 0, z: 100 };

/** Metres from the player along -x at which the fade check stands its poles. */
export const FADE_DISTANCES = [4, 14, 20, 24, 27, 29.5] as const;

export interface Rig {
  group: THREE.Group;
  pole: THREE.Mesh;
  /** Poles at increasing distance from the player along -x, for the shadow fade check. */
  fadePoles: THREE.Mesh[];
  /** The additive glow and the opaque wall of the layer check. */
  glow: THREE.Mesh;
  wall: THREE.Mesh;
  dispose(): void;
}

/** The standard probe objects: grey, chrome and rough spheres, a white card, a cliff slice, a water strip. */
export function buildRig(groundY: number): Rig {
  const group = new THREE.Group();
  group.name = 'lab-rig';
  group.position.set(RIG_AT.x, groundY, RIG_AT.z);
  const mats: THREE.Material[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const std = (p: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial => {
    const m = new THREE.MeshStandardMaterial(p);
    mats.push(m);
    return m;
  };
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number): THREE.Mesh => {
    geos.push(g);
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const ball = new THREE.SphereGeometry(0.5, 32, 16);
  add(ball, std({ color: 0x808080, roughness: 0.6, metalness: 0 }), -2.4, 0.5, 0); // 18 percent grey
  add(ball, std({ color: 0xffffff, roughness: 0.04, metalness: 1 }), -1.2, 0.5, 0); // chrome
  add(ball, std({ color: 0x555555, roughness: 1, metalness: 0 }), 0, 0.5, 0); // rough ball
  add(new THREE.PlaneGeometry(1, 1.4), std({ color: 0xffffff, roughness: 0.9, side: THREE.DoubleSide }), 1.3, 0.7, 0); // white card
  add(new THREE.BoxGeometry(1.6, 2.6, 0.7), std({ color: 0x7a6a58, roughness: 0.95 }), 3.2, 1.3, 0); // cliff slice
  // a stand-in for water (one flat reflective strip), not the Mesa water material
  const strip = add(new THREE.PlaneGeometry(6, 1.2), std({ color: 0x1a4f6a, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.85 }), 0.4, 0.02, 1.8);
  strip.rotation.x = -Math.PI / 2;
  strip.castShadow = false;
  const pole = add(new THREE.BoxGeometry(1.2, 3, 1.2), std({ color: 0x2a2a2a, roughness: 0.9 }), 0, 1.5, -5);

  const fadePoles = FADE_DISTANCES.map((d) => { const m = add(new THREE.BoxGeometry(1.2, 3, 1.2), std({ color: 0x2a2a2a, roughness: 0.9 }), -d, 1.5, -5); m.visible = false; return m; });

  // layer check: an opaque wall 4 m in front of the layer camera, an additive glow 3 m behind it
  const wallMat = new THREE.MeshBasicMaterial({ color: 0x202020, side: THREE.DoubleSide });
  const wall = add(new THREE.PlaneGeometry(6, 4), wallMat, 0, 2.2, 12);
  wall.castShadow = false;
  mats.push(wallMat);
  const glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2, 1), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
  mats.push(glowMat);
  const glow = add(new THREE.PlaneGeometry(2, 2), glowMat, 0, 2.2, 15);
  glow.castShadow = false;
  glow.renderOrder = 40;
  group.rotation.y = 0;
  return {
    group, pole, fadePoles, glow, wall,
    dispose() {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      group.removeFromParent();
    },
  };
}
