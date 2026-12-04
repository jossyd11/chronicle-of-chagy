# Phase 0 audit (winter / weather / assets brief)

Branch: `feat/winter-weather-assets`, stacked on `feat/legion-and-world` (unmerged PR #2 and draft PR #3).
Source of each fact is the repo at the time of writing. Items marked **unknown** could not be measured here.

| Topic | Finding |
|---|---|
| Engine | Custom game on Three.js 0.187.0, Vite 8.4.0, TypeScript 5.9.3 (strict). Tests: vitest 5.1.2 + fast-check (208 passing, 21 files). |
| Platforms | Browser only. Desktop keyboard/mouse and touch controls. Deployed as a static site (Netlify). |
| Asset pipeline | GLBs are imported with `import.meta.glob(...?url)` (`src/render/ally/allyModelConfig.ts`) and `?url` (`src/render/chagy.ts`). Loader `src/render/loadAlly.ts` uses `MeshoptDecoder`. Compression via `npx @gltf-transform/cli@4.5.1`. Budget script `scripts/check-assets.mjs` (skips `source/`). Raw originals live in git-ignored `src/assets/source/`. |
| Naming | Existing files are ad hoc (`squirrel.glb`, `chagy.glb`). The brief's `<type>_<region>_<object>_<variant>` convention is new. |
| Regions / biomes | `src/core/map.ts` (`regionAt`, `regionWeights`) with districts savanna, city, coast, desert, industrial, dome, campus, lair. Ground is shader-based (`src/render/stage.ts`, `regionGlsl.ts`). A data-only framework `src/core/regions/*` (15 regions, `WorldProgress`, `saveGame`, `RegionResidency`) exists but is **not wired** into rendering. |
| Weather | `src/core/weather.ts` (rain, dust, wet) and `src/render/weather.ts` (`WeatherFx`). Debug: `__chagy.weather(rain,dust,wet)`. No lightning, snow, wind or tornado. |
| Day/night | `src/core/daynight.ts` and `grade.ts`. Debug: `__chagy.setTime`. |
| Physics | No physics engine. 2D circle colliders (`src/core/colliders.ts`, `ColliderGrid`). Tornado uprooting needs a small new system (see integration plan). |
| VFX | `src/render/fx.ts`: pooled particles, rings, beams. |
| Audio | Procedural WebAudio, `src/audio/AudioEngine.ts`. No sample assets, so thunder must be synthesized. |
| Save | `localStorage` keys `quality`, `best`, `muted`. `core/regions/saveGame.ts` exists but is unwired. |
| Multiplayer | None. Authority questions are not applicable. |
| Quality tiers | `src/render/qualityConfig.ts`: low/medium/high, pixel ratio 1/1.5/2, shadows off/1024/2048, trees 40/80/120, grass 4k/12k/30k. Renderer: ACES, 4x MSAA composer on all tiers, bloom 0.85/0.6. |
| Vehicles | Buggies (indices 0,2,4) and hoverbikes (1,3,5), built procedurally in code. Debug `enter(i)`. |

## Performance baseline

Measured with `node scripts/perf-probe.cjs high medium low` after `npm run build`, in headless SwiftShader.
Draw calls and triangle counts are exact. FPS is not meaningful there (about 1-2 fps) and is **not** a performance claim.

| Tier | Draw calls | Triangles |
|---|---|---|
| high | 191 | 356k |
| medium | 191 | 252k |
| low | 147 | 117k |

Initial JS is about 277 kB gzip. Console is clean except the headless "GPU stall due to ReadPixels" warning.

**Unknown:** real-GPU frame time and device memory. Needs a run on real desktop and mid-range phone hardware. Proposed target until then: 60 fps desktop high, 30 fps minimum on low-tier mobile, measured in the peak-storm state. Please confirm or change.

## Incoming assets (downloaded, not analysed yet)

Stored in git-ignored `assets_incoming/`. Each file has a valid `glTF` header and the header length equals the file size.

| Location | Files | Size |
|---|---|---|
| `folder_a/` | `base.obj`, `base_basic_pbr.glb` (8.6 MB), `base_basic_shaded.glb` (3.4 MB), 6 PNGs | about 25.4 MB total |
| `folder_b/` | pbr 9.9 MB, shaded 4.2 MB | |
| `folder_c/` | pbr 12.1 MB, shaded 6.1 MB | |
| `folder_d/` | pbr 8.1 MB, shaded 3.4 MB | |
| `loose/` | Castle Tower 59.6 MB, Pumpkin Cottage 42.5 MB, Robotic Crab 52.0 MB | |

`hedo-SQRELV1.glb` was **not** downloaded. It is probably the same file as our existing `src/assets/source/squirrel.original.glb` (42,243,956 bytes). Not confirmed until hashed.

Full SHA-256 values and geometry stats come in Phase 1.

## Risks seen so far

- Raw files are 3-60 MB each. Runtime copies will need decimation and Meshopt/KTX2 compression to fit the asset budget and the 277 kB initial JS goal. Loading must stay lazy.
- Draw-call budget is already about 191. Each new building adds at least one call per material unless merged or instanced.
- The region framework is unwired, so Pure Winter must go through the live `map.ts` / `regionGlsl.ts` path.
