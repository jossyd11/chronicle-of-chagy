# Tasks: Terrain and Mountains

Status key: [x] done, [~] partial, [ ] not started. Updated at the end of every phase.

## 1. Heightfield core (G1, G2, G3, G4, G5, T1 to T4, T6)
- [ ] `terrainConfig.ts`, `heightfield.ts`, `buildTerrain.ts`, `walk.ts`, `sight.ts`, `index.ts`
- [ ] Tests: zero outside footprints, determinism, reachability flood fill, trail slopes, region overlap, line of sight

## 2. Terrain rendering (T5, T7, P1)
- [ ] Patch meshes with slope/height/cavity shading, shadows, LOD per tier
- [ ] Replace the Mesa's fake shading and cliff boxes with the real plateau
- [ ] Waterfall on the cliff face, pool, stream, foam, spray, mist
- [ ] Height texture; grass lifted onto slopes and thinned on rock and snow
- [ ] Layout, props and trees kept off terrain footprints; mountain dressing (boulders, pines, summit beacons)

## 3. Movement (M1 to M7)
- [ ] `AirState` with `groundY`, step-down falls, relative levitate, glide
- [ ] Player moves with `moveOnTerrain`; glide speed boost
- [ ] Enemies, allies, PAKO, vehicles (with pitch and roll) on terrain; spawns kept off cliffs
- [ ] Pickups, cages, effects and decals at ground height

## 4. Combat (C1 to C5)
- [ ] Terrain aim; 3D bullets with terrain hits and body-height hits; enemy shots aimed at CHAGY's chest
- [ ] Enemy line of sight
- [ ] Sniper rifle, scope mode, icon, HUD and touch button
- [ ] High-ground bonus

## 5. Camera and cinematics (K1 to K8)
- [ ] Ground follow, occlusion lift, vista pull-back
- [ ] `CinematicDirector` (core, tested): summit, long shot, dive, waterfall splash, reduced motion
- [ ] Wire the moments: letterbox, orbit, slow motion, wind streaks, splash, banners and callouts

## 6. Polish and ship
- [ ] Minimap relief shading and summit markers
- [ ] Perf probe on all tiers, screenshots, docs (README, STATUS, ASSETS), PR
