# Design: Terrain and Mountains

## 1. One heightfield, baked once (`src/core/terrain/`)

A grid of heights is baked once at load from config data and sampled everywhere. A baked grid
(rather than an analytic formula evaluated per call) is used because:

- it is the same data for physics, meshes, grass and the minimap, so they can never disagree;
- trails, terraces and cliffs are stamped onto it as edits, which an analytic formula cannot do cheaply;
- the GPU gets the same data as a float texture, so no GLSL copy of the terrain maths is needed
  (unlike `regionGlsl.ts`, which must be kept in sync by hand).

| Module | Role |
|---|---|
| `terrainConfig.ts` | Data: mountains, Mesa, waterfall, trails, walk/step/glide limits |
| `heightfield.ts` | `Heightfield` class: grid, bilinear `heightAt`, `normalAt`, `slopeAt` |
| `buildTerrain.ts` | Bakes the grid: mountain profiles, ridged noise, terraces, Mesa, trails, smoothing |
| `walk.ts` | `walkable`, `moveOnTerrain` (slide along steep slopes, step-down detection) |
| `sight.ts` | `lineOfSight` and `rayTerrain` (marching against the grid) |
| `index.ts` | `TERRAIN` singleton built on first use, plus `groundY(x, z)` |

Grid: 1 m cells over the whole 260 m world (261 × 261 floats, about 270 kB). Cells outside every
feature stay exactly 0, so the flat world (G3) is untouched.

### Mountain profile
For a mountain at centre `c` with radius `R` and height `H`:
1. Footprint distance `t = |p - c| / (R · (1 + 0.18 · angularNoise(θ)))`, so the base is irregular.
2. Base shape `H · (1 - smoothstep(0, 1, t))^k`, with `k` per mountain (steeper or broader).
3. Ridged fBm detail scaled by the base shape, so the base stays smooth and the upper slopes are craggy.
4. Terracing: blend toward `floor(h / step) · step + smoothstep(...)` to form cliff bands with
   flat shelves (T3).
5. Summit platform: flatten to the platform height within its radius.
6. Trails (T2): each trail is a polyline from flat ground to the summit, with heights that rise at
   a fixed grade. Cells within the trail half-width are set to the trail height; the shoulder
   blends back to the mountain, which cuts a bench into the slope on the uphill side and builds an
   embankment on the downhill side.
7. A final light smoothing pass, skipping cliff cells, removes single-cell spikes.

### Mesa
A rounded-rectangle plateau with a near-vertical cliff (slope > 3) on the north, west and east
faces, a ramp carved into the south face, a stream channel on the top that runs to the north
lip, and a plunge pool basin dug below the waterfall.

## 2. Movement on terrain

`AirState` keeps an absolute `wy` and takes `groundY` in `step()`. Its public `y` stays "height
above the ground" so existing callers (`clearsGround`, `chagy.place`) still mean the same thing.

- Grounded: `wy` snaps to the ground each frame (M1).
- Walking off an edge: if the ground drops by more than `stepDown` under a grounded player, he
  leaves the ground with `vy = 0` (M3). The apex is tracked relative to the landing ground.
- Levitate target: `groundY + levitateHeight` (M4). Falling from above the glide height with
  levitate held eases `vy` toward a slow glide sink rate (M5); `Game` adds the speed boost.

`moveOnTerrain(from, dx, dz, maxSlope)` projects a horizontal move: if the uphill slope at the
destination exceeds the limit, the uphill component along the gradient is removed, so the mover
slides along the contour (M2). Enemies and allies use the same function. `ColliderGrid.blocked`
is unchanged; the Mesa's old cliff boxes are removed because the terrain is now the cliff.

## 3. Combat in 3D
- Aim (C1): march the camera ray against the heightfield (`rayTerrain`), falling back to a plane
  at the player's chest height. The result gives yaw (as today) and an aim point with height.
- Bullets (C2): `Bullet` gains `y` and `vy`. Player shots aim at the aim point's height; enemy
  shots aim at CHAGY's chest. Each sub-step kills the bullet if `y < heightAt(x, z)`. Enemy hit
  needs horizontal overlap and `y` within the enemy's body band.
- Enemy line of sight (C3): `EnemyContext.canSee(x, z)` marches eye to chest; enemies only fire
  when it is clear.
- Sniper (C4): `WeaponId 'sniper'`, data in `weapons.ts`. Scope is held on right mouse (desktop)
  or a touch button: the camera eases toward the aim point and out, and a thin laser sight shows.
- High ground (C5): bonus multiplier when shooter height minus target height exceeds the
  high-ground threshold.

## 4. Rendering (`src/render/terrain/`)
| Module | Role |
|---|---|
| `terrainMesh.ts` | One mesh per feature patch, built from the heightfield (1 m on high and medium, 2 m on low). Vertex colours baked from slope, height, curvature (cavity darkening) and noise; `MeshStandardMaterial` with a small `onBeforeCompile` patch for rock strata and snow sparkle. Patch edges dip below the ground plane, so the join with the flat ground is hidden. |
| `heightTexture.ts` | The grid as a float `DataTexture`, shared by grass and mountain dressing shaders. |
| `waterfall.ts` | Falls ribbon that follows the cliff face from the lip to the pool, with a flow shader; pool surface with ripples; plateau stream; foam, spray and mist particles; splash API. |
| `mountainDressing.ts` | Instanced boulders, pines and snow rocks placed on walkable shelves; summit beacon. |

The grass shader samples the height texture to lift blades onto slopes and thins them on rock
and snow. Props, trees and layout items are rejected inside any terrain footprint (T6).

## 5. Camera and cinematics (`src/game/cinematics.ts`, `src/core/camera/`)
- Ground follow (K1): smoothed `camGroundY` added to the camera height and the look-at point.
- Occlusion (K2): sample the terrain along the camera-to-chest segment; lift the camera by the
  largest overshoot, eased.
- Vista (K3): zoom-out factor from the player's height above the mean ground in a ring around them.
- Moments (K4 to K7): a small state machine (`CinematicDirector`) in core decides which moment
  plays and for how long (pure, tested); `Game` applies it to the camera, the time scale and
  the HUD. Reduced motion (K8) is a flag on the director.

## 6. Placement of the features (fits between regions, T6)
| Feature | Centre | Radius | Height | Notes |
|---|---|---|---|---|
| Ember Peak (tallest, snow cap) | (66, -12) | 30 | 34 | East, between dome and coast; overlooks the eastern savanna |
| Dome Watch | (-46, -34) | 20 | 24 | West of the dome; overlooks the dome and the city's southern streets |
| Ashen Butte | (-60, 62) | 20 | 21 | South-west, rising from the dune edge |
| Mesa (rebuilt) | (-92, -4) | 22 × 20 | 9 | Waterfall off the north lip into a pool |

## 7. Testing
Property and unit tests in `tests/terrain.*.test.ts`:
- `heightAt` is 0 outside every footprint, finite everywhere, and deterministic.
- A flood fill over walkable cells from flat ground reaches every summit and the Mesa top (T2, T4).
- Every trail segment's slope is under the walkable limit.
- No footprint overlaps a protected region (T6); no layout building, prop or tree stands on a slope.
- `moveOnTerrain` never moves a mover up an unwalkable slope; `lineOfSight` is false through a peak.
- `AirState` with `groundY`: lands on raised ground, falls off edges, levitate is relative, glide sinks slowly.
- `CinematicDirector`: each summit fires once per run; moments end on input; reduced motion skips orbit and slow motion.

Visual checks with headless screenshots and `scripts/perf-probe.cjs` for draw calls and triangles.
