import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { HauntPass } from './haunt';

export type Quality = 'high' | 'low';

export class GameRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.5, 400);
  readonly haunt = new HauntPass();
  quality: Quality = 'high';
  private composer!: EffectComposer;
  private bloom: UnrealBloomPass | null = null;
  private width = 1;
  private height = 1;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.camera.position.set(0, 12.5, 18.5);
    this.camera.lookAt(0, 0.5, -1);
  }

  setQuality(q: Quality): void {
    this.quality = q;
    this.renderer.shadowMap.enabled = q === 'high';
    const touch = document.body.classList.contains('touch');
    this.renderer.setPixelRatio(q === 'high' ? Math.min(window.devicePixelRatio, 2) : touch ? Math.min(window.devicePixelRatio, 1.5) : 1);
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(m)) m.forEach((x) => (x.needsUpdate = true));
      else if (m) m.needsUpdate = true;
    });
    this.buildComposer();
    this.resize();
  }

  private buildComposer(): void {
    this.composer?.dispose();
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(size.x || 1, size.y || 1, {
      type: THREE.HalfFloatType,
      samples: this.quality === 'high' ? 4 : 0,
    });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = null;
    if (this.quality === 'high') {
      this.bloom = new UnrealBloomPass(new THREE.Vector2(this.width, this.height), 0.4, 0.5, 1.05);
      this.composer.addPass(this.bloom);
    }
    this.composer.addPass(this.haunt);
    this.composer.addPass(new OutputPass());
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
