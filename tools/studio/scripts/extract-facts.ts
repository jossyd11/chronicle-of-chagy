/**
 * Facts extractor: reads the game repo and writes context/facts.json. Each fact carries the
 * source file and line it was read from and the commit it was read at. The copy generator and
 * the claims guard may only rely on these facts and the lore folder.
 *
 * Two kinds of fact:
 *  - parsed: regions, weapons, power-ups, enemies, squirrel variants, controls (read from code/README)
 *  - anchored: curated statements tied to a line that must still exist in the code. If the anchor
 *    is gone the fact is dropped and reported, so facts never outlive the code that backs them.
 *
 * It also copies the story bible and lore steering into context/lore/, removing banned terms.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Fact, FactsFile } from '../core/types.ts';
import { GAME_ROOT, STUDIO_ROOT, loadBannedTerms, scrubBanned } from '../server/paths.ts';

const read = (rel: string): string => fs.readFileSync(path.join(GAME_ROOT, rel), 'utf8');
const lineOf = (text: string, index: number): number => text.slice(0, index).split('\n').length;

function find(rel: string, re: RegExp): { line: number; match: RegExpExecArray } | null {
  const text = read(rel);
  const m = re.exec(text);
  return m ? { line: lineOf(text, m.index), match: m } : null;
}

const facts: Fact[] = [];
const dropped: string[] = [];
const add = (f: Fact): void => { if (!facts.some((x) => x.id === f.id)) facts.push(f); };

function anchored(id: string, kind: Fact['kind'], name: string, rel: string, re: RegExp, extra: Partial<Fact> = {}): void {
  const hit = fs.existsSync(path.join(GAME_ROOT, rel)) ? find(rel, re) : null;
  if (!hit) { dropped.push(`${id} (${rel}: ${re})`); return; }
  add({ id, kind, name, status: 'available', source: { file: rel, line: hit.line }, ...extra });
}

// ---- parsed: regions -------------------------------------------------------------------------
{
  const rel = 'src/core/map.ts';
  const text = read(rel);
  const block = /export const REGION_NAMES[^{]*\{([\s\S]*?)\};/.exec(text);
  if (block) {
    const base = block.index + block[0].indexOf(block[1]);
    for (const m of block[1].matchAll(/(\w+):\s*'([^']+)'/g)) {
      const title = m[2].replace(/^THE\s+/, '');
      add({ id: `region-${m[1]}`, kind: 'region', name: m[2], aliases: [title, title.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())], status: 'available', source: { file: rel, line: lineOf(text, base + (m.index ?? 0)) } });
    }
  }
  for (const m of text.matchAll(/export const (DOME|CAMPUS|START|LAIR|DESERT|WINTER) = \{ x: (-?\d+), z: (-?\d+)/g)) {
    add({ id: `loc-${m[1].toLowerCase()}`, kind: 'location', name: m[1].toLowerCase(), value: `${m[2]},${m[3]}`, status: 'available', detail: `world position x ${m[2]}, z ${m[3]}`, source: { file: rel, line: lineOf(text, m.index ?? 0) } });
  }
}

// ---- parsed: weapons -------------------------------------------------------------------------
{
  const rel = 'src/core/weapons.ts';
  const text = read(rel);
  let n = 0;
  for (const m of text.matchAll(/id: '(\w+)', name: '([^']+)', key: '(\d)'/g)) {
    n++;
    add({ id: `weapon-${m[1]}`, kind: 'weapon', name: m[2], aliases: [m[2].toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())], status: 'available', detail: `key ${m[3]}`, source: { file: rel, line: lineOf(text, m.index ?? 0) } });
  }
  add({ id: 'count-weapons', kind: 'number', name: 'weapons', value: n, detail: `${n} materialized weapons`, status: 'available', source: { file: rel, line: 29 } });
}

// ---- parsed: power-ups -----------------------------------------------------------------------
{
  const rel = 'src/core/powerups.ts';
  const text = read(rel);
  let n = 0;
  for (const m of text.matchAll(/id: '(\w+)', name: '([^']+)', letter: '\w', duration: (\d+)/g)) {
    n++;
    add({ id: `powerup-${m[1]}`, kind: 'powerup', name: m[2], aliases: [m[2].toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())], value: Number(m[3]) || undefined, detail: Number(m[3]) ? `lasts ${m[3]} s` : 'instant', status: 'available', source: { file: rel, line: lineOf(text, m.index ?? 0) } });
  }
  add({ id: 'count-powerups', kind: 'number', name: 'power-ups', value: n, status: 'available', source: { file: rel, line: 3 } });
}

// ---- parsed: enemies -------------------------------------------------------------------------
{
  const rel = 'src/core/waves.ts';
  const hit = find(rel, /export type EnemyKind = ([^;]+);/);
  if (hit) {
    for (const k of hit.match[1].matchAll(/'(\w+)'/g)) {
      add({ id: `enemy-${k[1]}`, kind: k[1] === 'maru' ? 'character' : 'enemy', name: k[1] === 'maru' ? 'MARU' : k[1], aliases: [k[1].toUpperCase(), `${k[1]}s`], status: 'available', detail: k[1] === 'maru' ? 'boss' : "one of MARU's machines", source: { file: rel, line: hit.line } });
    }
  }
}

// ---- parsed: squirrel variants ---------------------------------------------------------------
{
  const rel = 'src/core/allies/allyDefinitions.ts';
  const text = read(rel);
  for (const m of text.matchAll(/id: '(\w+)', label: '([^']+)', model: 'squirrel'/g)) {
    add({ id: `variant-${m[1]}`, kind: 'character', name: m[2].replace(/\s*\(.*\)/, ''), aliases: [m[2]], status: 'available', detail: 'Hedonistic Squirrel copy from the paradox', source: { file: rel, line: lineOf(text, m.index ?? 0) } });
  }
}

// ---- parsed: controls (README) ---------------------------------------------------------------
{
  const rel = 'README.md';
  const text = read(rel);
  for (const m of text.matchAll(/^\| (`[^|]+`(?: \([^)]*\))?) \| ([^|]+) \|$/gm)) {
    const keys = m[1].replace(/`/g, '').trim();
    const action = m[2].trim();
    const id = `control-${keys.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
    add({ id, kind: 'control', name: action.split(/[.(]/)[0].trim(), detail: `${keys}: ${action}`, status: 'available', source: { file: rel, line: lineOf(text, m.index ?? 0) } });
  }
}

// ---- anchored facts (code that must exist) ---------------------------------------------------
anchored('char-chagy', 'character', 'CHAGY', 'src/render/chagy.ts', /export class Character/, { detail: 'the player: a self-proclaimed mad scientist with a glowing visor', aliases: ['Chagy'] });
anchored('char-squirrel', 'character', 'Hedonistic Squirrel', 'src/render/SquirrelActor.ts', /class SquirrelActor/, { aliases: ['the Squirrel', 'Squirrel', 'squirrels'], detail: 'cyborg companion freed from Rift Cages; fights beside CHAGY' });
anchored('char-pako', 'character', 'PAKO', 'src/render/ally/PakoActor.ts', /class PakoActor/, { aliases: ['Pako'], detail: 'ex-mercenary frozen in stasis; thaws and fights in the squad behind his Stasis Shield' });
anchored('feat-echo-shadow', 'feature', 'Echo Shadow', 'src/core/echoEvents.ts', /ECHO_DELAY/, { value: 0.5, detail: "CHAGY's shadow replays his moves 0.5 s late as a power-up", aliases: ['echo', 'Echo Strike', 'shadow'] });
anchored('feat-time-debt', 'feature', 'Time Debt', 'src/core/timeDebt.ts', /./, { detail: 'debt 0 to 100 in four stages: STABLE, FLICKER, FRACTURE, COLLAPSE; at 100 a Temporal Backlash', aliases: ['debt', 'Temporal Backlash', 'STABLE', 'FLICKER', 'FRACTURE', 'COLLAPSE'], value: 100 });
anchored('feat-materialize', 'ability', 'weapon materialization', 'src/render/materialize.ts', /./, { detail: 'weapons materialize from thin air', aliases: ['materialize', 'materializing'] });
anchored('feat-visor-beam', 'ability', 'visor beam', 'src/render/visorBeam.ts', /./, { aliases: ['visor', 'visor laser'] });
anchored('feat-levitate', 'ability', 'jump and levitate', 'src/core/movement/airMovement.ts', /./, { aliases: ['levitate', 'levitation', 'jump', 'ground-pound', 'ground pound'] });
anchored('feat-dash', 'ability', 'dash', 'src/game/Game.ts', /input\.consume\('Space'\)/, { aliases: ['dashes', 'dodge', 'Phase dodge'] });
anchored('feat-punch', 'ability', 'punch', 'src/game/Game.ts', /input\.consume\('KeyX'\)/, { aliases: ['melee', 'swing', 'boost-hop', 'hop'] });
anchored('feat-flow', 'feature', 'Flow', 'src/core/flow.ts', /./, { aliases: ['Flow streak', 'streaks'] });
anchored('feat-boss-maru', 'event', 'MARU boss fight', 'src/game/Game.ts', /maruDown/, { aliases: ['boss', 'MARU'] });
anchored('feat-storm', 'weather', 'storms', 'src/core/storm.ts', /./, { aliases: ['storm', 'thunder'] });
anchored('feat-lightning', 'weather', 'lightning', 'src/core/storm.ts', /[Ll]ightning/);
anchored('feat-tornado', 'weather', 'tornado', 'src/core/storm.ts', /[Tt]ornado/, { aliases: ['tornadoes', 'uprooted trees', 'uproots trees'] });
anchored('feat-rain', 'weather', 'rain and dust', 'src/core/weather.ts', /./, { aliases: ['rain', 'dust', 'snow', 'blizzard'] });
anchored('feat-fire', 'event', 'grass fire', 'src/core/fire/fireField.ts', /./, { aliases: ['fire', 'wildfire', 'burning grass'] });
anchored('feat-daynight', 'feature', 'day and night cycle', 'src/core/daynight.ts', /DAY_LENGTH/, { aliases: ['day/night', 'night', 'dusk', 'dawn'] });
anchored('feat-waterfall', 'location', 'waterfall', 'src/core/water/falls.ts', /./, { aliases: ['falls', 'plunge pool', 'pool', 'stream'] });
anchored('feat-rift', 'feature', 'Rift portals', 'src/render/rift.ts', /./, { aliases: ['Rift', 'rifts', 'portal'] });
anchored('feat-rift-cage', 'feature', 'Rift Cages', 'src/core/rift/riftCage.ts', /./, { aliases: ['Rift Cage', 'cage', 'cages', 'unbinding', 'Unbinding'] });
anchored('feat-squad', 'feature', 'squad of allies', 'src/core/squad/squadManager.ts', /./, { aliases: ['squad', 'allies', 'ally'] });
anchored('feat-stasis-shield', 'ability', 'Stasis Shield', 'src/core/allies/stasisShield.ts', /./);
anchored('feat-pako-thaw', 'event', "PAKO's thaw", 'src/core/allies/pakoThaw.ts', /THAW_DURATION/, { aliases: ['thaw', 'thaws', 'stasis bubble'] });
anchored('feat-pako-ride', 'ability', 'PAKO rides vehicles', 'src/game/allies/PakoRide.ts', /class|export/, { aliases: ['PAKO riding'] });
anchored('vehicle-buggy', 'vehicle', 'buggy', 'src/render/buggy.ts', /./, { aliases: ['buggies'] });
anchored('vehicle-hoverbike', 'vehicle', 'hoverbike', 'src/core/vehicles/footprint.ts', /hoverbike/, { aliases: ['hoverbikes', 'bike'] });
anchored('vehicle-crab', 'vehicle', 'Robotic Crab', 'src/core/crabWeapon.ts', /./, { aliases: ['crab', 'twin gatlings', 'gatlings'] });
anchored('feat-gunship', 'enemy', 'gunship', 'src/render/gunship.ts', /./, { aliases: ['ships'] });
anchored('feat-mend-dome', 'location', 'Mend Dome', 'src/core/map.ts', /export const DOME/, { aliases: ['the Dome', 'dome'] });
anchored('feat-trees', 'feature', 'acacia and baobab forest', 'src/render/forestConfig.ts', /./, { aliases: ['trees', 'forest', 'acacia', 'baobab'] });
anchored('feat-daily', 'feature', 'Daily Challenge', 'src/core/social/dailyChallenge.ts', /./, { aliases: ['daily run', 'daily challenge'] });
anchored('feat-share-card', 'feature', 'share card', 'src/render/social/shareCard.ts', /./, { aliases: ['Run Summary', 'share link'] });
anchored('feat-open-world', 'feature', 'open world', 'docs/STATUS.md', /open-world game/, { aliases: ['open-world', 'one open map'] });
anchored('feat-quality-tiers', 'feature', 'graphics tiers', 'src/render/qualityConfig.ts', /./, { aliases: ['HIGH, MEDIUM, LOW', 'graphics'] });
anchored('feat-touch', 'control', 'touch controls', 'src/game/input.ts', /touchMode/, { aliases: ['touch', 'twin sticks'] });
anchored('feat-offline', 'feature', 'plays offline', 'src/core/offline/cachePlan.ts', /./, { aliases: ['offline', 'offline play'] });
anchored('feat-procedural-audio', 'feature', 'procedural audio', 'src/audio/AudioEngine.ts', /./, { aliases: ['WebAudio'] });
anchored('feat-time-scrub', 'ability', 'time-scrub broken glass', 'src/game/Game.ts', /scrub\(/, { aliases: ['time-scrub', 'scrub'] });
anchored('feat-camera-sides', 'feature', 'shoulder camera', 'src/core/camera/cameraRig.ts', /CameraSide/, { aliases: ['camera'] });
anchored('feat-pizza', 'feature', 'pizza pickups', 'src/render/pizza.ts', /./, { aliases: ['pizza', 'pizzas'] });
anchored('genre-action', 'feature', '3D action game', 'package.json', /3D browser action game/, { aliases: ['action game', 'browser action game', '3D action'] });
anchored('platform-web', 'platform', 'Web browser', 'netlify.toml', /publish = "dist"/, { aliases: ['browser', 'web'], detail: 'plays in the browser (WebGL 2)' });
anchored('platform-android', 'platform', 'Android (Solana Mobile dApp Store)', 'capacitor.config.ts', /appId/, { aliases: ['Android', 'Solana Mobile', 'dApp Store', 'Seeker', 'Saga'] });
anchored('feat-landscape', 'platform', 'landscape play', 'android/app/src/main/AndroidManifest.xml', /sensorLandscape/, { aliases: ['landscape'] });

// ---- planned (not playable; may only be named as planned, never in ads/store) ----------------
const planned: [string, string, string, RegExp, string[]][] = [
  ['planned-bigbang', 'BIGBANG', 'src/core/boss/bigBang.ts', /./, ['BIGBANG boss', 'demolition robot']],
  ['planned-knot', 'the Knot', 'docs/story-bible.md', /## The Knot/, ['Knot']],
  ['planned-cage-chamber', 'Cage Chamber', 'docs/STATUS.md', /Cage Chamber/, []],
  ['planned-legion-sync', 'Legion Sync', 'src/core/allies/legionSync.ts', /./, []],
  ['planned-pako-abilities', "PAKO's special abilities", 'src/core/allies/pakoAbilities.ts', /./, ['mercBarrage', 'tauntFire', 'merc barrage']],
  ['planned-regions', '15 regions', 'src/core/regions/regionData.ts', /./, ['region scenes', 'fast travel', 'mission board', 'liberation', 'missions']],
  ['planned-crab-walk', 'walking crab legs', 'docs/winter_weather_crab.md', /Legs do not walk/, ['crab walking']],
];
for (const [id, name, rel, re, aliases] of planned) {
  const hit = fs.existsSync(path.join(GAME_ROOT, rel)) ? find(rel, re) : null;
  if (!hit) { dropped.push(`${id} (${rel})`); continue; }
  add({ id, kind: 'feature', name, aliases, status: 'planned', detail: 'rules or story only, not playable yet', source: { file: rel, line: hit.line } });
}

// ---- story numbers that copy may cite ---------------------------------------------------------
anchored('num-echo-delay', 'number', 'Echo delay', 'src/core/echoEvents.ts', /ECHO_DELAY/, { value: 0.5, detail: 'half a second' });
anchored('num-echo-duration', 'number', 'Echo Shadow duration', 'src/core/powerups.ts', /duration: 24/, { value: 24, detail: '24 s' });
anchored('num-waves', 'number', 'waves', '.kiro/steering/product.md', /five waves/, { value: 5, detail: 'five waves, boss MARU on wave 5' });

let commit = 'unknown';
try { commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: GAME_ROOT }).toString().trim(); } catch { /* not a git checkout */ }

