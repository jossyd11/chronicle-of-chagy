# Navigation (P4)

How walkers, the squad and PAKO find their way round cliffs, buildings and rocks, and why the library is navcat.

## Library choice: measured, not assumed

`node scripts/nav-bench.mjs` (libraries installed in a scratch folder; they are not both dependencies) builds a navmesh of this world with each library and runs 300 random cross-world queries. World input: 68,121 vertices, 122,383 triangles at 1 m, with a hole under every building, rock and tree trunk.

| | navcat 0.4.1 (pure JavaScript) | recast-navigation (WASM) | Grid A* (what ships as the fallback) |
|---|---|---|---|
| Runtime in the bundle (minified, gzip) | 21 KB, **7 KB** | WASM 340 KB raw, 132 KB gzip, plus its JavaScript glue | 0 (core code) |
| Baked mesh file | 986 KB raw, 113 KB gzip (JSON) | 197 KB raw, 71 KB gzip | none (a 69k-cell grid, baked in the first seconds) |
| Build time | 0.7 s | 0.2 s | about 0.15 s, spread over frames |
| Query | 0.20 ms | 0.065 ms | 1.0 ms |
| Routes found | 296 of 300 | 296 of 300 | 296 of 300 |
| Mean route length against the grid's | 1.000 | 1.000 | 1.000 |

Both libraries find the same routes with the same lengths as plain A*. navcat wins on cost where it counts for this project: no WASM to ship, cache or sandbox (Playgama and the Android WebView both run it as plain JavaScript), a runtime that is 7 KB gzip against well over 130 KB, and the bake needs no native toolchain. Recast's lead is query speed (0.065 against 0.2 ms), which does not matter at three route requests a frame. **Decision: navcat; Recast is not added.**

The honest summary: the navmesh makes queries about 5 times faster than the grid, and nothing else. That is why the grid is a first-class path, not a stub.

## How it is built

| Part | File | Notes |
|---|---|---|
| `Navigator` | `core/nav/navigator.ts` | `findPath`, `isWalkable`, `nearestWalkable`, `lineClear`. Pure TypeScript. |
| Walk grid | `core/nav/navWorld.ts` | 1 m cells; walkable when inside the world, standable (`WALK.maxSlope`) and clear of every blocker by 0.7 m. Baked a few rows per frame (3 ms) from the title screen on (`WalkGridBaker`). |
| Grid navigator | `core/nav/gridNavigator.ts` | A* over 8 neighbours with no corner cutting and the game's own climb rule, then string pulling. Deterministic (ties broken by cell index). |
| Navmesh navigator | `core/nav/navmeshNavigator.ts` | navcat routes; point questions stay with the grid so the two always agree on what ground is. If the mesh fails to answer, the grid does. |
| Build-time bake | `scripts/bake-navmesh.mjs`, `npm run bake:nav` | Writes `src/assets/nav/world.navmesh.json` (1.0 MB raw, 119 KB gzip) with a hash of its input. |
| Staleness test | `tests/nav.baked.test.ts` | Fails when the terrain or layout changed and the mesh was not re-baked. |
| Steering | `core/nav/navSteer.ts` | `NavSteer` hands a walker the goal itself when the straight line is clear, and the next waypoint of a route when it is not. `NavBudget` caps route requests at 3 a frame across the whole crowd. |
| Service | `game/navigation.ts` | none, then the grid, then the mesh: each stage falls back to the one before. |

Loading rules (master plan rule 3): the navmesh chunk (7.8 KB gzip) and file (119 KB gzip) load lazily after the grid is ready, on high and medium only; low keeps the grid; `?safe` keeps the grid and never downloads the mesh. If the download or parse fails, the grid keeps working and the failure is silent.

## Who uses it

- **Hunting walkers** (scrapper, brute, trooper, sentinel, tracker, colossus): `updateEnemy` in `game/enemies.ts`. In the open the straight line is clear, `NavSteer` returns the goal, and the enemy moves **exactly as it did before**. Only when the line to its target is blocked does it follow a route. Drones and the boss do not use it.
- **The squad and PAKO**: `Game.navGoal` swaps the ally's goal for the next waypoint when its straight line is blocked; `AllyMotion` and its own detour logic do the rest.
- **Contracts**: hold the line, escort, tracker hunt and patrol breaker (docs/MISSIONS.md).

## What it does not change

Navigation chooses where something walks, never what it does when it gets there. No damage, health, cooldown, Time Debt or score value is read or written by anything in `core/nav` or `game/navigation.ts`. In open ground enemies move exactly as before, because nothing is routed. Where a cliff or building used to leave a hunter grinding on a wall, it now arrives, so a fight that never began can now begin; that is the point of the change, and the only behavioural difference. The Daily Challenge's seeded order of contracts and its scoring are untouched (see docs/MISSIONS.md for the test that proves it).

## Measured

`scripts/nav-probe.cjs` puts a hunting scrapper on the far side of the widest building from CHAGY and measures its closest approach in 12 s:

| | Closest approach |
|---|---|
| navigation off | 21.1 m (stuck behind the building) |
| navigation on, medium (navmesh) | 3.3 m (arrived) |
| navigation on, low (grid) | 3.5 m (arrived) |
| `?safe` (grid, no mesh download) | 3.5 m (arrived) |

Unit tests: grid A* on hand-built maps and on the real world (a route to every far corner, each leg clear, agreement with the terrain flood fill), `NavSteer`, the sliced bake, the baked mesh against the grid (route lengths within 10%).

## When to re-bake

After any change to `src/core/terrain`, `src/core/map.ts` (the layout) or `src/core/colliders.ts`: `npm run bake:nav`, then commit the new `world.navmesh.json`. `npm test` tells you if you forgot.
