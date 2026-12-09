# Asset pipeline

## Models (GLB)

| Step | Tool | Where |
|---|---|---|
| Optimise, simplify, compress, resize textures | `@gltf-transform/cli@4.5.1` (uses meshoptimizer for simplification and compression) | `scripts/build-assets.mjs` |
| Budget check (triangles, draw calls, texture size, file size, LOD ratio) | `@gltf-transform/core` + `meshoptimizer` (dev dependencies) | `scripts/asset-budget.mjs`, limits in `scripts/asset-budgets.json` |
| File-size check | plain Node | `scripts/check-assets.mjs` |

Decision: gltf-transform is the pipeline; gltfpack is not added. gltf-transform already drives the same meshoptimizer simplifier and compressor, reads and writes the same files, and is what produced every shipped model, so a second tool would add a binary to the build and no new ability.

Commands:

```
node scripts/build-assets.mjs        # raw originals in assets_incoming/ (git-ignored) -> src/assets/world/*_lod0|1.glb
npm run check:assets                 # file sizes against tech.md
npm run check:budget                 # per-model budgets and LOD pairs (exit 1 on a failure, prints warnings)
node scripts/asset-budget.mjs --update-report   # writes docs/asset_budget_report.json
```

Every enemy, building and vehicle ships as a `_lod0` (near, high tier) and `_lod1` (far, medium and low). Naming: `enemy_`, `bld_`, `veh_` prefixes pick the budget class.

### Budgets (`scripts/asset-budgets.json`)

| Class | Triangles | Draw calls (primitives) | Texture | Size |
|---|---|---|---|---|
| character (`chagy`, `pako`, `squirrel`) | 70,000 | 12 | 2048 | 4.2 MB |
| enemy lod0 / lod1 | 12,000 / 6,000 | 4 | 1024 / 512 | 700 / 450 KB |
| building lod0 / lod1 | 12,000 / 7,000 | 4 | 1024 / 512 | 1.1 MB / 500 KB |
| vehicle lod0 / lod1 | 12,000 / 6,000 | 6 | 1024 / 512 | 900 / 500 KB |
| LOD pair | lod1 at most 75% of lod0 (warning above 50%) | | | |

### Measured now (all 17 shipped models pass)

| Model | lod0 triangles | lod1 triangles | lod1 / lod0 |
|---|---|---|---|
| enemies (4) | 9.4k to 10.3k | 3.8k to 4.2k | 40% to 41% |
| crab vehicle | 11.3k | 5.6k | 49% |
| pumpkin cottage | 10.0k | 6.2k | **62%** |
| walker tower | 9.6k | 6.7k | **70%** |
| CHAGY, squirrel, PAKO | 62.5k, 15.2k, 10.4k | | |

**Known weak spot:** the two building far LODs are barely simpler than the near ones. The simplifier stops at the texture seams of those remeshed models. I tried re-simplifying the shipped lod1 files with a looser error: 6.2k went to 6.0k, so it does not help. The fix is to re-run `build-assets.mjs` from the raw originals (not in the repo) with a looser `--simplify-error`, or to take the buildings' UV layout into account when they are remeshed. The script prints this as a warning, not a failure.

## Terrain textures

`src/render/terrain/detailArray.ts` holds one 256 x 256 texture array with four layers: `soil`, `sand`, `rock`, `snow`. The terrain shader weights them by slope, snow and the desert region, samples soil, sand and snow from above, and samples rock **triplanar** (three projections blended by the surface normal) on cliffs.

- Today every layer is a procedural placeholder (`src/core/noise/detailNoise.ts`), filled on the first idle moment after start. Until then the layers are neutral and the terrain looks exactly as it did before.
- **To supply your Material Maker textures:** export each as a square, tiling albedo and save as `src/assets/terrain/soil.webp`, `sand.webp`, `rock.webp`, `snow.webp` (`.png` or `.jpg` also work; any size, resized to 256). No code change. A missing layer keeps its placeholder, a broken file is skipped.
- The shader divides each layer by its own average colour, so a real texture adds detail without changing the terrain's overall colour: the baked vertex colours still decide hue and brightness.
- Strength by tier: high 0.9, medium 0.75, low 0.5. `?safe` turns it off.
- AO and curvature maps are not used yet: the terrain bakes cavity occlusion into vertex colours. They arrive with the real texture set if you want them (a fifth channel set is a small change).

`?safe` now switches off the cascaded shadows, the sky environment, the terrain detail array and the cloud shadows (checked by `node scripts/lab-check.cjs --safe`).
