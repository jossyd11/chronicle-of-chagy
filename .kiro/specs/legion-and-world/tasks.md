# Tasks: Legion and World

Status key: [x] done, [~] partial, [ ] not started. Updated at the end of every phase.
Cut order if time runs short is in `docs/STATUS.md`.

## A. Audit
- [x] Read docs, steering, specs; run tests and build
- [x] Baseline FPS/draw calls/triangles (`scripts/perf-probe.cjs`)
- [x] `docs/STATUS.md`, `.kiro/steering/quality-bar.md`, this spec
- [x] Reframe limp/injury text as a time echo (`lore.ts`, `lore.md`, `story-bible.md`)

## B. Assets
- [ ] Inspect and optimise `squirrel.glb`; PAKO blocked on missing `pako.glb`
- [ ] `src/render/loadAlly.ts` with cache, normalisation, fallback
- [ ] Procedural animation for PAKO and fallback models
- [ ] Fix `#00000000` colour warning; update `docs/ASSETS.md`

## C. Trees
- [~] `trees.ts` integrated (2 acacia + 1 baobab). Add third acacia, `heightAt`, tune.

## D. Visual foundation
- [ ] Renderer: antialias, three tiers, MSAA 4x on all tiers
- [ ] `src/render/environment/` modules and `EnvironmentProfile`
- [ ] Post stack tuned; draw calls under 200 at medium

## E. Ally system (core, tested)
- [ ] `AllyDefinition` data, abilities, Hackable, Stasis Shield, Legion charge
- [ ] Property tests incl. Time Debt isolation

## F. Rescue content
- [ ] Cage Chamber and Prime; Unbinding; Rift Cages and director; PAKO thaw; BIGBANG

## G. World framework
- [ ] Region, mission, liberation, save, streaming; seven playable regions; eight stubs

## H. Polish and ship
- [ ] Title/loading, QA across tiers, docs, merge only if all checks pass
