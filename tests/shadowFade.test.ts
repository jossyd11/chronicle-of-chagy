import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { installShadowFade, SHADOW_FADE_START } from '../src/render/shadowFade';

describe('shadow fade', () => {
  it('patches the three.js shadow chunk once and keeps it valid', () => {
    expect(installShadowFade()).toBe(true);
    expect(installShadowFade()).toBe(true);
    const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
    expect(chunk.split('render/shadowFade.ts').length - 1).toBe(1);
    expect(chunk).toContain(`smoothstep( ${SHADOW_FADE_START.toFixed(2)}, 1.0`);
    // the fade sits inside the frustum test, before the intensity mix
    expect(chunk.indexOf('shadowEdge')).toBeLessThan(chunk.indexOf('return mix( 1.0, shadow, shadowIntensity )'));
  });
});
