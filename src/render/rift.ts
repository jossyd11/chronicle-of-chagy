import * as THREE from 'three';

/**
 * A time rift on the ground: a swirling disc, a bright rim and a faint column. The real
 * distortion of the scene is done by the post pass (`HauntPass.setRift`); this is the
 * in-world half that makes the zone readable.
 */
export class RiftVisual {
  readonly group = new THREE.Group();
  readonly x: number;
  readonly z: number;
  readonly r: number;
  private readonly discMat: THREE.ShaderMaterial;
  private readonly ringMat: THREE.MeshBasicMaterial;
  private readonly colMat: THREE.MeshBasicMaterial;
  private open = 0;
  private closing = false;

  constructor(x: number, z: number, r: number) {
    this.x = x;
    this.z = z;
    this.r = r;
    this.group.position.set(x, 0, z);

    this.discMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      uniforms: { uTime: { value: 0 }, uOpen: { value: 0 } },
      vertexShader: /* glsl */ `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP; uniform float uTime, uOpen;
        void main(){
          float r = length(vP) / ${r.toFixed(3)};
          float a = atan(vP.y, vP.x) + r * 5.0 - uTime * 1.8;
          float arms = 0.5 + 0.5 * sin(a * 4.0);
          float core = smoothstep(1.0, 0.0, r);
          vec3 c = mix(vec3(0.2, 0.9, 1.0), vec3(0.9, 0.2, 1.0), r * 0.9 + 0.1 * sin(uTime));
          float alpha = (arms * 0.35 + 0.12) * core * (1.0 - smoothstep(0.9, 1.0, r)) * uOpen;
          gl_FragColor = vec4(c * alpha * 2.2, alpha);
        }
      `,
    });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 56), this.discMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = 0.09;
    this.ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.9, 1.0).multiplyScalar(2.2), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.07, 8, 64).rotateX(Math.PI / 2), this.ringMat);
    ring.position.y = 0.12;
    this.colMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.45, 1.0).multiplyScalar(1.5), transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const col = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.95, r, 6, 28, 1, true), this.colMat);
    col.position.y = 3;
    this.group.add(disc, ring, col);
  }

  close(): void {
    this.closing = true;
  }

  get isClosing(): boolean {
    return this.closing;
  }

  get done(): boolean {
    return this.closing && this.open <= 0.001;
  }

  /** 0..1: how far open it is (also scales the distortion). */
  get strength(): number {
    return this.open;
  }

  update(dt: number, time: number): void {
    this.open = this.closing ? Math.max(0, this.open - dt * 1.2) : Math.min(1, this.open + dt * 0.9);
    const e = this.open * this.open * (3 - 2 * this.open);
    this.discMat.uniforms.uTime.value = time;
    this.discMat.uniforms.uOpen.value = e;
    this.group.scale.set(0.3 + 0.7 * e, 1, 0.3 + 0.7 * e);
    this.ringMat.opacity = 0.9 * e * (0.8 + 0.2 * Math.sin(time * 5 + this.x));
    this.colMat.opacity = 0.12 * e;
  }

  dispose(): void {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    });
  }
}
