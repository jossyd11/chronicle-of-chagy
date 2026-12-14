import * as THREE from 'three';
import { POSES, type StudioSpec } from './spec';
import { buildSubject } from './subjects';

/**
 * The card capture studio (built with `vite build --mode cards`, served by tools/card-foundry). One subject at a time, posed from the game's own
 * models and actors, lit in golden-hour studio light, rendered transparent at any size.
 *
 * Deterministic: fixed simulation steps, seeded props, no clock, no randomness. The same spec on
 * the same browser build gives the same pixels. No network calls other than loading the game's own
 * model files. Backgrounds are not rendered here; the layout draws them from region palettes.
 */

const SUN = 0xffcf8a; // quality-bar sun colour
const SKY = 0xffd9a8; // quality-bar hemisphere sky

/** A gradient sky ball, prefiltered into an environment map so metals reflect warm light. */
function buildEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  const geo = new THREE.SphereGeometry(50, 32, 16);
  const colors: number[] = [];
  const pos = geo.attributes.position;
  const zen = new THREE.Color(0x2a3b6b);
  const hor = new THREE.Color(0xffb26b);
  const gnd = new THREE.Color(0x3a2a1e);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 50;
    if (y >= 0) c.copy(hor).lerp(zen, Math.pow(y, 0.6)); else c.copy(hor).lerp(gnd, Math.min(1, -y * 3));
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  scene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  // the warm sun patch
  const sun = new THREE.Mesh(new THREE.SphereGeometry(7, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(SUN).multiplyScalar(8) }));
  sun.position.set(26, 14, 22);
  scene.add(sun);
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(scene, 0.02);
  pm.dispose();
  geo.dispose();
  return rt.texture;
}

/** Hand-set framing for subjects whose solid bounding box is not what the eye frames (scenes with scattered debris, ghosts). Span is in world units. */
const FRAME: Record<string, { span: number; y: number; x?: number; z?: number }> = {
  'scene:yawa-zone': { span: 6.2, y: 1.5 },
  'scene:thaw': { span: 6.2, y: 1.5 },
  'scene:unbinding': { span: 4.2, y: 1.2 },
  'ally:prime': { span: 3.6, y: 1.0 },
  'ally:pako': { span: 3.2, y: 0.95 },
  'enemy:maru': { span: 4.8, y: 2.1 },
  'echo:chagy': { span: 3.4, y: 1.0 },
  'weapon:laser': { span: 4.6, y: 1.0 },
  // weapons: framed on the model itself, so the stage and effects around it do not shrink it
  'weapon:pistol': { span: 3.0, y: -0.05, z: 0.55 },
  'weapon:scatter': { span: 3.4, y: -0.05, z: 0.7 },
  'weapon:lance': { span: 5.1, y: 0, z: 0.9 },
  'weapon:hammer': { span: 3.8, y: 0.05, z: 0.65 },
  'weapon:seeker': { span: 3.3, y: 0, z: 0.8 },
  'weapon:sniper': { span: 4.8, y: 0, z: 0.55 },
  'scene:region-biochemical-campus': { span: 5.0, y: 1.9, z: -1.6 },
  'scene:region-golden-savanna': { span: 5.0, y: 1.9, z: -1.6 },
  'scene:region-burrow-labs': { span: 5.0, y: 1.9, z: -1.6 },
  'scene:region-acorn-spire': { span: 5.0, y: 1.9, z: -1.6 },
  'scene:region-mercenary-row': { span: 5.0, y: 1.9, z: -1.6 },
  'scene:region-paradox-market': { span: 5.0, y: 1.9, z: -1.6 },
  'scene:region-singularity-fields': { span: 5.0, y: 1.9, z: -1.6 },
  'scene:region-fractured-coast': { span: 5.0, y: 1.9, z: -1.6 },
  'scene:region-glass-highway': { span: 5.0, y: 1.9, z: -1.6 },
  'scene:region-maru-foundry': { span: 5.0, y: 1.9, z: -1.6 },
  'scene:region-ancient-ruins': { span: 5.0, y: 1.9, z: -1.6 },
  'scene:region-the-knot': { span: 5.0, y: 1.9, z: -1.6 },
  'scene:powerup-dilation': { span: 4.6, y: 1.1, z: 0.5 },
  'scene:powerup-overclock': { span: 3.3, y: 0.85 },
  'scene:powerup-aegis': { span: 3.5, y: 1.0 },
  'scene:powerup-slipstream': { span: 4.4, y: 0.9, z: -0.9 },
  'scene:powerup-nova': { span: 4.6, y: 0.9 },
};

export interface CaptureResult {
  dataUrl: string;
  width: number;
  height: number;
  /** Bounding box of the subject in world units, for the manifest. */
  box: { w: number; h: number; d: number };
}

