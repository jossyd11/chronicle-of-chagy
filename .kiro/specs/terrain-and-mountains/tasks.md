# Tasks: Terrain and Mountains

Status key: [x] done, [~] partial, [ ] not started. Updated at the end of every phase.

## 1. Heightfield core (G1, G2, G3, G4, G5, T1 to T4, T6)
- [x] `terrainConfig.ts`, `heightfield.ts`, `buildTerrain.ts`, `walk.ts`, `sight.ts`, `index.ts`
- [x] Tests: zero outside footprints, determinism, reachability flood fill, trail slopes, region overlap, line of sight

## 2. Terrain rendering (T5, T7, P1)
- [x] Patch meshes with slope/height/cavity shading, shadows, LOD per tier
- [x] Replace the Mesa's fake shading and cliff boxes with the real plateau
- [x] Waterfall on the cliff face, pool, stream, foam, spray, mist
- [x] Height texture; grass lifted onto slopes and thinned on rock and snow
- [~] Layout, props and trees kept off terrain footprints; mountain dressing (boulders and summit beacons done; pines and snow rocks not done)

## 3. Movement (M1 to M7)
- [x] `AirState` with `groundY`, step-down falls, relative levitate, glide
- [x] Player moves with `moveOnTerrain`; glide speed boost
- [x] Enemies, allies, PAKO, vehicles (with pitch and roll) on terrain; spawns kept off cliffs
- [x] Pickups, cages, effects and decals at ground height

## 4. Combat (C1 to C5)
- [x] Terrain aim; 3D bullets with terrain hits and body-height hits; enemy shots aimed at CHAGY's chest
- [x] Enemy line of sight
- [x] Sniper rifle, scope mode, icon, HUD and touch button (on touch, the aim stick scopes; no separate scope button)
- [x] High-ground bonus

## 5. Camera and cinematics (K1 to K8)
- [x] Ground follow, occlusion lift, vista pull-back
- [x] `CinematicDirector` (core, tested): summit, long shot, dive, waterfall splash, reduced motion
- [x] Wire the moments: letterbox, orbit, slow motion, wind streaks, splash, banners and callouts

## 6. Polish and ship
- [x] Minimap relief shading and summit markers
- [~] Perf probe on high (13 objects, 114k triangles); low and medium not probed; screenshots, docs (README, STATUS, ASSETS), PR
