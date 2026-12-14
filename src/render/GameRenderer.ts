import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { FinishPass } from './finish';
import { HauntPass } from './haunt';
import { LightPoolRender } from './lightPoolRender';
import { installShadowFade } from './shadowFade';
import { LATE_LAYER, LateWaterPass, SceneWithoutLatePass } from './water/refraction';
import { BLOOM, COMPOSER_SAMPLES, QUALITY_TIERS, type Quality } from './qualityConfig';

export type { Quality };

export class GameRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.5, 400);
  readonly haunt = new HauntPass();
  /** The last pass: tone mapping, sRGB encode, blue-noise dither. */
  finish = new FinishPass();
  /** The pool of dynamic lights (muzzle flash, lamp, headlight, rift): capped per tier. */
  readonly lights = new LightPoolRender(this.scene);
  quality: Quality = 'high';
  /** Extra pixel-ratio cap on top of the tier's (data saver); Infinity when off. */
  maxPixelRatio = Infinity;
  /** Whether the late layer can read the scene's colour and depth this tier (`refractShared`). */
  sceneDepth = false;
  private composer!: EffectComposer;
  private bloom: UnrealBloomPass | null = null;
  /** The authored-effects pass (render/vfx), when the Effekseer backend is loaded: after the scene, before bloom. */
  private vfxPass: Pass | null = null;
  private width = 1;
  private height = 1;

  constructor(private readonly canvas: HTMLCanvasElement) {
    installShadowFade(); // before any material compiles
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.camera.position.set(0, 12.5, 18.5);
    this.camera.lookAt(0, 0.5, -1);
    // the water and weather layer: drawn in the normal pass, or after a scene copy on high
    this.camera.layers.enable(LATE_LAYER);
  }

  setQuality(q: Quality): void {
    this.quality = q;
    const cfg = QUALITY_TIERS[q];
    this.renderer.shadowMap.enabled = cfg.shadowMapSize > 0;
    this.lights.setCap(cfg.lights);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, cfg.pixelRatioCap, this.maxPixelRatio));
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(m)) m.forEach((x) => (x.needsUpdate = true));
      else if (m) m.needsUpdate = true;
    });
    this.buildComposer();
    this.resize();
  }

  private buildComposer(): void {
    if (this.composer) {
      // the composer frees only its own targets; the passes (bloom, copy quads) are ours, the
      // haunt pass outlives every rebuild
      for (const p of this.composer.passes) if (p !== this.haunt) p.dispose();
      this.composer.dispose();
    }
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(size.x || 1, size.y || 1, {
      type: THREE.HalfFloatType,
      samples: COMPOSER_SAMPLES, // 4x MSAA on every tier: leaf edges depend on alpha-to-coverage
    });
    // the scene's depth resolved into a texture, read by the late layer: true water refraction
    // (high) and the time rifts' soft edges (high and medium). It costs one copy draw.
    const cfg = QUALITY_TIERS[this.quality];
    const refract = cfg.water.refraction === 'screen' || cfg.rift.soft;
    this.sceneDepth = refract;
    if (refract) target.depthTexture = new THREE.DepthTexture(size.x || 1, size.y || 1);
    this.composer = new EffectComposer(this.renderer, target);
    if (refract) {
      this.composer.addPass(new SceneWithoutLatePass(this.scene, this.camera));
      this.composer.addPass(new LateWaterPass(this.scene, this.camera));
    } else {
      this.composer.addPass(new RenderPass(this.scene, this.camera));
    }
    if (this.vfxPass) this.composer.addPass(this.vfxPass);
    this.bloom = null;
    if (QUALITY_TIERS[this.quality].bloom) {
      this.bloom = new UnrealBloomPass(new THREE.Vector2(this.width, this.height), BLOOM.strength, BLOOM.radius, BLOOM.threshold);
      this.composer.addPass(this.bloom);
    }
    this.composer.addPass(this.haunt);
    this.finish = new FinishPass();
    this.composer.addPass(this.finish);
  }

  /**
   * Compiles every material in the scene now (the ones already compiled cost a lookup), against a
   * throwaway target of the kind the composer draws into. The program a material needs depends on
   * what it renders to (colour space, tone mapping), so compiling to the screen would build a
   * program the frame never asks for. Used on the idle title screen to avoid a first-use stall.
   */
  warmCompile(): void {
    const previous = this.renderer.getRenderTarget();
    const probe = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    try {
      this.renderer.setRenderTarget(probe);
      this.renderer.compile(this.scene, this.camera);
    } finally {
      this.renderer.setRenderTarget(previous);
      probe.dispose();
    }
  }

  /** Adds or removes the authored-effects pass (the composer is rebuilt to hold it). */
  setVfxPass(pass: Pass | null): void {
    if (this.vfxPass === pass) return;
    this.vfxPass = pass;
    if (this.composer) { this.buildComposer(); this.resize(); }
  }

  resize(): void {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(this.width, this.height);
    window.dispatchEvent(new CustomEvent('chagy:resize'));
  }

  /** Bloom strength reacts to the Time Debt stage. */
  setBloom(strength: number): void {
    if (this.bloom) this.bloom.strength = strength;
  }

  render(): void {
    this.composer.render();
  }

  get domElement(): HTMLCanvasElement {
    return this.canvas;
  }
}
