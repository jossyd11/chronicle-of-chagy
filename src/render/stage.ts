import { RENDER_ORDER } from './layers';
import { SunLight } from 'three/examples/jsm/lights/SunLight.js';
import { setFarCascadeFrustum } from './farCascade';
import { FAR_CULL_OFF } from './flags';
import { CLOUD_GLSL, cloudUniforms, updateClouds } from './clouds';
import { ATMOSPHERE, computeAtmosphere } from '../core/atmosphere/atmosphere';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Rng } from '../core/rng';
import { gradeFor, type Grade, type RGB } from '../core/grade';
import { DOME, LAIR, START, WORLD_HALF, offTerrain, type Layout } from '../core/map';
import { WATER, getTerrain, type Heightfield } from '../core/terrain';
import { TerrainMeshes } from './terrain/terrainMesh';
import { MesaWater, createWaterLook } from './water/mesaWater';
import { TerrainMarkers } from './terrain/markers';
import { createHeightTexture, terrainUniforms } from './terrain/heightTexture';
import { Grass, type Pusher } from './grass';
import { glassShared, GlassSpire } from './glass';
import { WorldProps } from './props';
import { REGION_GLSL } from './regionGlsl';
import { buildTree, createForest, createTreeWind, scatterPlacements, updateTreeWind, type Forest, type Placement, type TreeQuality, type TreeVariant } from './trees';
import { GRASS_BASE_COUNT, QUALITY_TIERS } from './qualityConfig';
import { FireSystem, BURN_GROUND_GLSL } from './fire/fireSystem';
import { BAOBAB_VARIANT, FOREST_SCATTER, FOREST_VARIANTS, TREE_COUNTS } from './forestConfig';
import { sunState, type SunState } from '../core/environment/sunState';

/** What the world looks like right now, beyond the colour grade. */
export interface Env {
  night: number;
  wet: number;
  rain: number;
  dust: number;
  /** Player-region weight of Pure Winter, 0..1: cools the fog and sky. */
  winter: number;
  /** Falling snow, 0..1. */
  snow: number;
  /** Storm intensity, 0..1, for the whiteout and the lightning-lit sky. */
  storm: number;
  /** Snow lying on the ground, 0..1. */
  settled: number;
  /** 0..1 flash from a lightning strike, decays on its own. */
  flash: number;
  /** Accessibility: slower flicker, dimmer fire glow. */
  reducedMotion?: boolean;
  reducedFlash?: boolean;
  /** 0..1: MARU is stirring. Tints the horizon and pulses the sky. */
  alarm: number;
}

const col = (c: RGB): THREE.Color => new THREE.Color(c[0], c[1], c[2]);

/** How far the shadow cascades reach from the camera, in metres. */
const CASCADE_RANGE = 80;

/** Radius of the hole the flat floor and ground leave over the plunge pool, so its dug basin shows. */
const POOL_HOLE = WATER.pool.r + 1.6;

/** The current look, blended toward the target chapter's grade over a couple of seconds. */
class LiveGrade {
  horizon = new THREE.Color();
  zenith = new THREE.Color();
  sun = new THREE.Color();
  fog = new THREE.Color();
  hemiSky = new THREE.Color();
  hemiGround = new THREE.Color();
  key = new THREE.Color();
  grassBase = new THREE.Color();
  grassTip = new THREE.Color();
  tint = new THREE.Color();
  sat = 1;

  set(g: Grade): void {
    this.horizon.copy(col(g.horizon)); this.zenith.copy(col(g.zenith)); this.sun.copy(col(g.sun)); this.fog.copy(col(g.fog));
    this.hemiSky.copy(col(g.hemiSky)); this.hemiGround.copy(col(g.hemiGround)); this.key.copy(col(g.key));
    this.grassBase.copy(col(g.grassBase)); this.grassTip.copy(col(g.grassTip)); this.tint.copy(col(g.tint)); this.sat = g.sat;
  }

  toward(g: Grade, k: number): void {
    const t = (a: THREE.Color, b: RGB): void => { a.r += (b[0] - a.r) * k; a.g += (b[1] - a.g) * k; a.b += (b[2] - a.b) * k; };
    t(this.horizon, g.horizon); t(this.zenith, g.zenith); t(this.sun, g.sun); t(this.fog, g.fog);
    t(this.hemiSky, g.hemiSky); t(this.hemiGround, g.hemiGround); t(this.key, g.key);
    t(this.grassBase, g.grassBase); t(this.grassTip, g.grassTip); t(this.tint, g.tint);
    this.sat += (g.sat - this.sat) * k;
  }
}

const RED = new THREE.Color(1.0, 0.16, 0.28);

function sunTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.16, 'rgba(255,240,200,1)');
  grad.addColorStop(0.2, 'rgba(255,200,120,0.85)');
  grad.addColorStop(0.5, 'rgba(255,150,60,0.25)');
  grad.addColorStop(1, 'rgba(255,120,40,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * The open world's look: a low sun and light shafts, a savanna of living grass that follows the
 * player, the glass city, the frozen coast and the Mend Dome holding the horizon. Everything takes
 * its colour from the current grade (time of day blended with the district you stand in).
 */
export class Stage {
  readonly group = new THREE.Group();
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  readonly lamp: THREE.PointLight;
  readonly grass: Grass;
  /** The grass fire: simulation, burn map, flames and smoke (`render/fire`). */
  readonly fire: FireSystem;
  readonly spires: GlassSpire[] = [];
  private readonly treeWind = createTreeWind();
  private forest: Forest;
  private treeVariants: TreeVariant[] = [];
  private treePlacements: Placement[] = [];
  private treeQuality: TreeQuality;
  /** World position of the sun disc, for the god-ray pass. */
  readonly sunWorld = new THREE.Vector3();
  readonly live = new LiveGrade();
  private target: Grade = gradeFor(1);
  private alarm = 0;
  readonly props: WorldProps;
  private readonly fog: THREE.FogExp2;
  private readonly groundMat: THREE.ShaderMaterial;
  private readonly sky: THREE.ShaderMaterial;
  private readonly skyMesh: THREE.Mesh;
  private readonly atmH = new THREE.Color();
  private readonly atmFog = new THREE.Color();
  private readonly sunSprite: THREE.Sprite;
  private readonly shafts: THREE.Mesh[] = [];
  private readonly signal: THREE.Mesh;
  private readonly signalGlow: THREE.Mesh;
  /** The baked terrain: meshes, the Mesa's water, and the shared height texture. */
  readonly terrain: Heightfield;
  readonly terrainMeshes: TerrainMeshes;
  readonly water: MesaWater;
  private readonly markers: TerrainMarkers;
  private readonly heightTex: THREE.DataTexture;
  private readonly waterLook = createWaterLook();
  private night = 0;
  private readonly edgeMat: THREE.MeshBasicMaterial;
  private readonly shadowCatch: THREE.Mesh;
  private readonly beamMats: THREE.MeshBasicMaterial[] = [];
  private readonly dust: THREE.Points;
  private readonly dome: THREE.Group;
  private readonly domeMat: THREE.ShaderMaterial;
  private readonly domeRings: THREE.Mesh[] = [];
  private domeWire!: THREE.LineSegments;
  private readonly domeMotes: THREE.ShaderMaterial;
  private readonly floorMat: THREE.MeshStandardMaterial;
  private pulseT = 0;
  private pulseOn = false;
  private px = 0;
  private pz = 0;
  /** The one sun (core/environment/sunState): key light, disc, sky glow, glass, trees, water. */
  private sunNow: SunState = sunState(0);
  /** Half-size of the shadow box around the player (m), per quality tier. */
  private shadowExtent = 30;
  /** High tier: the sun as two cascaded shadow maps (three.js SunLight). Replaces `sun` while on. */
  private readonly csm = new SunLight(0xffffff, 0);
  private csmOn = false;
  private readonly lightF = new THREE.Vector3();
  private readonly lightR = new THREE.Vector3();
  private readonly lightU = new THREE.Vector3();
  private sunMat: THREE.SpriteMaterial;

  constructor(scene: THREE.Scene, layout: Layout, grassCount = GRASS_BASE_COUNT, treeQuality: TreeQuality = 'high') {
    this.treeQuality = treeQuality;
    this.terrain = getTerrain();
    this.heightTex = createHeightTexture(this.terrain);
    this.live.set(this.target);
    this.fog = new THREE.FogExp2(0x5c3d24, 0.011);
    scene.fog = this.fog;
    scene.background = new THREE.Color(0x2a1810);
    scene.add(this.group);

    this.hemi = new THREE.HemisphereLight(0xffc080, 0x1a1414, 0.85);
    this.sun = new THREE.DirectionalLight(0xffd0a0, 1.25);
    this.sun.position.set(-14, 28, 12);
    this.sun.castShadow = true;
    this.csm.castShadow = true;
    this.csm.name = 'sun-cascades';
    this.csm.shadow.mapSize.set(1024, 1024);
    // cascade range from the camera: a near cascade out to about 23 m (the three.js split for this range) and a far one out to this distance
    this.csm.shadow.camera.far = CASCADE_RANGE;
    this.csm.shadow.bias = -0.0004;
    this.csm.shadow.normalBias = 0.05;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -30; sc.right = 30; sc.top = 30; sc.bottom = -30; sc.near = 1; sc.far = 90;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    this.lamp = new THREE.PointLight(0x6ff7ff, 14, 14, 1.6);
    this.lamp.position.set(0, 3, 0);
    // the lamp is not in the scene: it holds the lamp's look and the light pool lends it a real light
    this.group.add(this.hemi, this.sun, this.sun.target);

    // ---- sky (seen from the low title camera and past the skyline) ----
    this.sky = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { uH: { value: new THREE.Color() }, uFog: { value: new THREE.Color() }, uZ: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(-0.3, 0.06, -1).normalize() }, uSunCol: { value: new THREE.Color() }, uTime: { value: 0 }, uNight: { value: 0 } },
      vertexShader: /* glsl */ `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: /* glsl */ `
        #define HAZE_BAND ${ATMOSPHERE.hazeBand.toFixed(3)}
        varying vec3 vD; uniform vec3 uH, uZ, uFog, uSunDir, uSunCol; uniform float uTime, uNight;
        float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164)))*43758.5453); }
        void main(){
          float y = clamp(vD.y, -0.3, 1.0);
          // the same curve as skyColorAt() in core/atmosphere: fog colour at the horizon, haze band, glow, zenith
          vec3 col = mix(uH, uZ, pow(smoothstep(0.0, 0.75, y), 0.55));
          float haze = smoothstep(0.0, HAZE_BAND, y);
          col = mix(uFog, col, haze);
          float s = max(dot(normalize(vD), normalize(uSunDir)), 0.0);
          // the sun's halo fades into the haze band so the horizon stays the fog colour; the disc itself stays
          col += uSunCol * ((pow(s, 6.0) * 0.55 + pow(s, 60.0) * 1.4) * haze + pow(s, 600.0) * 4.0) * (1.0 - smoothstep(0.0, 0.5, y) * 0.5);
          // faint stars high up as dusk deepens
          float st = step(0.9975, h(floor(vD * 210.0))) * smoothstep(0.35, 0.8, y);
          col += vec3(0.9, 0.95, 1.0) * st * (0.25 + uNight * 1.6);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), this.sky);
    this.skyMesh.renderOrder = RENDER_ORDER.SKY;
    this.group.add(this.skyMesh);

    // ---- the low, molten sun and its light shafts ----
    this.sunMat = new THREE.SpriteMaterial({ map: sunTexture(), color: new THREE.Color(1.2, 0.95, 0.65), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    this.sunSprite = new THREE.Sprite(this.sunMat);
    this.sunSprite.scale.set(30, 30, 1);
    this.group.add(this.sunSprite);
    // five shafts in one mesh (one draw call), facing the camera side: they stand between the
    // player and the sun, so they are on screen whenever the sun is
    const quads: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 5; i++) quads.push(new THREE.PlaneGeometry(3 + (i % 3) * 1.6, 34).translate((i - 2) * 4.5, 0, (i % 2) * 0.4));
    const shaftGeo = mergeGeometries(quads)!;
    for (const q of quads) q.dispose();
    const shaft = new THREE.Mesh(
      shaftGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.75, 0.4), transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.FrontSide, fog: false }),
    );
    shaft.renderOrder = RENDER_ORDER.ADDITIVE;
    this.shafts.push(shaft);
    this.group.add(shaft);

    // ---- the ground: savanna earth, dry river, glass-city asphalt, frozen coast, lab concrete ----
    this.floorMat = new THREE.MeshStandardMaterial({ color: 0x2a1a0e, roughness: 1, metalness: 0 });
    // the plunge pool is dug below this floor: cut it out, as the ground shader does (Shape y becomes world -z)
    const floorShape = new THREE.Shape().absarc(0, 0, 300, 0, Math.PI * 2, false);
    floorShape.holes.push(new THREE.Path().absarc(WATER.pool.x, -WATER.pool.z, POOL_HOLE, 0, Math.PI * 2, true));
    const floor = new THREE.Mesh(new THREE.ShapeGeometry(floorShape, 48).rotateX(-Math.PI / 2), this.floorMat);
    floor.position.y = -0.08;
    this.group.add(floor);

    this.fire = new FireSystem(this.terrain);
    this.grass = new Grass(grassCount, terrainUniforms(this.terrain, this.heightTex), this.fire.uniforms, this.fire);
    this.groundMat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        uTime: { value: 0 }, uDebt: { value: 0 }, uNight: { value: 0 }, uWet: { value: 0 }, uSnow: { value: 0 },
        uEarth: { value: new THREE.Color(0.2, 0.12, 0.06) }, uNeon: { value: new THREE.Color(0.1, 0.9, 0.8) }, uGold: { value: new THREE.Color(1.0, 0.7, 0.25) },
        ...this.fire.uniforms, uPulseR: { value: 0 }, uPulseA: { value: 0 }, uPulseC: { value: new THREE.Vector2(DOME.x, DOME.z) },
        uSky: { value: new THREE.Color(1, 0.6, 0.3) },
        // the atmosphere's fog, so the ground fades into the same haze as the terrain, trees and sky
        uFogColor: { value: new THREE.Color() }, uFogDensity: { value: 0 },
        ...cloudUniforms,
      },
      vertexShader: /* glsl */ `varying vec3 vW; varying float vFogDepth; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; vec4 v = viewMatrix * w; vFogDepth = -v.z; gl_Position = projectionMatrix * v; }`,
      fragmentShader: /* glsl */ `
        varying vec3 vW;
        varying float vFogDepth;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        ${CLOUD_GLSL}
        uniform float uTime, uDebt, uNight, uWet, uSnow, uPulseR, uPulseA;
        uniform vec2 uPulseC;
        uniform vec3 uEarth, uNeon, uGold, uSky;
        ${REGION_GLSL}
        ${BURN_GROUND_GLSL}
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
          return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
        void main(){
          vec2 p = vW.xz;
          // the Mesa's plunge pool is dug below the flat ground: let the terrain show through
          if (length(p - vec2(${WATER.pool.x.toFixed(2)}, ${WATER.pool.z.toFixed(2)})) < ${POOL_HOLE.toFixed(2)}) discard;
          vec4 rw = regionW(p);
          vec3 neon = mix(uNeon, vec3(1.0,0.18,0.3), uDebt);
          float n = vnoise(p*0.45)*0.6 + vnoise(p*2.3)*0.4;
          vec3 col = uEarth * (0.55 + n * 1.1);

          // dry riverbed: pale cracked sand
          float river = smoothstep(4.6, 2.6, riverD(p));
          float crackR = 1.0 - smoothstep(0.0, 0.06, abs(vnoise(p * 0.9) - 0.5));
          col = mix(col, (uEarth * 1.7 + vec3(0.07, 0.05, 0.02)) * (0.75 + 0.5 * vnoise(p * 1.7)) * (1.0 - crackR * 0.35), river);

          // fractured coast: frosted ground with glowing time-cracks
          float crackC = 1.0 - smoothstep(0.0, 0.05, abs(vnoise(p * 0.55 + 3.0) - 0.5));
          vec3 ice = vec3(0.3, 0.46, 0.56) * (0.55 + 0.6 * vnoise(p * 0.8));
          ice += neon * crackC * (0.5 + uNight * 1.2);
          col = mix(col, ice, rw.z);

          // campus: lab concrete with a panel grid and hazard edges
          vec2 pg = p / 4.0;
          vec2 gl = abs(fract(pg - 0.5) - 0.5) / fwidth(pg);
          float panel = 1.0 - min(min(gl.x, gl.y), 1.0);
          vec3 conc = vec3(0.3, 0.31, 0.33) * (0.75 + 0.35 * vnoise(p * 0.9));
          conc += neon * panel * 0.07;
          col = mix(col, conc, rw.x);

          // the glass city: asphalt streets on the 26 m block grid, lane lines, kerb glow, rain puddles
          float sx = abs(fract((p.x + 50.0) / 26.0 + 0.5) - 0.5) * 26.0;
          float sz = abs(fract((p.y + 98.0) / 26.0 + 0.5) - 0.5) * 26.0;
          float street = max(1.0 - smoothstep(4.6, 5.2, sx), 1.0 - smoothstep(4.6, 5.2, sz));
          vec3 asph = vec3(0.06, 0.065, 0.08) * (0.8 + 0.4 * vnoise(p * 1.1));
          vec3 walk = vec3(0.16, 0.16, 0.18) * (0.8 + 0.3 * vnoise(p * 3.0));
          vec3 city = mix(walk, asph, street);
          float laneX = (1.0 - smoothstep(0.08, 0.16, sx)) * step(0.5, fract(p.y * 0.2)) * (1.0 - smoothstep(4.0, 4.6, sz));
          float laneZ = (1.0 - smoothstep(0.08, 0.16, sz)) * step(0.5, fract(p.x * 0.2)) * (1.0 - smoothstep(4.0, 4.6, sx));
          city += vec3(0.9, 0.75, 0.3) * (laneX + laneZ) * 0.4;
          float kerb = (smoothstep(0.35, 0.0, abs(sx - 4.9)) * (1.0 - smoothstep(4.0, 5.2, sz)) + smoothstep(0.35, 0.0, abs(sz - 4.9)) * (1.0 - smoothstep(4.0, 5.2, sx)));
          city += neon * kerb * (0.12 + uNight * 0.7);
          float puddle = smoothstep(0.52, 0.7, vnoise(p * 0.32 + 7.0)) * uWet;
          vec3 mir = mix(uSky, vec3(1.0, 0.25, 0.65), 0.5 * vnoise(p * vec2(0.2, 0.05) + 3.0)) * (0.3 + uNight * 1.1);
          city = mix(city, city * 0.4 + mir * 0.6, puddle * street);
          city += uWet * 0.05 * uSky;
          col = mix(col, city, rw.y);

          // the Ashen Dunes and the Rustworks
          vec2 rw2 = regionW2(p);
          // desert: pale wind-rippled sand, long low ridges running across the prevailing wind
          float ripple = vnoise(p * vec2(0.06, 0.22)) * 0.5 + vnoise(p * vec2(0.5, 1.8)) * 0.18;
          vec3 sand = mix(vec3(0.58, 0.44, 0.26), vec3(0.74, 0.58, 0.34), ripple + 0.5 * n);
          sand *= 0.8 + 0.3 * vnoise(p * 0.05);
          col = mix(col, sand, rw2.x);

          // the Rustworks: dark rusted decking, rivet grid, oxide streaks
          vec2 pgi = p / 2.6;
          vec2 gli = abs(fract(pgi - 0.5) - 0.5) / fwidth(pgi);
          float grate = 1.0 - min(min(gli.x, gli.y), 1.0);
          vec3 rust = vec3(0.16, 0.1, 0.07) * (0.7 + 0.4 * vnoise(p * 1.4));
          float oxide = smoothstep(0.55, 0.85, vnoise(p * 0.2 + 11.0));
          rust = mix(rust, vec3(0.42, 0.22, 0.08), oxide * 0.6);
          rust += vec3(0.05, 0.03, 0.01) * grate;
          col = mix(col, rust, rw2.y);

          // Pure Winter: drifted snow, glassy ice patches with cracks, and a ragged transition band.
          // The world is flat, so snow cover is blended by region and noise rather than by slope.
          float wn = winterW(p);
          float wpatch = clamp(wn + (n - 0.5) * 0.7, 0.0, 1.0);
          float cover = smoothstep(0.38, 0.62, wpatch);
          cover = max(cover, uSnow * 0.65 * smoothstep(0.5, 0.75, n) * (1.0 - rw.y) * (1.0 - rw.x));
          cover *= 1.0 - rw.w;
          float drift = vnoise(p * 0.18) * 0.6 + vnoise(p * 0.9) * 0.25;
          vec3 snowCol = mix(vec3(0.66, 0.74, 0.88), vec3(0.95, 0.97, 1.0), clamp(drift + 0.25, 0.0, 1.0));
          float iceP = smoothstep(0.58, 0.7, vnoise(p * 0.09 + 4.0)) * smoothstep(0.55, 0.9, wn);
          float iceCrack = 1.0 - smoothstep(0.0, 0.035, abs(vnoise(p * 0.75 + 9.0) - 0.5));
          vec3 iceCol = vec3(0.38, 0.6, 0.78) * (0.75 + 0.4 * vnoise(p * 0.6)) * (1.0 - iceCrack * 0.35);
          iceCol += vec3(0.5, 0.75, 0.95) * iceCrack * 0.18;
          vec3 winterCol = mix(snowCol, iceCol, iceP);
          winterCol *= mix(1.0, 0.42, uNight);
          winterCol += vec3(0.02, 0.05, 0.12) * uNight;
          float sparkH = hash(floor(p * 16.0));
          float spark = step(0.993, sparkH) * (0.35 + 0.65 * sin(uTime * 3.0 + sparkH * 90.0));
          winterCol += vec3(0.9, 0.95, 1.0) * max(spark, 0.0) * (0.35 + uNight * 0.9) * (1.0 - iceP * 0.5);
          col = mix(col, winterCol, cover);

          // Mend Dome district: golden circuitry rings
          float dd = length(p - vec2(${DOME.x.toFixed(2)}, ${DOME.z.toFixed(2)}));
          float dring = 1.0 - smoothstep(0.0, 0.14, abs(fract(dd / 4.0 + 0.5) - 0.5) * 4.0);
          col = mix(col, vec3(0.22, 0.17, 0.08) * (0.8 + 0.3 * n), rw.w);
          col += uGold * dring * rw.w * (0.22 + 0.12 * sin(dd * 0.4 - uTime * 1.4) + uNight * 0.3);

          // grass fire: char, ash, the fire line and embers from the burn map (render/fire)
          col = burnGround(col, p, uNight);
          // Mend Dome shockwave rolling out across the world
          float pr = exp(-pow((length(p - uPulseC) - uPulseR) / 3.2, 2.0)) * uPulseA;
          col += uGold * pr * 1.6;
          col *= cloudShade(p);
          // aerial perspective: the same FogExp2 the rest of the scene uses (core/atmosphere)
          col = mix(col, uFogColor, 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth));
          // the edge of the world is a line of neon
          float e = max(abs(p.x), abs(p.y)) - WORLD_HALF_F;
          col += neon * (1.0 - smoothstep(0.0, 0.7, abs(e))) * 1.5;
          col += neon * smoothstep(-6.0, 0.0, e) * (1.0 - smoothstep(0.0, 0.7, e)) * 0.25;
          float a = 0.97 * (1.0 - smoothstep(0.2, 1.0, e));
          gl_FragColor = vec4(col, a);
        }
      `,
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(WORLD_HALF * 2 + 8, WORLD_HALF * 2 + 8).rotateX(-Math.PI / 2), this.groundMat);
    ground.position.y = 0.01;
    this.group.add(ground, this.grass.mesh, this.fire.particles.mesh);
    // the mountains and the Mesa: lit, shadowed terrain patches from the shared heightfield
    this.terrainMeshes = new TerrainMeshes(this.terrain, { step: treeQuality === 'low' ? 1 : 0.5, shadows: true, burn: this.fire.uniforms }, this.groundMat.uniforms.uEarth as { value: THREE.Color });
    this.group.add(this.terrainMeshes.group);
    this.terrainMeshes.detail.start(); // placeholders fill on the first idle moment
    const catchMat = new THREE.ShadowMaterial({ opacity: 0.45 });
    // it follows the player at ground level: over the dug pool it would hide the water (and the
    // basin terrain already receives its own shadows), so it leaves the same hole as the ground
    catchMat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vCatchXZ;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCatchXZ = (modelMatrix * vec4(transformed, 1.0)).xz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vCatchXZ;')
        .replace('void main() {', `void main() {\n  if (length(vCatchXZ - vec2(${WATER.pool.x.toFixed(2)}, ${WATER.pool.z.toFixed(2)})) < ${POOL_HOLE.toFixed(2)}) discard;`);
    };
    this.shadowCatch = new THREE.Mesh(new THREE.PlaneGeometry(90, 90).rotateX(-Math.PI / 2), catchMat);
    this.shadowCatch.position.y = 0.02;
    this.shadowCatch.receiveShadow = true;
    this.group.add(this.shadowCatch);

    // the edge of the world: a curtain of neon
    this.edgeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x19e3c9).multiplyScalar(1.3), transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const curtain = new THREE.PlaneGeometry(WORLD_HALF * 2, 12);
    curtain.translate(0, 6, 0);
    for (const [x, z, ry] of [[0, -WORLD_HALF, 0], [0, WORLD_HALF, 0], [-WORLD_HALF, 0, Math.PI / 2], [WORLD_HALF, 0, Math.PI / 2]] as const) {
      const w = new THREE.Mesh(curtain, this.edgeMat);
      w.position.set(x, 0, z);
      w.rotation.y = ry;
      w.name = 'edge-curtain';
      this.group.add(w);
    }

    // ---- solid props: ruins, rocks, the glass city, lamps, signs (baobabs are now trees,
    //      built just below) ----
    this.props = new WorldProps(layout);
    this.group.add(this.props.group);
    const rng = new Rng(7);

    // ---- the savanna forest: leaning acacias filled in around the hand-placed baobab
    //      anchors from the layout, so the player-spawn clearing and existing sightlines are
    //      unchanged. Both variants share one wind/push field with the grass (see `follow`
    //      and `update`), so the whole ground cover reads as one living world. ----
    const baobabAnchors: Placement[] = layout.baobabs.map((b) => ({ x: b.x, z: b.z, rot: b.rot, scale: b.s, variant: BAOBAB_VARIANT }));
    this.forest = this.buildForest(treeQuality, baobabAnchors);
    this.group.add(this.forest.group);

    // ---- crystal spires you can shatter ----
    layout.spires.forEach((sp, i) => {
      const spire = new GlassSpire(sp.x, sp.z, 72, 100 + i);
      this.spires.push(spire);
      this.group.add(spire.group);
    });

    // ---- Mend Dome ----
    this.dome = new THREE.Group();
    this.domeMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      uniforms: { uTime: { value: 0 }, uPulse: { value: 0 }, uCol: { value: new THREE.Color(1.0, 0.75, 0.3) }, uDesat: { value: 0 }, uInside: { value: 0 } },
      vertexShader: /* glsl */ `varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vP = position; vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: /* glsl */ `
        varying vec3 vN; varying vec3 vV; varying vec3 vP;
        uniform float uTime, uPulse, uDesat, uInside; uniform vec3 uCol;
        void main(){
          float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
          float rings = smoothstep(0.06, 0.0, abs(fract(vP.y * 0.12 - uTime * 0.22) - 0.5) - 0.42);
          float lat = smoothstep(0.96, 1.0, max(abs(sin(vP.x * 0.5 + vP.z * 0.3)), abs(sin(vP.y * 0.45 + vP.x * 0.2))));
          float crack = step(0.985, fract(sin(floor(vP.x * 0.8) * 12.9 + floor(vP.y * 0.8) * 78.2) * 437.5)) * uDesat;
          float a = f * 0.55 + rings * 0.45 + lat * 0.2 + 0.05;
          a = (a * (1.0 - crack) + uPulse * 0.8) * (1.0 - uInside * 0.92);
          gl_FragColor = vec4(mix(uCol, vec3(0.7), uDesat * 0.7) * (1.0 + uPulse * 2.0) * a, a);
        }
      `,
    });
    const shell = new THREE.Mesh(new THREE.SphereGeometry(20, 40, 24, 0, Math.PI * 2, 0, Math.PI / 2), this.domeMat);
    shell.scale.y = 0.72;
    this.domeWire = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(20.2, 2), 12),
      new THREE.LineBasicMaterial({ color: new THREE.Color(1.0, 0.75, 0.3).multiplyScalar(1.6), transparent: true, opacity: 0.45, fog: false }),
    );
    this.domeWire.scale.y = 0.72;
    this.dome.add(shell, this.domeWire);
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(21 + i * 1.6, 0.18, 8, 96).rotateX(Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.75, 0.3).multiplyScalar(2), transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
      );
      ring.position.y = 0.3;
      this.domeRings.push(ring);
      this.dome.add(ring);
    }
    // motes drawn toward the dome, like moths
    const n = 160;
    const mp = new Float32Array(n * 3);
    const ms = new Float32Array(n);
    const mr = new Rng(21);
    for (let i = 0; i < n; i++) {
      const a = mr.next() * Math.PI * 2;
      const rad = 26 + mr.next() * 26;
      mp[i * 3] = Math.cos(a) * rad;
      mp[i * 3 + 1] = mr.next() * 14;
      mp[i * 3 + 2] = Math.sin(a) * rad;
      ms[i] = mr.next();
    }
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.BufferAttribute(mp, 3));
    mg.setAttribute('aSeed', new THREE.BufferAttribute(ms, 1));
    this.domeMotes = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      uniforms: { uTime: { value: 0 } },
      vertexShader: /* glsl */ `
        uniform float uTime; attribute float aSeed; varying float vA;
        void main(){
          float t = fract(uTime * 0.07 + aSeed);
          vec3 p = mix(position, vec3(0.0, 4.0, 0.0), t * t);
          vA = sin(t * 3.14159);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = 90.0 / max(-mv.z, 1.0) * (0.6 + aSeed);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `varying float vA; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.0, d) * vA; gl_FragColor = vec4(vec3(1.0, 0.8, 0.4) * a * 2.0, a); }`,
    });
    this.dome.add(new THREE.Points(mg, this.domeMotes));
    this.dome.position.set(DOME.x, 0, DOME.z);
    this.group.add(this.dome);

    // ---- MARU's signal on the horizon ----
    this.signal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.8, 2.6, 260, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff3b5c).multiplyScalar(2), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
    );
    this.signal.position.set(LAIR.x, 130, LAIR.z);
    this.signalGlow = new THREE.Mesh(
      new THREE.SphereGeometry(6, 16, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff3b5c).multiplyScalar(2.5), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
    );
    this.signalGlow.position.set(LAIR.x, 3, LAIR.z);
    this.group.add(this.signal, this.signalGlow);

    // ---- the Mesa's water: plateau stream, the falls in a real arc, the plunge pool, spray, mist ----
    this.water = new MesaWater(this.terrain, QUALITY_TIERS.high.water, terrainUniforms(this.terrain, this.heightTex));
    this.group.add(this.water.group);
    // trailhead cairns, trail-edge boulders and summit beacons
    this.markers = new TerrainMarkers(this.terrain);
    this.group.add(this.markers.group);

    // landmarks you can steer by from anywhere: a gold beam over the Dome, a white one over the tallest tower
    for (const [x, z, c] of [[DOME.x, DOME.z, 0xffc15a], [0, -92, 0xbfefff]] as const) {
      const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.6), transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 2.2, 240, 10, 1, true), m);
      beam.position.set(x, 120, z);
      this.beamMats.push(m);
      this.group.add(beam);
    }

    // ---- drifting gold dust ----
    const dn = 360;
    const dp = new Float32Array(dn * 3);
    for (let i = 0; i < dn; i++) {
      const a = rng.next() * Math.PI * 2, r = Math.sqrt(rng.next()) * 34;
      dp[i * 3] = Math.cos(a) * r; dp[i * 3 + 1] = rng.next() * 9; dp[i * 3 + 2] = Math.sin(a) * r;
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
    this.dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0xffd590, size: 0.1, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.group.add(this.dust);
  }

  /** Rebuilds the forest at a new quality tier (tree count and leaf-card density change, so
   *  unlike grass this needs fresh geometry rather than just an instance-count change).
   *  No-op if the tier is unchanged. */
  setTreeQuality(q: TreeQuality): void {
    if (q === this.treeQuality) return;
    this.treeQuality = q;
    const baobabAnchors = this.treePlacements.filter((p) => p.variant === BAOBAB_VARIANT);
    this.group.remove(this.forest.group);
    this.forest.dispose();
    this.forest = this.buildForest(q, baobabAnchors);
    this.group.add(this.forest.group);
  }

  /** Builds the instanced forest for a tier: scattered acacias plus the fixed baobab anchors.
   *  Records the placements (for debugging and re-tiering) and the variants it created. */
  private buildForest(q: TreeQuality, baobabAnchors: Placement[]): Forest {
    this.treeVariants = FOREST_VARIANTS.map((v) => buildTree(v.kind, v.seed, q));
    const weights = FOREST_VARIANTS.map((v) => v.weight);
    const scattered = scatterPlacements(
      TREE_COUNTS[q],
      { x: 0, z: 0, w: WORLD_HALF * 2 - FOREST_SCATTER.edgeMargin, d: WORLD_HALF * 2 - FOREST_SCATTER.edgeMargin },
      weights,
      FOREST_SCATTER.seed,
      FOREST_SCATTER.minSpacing,
      { x: START.x, z: START.z, r: FOREST_SCATTER.spawnClear },
    );
    this.treePlacements = [...scattered.filter((t) => offTerrain(t.x, t.z, 2.5)), ...baobabAnchors];
    return createForest(this.treeVariants, this.treePlacements, this.treeWind, q === 'high');
  }

  /** Terrain detail textures: strength by tier (render/terrain/detailArray.ts). */
  setDetailTier(tier: 'high' | 'medium' | 'low'): void {
    this.terrainMeshes.detail.setTier(tier);
  }

  /** Where the trees stand (for the low tier's blob shadows under them). */
  get treeSpots(): readonly { x: number; z: number; scale: number }[] {
    return this.treePlacements;
  }

  /** High tier: cascaded shadows (near and far) instead of the one following shadow box. */
  setCascades(on: boolean, camera: THREE.Camera | null = null): void {
    if (on === this.csmOn) return;
    this.csmOn = on;
    if (on) this.group.add(this.csm);
    else this.group.remove(this.csm);
    this.sun.visible = !on;
    // the far cascade skips small casters (the near one already draws them); off with the cascades
    setFarCascadeFrustum(on && !FAR_CULL_OFF ? this.csm.shadow.getFrustum(1) : null, camera);
    this.csm.shadow.map?.dispose();
    this.csm.shadow.map = null;
  }

  /** Resizes the sun's shadow map for a quality tier (0 leaves it as is; the renderer disables
   *  shadows entirely at that tier). Disposes the old map so the GPU memory is released. */
  setShadowMapSize(size: number, extent = this.shadowExtent): void {
    if (size <= 0) return;
    if (extent !== this.shadowExtent) {
      this.shadowExtent = extent;
      const sc = this.sun.shadow.camera;
      sc.left = -extent; sc.right = extent; sc.top = extent; sc.bottom = -extent;
      sc.updateProjectionMatrix();
    }
    // bias in step with the shadow texel, so a bigger box does not start to acne or peter-pan
    const texel = (2 * this.shadowExtent) / size;
    this.sun.shadow.bias = -0.00025 - texel * 0.00006;
    this.sun.shadow.normalBias = 0.6 * texel;
    if (this.sun.shadow.mapSize.x === size) return;
    this.sun.shadow.mapSize.set(size, size);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
  }

  /** The sun for this frame (from the day phase). */
  setSun(s: SunState): void {
    this.sunNow = s;
  }

  get sunState(): SunState {
    return this.sunNow;
  }

  /** Blend toward a new look (time of day and district). */
  setTarget(g: Grade): void {
    this.target = g;
  }

  /** Snap to a look without blending (new run). */
  snapTarget(g: Grade): void {
    this.target = g;
    this.live.set(g);
  }

  /** The Mend Dome was used: a shockwave rolls across the city. */
  pulse(): void {
    this.pulseT = 1;
    this.pulseOn = true;
  }

  get gradeSat(): number {
    return this.live.sat;
  }

  get gradeTint(): THREE.Color {
    return this.live.tint;
  }

  /** 0..1: strength of the dome shockwave flash right now. */
  get pulseAmount(): number {
    return this.pulseOn ? Math.max(0, Math.sin(Math.min(1, (1 - this.pulseT) * 3.2) * Math.PI) * (1 - (1 - this.pulseT) * 0.4)) : 0;
  }

  /** Follow the player: lights stay sharp near the action and the sun keeps its place in the frame. */
  follow(x: number, z: number, groundY = 0): void {
    this.px = x;
    this.pz = z;
    // the sky dome rides with the player, so its horizon is the horizon at every edge of the world
    this.skyMesh.position.set(x, 0, z);
    // the key light comes from the one sun; the shadow frustum rides up the mountain with the
    // player, and its centre snaps to whole shadow texels so edges do not crawl as he moves
    const s = this.sunNow;
    const f = this.lightF.set(-s.light[0], -s.light[1], -s.light[2]);
    const r = this.lightR.set(0, 1, 0).cross(f);
    if (r.lengthSq() < 1e-8) r.set(1, 0, 0);
    r.normalize();
    const u = this.lightU.copy(f).cross(r).normalize();
    const size = this.sun.shadow.mapSize.x || 2048;
    const texel = (2 * this.shadowExtent) / size;
    const tr = x * r.x + groundY * r.y + z * r.z;
    const tu = x * u.x + groundY * u.y + z * u.z;
    const dr = Math.round(tr / texel) * texel - tr;
    const du = Math.round(tu / texel) * texel - tu;
    const tx = x + r.x * dr + u.x * du;
    const ty = groundY + r.y * dr + u.y * du;
    const tz = z + r.z * dr + u.z * du;
    this.sun.target.position.set(tx, ty, tz);
    this.sun.position.set(tx + s.light[0] * 40, ty + s.light[1] * 40, tz + s.light[2] * 40);
    this.csm.position.set(s.light[0] * 100, s.light[1] * 100, s.light[2] * 100); // direction only: it shines toward the origin
    this.shadowCatch.position.set(Math.round(x), 0.02, Math.round(z));
    this.grass.setCenter(x, z - 6);
    this.lamp.position.set(x, 3.2 + groundY, z);
    // the disc sits far out along the sun's direction from above the player, so it is where the
    // light comes from and never sinks under the horizon however high he climbs
    this.sunWorld.set(x + s.disc[0] * 220, groundY + 12 + s.disc[1] * 220, z + s.disc[2] * 220);
    this.sunSprite.position.copy(this.sunWorld);
    // shafts lean from the sun back across the arena
    for (const m of this.shafts) {
      m.position.set(x + (this.sunWorld.x - x) * 0.25, 6 + groundY, z + (this.sunWorld.z - z) * 0.25);
      m.lookAt(x, 6 + groundY, z + 30);
    }
  }

  /** Tear loose the trees a tornado reaches. See `Forest.uproot`. */
  uprootTrees(x: number, z: number, radius: number, pick: (distance: number) => boolean): { x: number; z: number; scale: number }[] {
    return this.forest.uproot(x, z, radius, pick).map((p) => ({ x: p.x, z: p.z, scale: p.scale }));
  }

  /** Lab and tier hook: whether canopies cast shadows. */
  setCanopyShadows(on: boolean): void {
    this.forest.setCanopyShadows(on);
  }

  restoreTrees(): void {
    this.forest.restore();
  }

  update(dt: number, time: number, debt01: number, stageIdx: number, inst: number, domeUses: number, pushers: readonly Pusher[], env: Env): void {
    this.live.toward(this.target, Math.min(1, dt * 0.9));
    const g = this.live;
    this.alarm += (env.alarm - this.alarm) * Math.min(1, dt * 1.5);
    const strobe = 1 - this.alarm * (0.18 - 0.18 * Math.sin(time * 5.5)) ;
    // one atmosphere for sky, fog, ground, grass, glass and water (src/core/atmosphere)
    const atm = computeAtmosphere({
      grade: { horizon: [g.horizon.r, g.horizon.g, g.horizon.b], zenith: [g.zenith.r, g.zenith.g, g.zenith.b], fog: [g.fog.r, g.fog.g, g.fog.b] },
      debt01, alarm: this.alarm, strobe, inst, dust: env.dust, rain: env.rain, winter: env.winter, snow: env.snow, storm: env.storm, flash: env.flash,
    });
    const horizon = this.atmH.setRGB(atm.horizon[0], atm.horizon[1], atm.horizon[2]);
    const fogC = this.atmFog.setRGB(atm.fog[0], atm.fog[1], atm.fog[2]);
    this.fog.color.copy(fogC);
    this.fog.density = atm.fogDensity;
    (this.group.parent as THREE.Scene | null)?.background && ((this.group.parent as THREE.Scene).background as THREE.Color).copy(fogC);

    // sky + sun
    this.sky.uniforms.uH.value.copy(horizon);
    this.sky.uniforms.uFog.value.copy(fogC);
    this.sky.uniforms.uZ.value.copy(g.zenith);
    this.sky.uniforms.uSunCol.value.copy(g.sun);
    this.sky.uniforms.uTime.value = time;
    this.sky.uniforms.uNight.value = env.night;
    const sd = this.sunNow.disc;
    (this.sky.uniforms.uSunDir.value as THREE.Vector3).set(sd[0], sd[1], sd[2]);
    this.sunMat.color.copy(g.sun).multiplyScalar(1.15 + this.pulseAmount * 1.2);
    for (const m of this.shafts) {
      (m.material as THREE.MeshBasicMaterial).color.copy(g.sun);
      (m.material as THREE.MeshBasicMaterial).opacity = (0.012 + 0.006 * Math.sin(time * 0.6) + this.pulseAmount * 0.03 + inst * 0.01) * strobe * (1 - this.sunNow.moon);
    }

    // lights
    this.hemi.color.copy(g.hemiSky).lerp(RED, debt01 * 0.5).multiplyScalar(strobe);
    this.hemi.groundColor.copy(g.hemiGround);
    this.hemi.intensity = 0.85 - 0.25 * debt01;
    this.sun.color.copy(g.key);
    this.sun.intensity = 1.25 * this.sunNow.intensity + this.pulseAmount * 0.7;
    this.csm.color.copy(this.sun.color);
    this.csm.intensity = this.sun.intensity;
    // the flat ground's shadow catcher matches how dark the lit terrain's shadows are
    const catchK = this.sun.intensity / (this.sun.intensity + this.hemi.intensity * 0.9 + 1e-3);
    (this.shadowCatch.material as THREE.ShadowMaterial).opacity = Math.min(0.5, Math.max(0.12, 0.62 * catchK));
    this.lamp.color.set(0x6ff7ff).lerp(RED, debt01);
    this.lamp.intensity = 14 * (stageIdx >= 2 ? 0.7 + 0.3 * Math.sin(time * 21) * Math.sin(time * 7) : 1);

    // glass
    glassShared.uTime.value = time;
    glassShared.uNight.value = env.night;
    glassShared.uSkyH.value.copy(horizon);
    glassShared.uSkyZ.value.copy(g.zenith);
    glassShared.uSunCol.value.copy(g.sun);
    glassShared.uSunDir.value.set(sd[0], sd[1], sd[2]);
    glassShared.uFlicker.value = Math.min(1, inst * 0.9 + debt01 * 0.2);
    glassShared.uPulse.value = this.pulseAmount * 0.6;
    glassShared.uDesat.value = Math.min(1, domeUses * 0.14 + inst * 0.2);
    glassShared.uFogColor.value.copy(fogC);
    glassShared.uFogDensity.value = this.fog.density;

    // ground + grass
    const ground = this.groundMat.uniforms;
    ground.uTime.value = time;
    updateClouds(time, this.sunNow.intensity * (1 - this.sunNow.moon), env.rain, !!env.reducedMotion);
    (ground.uFogColor.value as THREE.Color).copy(fogC);
    ground.uFogDensity.value = atm.fogDensity;
    ground.uDebt.value = debt01;
    ground.uNight.value = env.night;
    this.night = env.night;
    ground.uWet.value = env.wet;
    ground.uSnow.value = env.settled;
    ground.uSky.value.copy(g.horizon);
    ground.uEarth.value.copy(g.grassBase).multiplyScalar(0.9).add(new THREE.Color(0.1, 0.06, 0.03));
    this.floorMat.color.copy(g.grassBase).multiplyScalar(0.55);
    if (this.pulseOn) {
      this.pulseT = Math.max(0, this.pulseT - dt / 2.4);
      ground.uPulseR.value = (1 - this.pulseT) * 80;
      ground.uPulseA.value = this.pulseT;
      if (this.pulseT <= 0) { this.pulseOn = false; ground.uPulseA.value = 0; }
    }
    this.grass.setColors(g.grassBase, g.grassTip, fogC, this.fog.density, Math.min(0.85, domeUses * 0.1 + inst * 0.25));
    this.fire.update(dt, env);
    this.grass.update(dt, time, pushers);

    // trees: same wind clock and push field as the grass, so the whole ground cover sways
    // and bends away from CHAGY together
    updateTreeWind(this.treeWind, time, pushers);
    const sl = this.sunNow.light;
    this.treeWind.uSun.value.set(sl[0], sl[1], sl[2]);
    this.forest.sync();

    // edge curtain, runes, night props
    const rimColor = new THREE.Color(0x19e3c9).lerp(RED, debt01).multiplyScalar(1.1);
    this.edgeMat.color.copy(rimColor);
    this.props.update(this.px, this.pz, time, env.night, rimColor);
    for (const m of this.beamMats) m.opacity = 0.12 + env.night * 0.2 + 0.03 * Math.sin(time * 1.3);

    // dome
    // standing inside the Dome the shell, wire and rings fade, or the whole screen would glow
    const inside = 1 - Math.min(1, Math.max(0, (Math.hypot(this.px - DOME.x, this.pz - DOME.z) - (DOME.r - 8)) / 10));
    this.domeMat.uniforms.uInside.value = inside;
    (this.domeWire.material as THREE.LineBasicMaterial).opacity = 0.45 * (1 - inside * 0.9);
    this.domeMat.uniforms.uTime.value = time;
    this.domeMat.uniforms.uPulse.value = this.pulseAmount;
    this.domeMat.uniforms.uDesat.value = Math.min(1, domeUses * 0.14 + inst * 0.25);
    this.domeMotes.uniforms.uTime.value = time;
    this.domeRings.forEach((r, i) => {
      const k = (time * 0.18 + i / 3) % 1;
      r.position.y = k * 13;
      r.scale.setScalar(Math.sqrt(Math.max(0.02, 1 - Math.pow(k * 0.95, 2))) * (1 + this.pulseAmount * 0.15));
      (r.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.7 * (1 - Math.min(0.6, domeUses * 0.08)) * (1 - inside * 0.9);
    });

    // MARU's signal sharpens as the world frays
    (this.signal.material as THREE.MeshBasicMaterial).opacity = 0.35 + 0.15 * Math.sin(time * 1.7) + debt01 * 0.2 + this.alarm * 0.4;
    this.signalGlow.scale.setScalar(1 + 0.15 * Math.sin(time * 2.1) + debt01 * 0.5);
    this.dust.rotation.y = time * 0.01;
    this.dust.position.y = Math.sin(time * 0.3) * 0.3;
    this.dust.position.x = this.px;
    this.dust.position.z = this.pz;

    // the Mesa's water and the terrain's snow sparkle
    const wl = this.waterLook;
    wl.night = env.night;
    wl.sunDir.copy(this.sun.position).sub(this.sun.target.position).normalize();
    wl.sunCol.copy(this.sun.color).multiplyScalar(this.sun.intensity);
    wl.hemiSky.copy(this.hemi.color).multiplyScalar(this.hemi.intensity);
    wl.hemiGround.copy(this.hemi.groundColor).multiplyScalar(this.hemi.intensity);
    wl.skyH.copy(this.sky.uniforms.uH.value as THREE.Color);
    wl.skyZ.copy(g.zenith);
    wl.fogColor.copy(this.fog.color);
    wl.fogDensity = this.fog.density;
    wl.windSpeed = 0.8 + env.storm * 4 + env.dust * 1.5;
    wl.rain = env.rain;
    wl.snow = env.snow;
    wl.focusX = this.px;
    wl.focusZ = this.pz;
    this.water.update(dt, time, wl);
    this.terrainMeshes.update(time, this.night);
    this.markers.update(time, this.night);
  }
}
