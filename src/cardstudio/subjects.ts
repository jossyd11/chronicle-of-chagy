import * as THREE from 'three';
import { ALLIES } from '../core/allies/allyDefinitions';
import type { AllyId } from '../core/allies/allyTypes';
import { WEAPONS, type WeaponId } from '../core/weapons';
import type { EnemyKind } from '../core/waves';
import { Character, loadChagy } from '../render/chagy';
import { loadAllyAsset } from '../render/loadAlly';
import { SquirrelActor } from '../render/SquirrelActor';
import { PakoActor } from '../render/ally/PakoActor';
import { buildEnemyModel } from '../render/enemyModels';
import { loadWorldModel } from '../render/worldGlb';
import { buildWeapon } from '../render/weaponModels';
import type { StudioSpec } from './spec';
import { buildBigBang, buildBubble, buildMendDome, buildRiftCage, buildYawaDebris, glow } from './props';
import { REGION_LANDMARKS } from './regions';
import { POWERUP_FX, fxBarrier, fxTerminals, type PowerUpFx, weaponDetail } from './fx';

/** Fixed simulation step: every capture advances animation the same way, so renders repeat exactly. */
const DT = 1 / 60;

export interface Subject {
  root: THREE.Object3D;
}

const castAll = (o: THREE.Object3D): void => {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (m.isMesh && !(m.material as THREE.Material).transparent) { m.castShadow = true; m.receiveShadow = true; }
  });
};

function steps(n: number, fn: (i: number) => void): void {
  for (let i = 0; i < n; i++) fn(i);
}

/** CHAGY, optionally holding a weapon, posed from code exactly as in the game. */
async function buildChagy(spec: StudioSpec, kind: 'player' | 'echo' = 'player'): Promise<{ c: Character; root: THREE.Group }> {
  const gltf = await loadChagy();
  const c = new Character(gltf, kind);
  const root = new THREE.Group();
  root.add(c.root);
  if (spec.weapon) {
    c.setArmed(true);
    c.draw();
    const hand = new THREE.Group();
    if (c.handBone) {
      c.handBone.add(hand);
      hand.position.copy(c.handGrip.pos);
      hand.quaternion.copy(c.handGrip.quat);
    }
    hand.scale.setScalar(1 / c.modelScale);
    hand.add(buildWeapon(spec.weapon as WeaponId, false));
  }
  steps(120, () => c.animate(DT, 0, false, false));
  return { c, root };
}

/** The Visor Laser has no held model (it mounts on CHAGY's head), so its card shows CHAGY firing the beam from the visor. */
async function buildVisorLaser(): Promise<{ root: THREE.Group }> {
  const { c, root } = await buildChagy({ ...({} as StudioSpec), weapon: undefined });
  c.setVisorCharge(1);
  steps(30, () => c.animate(DT, 0, false, false));
  root.updateMatrixWorld(true);
  const eye = new THREE.Vector3();
  (c.headBone ?? c.root).getWorldPosition(eye);
  eye.y += 0.02;
  const color = WEAPONS.laser.color;
  const beam = new THREE.Group();
  for (const [r, mat] of [[0.012, glow(0xffffff, 6)], [0.05, glow(color, 2.4)]] as const) {
    const len = 4.2;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.6, len, 12, 1, true).rotateX(Math.PI / 2).translate(0, 0, len / 2), mat);
    beam.add(m);
  }
  beam.position.copy(eye).add(new THREE.Vector3(0, 0, 0.12));
  root.add(beam);
  return { root };
}

async function buildSquirrel(id: AllyId, action: string, ghost = false): Promise<SquirrelActor> {
  const asset = await loadAllyAsset('squirrel');
  const a = new SquirrelActor(asset, ALLIES[id]);
  if (action === 'strike') {
    a.strike('melee');
    steps(24, () => a.update(DT, 'MELEE', false, 0, true));
  } else if (action === 'zap') {
    a.strike('zap');
    steps(22, () => a.update(DT, 'ATTACK', false, 0, true));
  } else if (action === 'hack') {
    steps(40, () => a.update(DT, 'HACK', false, 0, true));
  } else {
    steps(70, () => a.update(DT, 'IDLE', false));
  }
  if (ghost) a.setOpacity(0.28);
  return a;
}

async function buildPako(action: string): Promise<PakoActor> {
  const asset = await loadAllyAsset('pako');
  const p = new PakoActor(asset);
  if (action === 'frozen') {
    p.setFrozen(true);
    steps(60, () => p.update(DT, 'IDLE', false));
  } else if (action === 'thaw') {
    p.setFrozen(true);
    steps(10, () => p.update(DT, 'IDLE', false));
    p.thaw();
    steps(26, () => p.update(DT, 'IDLE', false));
  } else {
    p.setShield(true, 1);
    steps(80, () => p.update(DT, 'IDLE', false));
  }
  return p;
}

