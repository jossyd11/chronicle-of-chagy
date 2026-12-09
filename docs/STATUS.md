# Project status

Branch: `feat/legion-and-world` (based on `feat/combat-controls-squirrel-fighters`, PR #2, not yet merged).
Last audited: Phase A. Update this file at the end of every phase.

## What exists and works (verified)
- Playable open-world game: title, pause, win/lose screens, HUD, touch controls, procedural audio.
- Time Debt, Echo Shadow, weapon materialization, 6 weapons, enemies, MARU boss, power-ups, Flow.
- Procedural trees (`src/render/trees.ts`, wind + player push) integrated in `stage.ts`.
- Rift Cages with a cuffed captive squirrel, hold-`G` unbinding, squad with melee/ranged AI,
  separate squirrel kill counter (PR #2).
- CHAGY punch (`X`), boost-hop (`Z`), charged visor beam (`V`) (PR #2).
- 95 tests (Vitest + fast-check) green; `npm run build` green.

## Measurements
Headless Chromium, software GL (SwiftShader), 1280x720, player at spawn. FPS is NOT meaningful
here; draw calls and triangles are exact. Re-measure: `npm run build && node scripts/perf-probe.cjs high medium low`.

| Tier | Baseline (Phase A) calls / tris | After Phase D calls / tris | Budget |
|---|---|---|---|
| high | 236 / 416k | 188 / 356k | under 200 / 1.2M |
| medium | not a tier yet | 188 / 252k | under 200 / 1.2M |
| low | 164 / 159k | 145 / 117k | n/a |

The big win was merging each vehicle's static parts by material (`src/render/mergeStatic.ts`):
vehicles had cost about 80 of 238 calls at medium. Initial JS is about 276 kB gzip (budget 1.5 MB).

## Gaps against the quality bar
| Gap | Where | Phase |
|---|---|---|
| ~~Renderer `antialias: false`, MSAA only on high~~ fixed: `antialias: true`, 4x MSAA on every tier | `GameRenderer.ts` | done |
| ~~Two-tier quality~~ fixed: low/medium/high from `qualityConfig.ts` | `GameRenderer`, `Game.applyQuality` | done |
| ~~236 draw calls at high~~ fixed: 188 | vehicles merged | done |
| ~~`THREE.Color: Invalid hex color #00000000` console warning~~ fixed in Phase B | `squirrelVariants.ts` | done |
| `src/game/Game.ts` is ~3,600 lines (limit ~300 per file) | `src/game/Game.ts` | known debt; new code goes in new modules |
| `src/render/trees.ts` (536 lines), `chagy.ts` (738), `stage.ts` (699), `AudioEngine.ts` (627) over the limit | various | known debt |
| ~~`src/assets/pako.glb` does not exist~~ Supplied and optimised (1.26 MB) | assets | B (resolved) |
| "Limp" injury framing in lore, steering, docs | `lore.ts`, `story-bible.md`, `.kiro/steering/lore.md`, `chronicle-core/design.md` | A/H |
| Initial JS is ~264 kB gzip (budget 1.5 MB), fine | build | ok |

## Where things are rendered
| Thing | File |
|---|---|
| Sky dome (gradient `ShaderMaterial` sphere, r=300) | `src/render/stage.ts` (~L147-171) |
| Ground (one noise `ShaderMaterial` plane across all districts) | `src/render/stage.ts` (~L189-317) |
| Grass (instanced, wind + push) | `src/render/grass.ts`, added in `stage.ts` |
| Acacia + baobab forest (instanced, wind + push) | `src/render/trees.ts`, built in `stage.ts` |
| Flowering trees, rocks, ruins, lamps | `src/render/props.ts` |
| Glass city | `src/render/glass.ts` |
| Lights (sun, hemisphere, headlight) | `src/render/stage.ts` |
| Composer: render, bloom (high only), haunt pass, output | `src/render/GameRenderer.ts`, `src/render/haunt.ts` |

## Known blockers and decisions needed from the owner
1. ~~**`src/assets/pako.glb` is not in the repository.**~~ Resolved: supplied by the owner and optimised.
   Its original source and rights still need confirming in `docs/ASSETS.md`.
2. **"Limp City" vs the no-limp rule.** The brief names a region "Limp City" while also asking to
   remove limp/injury framing. The region id is kept as `limp-city`; the display name needs a decision.
3. **PR #2 is unmerged.** This branch builds on it. Merging order matters for review.

## Phase checklist
- [x] A audit, status, steering, specs
- [~] B assets: Squirrel optimised (2.6 MB to 914 KB), shared loader with fallback, PAKO GLB supplied and optimised (37.8 MB to 1.26 MB, 11 clips).
- [x] C trees: 3 acacia + 1 baobab via `forestConfig.ts`, one `Stage.buildForest` path, denser olive canopy, tests. Not done: `heightAt` (ground is flat), medium tier (arrives with Phase D tiers).
- [~] D visual foundation: tiers, MSAA, antialias, bloom 0.85/0.6, reduced motion, hidden tab, `EnvironmentProfile` type + blend (tested), draw calls under 200. NOT done: profile wiring into `Stage`, `src/render/environment/` modules, `heightAt` undulation, grass colour (reads silver-blue near the Dome), player-following shadow frustum unverified.
- [~] E ally system (core, tested): `AllyDefinition` data for all six allies incl. PAKO, Stasis Shield, Legion Sync plan, focus fire, teleport-to-player, PAKO in the squad (cap, fixed front-left slot, ranged-only). Existing and reused: Hackable + stun controller, Legion charge, reboot rotation. NOT done: ability *effects* for snackBomb, swarmDrone, mercBarrage, tauntFire, lastPresent, absorbRelease and the Stasis Shield in live combat (data and rules only); staggered AI updates and pooled bolt effects (skipped: at most 4 followers); PAKO is not spawnable in the game yet.
- [~] F rescue content (RULES ONLY): BIGBANG machine (phases, anchors, countdown, sync-hack rule, winnable with no allies), Stasis Bubble (locked until every anchor is gone), spawn director aligned to 5 cages and 25 m, RiftCage now ignores non-finite dt. Existing and reused: RescueMachine, RiftCage, SpawnDirector, simplified Unbinding. NOT built: Cage Chamber (chamber, nodes, waves, mini-boss, intro, subtitles, objective tracker), the full ~9 s Unbinding cinematic (ghost echoes, slow-mo, saturation snap), Yawa Zone and frozen-Christmas dressing, PAKO's Thaw sequence and jingle, the BIGBANG arena/model/shaders, paradox radar, guard packs, end-screen 'Allies freed', 'never spawn in view'. PAKO and BIGBANG are not playable.
- [~] G world framework (CORE RULES + DATA ONLY, not wired into the game): 15 regions as data (7 marked playable, 8 stubs) with a connected, symmetric, gate-resolvable graph; 14 main missions (2 per playable region) plus deterministic contract templates; `WorldProgress` (liberation 0..100 monotonic, gating 50/100, once-only rewards); versioned save with corrupt-save fallback; `RegionResidency` (at most 2 scenes, load/unload paired). NOT built: any region scene or streaming renderer, rift-gate cross-fade, Mend Dome mission board UI, liberation visuals at 25/50/75/100, fast travel, per-region minimap and radar, the objective kinds' gameplay, and region-specific content. The 'playable' flag is aspirational: the existing open-world map is still one world.
- [~] H polish, QA, deploy, docs: README, story bible (Squirrel arc, Chapter 7, PAKO, BIGBANG, the Knot), honest SUBMISSION draft, 404 page, cache and security headers, phone-viewport smoke test. NOT done: new title screen, real loading screen with progress, hit markers and scorch decals polish, per-region profiling (regions have no scenes), full playthrough, incognito test, code-splitting (not needed: 277 kB gzip). NOT merged to main.

## Weapon list (post-Phase H addition)
New `src/ui/WeaponList.ts` and `src/ui/weaponIcons.ts`: six original SVG weapon icons, role tags, Time Debt cost, per-round ammo pips (or a segmented bar for the 40 and 70 round weapons), a low-ammo warning, an unlock-tier line for locked weapons, and Damage / Rate / Reach bars on the weapon in hand. The bars are computed from the real weapon definitions. The touch weapon buttons use the same icons and colours. Weapon balance numbers were not changed.

## Jump and levitate (replaced the parry)
`C` is now jump (tap) and levitate (hold). Rules are pure and tested in `src/core/movement/airMovement.ts` (height never below ground, meter within 0..1, one landing per airtime, jump height independent of frame rate, a quick tap is never cut short). In the game: ground slams and lunges miss an airborne player (scored like a Phase), melee from the air hits harder, a fall from hover height is a ground-pound shockwave. Verified through the real keyboard path in headless Chromium, measured in game time: tap apex 1.40 m and a 0.65 s airtime, hold reaches the 2.4 m hover and drains the meter. Not done: the Echo Shadow does not replay height; bullets still hit airborne (by design); collisions stay 2D, so CHAGY cannot jump onto props.

## Hoverbike, seated combat and camera (post-Phase H addition)
- **Camera** (`src/core/camera/cameraRig.ts`, tested): left/center/right shoulder with a critically damped glide (no overshoot, same settle time at any frame rate), a lean toward the aim while riding, wheel zoom, capped FOV and roll impulses for hits, and movement input rotated to the camera so up stays up the screen. Combat framing eases the camera in and lowers it as hunters close in (riding is framed to about 0.7x at full engagement).
- **Bug fixed:** `updateDriving` overwrote `p.aim` with the heading every frame, so the riding aim twist always received zero. The torso twist and weapon-arm aim in the riding pose never worked before this.
- **Hoverbike:** rebuilt with a sculpted saddle, backrest, side pads, footboards, side pods and a reachable handlebar stem; merged by material so draw calls are unchanged.
- **Rig:** seated pose with thighs forward (the rig's hip sign is negative for forward), torso twist toward the aim, the weapon arm holds level, and a three-beat seated melee swing (wind-up, whip, recovery) whose damage lands at the whip.
- **Verified in the running game:** W moves exactly up the screen on the right shoulder; the shoulder swap is monotonic with no overshoot; the seated strike hit a scrapper on each aimed side. Not verified: the exact hand-on-bar grip (the weapon arm may point a little high), the buggy's seated pose (not touched, looks reclined), touch-device feel of the CAM button, and any of it on a real GPU.

## Terrain, mountains, sniping and cinematics (spec: `.kiro/specs/terrain-and-mountains/`)
- **Heightfield** (`src/core/terrain/`, tested): a baked 1 m grid shared by physics, meshes, grass and the minimap. Exactly 0 outside the features, so the flat world is unchanged. Three mountains with terraces, spurs, gullies and spiral trails (grade 0.42 or less), and the Mesa with sheer walls, a south ramp, a stream and a plunge pool. Every summit and the Mesa top are reachable on foot (flood-fill test).
- **Rendering** (`src/render/terrain/`): one mesh per feature with baked slope, height, cavity, trail and snow colour plus a shader patch for strata, bump and sparkle; the waterfall falls in a ballistic arc into a rippling pool with foam, spray and mist; grass lifts onto slopes and thins on rock; trailhead cairns, trail boulders and summit beacons; minimap relief. Measured on `high` (software GL): 13 terrain, water and marker objects, 114k triangles. `low` uses a 1 m mesh step (about a quarter of the triangles).
- **Movement**: walk limit 0.9 rise per metre, cliffs block and slide you along the contour, ledges become falls, holding levitate high up becomes a glide. Enemies, allies (their own position is corrected too), vehicles (pitched and rolled to the slope), pickups, cages and effects sit on the ground. Verified headless: walking off the Mesa's north lip falls 9 m and lands; gliding off Ember Peak carried about 10 m/s while the ground fell away.
- **Combat**: shots fly in 3D, terrain stops them, robots and allies need a clear line to shoot, mouse aim picks bodies and then the ground, the hammer and slams cannot reach up or down a cliff, and a high-ground bonus of up to +50%. New weapon **Horizon Rail** (`7`) with scope. Verified headless: from Ember Peak a round hit a brute 34 m below for 128 (85 x 1.5).
- **Water** (`src/core/water/`, `src/render/water/`, `src/audio/waterAudio.ts`; design note `docs/WATER_VFX_DESIGN.md`): a three-layer waterfall on its real arc, pulsed spray, foam, rings, lit mist and wet rock. A pool and stream with depth colour, shore and impact foam, analytic ripples from dives, droplets and wading, rain rings and wind chop. True screen-space refraction on high (+1 draw call), a drawn bed with caustics on medium, depth colour on low. Procedural roar, wading and splash audio. Water costs 4 draw calls at the falls on every tier. Not verified on a real GPU or by ear.
- **Cinematics** (`src/core/cinematics.ts`, tested): summit orbit with letterbox and banner, long-shot slow motion and punch-in, high-dive lens and wind streaks, pool splash. Reduced motion keeps the callouts only.
- **Not done or not verified**: pines and snow rocks on the shelves; walking up a trail end to end in the running game (the trail grades are tested, the walk was not driven); touch layout with seven weapon buttons on a real phone; enemies have no path-finding, so a hunter at the foot of a cliff slides along it rather than walking round to the trail; the trail's upper switchbacks sit on raised banks up to about 11 m above the natural slope; frame rate on real GPUs.

## Squad movement and fighting (Squirrels and PAKO)
- **New** `src/core/companion/allyMotion.ts` (pure, tested in `tests/allyMotion.test.ts`): acceleration and braking, arrival, turn-rate limit, facing a target while strafing, separation, stuck detection with feeler detours, the Dash Slash lunge, `planCombat` (distance bands, kiting, strafing, swinging round for a line, strikers on their own angle) and `slotWorld`.
- **Companion** gains optional `externalMotion` and `canSee` inputs and a stable `targetId` output: with them the game moves the body, blocked shots keep their cooldown, targets stick (30% hysteresis) and visible ones are preferred, and Hack Pulse needs range and sight. Without them it behaves exactly as before (all existing companion, squad and ally tests unchanged and passing).
- **Game**: formation follows CHAGY's travel heading, pace matching and sprinting, vehicle following, rift step when cut off (more than 28 m, 22 m while driving, or 2.5 s blocked with a 4 m height gap), delayed Dash Slash hits, attack clips held long enough to read, speed-matched walk and run, lean and bank. Squad chips moved to the bottom right on desktop (they overlapped the weapon list).
- **Verified headless**: a squad of three held formation 2 to 4 m behind a running CHAGY at his pace and settled when he stopped; a hacker held about 11 m from a trooper and hit it; on the Mesa, one squirrel climbed up and the other, blocked by the wall, detoured and then rift-stepped after about 2.5 s.
- **Downed and recaptured**: reboot is now 14 s (`rebootTime`, was 5) with a countdown on the squad card. A downed ally with 2 or more robots within 6 m is recaptured: `SquadManager.remove` takes it out of the roster, a squirrel goes into a new Rift Cage at that spot (`placeCage`), PAKO into a quick-thaw stasis bubble. Verified headless: a rookie with two scrappers on it was caged where it fell, a hacker with one was only downed (card read "DOWN 14s"), PAKO was re-frozen and thawed back by holding `G`. PAKO's Stasis Shield soaks the strikes while it is up, so he is rarely recaptured.
- **Not verified**: driving with the squad in the running game, the look of the new idle and guard clips on a real GPU, PAKO walking while firing (his clips were not screenshotted).

## Grass fire (design note: `docs/GRASS_FIRE_DESIGN.md`)
- **Simulation** (`src/core/fire/`, pure, tested in `tests/fire.property.test.ts`): a world-wide 512² cell grid at 0.51 m per cell, ticked at 15 Hz. Each cell goes ignite → flames → embers → char and ash → regrowth, about 75 s in total. Spread follows the shared wind and slope, uses a finite budget per fire, stops at zero fuel (water, rock, roads, snow, the Mesa top) and is put out by rain and snow. `addBurn(x, z, r, heat)` is unchanged.
- **Rendering** (`src/render/fire/`): one RGBA8 burn map (R heat, G char, B flame, A ash age), uploaded only where it changed, is read by the grass, the flat ground and the terrain meshes. One particle mesh holds flames, sparks and smoke. Reduced flash dims the glow and reduced motion slows the flicker.
- **Heat haze**: up to 4 shimmering columns over the hottest fires, inside the existing `HauntPass` (no draw call). Reduced motion softens and slows it. It has no depth test, so foreground objects inside a column are warped too.
- **Cost:** with no fire, draw calls are unchanged (229 / 227 / 177). During a fire, high and medium add at most 1 and low adds 0. The two 40-iteration burn loops in the ground and grass shaders were removed.
- **Not verified**: frame rate and look on a real GPU; a long laser hold in the live game (headless game time runs slowly, so shots were driven through the debug hook `__chagy.fire` and by stepping the simulation by hand).

## Social S1 built (S1-T2 to S1-T10, branch `feat/social-s1`)
Daily Challenge, run summary, share card (landscape and story) and deep link banner are in, behind `FEATURES.socialS1`
(on by default, `?social=0` turns it off). Pure rules in `src/core/social`, UI in `src/ui/social`, card in `src/render/social`,
wiring in `src/game/social`. Scores are client-side and unverified. Not merged to `main` and not deployed: waiting on the owner's
real phone test, card review, og.png artwork and deploy approval. Progress per task: `.kiro/specs/social-s1/tasks.md`.

## Social S1 audit (S1-T1, spec: `.kiro/specs/social-s1/`, source `docs/SOCIAL_SPEC.md`)
Read-only audit of what the Daily Challenge, Run Summary, Share Card and Deep Link can build on. Line numbers are `src/game/Game.ts` at `21030c1`.

**Run stats that exist today**

| Spec field | Source today | Notes |
|---|---|---|
| score | `stats.score` (inline object, line 482; reset in `startRun`, line 723) | Already weighted: kills × enemy score × debt stage × 1.25 for echo kills, MARU +5000, phase dodge +50, contract award 400–600, cache 100–500, pizza +500, all pizzas +2000 |
| enemies defeated | `stats.kills` (line 2317) | Also drives the tier (`TIER_KILLS = [0, 8, 24, 50, 90]`) |
| allies freed | `freedCount` (line 442, `++` in `onCageFreed`) | Squirrels only. There is no PAKO-freed counter (`this.pako` exists). Cages: `totalToSpawn: 5`; the end screen says `/4` |
| contracts completed | `missions.completedCount` (`MissionDirector.claim()`) | Not in `stats` |
| duration | `this.time - stats.started` (sim time, pauses excluded) | `this.time` is never reset; `started` is set per run |
| region reached | `this.region` (`Region` in `src/core/map.ts`: campus, savanna, city, coast, dome, desert, industrial, winter) | Current region only; no furthest-region record |
| outcome | `finish(win, cause)` with cause `robots`, `collapse` (losses) or `retire` (pause menu, counts as `win: true`) | **No natural win exists.** MARU's death (`stats.maruDown`) does not end the run |
| best score | `STORE` key `chagy.best` | One all-time number |

Also available: tier, `flow.best`, `debt.peak`, `debt.backlashes`, echo kills and strikes, pizzas, caches, scrubs, shattered glass, power-ups, phase dodges.

**End screen:** `#end` in `index.html` (kicker, title, text, `#end-stats`, `#btn-again`). `showEnd()` (line 931) fills it, writes the best score and plays the stinger. It runs from `step()` after the `finish()` slow-motion, so it runs before that frame's `gr.render()` (line 1013).

**Title screen:** `#title` with `#btn-start` (enabled by `setReady()`), the settings row and `#title-best`. `startRun()` (line 716) takes no arguments and calls `resetWorld()` first. `Phase` is `'title' | 'playing' | 'paused' | 'ended'`.

**Save utility:**
- `STORE` (`Game.ts` line 262) is unversioned string storage under `chagy.*`, module-private, and wraps `localStorage` in try/catch.
- The only versioned save is `src/core/regions/saveGame.ts`: `SAVE_VERSION = 1`, a `SaveStorage` interface, and `parseSave` never throws and returns a fresh save on any mismatch. **Nothing imports it.**
- Social progress will reuse its `SaveStorage` interface and its parse-or-fresh pattern under its own key, so a bump to world saves can never wipe social progress, or the reverse.

**Seeded RNG and generators:**
- `Rng` (`src/core/rng.ts`, mulberry32) has `next`, `range`, `pick` and `chance`. It has no reseed.
- `Game.rng` is built once from `Date.now()` and shared by `ThreatDirector` (enemy patrols), `MissionDirector` (contracts), `DropDirector`, camp groups and pizzas.
- `StormController` (the weather timeline) is rebuilt per run from `Date.now()`.
- `SpawnDirector` (`src/core/rift/spawnDirector.ts`) places Rift Cages. It is not the enemy spawner (`ThreatDirector` is). Its seed is fixed at 1337.
- **Bug found:** `SpawnDirector` is a `readonly` field that is never reset, so its spawned count and occupied anchors carry into the next run. A second run in one session gets fewer cages or none.
- `generateLayout(2026)` is fixed, so the world map is the same every run.
- `src/core` has no `Math.random`. The `Math.random` calls in `src/render`, `src/audio`, the HUD and camera shake are cosmetic.

**Contracts:** `MissionDirector` rotates `hunt → defend → survive` by a cycle counter. Its only random draw is the camp index for `defend`. Rewards are claimed by polling `claim()`. There is no event emitter.

**Gaps for S1:**
- No version define (`package.json` is 1.0.0).
- No i18n module.
- No feature-flag file (only `?debug` and `?touch`).
- No win condition.
- No reseedable RNG.
- No contract-order input.
- `preserveDrawingBuffer` is off. That is correct, so a frame must be read in the same task right after `gr.render()`.

**Proposed daily score:** `computeScore` inputs and weights live in `SCORE_CONFIG`.
- **Inputs and weights:**
  - `runScore` (`stats.score`) × 1
  - `alliesFreed` × 1000
  - `contractsCompleted` × 500
  - `enemiesDefeated` × 10
  - `durationSec` × 2, capped at 480 s
  - win bonus 2500
- **Clamping:** each input is clamped to [0, its cap] and NaN counts as 0. The sum is floored, which keeps the score a finite, non-negative integer that never drops when any input rises.
- **Overlap:** kills and contracts are already inside `runScore`. The extra weights reward allies and contracts, the social goals, and the kill weight is small so combat does not swamp them.

## Known issues
- **Touch layout is crowded** at 844x390: SCRUB overlaps the weapon list, HOP and JUMP sit over the hint toast, and VISOR takes space from the aim area. All buttons work; the layout needs a designed pass.
- **Grass reads silver-blue** near the Mend Dome even though the chapter grades define golden grass. Root cause not investigated.
- **`Game.ts` is about 3,600 lines** (limit about 300). New work went into new modules; the file itself was not split.
- **`heightAt` ground undulation** and wiring `EnvironmentProfile` into `Stage` were not done.
- **FPS is unmeasured on real hardware.** The probe runs on software GL. Draw calls and triangles are exact; frame rate is not a claim.
- **Squirrel height.** The brief says about 0.6x CHAGY; the owner's later instruction and the story say about human size, so it is 0.96x. One value in `src/render/ally/allyModelConfig.ts`.
- **Fallback Squirrel has no cuffs** (the placeholder has no wrist or ankle bones); the GLB does.

## What the owner must do by hand
1. Confirm the PAKO model's original source and rights in `docs/ASSETS.md`. PAKO himself is in the game: thaw in the Yawa Zone, squad join, Stasis Shield.
2. Decide the display name of the region currently called "Limp City" (`name` in `src/core/regions/regionData.ts`; the id is `limp-city`).
3. Decide whether to keep CHAGY's gait animation: the lore no longer says he limps, but `src/render/chagy.ts` still animates an uneven stride.
4. Review and merge PR #2 (combat controls, captive cages) and this branch's PR; neither is merged.
5. Deploy, then test in an incognito window and on a real phone; record a gameplay trailer for the store listings and the site.
6. Play it once on a real GPU and judge feel: balance numbers are first guesses.


## Master plan
See `docs/MASTER_PLAN.md`. P0 baseline (2026-12-09): `docs/PERF_BUDGET.md`. Phase log is kept in the History table there.
