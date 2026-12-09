import { RENDER_ORDER } from './layers';
import * as THREE from 'three';
import { POWERUPS, type PowerUpId } from '../core/powerups';

export interface Orb {
  group: THREE.Group;
  /** Call every frame with the orb's age in seconds. */
  update(age: number, life: number): void;
  dispose(): void;
}

const labelCache = new Map<PowerUpId, THREE.CanvasTexture>();

/** A small name tag so you can read what an orb is from a distance. */
function label(id: PowerUpId): THREE.CanvasTexture {
  let tex = labelCache.get(id);
  if (tex) return tex;
  const def = POWERUPS[id];
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 72;
  const g = c.getContext('2d')!;
  const hex = `#${def.color.toString(16).padStart(6, '0')}`;
  g.fillStyle = 'rgba(5,12,18,0.72)';
  g.fillRect(0, 0, 320, 72);
  g.strokeStyle = hex;
  g.lineWidth = 3;
  g.strokeRect(2, 2, 316, 68);
  g.fillStyle = hex;
  g.font = '700 30px Orbitron, Arial Black, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(def.name, 160, 38);
  tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  labelCache.set(id, tex);
  return tex;
}

/** A glowing orb with a light beam, a spinning ring and a name tag. Built from primitives. */
export function buildOrb(id: PowerUpId): Orb {
  const def = POWERUPS[id];
  const color = new THREE.Color(def.color);
  const group = new THREE.Group();
  const additive = (c: THREE.Color, opacity: number): THREE.MeshBasicMaterial =>
    new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });

  const coreMat = additive(color.clone().multiplyScalar(2.6), 0.95);
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.36, 1), coreMat);
  const shellMat = new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(1.6), wireframe: true, transparent: true, opacity: 0.8, fog: false });
  const shell = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), shellMat);
  const ringMat = additive(color.clone().multiplyScalar(2), 0.9);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.035, 8, 40), ringMat);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.025, 8, 40), ringMat);
  ring2.rotation.y = Math.PI / 2;
  const beamMat = additive(color.clone().multiplyScalar(1.4), 0.28);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.22, 9, 10, 1, true), beamMat);
  beam.position.y = 4.5;
  const baseMat = additive(color.clone().multiplyScalar(1.8), 0.5);
  const base = new THREE.Mesh(new THREE.RingGeometry(0.7, 1.05, 32).rotateX(-Math.PI / 2), baseMat);
  base.position.y = -0.75;
  const tagMat = new THREE.SpriteMaterial({ map: label(id), transparent: true, depthWrite: false, fog: false });
  const tag = new THREE.Sprite(tagMat);
  tag.scale.set(2.5, 0.56, 1);
  tag.position.y = 1.55;
  group.add(core, shell, ring, ring2, beam, base, tag);

  return {
    group,
    update(age, life) {
      core.rotation.y = age * 2;
      core.scale.setScalar(1 + Math.sin(age * 5) * 0.12);
      shell.rotation.set(age * 1.3, age * 1.9, 0);
      ring.rotation.x = age * 2.4;
      ring2.rotation.x = -age * 1.7;
      const blink = life < 3.5 ? 0.45 + 0.55 * Math.abs(Math.sin(life * 9)) : 1;
      coreMat.opacity = 0.95 * blink;
      beamMat.opacity = 0.28 * blink * (0.8 + 0.2 * Math.sin(age * 3));
      tagMat.opacity = blink;
    },
    dispose() {
      for (const m of [coreMat, shellMat, ringMat, beamMat, baseMat, tagMat]) m.dispose();
      core.geometry.dispose();
      shell.geometry.dispose();
      ring.geometry.dispose();
      ring2.geometry.dispose();
      beam.geometry.dispose();
      base.geometry.dispose();
    },
  };
}

/** The Aegis bubble: a fresnel shell that flares when it takes a hit. */
export class ShieldBubble {
  readonly mesh: THREE.Mesh;
  private readonly mat: THREE.ShaderMaterial;
  private hit = 0;

  constructor() {
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Color(0x4da3ff) }, uHit: { value: 0 }, uTime: { value: 0 }, uPower: { value: 1 } },
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vV; varying vec3 vP;
        void main() {
          vP = position;
          vN = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vV = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; uniform float uHit, uTime, uPower;
        varying vec3 vN; varying vec3 vV; varying vec3 vP;
        void main() {
          float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
          // hex-ish lattice that scrolls
          vec2 g = vP.xy * 5.0 + vec2(0.0, uTime * 0.6);
          float lat = smoothstep(0.92, 1.0, max(abs(sin(g.x * 1.7)), abs(sin(g.y * 1.7 + g.x))));
          float a = (f * 0.85 + lat * 0.18 + 0.05) * (0.5 + 0.5 * uPower) + uHit * (0.35 + f);
          vec3 col = uColor * (1.4 + uHit * 3.0);
          gl_FragColor = vec4(col * a, a);
        }
      `,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1.55, 28, 18), this.mat);
    this.mesh.position.y = 1.0;
    this.mesh.visible = false;
    this.mesh.renderOrder = RENDER_ORDER.TRANSPARENT + 1;
  }

  flare(): void {
    this.hit = 1;
  }

  update(dt: number, time: number, x: number, z: number, on: boolean, power01: number): void {
    this.mesh.visible = on;
    if (!on) return;
    this.hit = Math.max(0, this.hit - dt * 4);
    this.mesh.position.set(x, 1.0, z);
    this.mat.uniforms.uHit.value = this.hit;
    this.mat.uniforms.uTime.value = time;
    this.mat.uniforms.uPower.value = power01;
    this.mesh.scale.setScalar(1 + this.hit * 0.08 + Math.sin(time * 3) * 0.01);
  }
}