async function buildCrab(): Promise<THREE.Object3D> {
  const model = await loadWorldModel('veh_shared_crab_red_a', 0) ?? await loadWorldModel('veh_shared_crab_red_a', 1);
  if (!model) throw new Error('crab model missing');
  const { scale, offset } = model.fit(1.9);
  const mesh = new THREE.Mesh(model.geometry, model.material.clone());
  mesh.scale.setScalar(scale);
  mesh.position.copy(offset);
  const g = new THREE.Group();
  g.add(mesh);
  // gatling heat: glowing muzzle rings on the twin guns, as the game's CRAB_WEAPON muzzles sit
  for (const x of [-0.85, 0.85]) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.02, 8, 20), glow(0xff5a3c, 3));
    r.position.set(x, 0.85, 1.7);
    g.add(r);
  }
  return g;
}

/** A power-up card: the character it belongs to with its effect around them. */
async function buildPowerUp(id: PowerUpFx): Promise<THREE.Object3D> {
  const g = new THREE.Group();
  switch (id) {
    case 'dilation': {
      const { root } = await buildChagy({ ...({} as StudioSpec), weapon: 'pistol' });
      g.add(root);
      break;
    }
    case 'overclock': {
      const a = await buildSquirrel('overclocked', 'zap');
      g.add(a.root);
      break;
    }
    case 'aegis': {
      const p = await buildPako('guard');
      g.add(p.root);
      break;
    }
    case 'slipstream': {
      const { c, root } = await buildChagy({ ...({} as StudioSpec), weapon: undefined });
      // run: move the root so the gait measures real speed, then slide the wrapper back so he stays at the origin
      for (let i = 0; i < 90; i++) { c.root.position.z += 6.4 * DT; c.animate(DT, 0, true, false); }
      root.position.z -= c.root.position.z;
      g.add(root);
      break;
    }
    case 'nova': {
      const { c, root } = await buildChagy({ ...({} as StudioSpec), weapon: undefined });
      c.melee();
      steps(9, () => c.animate(DT, 0, false, false));
      g.add(root);
      break;
    }
  }
  g.add(POWERUP_FX[id]());
  return g;
}

/** A region card: the region's landmark with the character its dominance calls for (squirrels, PAKO, both, or CHAGY) in front. */
async function buildRegion(spec: StudioSpec): Promise<THREE.Object3D> {
  const id = spec.ref.replace(/^region-/, '');
  const landmark = REGION_LANDMARKS[id];
  if (!landmark) throw new Error(`no landmark for region ${id}`);
  const g = new THREE.Group();
  g.add(landmark());
  switch (id) {
    case 'burrow-labs': g.add((await buildSquirrel('hacker', 'hack')).root); break;
    case 'acorn-spire': g.add((await buildSquirrel('rookie', 'idle')).root); break;
    case 'mercenary-row': g.add((await buildPako('guard')).root); break;
    case 'paradox-market': {
      const p = (await buildPako('guard')).root;
      p.position.x = -1.2;
      const b = (await buildSquirrel('brawler', 'strike')).root;
      b.position.x = 1.3;
      g.add(p, b);
      break;
    }
    case 'singularity-fields': g.add((await buildSquirrel('prime', 'idle')).root); break;
    case 'the-knot': {
      g.add((await buildChagy({ ...({} as StudioSpec), weapon: undefined })).root);
      const maru = buildEnemyModel('maru');
      maru.animate(0.9, 0, 0, 0);
      maru.group.scale.setScalar(0.8);
      maru.group.position.set(-2.8, 2.6, -3.2);
      g.add(maru.group);
      break;
    }
    default: g.add((await buildChagy({ ...({} as StudioSpec), weapon: spec.weapon })).root);
  }
  return g;
}

