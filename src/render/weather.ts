import * as THREE from 'three';

const DROPS = 2600;

/**
 * Rain and dust in a box that follows the camera. Rain falls as streaks and splashes the ground,
 * dust blows sideways in long smears. Both are one draw call of GPU-animated line segments.
 */
export class WeatherFx {
  readonly rain: THREE.LineSegments;
  readonly dust: THREE.LineSegments;
  private readonly rainU: Record<string, THREE.IUniform>;
  private readonly dustU: Record<string, THREE.IUniform>;

  constructor() {
    const make = (n: number, dust: boolean): { mesh: THREE.LineSegments; u: Record<string, THREE.IUniform> } => {
      const pos = new Float32Array(n * 6);
      const seed = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        const x = (Math.random() - 0.5) * 70;
        const y = Math.random() * 30;
        const z = (Math.random() - 0.5) * 70;
        pos.set([x, y, z, x, y, z], i * 6);
        const s = Math.random();
        seed.set([s, 0, s, 1], i * 4);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 2));
      const u: Record<string, THREE.IUniform> = {
        uTime: { value: 0 }, uAmount: { value: 0 }, uCenter: { value: new THREE.Vector3() }, uCol: { value: new THREE.Color(0.7, 0.85, 1) },
      };
      const m = new THREE.ShaderMaterial({
        uniforms: u,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
        vertexShader: /* glsl */ `
          uniform float uTime; uniform vec3 uCenter; uniform float uAmount;
          attribute vec2 aSeed; varying float vA;
          void main(){
            vec3 p = position;
            float s = aSeed.x;
            ${dust
              ? `p.x = mod(p.x - uTime * (14.0 + s * 12.0) - uCenter.x + 35.0, 70.0) - 35.0 + uCenter.x;
                 p.y = mod(p.y * 0.5 + sin(uTime * 0.7 + s * 30.0), 14.0) + 0.3;
                 p.z = mod(p.z + sin(uTime * 0.5 + s * 20.0) * 3.0 - uCenter.z + 35.0, 70.0) - 35.0 + uCenter.z;
                 p.x += aSeed.y * 3.5;`
              : `p.y = mod(p.y - uTime * (22.0 + s * 10.0), 30.0);
                 p.x = mod(p.x - uCenter.x + 35.0, 70.0) - 35.0 + uCenter.x + p.y * 0.12;
                 p.z = mod(p.z - uCenter.z + 35.0, 70.0) - 35.0 + uCenter.z;
                 p.y += aSeed.y * 0.9;`}
            vA = (1.0 - aSeed.y * 0.7) * step(s, uAmount);
            gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `uniform vec3 uCol; varying float vA; void main(){ gl_FragColor = vec4(uCol * ${dust ? '0.5' : '0.55'}, ${dust ? '0.22' : '0.3'} * vA); }`,
      });
      const mesh = new THREE.LineSegments(g, m);
      mesh.frustumCulled = false;
      mesh.renderOrder = 6;
      return { mesh, u };
    };
    const r = make(DROPS, false);
    const d = make(520, true);
    this.rain = r.mesh;
    this.dust = d.mesh;
    this.rainU = r.u;
    this.dustU = d.u;
    (this.dustU.uCol.value as THREE.Color).set(0.85, 0.6, 0.35);
  }

  update(time: number, cx: number, cz: number, rain: number, dust: number): void {
    this.rain.visible = rain > 0.02;
    this.dust.visible = dust > 0.02;
    this.rainU.uTime.value = time;
    this.rainU.uAmount.value = rain;
    (this.rainU.uCenter.value as THREE.Vector3).set(cx, 0, cz);
    this.dustU.uTime.value = time;
    this.dustU.uAmount.value = dust;
    (this.dustU.uCenter.value as THREE.Vector3).set(cx, 0, cz);
  }
}
