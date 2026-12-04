# Tasks: Legion and World

Status key: [x] done, [~] partial, [ ] not started. Updated at the end of every phase.
Cut order if time runs short is in `docs/STATUS.md`.

## A. Audit
- [x] Read docs, steering, specs; run tests and build
- [x] Baseline FPS/draw calls/triangles (`scripts/perf-probe.cjs`)
- [x] `docs/STATUS.md`, `.kiro/steering/quality-bar.md`, this spec
- [x] Reframe limp/injury text as a time echo (`lore.ts`, `lore.md`, `story-bible.md`)

## B. Assets
- [x] Inspect and optimise `squirrel.glb` (meshopt, 914 KB). PAKO: `pako.glb` missing, blocked on owner
- [x] `src/render/loadAlly.ts` with cache, normalisation, fallback (never rejects)
- [x] Procedural animation for PAKO and fallback models (`src/render/ally/`)
- [x] Fix `#00000000` colour warning; update `docs/ASSETS.md`

## C. Trees
- [x] `trees.ts` integrated; third acacia, `forestConfig.ts`, tuned canopy. `heightAt` deferred to D (ground is flat today).

## D. Visual foundation
- [x] Renderer: antialias, three tiers, MSAA 4x on all tiers
- [~] `EnvironmentProfile` type, registry and blend done in `src/core/environment/`; render-side modules and Stage wiring deferred to G
- [x] Post stack bloom 0.85/0.6; draw calls 188 at medium and high

## E. Ally system (core, tested)
- [x] `AllyDefinition` data (6 allies), Stasis Shield, Legion Sync plan; Hackable and Legion charge reused
- [x] Property tests incl. Time Debt isolation (behavioural and a static no-import guard, mutation-checked)

## F. Rescue content
- [~] Rules done and tested: rescue/rift/spawn machines, BIGBANG, Stasis Bubble. Content NOT built: Cage Chamber scene, full Unbinding cinematic, PAKO thaw, BIGBANG arena (see docs/STATUS.md)

## G. World framework
- [~] Core rules and data done and tested: regions (15), missions (14 + contract templates), liberation, gating, save, residency. NOT built: region scenes, streaming renderer, board UI, liberation visuals, objective gameplay

## H. Polish and ship
- [~] Docs, 404, headers, phone smoke test done. Title/loading screens, per-region QA and full playthrough NOT done. Not merged to main
