---
inclusion: always
---
# Structure

```
src/core/     pure logic: replayBuffer, echoEvents, timeDebt, weapons, combat, waves, math, rng
src/game/     Game (loop and rules), enemies (AI), input, lore, constants
src/render/   GameRenderer (composer), haunt (debt post pass), stage, fx, chagy (GLB rig), enemyModels, materialize
src/audio/    AudioEngine (procedural)
src/ui/       Hud (DOM)
src/assets/   chagy.glb
tests/        property tests (fast-check) and unit tests
docs/         story bible, build plan, submission, assets
```
- Player-facing text lives in `src/game/lore.ts` and must match `docs/story-bible.md`.
- Gameplay numbers live next to the logic they tune (`weapons.ts`, `constants.ts`, `enemies.ts`).
- Open the page with `?debug` to get `window.__chagy` for automated checks.
