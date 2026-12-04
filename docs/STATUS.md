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

## Baseline measurements (Phase A)
Headless Chromium, software GL (SwiftShader), 1280x720, player at spawn. FPS is NOT meaningful
here; draw calls and triangles are exact.

| Tier | Draw calls | Triangles | Geometries | Textures |
|---|---|---|---|---|
| high | 236 (over the 200 budget) | 416,463 | 178 | 36 |
| low | 164 | 158,680 | 178 | 36 |

Re-measure with `npm run build && node scripts/perf-probe.cjs high low`.

## Gaps against the quality bar
| Gap | Where | Phase |
|---|---|---|
| Renderer uses `antialias: false`; composer MSAA only on `high` | `src/render/GameRenderer.ts` | D |
| Quality is two-tier (`high`/`low`); brief asks for low/medium/high | `GameRenderer`, `Game.applyQuality` | D |
| `high` is 236 draw calls, over the 200 budget | scene-wide | D / H |
| ~~`THREE.Color: Invalid hex color #00000000` console warning~~ fixed in Phase B | `squirrelVariants.ts` | done |
| `src/game/Game.ts` is ~3,600 lines (limit ~300 per file) | `src/game/Game.ts` | known debt; new code goes in new modules |
| `src/render/trees.ts` (536 lines), `chagy.ts` (738), `stage.ts` (699), `AudioEngine.ts` (627) over the limit | various | known debt |
| `src/assets/pako.glb` does not exist | assets | B (blocker, see below) |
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
1. **`src/assets/pako.glb` is not in the repository.** Phase B step 1 (inspect/optimise PAKO) cannot
   run on a real model. PAKO will use a procedural fallback until the file is supplied.
2. **"Limp City" vs the no-limp rule.** The brief names a region "Limp City" while also asking to
   remove limp/injury framing. The region id is kept as `limp-city`; the display name needs a decision.
3. **PR #2 is unmerged.** This branch builds on it. Merging order matters for review.

## Phase checklist
- [x] A audit, status, steering, specs
- [~] B assets: Squirrel optimised (2.6 MB to 914 KB), shared loader with fallback, PAKO procedural placeholder. PAKO GLB still missing (blocked on owner).
- [x] C trees: 3 acacia + 1 baobab via `forestConfig.ts`, one `Stage.buildForest` path, denser olive canopy, tests. Not done: `heightAt` (ground is flat), medium tier (arrives with Phase D tiers).
- [ ] D visual foundation
- [ ] E ally system
- [ ] F rescue content
- [ ] G world framework and regions
- [ ] H polish, QA, deploy, docs