async function buildScene(spec: StudioSpec): Promise<THREE.Object3D> {
  const g = new THREE.Group();
  switch (spec.ref) {
    case 'mend-dome':
      g.add(buildMendDome());
      break;
    case 'yawa-zone': {
      const pako = await buildPako('frozen');
      g.add(pako.root, buildBubble(2.15, false), buildYawaDebris());
      const bb = buildBigBang();
      bb.scale.setScalar(0.55);
      bb.position.set(-3.2, 0, -2.4);
      bb.rotation.y = 0.7;
      g.add(bb);
      break;
    }
    case 'unbinding': {
      const prime = await buildSquirrel('prime', 'idle');
      prime.setCaptive(true);
      prime.setCaptiveStrain(0.85);
      steps(40, () => prime.update(DT, 'REBOOT', false));
      g.add(buildRiftCage(), prime.root);
      const echoes: [AllyId, number, number][] = [['rookie', -2.0, -1.2], ['hacker', 2.1, -1.5], ['brawler', -1.4, -2.6], ['overclocked', 1.5, -2.8]];
      for (const [id, x, z] of echoes) {
        const e = await buildSquirrel(id, 'idle', true);
        e.root.position.set(x, 0, z);
        e.root.rotation.y = -x * 0.15;
        g.add(e.root);
      }
      break;
    }
    case 'thaw': {
      const pako = await buildPako('thaw');
      g.add(pako.root, buildBubble(2.2, true), buildYawaDebris());
      break;
    }
    case 'hack-heist': {
      const hacker = await buildSquirrel('hacker', 'hack');
      g.add(hacker.root, fxTerminals());
      break;
    }
    case 'hold-the-line': {
      const brawler = await buildSquirrel('brawler', 'strike');
      g.add(brawler.root, fxBarrier());
      break;
    }
    case 'roaming-cages': {
      const rookie = await buildSquirrel('rookie', 'idle');
      rookie.setCaptive(true);
      rookie.setCaptiveStrain(0.7);
      steps(40, () => rookie.update(DT, 'REBOOT', false));
      g.add(buildRiftCage(), rookie.root);
      for (const [x, z, s] of [[-3.1, -2.2, 0.8], [3.0, -3.0, 0.7]] as const) {
        const c = buildRiftCage();
        c.position.set(x, 0, z);
        c.scale.setScalar(s);
        g.add(c);
      }
      break;
    }
    default: {
      if (spec.ref.startsWith('region-')) { g.add(await buildRegion(spec)); break; }
      const m = /^powerup-(.+)$/.exec(spec.ref);
      if (m && m[1] in POWERUP_FX) { g.add(await buildPowerUp(m[1] as PowerUpFx)); break; }
      throw new Error(`unknown scene ${spec.ref}`);
    }
  }
  return g;
}

/** Builds the subject for a card and leaves it posed, standing on y = 0. */
export async function buildSubject(spec: StudioSpec): Promise<Subject> {
  let root: THREE.Object3D;
  switch (spec.subject) {
    case 'chagy':
      root = (await buildChagy(spec)).root;
      break;
    case 'echo': {
      // CHAGY with the Echo Shadow trailing behind him: the ghosts are the game's own echo characters
      const main = await buildChagy(spec);
      const g = new THREE.Group();
      g.add(main.root);
      const fade = [0.55, 0.32, 0.16];
      for (let i = 0; i < fade.length; i++) {
        const e = await buildChagy(spec, 'echo');
        e.c.setEchoTint(0);
        e.c.setOpacity(fade[i]);
        e.root.position.set(-0.55 * (i + 1), 0, -0.45 * (i + 1));
        g.add(e.root);
      }
      root = g;
      break;
    }
    case 'ally': {
      if (spec.ref === 'pako') root = (await buildPako(spec.action ?? 'guard')).root;
      else {
        const main = await buildSquirrel(spec.ref as AllyId, spec.action ?? 'idle');
        root = main.root;
        if (spec.ref === 'prime') {
          // the Day 1 to Day 150 progression as ghost echoes behind the main figure
          const g = new THREE.Group();
          g.add(main.root);
          const echoes: [AllyId, number, number][] = [['rookie', -1.5, -1.0], ['hacker', 1.5, -1.3], ['brawler', -0.8, -2.0], ['overclocked', 0.9, -2.3]];
          for (const [id, x, z] of echoes) {
            const e = await buildSquirrel(id, 'idle', true);
            e.root.position.set(x, 0, z);
            g.add(e.root);
          }
          root = g;
        }
      }
      break;
    }
    case 'enemy': {
      if (spec.ref === 'bigbang') { root = buildBigBang(); break; }
      const m = buildEnemyModel(spec.ref as EnemyKind);
      m.animate(0.9, 0, 0, 0);
      root = m.group;
      if (spec.ref === 'drone') root.position.y = 0.9; // the game lifts drones to hover height
      break;
    }
    case 'weapon': {
      const id = spec.ref as WeaponId;
      if (!(id in WEAPONS)) throw new Error(`unknown weapon ${id}`);
      if (id === 'laser') { root = (await buildVisorLaser()).root; break; }
      const weapon = buildWeapon(id, false);
      const base = new THREE.Group();
      base.add(weapon, weaponDetail(id, weapon));
      root = base;
      break;
    }
    case 'vehicle':
      root = await buildCrab();
      break;
    case 'scene':
      root = await buildScene(spec);
      break;
    default:
      throw new Error(`unknown subject ${String(spec.subject)}`);
  }
  castAll(root);
  return { root };
}