const out: FactsFile = { game: 'Chronicle of CHAGY', commit, extractedAt: new Date().toISOString(), facts };
const banned = loadBannedTerms();
const json = scrubBanned(JSON.stringify(out, null, 2), banned);
fs.mkdirSync(path.join(STUDIO_ROOT, 'context'), { recursive: true });
fs.writeFileSync(path.join(STUDIO_ROOT, 'context', 'facts.json'), json + '\n');

// ---- lore ------------------------------------------------------------------------------------
const loreDir = path.join(STUDIO_ROOT, 'context', 'lore');
fs.mkdirSync(loreDir, { recursive: true });
const loreSources: [string, string][] = [
  ['docs/story-bible.md', 'story-bible.md'],
  ['.kiro/steering/lore.md', 'lore-rules.md'],
];
for (const [src, dst] of loreSources) {
  if (!fs.existsSync(path.join(GAME_ROOT, src))) continue;
  const body = read(src).replace(/^---[\s\S]*?---\n/, '');
  fs.writeFileSync(path.join(loreDir, dst), `<!-- copied from ${src} at ${commit.slice(0, 7)} by scripts/extract-facts.ts; edit the source, not this file -->\n${scrubBanned(body, banned)}`);
}

console.log(`facts.json: ${facts.length} facts (${facts.filter((f) => f.status === 'planned').length} planned) at ${commit.slice(0, 7)}`);
if (dropped.length) console.log(`dropped (anchor not found):\n  ${dropped.join('\n  ')}`);
