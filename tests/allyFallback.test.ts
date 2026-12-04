import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildFallbackAlly, findPart, type PartName } from '../src/render/ally/allyFallback';
import { buildPoseRig, poseAlly } from '../src/render/ally/proceduralPose';
import { ALLY_MODELS } from '../src/render/ally/allyModelConfig';
import type { CompanionState } from '../src/core/companion/companion';

const STATES: CompanionState[] = ['IDLE', 'FOLLOW', 'CHASE', 'ATTACK', 'MELEE', 'HACK', 'REBOOT'];
const JOINTS: PartName[] = ['body', 'head', 'armL', 'armR', 'legL', 'legR'];

describe('ally procedural fallback', () => {
  for (const id of ['squirrel', 'pako'] as const) {
    it(`${id}: builds a finite model with every joint group`, () => {
      const g = buildFallbackAlly(id, ALLY_MODELS[id].bulk);
      const box = new THREE.Box3().setFromObject(g);
      expect(Number.isFinite(box.min.y) && Number.isFinite(box.max.y)).toBe(true);
      expect(box.max.y - box.min.y).toBeGreaterThan(1);
      for (const j of JOINTS) expect(findPart(g, j)).not.toBeNull();
    });

    it(`${id}: shares geometry across builds (cheap clones)`, () => {
      const geos = (g: THREE.Group): Set<THREE.BufferGeometry> => {
        const s = new Set<THREE.BufferGeometry>();
        g.traverse((o) => { if ((o as THREE.Mesh).isMesh) s.add((o as THREE.Mesh).geometry); });
        return s;
      };
      const a = geos(buildFallbackAlly(id));
      const b = geos(buildFallbackAlly(id));
      for (const geo of a) expect(b.has(geo)).toBe(true);
    });

    it(`${id}: every state poses to finite rotations and a finite bob`, () => {
      const g = buildFallbackAlly(id, ALLY_MODELS[id].bulk);
      const rig = buildPoseRig(id, g);
      expect(rig).not.toBeNull();
      for (const state of STATES) {
        for (const moving of [false, true]) {
          const bob = poseAlly(rig!, { clock: 1.7, state, moving, shield01: 1, recoil: 1 });
          expect(Number.isFinite(bob)).toBe(true);
          g.traverse((o) => {
            expect(Number.isFinite(o.rotation.x + o.rotation.y + o.rotation.z)).toBe(true);
          });
        }
      }
    });
  }

  it('config: PAKO is taller and bulkier than the Squirrel', () => {
    expect(ALLY_MODELS.pako.heightVsChagy).toBeGreaterThan(ALLY_MODELS.squirrel.heightVsChagy);
    expect(ALLY_MODELS.pako.bulk).toBeGreaterThan(ALLY_MODELS.squirrel.bulk);
  });
});