export class CardStudio {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly env: THREE.Texture;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(1);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.env = buildEnvironment(this.renderer);
  }

  async capture(spec: StudioSpec): Promise<CaptureResult> {
    const pose = POSES[spec.pose];
    if (!pose) throw new Error(`unknown pose ${spec.pose}`);
    const { width, height } = spec;
    this.renderer.setSize(width, height, false);
    this.renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    scene.environment = this.env;
    scene.environmentIntensity = 0.85;

    const subject = await buildSubject(spec);
    const holder = new THREE.Group();
    holder.rotation.y = THREE.MathUtils.degToRad(pose.turn);
    holder.add(subject.root);
    scene.add(holder);
    holder.updateMatrixWorld(true);

    // frame on the solid subject: shields, halos and ghosts are see-through and must not shrink it
    const box = new THREE.Box3();
    holder.traverse((o) => {
      const m = o as THREE.Mesh;
      const mat = m.material as THREE.Material | undefined;
      if (!m.isMesh || !mat || mat.transparent || (mat as THREE.ShaderMaterial).isShaderMaterial) return;
      box.union(new THREE.Box3().setFromObject(m));
    });
    if (box.isEmpty()) box.setFromObject(holder);
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    // free-floating subjects (weapons) get their ground well below them; everything else stands on y = 0
    const floating = spec.subject === 'weapon';
    const groundY = floating ? box.min.y - 0.5 : 0;

    const aspect = width / height;
    const over = FRAME[`${spec.subject}:${spec.ref}`];
    const span = over ? over.span : Math.max(size.y, Math.max(size.x, size.z) / aspect);
    const dist = span * pose.dist;
    const target = new THREE.Vector3(over ? over.x ?? 0 : centre.x, over ? over.y : floating ? centre.y : box.min.y + size.y * pose.target, over ? over.z ?? 0 : centre.z);
    const yaw = THREE.MathUtils.degToRad(pose.yaw);
    const pitch = THREE.MathUtils.degToRad(pose.pitch);
    const cam = new THREE.PerspectiveCamera(pose.fov, aspect, 0.1, 400);
    cam.position.set(
      target.x + Math.sin(yaw) * Math.cos(pitch) * dist,
      target.y + Math.sin(pitch) * dist,
      target.z + Math.cos(yaw) * Math.cos(pitch) * dist,
    );
    cam.lookAt(target);

    // lights are placed relative to the camera, so every card is lit the same way
    const rel = (azimuthDeg: number, elevDeg: number, r: number): THREE.Vector3 => {
      const a = yaw + THREE.MathUtils.degToRad(azimuthDeg);
      const e = THREE.MathUtils.degToRad(elevDeg);
      return new THREE.Vector3(target.x + Math.sin(a) * Math.cos(e) * r, target.y + Math.sin(e) * r, target.z + Math.cos(a) * Math.cos(e) * r);
    };
    const key = new THREE.DirectionalLight(SUN, 3.4);
    key.position.copy(rel(55, 24, 30));
    key.target.position.copy(target);
    key.castShadow = true;
    key.shadow.mapSize.set(4096, 4096);
    const ext = Math.max(span, 4) * 1.4;
    Object.assign(key.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 1, far: 80 });
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    const rim = new THREE.DirectionalLight(spec.rim, 5.5);
    rim.position.copy(rel(-150, 18, 30));
    rim.target.position.copy(target);
    const fill = new THREE.DirectionalLight(SKY, 0.6);
    fill.position.copy(rel(-40, 10, 30));
    fill.target.position.copy(target);
    const hemi = new THREE.HemisphereLight(SKY, spec.bounce, 0.7);
    // ground bounce: a low, region-coloured light from below the horizon
    const bounce = new THREE.DirectionalLight(spec.bounce, 1.1);
    bounce.position.set(target.x, groundY - 6, target.z);
    bounce.target.position.copy(target);
    scene.add(key, key.target, rim, rim.target, fill, fill.target, hemi, bounce, bounce.target);

    // shadow catcher: only the shadow is drawn, so the PNG keeps its transparency
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.42, color: 0x1a0f08 }));
    ground.position.set(target.x, groundY, target.z);
    ground.receiveShadow = true;
    if (!floating) scene.add(ground);

    this.renderer.render(scene, cam);
    const dataUrl = this.canvas.toDataURL('image/png');

    key.shadow.map?.dispose();
    return { dataUrl, width, height, box: { w: size.x, h: size.y, d: size.z } };
  }
}

export interface StudioWindow {
  ready: true;
  capture(spec: StudioSpec): Promise<CaptureResult>;
}

/** Called by the page when built with `--mode cards`. Replaces the game page; the game itself never boots. */
export function installCardStudio(): void {
  document.title = 'Card Studio';
  for (const id of ['loading', 'ui', 'hud', 'title']) document.getElementById(id)?.remove();
  const canvas = (document.getElementById('scene') as HTMLCanvasElement | null) ?? document.createElement('canvas');
  document.body.replaceChildren(canvas);
  canvas.style.cssText = 'width:480px;height:672px;display:block;background:#222';
  const studio = new CardStudio(canvas);
  (window as unknown as { __cardstudio: StudioWindow }).__cardstudio = { ready: true, capture: (s) => studio.capture(s) };
}
