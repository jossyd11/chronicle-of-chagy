# Integration plan (draft, awaiting approval)

Nothing below is implemented. Each phase stops for approval. The pipeline is proven with one model end to end (Phase 4) before the rest.

## Items

| Item | Approach | Files touched | Depends on | Risks | Tests |
|---|---|---|---|---|---|
| Asset manifest (P1) | Node script parses GLB JSON/BIN chunks with `@gltf-transform/core`, writes `docs/asset_manifest.csv`. Thumbnails rendered with the existing playwright harness. | `scripts/asset-manifest.mjs`, `docs/asset_manifest.csv` | `assets_incoming/` | "10k" claims may not match actual tris. Report as found. | Unit test on the parser with a tiny fixture GLB |
| Rename (P2) | Copy to `assets_incoming/renamed/` using `<type>_<region>_<object>_<variant>`. Originals untouched. Old to new table for approval first. | `scripts/rename-assets.mjs` | P1 | Name collisions across A-D | Script dry-run test |
| Runtime build (P4) | `gltf-transform` pipeline: dedupe, weld, simplify to LOD0-2, resize textures, Meshopt, then `src/assets/`. Loaded by a `loadAlly`-style loader with fallback primitives. | `scripts/build-assets.mjs`, `src/render/props/*`, `scripts/check-assets.mjs` | P2/P3 | Budget, draw calls | Existing asset budget check plus a load test |
| Buildings (Castle Tower, Pumpkin Cottage, A-D) | Placed by data (positions per region), instanced where repeated, collision as circle colliders in `ColliderGrid`. | `src/core/map.ts` or region data, `src/render/stage.ts` | P4 | Style mismatch with golden palette | Collider placement test |
| Pure Winter region (P5) | New district in `map.ts` with weights and `regionGlsl.ts` snow/ice ground (slope blend, accumulation), cold fog, snow particles in `WeatherFx`, transition band via `regionWeights`. Environment profile `pure-winter`. | `map.ts`, `regionGlsl.ts`, `stage.ts`, `render/weather.ts`, `core/environment/profiles.ts` | Art direction answer | Shader cost on low tier | `regionWeights` unit tests |
| Weather controller (P6) | New pure `core/weather/stormController.ts` with a seeded RNG state machine (clear, building, storm, peak, clearing). Extends `core/weather.ts` outputs. Lightning with thunder delay `distance / 343` s and a reduced-flash setting stored in `STORE`. | `core/weather*`, `render/weather.ts`, `audio/AudioEngine.ts` (synth thunder), settings UI | | Flash accessibility | Same-seed determinism test (fast-check), delay math test |
| Tornado (P6) | **Recommended:** a pure-data tornado entity (spawn, touchdown, travel, dissipate) that applies force fields to a pooled set of "debris" bodies with simple Euler integration and mass/resistance per uprootable prop. Protected objects flagged in data. **Fallback:** visual-only funnel plus scripted toppling animation, no free physics. | `core/tornado.ts`, `render/tornado.ts`, trees/props | Weather controller | No physics engine, so pool size caps cost | Determinism, uproot threshold tests |
| Debug commands (P6) | `__chagy.storm(state)`, `__chagy.tornado(x,z)` | `Game.ts` debug section | | | |
| Robotic Crab (P7) | Inspect animation clips first. Driven as a new vehicle kind with data-driven weapon (rate, damage, projectile), pooled projectiles via `fx.ts`, touch controls reuse existing fire button, reduced traction on ice. `__chagy.spawnCrab`. | vehicle code in `Game.ts`, `core/vehicles*`, `render/crab.ts` | Confirm gameplay role | 52 MB source needs heavy reduction | Weapon data and cooldown tests |
| Multiplayer | Not applicable (none exists) | | | | |

## Quality tiers

| Tier | Plan |
|---|---|
| low | No lightning bloom boost, fewer snow particles, LOD2 buildings, no accumulation shader |
| medium | Half-rate particles, LOD1 |
| high | Full effects, LOD0 near the player |

## Branching and commits

Small revertable commits on `feat/winter-weather-assets`. No merge to `main` until you approve. Docs go to `docs/`, raw art stays out of Git.

## Questions for you

1. Pure Winter art direction: stylized bright snow that matches the golden savanna palette, or a darker realistic cold look?
2. Include `hedo-SQRELV1.glb`? It is likely the same as our existing squirrel source. I will hash it first if you say yes.
3. Is the crab player-drivable and armed (my assumption)?
4. Source and license of the Meshy assets (needed for the manifest `license` column).
5. Frame-rate target in the peak storm (proposal in `audit_phase0.md`).
