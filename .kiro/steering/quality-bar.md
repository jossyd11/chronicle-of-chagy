# Quality Bar

What "top-notch visuals and robust engineering" means for this project. Every
render/visual change should be checked against this before it ships.

## Architecture

- `src/core` is pure TypeScript with **zero Three.js imports**. All gameplay rules
  live there and are covered by tests.
- `src/render` owns Three.js. `src/ui` owns DOM. They talk to core through small
  typed interfaces and events, never by reaching into each other.
- Data-driven: variants, abilities, spawn tables and balance numbers live in config
  files, not inside logic.
- No god files: a module over about 300 lines gets split. No magic numbers outside
  config.
- Every asset load has a fallback (procedural placeholder) and an error path, so one
  missing file never blanks the game.
- Dispose everything you create: geometries, materials, textures, render targets,
  listeners.

## Visual standard

| Setting | Target |
|---|---|
| Renderer | `antialias: true`, `powerPreference: 'high-performance'`, ACES filmic tone mapping, sRGB output, PCF soft shadows |
| Pixel ratio | `min(devicePixelRatio, 2)` high, 1.5 medium, 1 low |
| Sun | Warm (`#ffcf8a`), low elevation (18–25°), long shadows, 2048 shadow map on high (1024 low), shadow frustum following the player |
| Fill | Hemisphere light, sky `#ffd9a8`, ground `#3a2a1e`, intensity ~0.6 |
| Fog | Exponential, colour matched to the horizon (`#f2c48a`), density ~0.012; hides pop-in |
| Sky | Gradient dome (zenith `#2a3b6b` to horizon `#ffb26b`) with a soft sun disc |
| Post | Bloom (threshold 0.85, strength 0.6), vignette 0.25, film grain 0.04, saturation and chromatic aberration driven by Time Debt stage |
| Anti-aliasing with post | The composer's render target must use 4x MSAA (`samples: 4`); renderer antialias alone does not apply to composer targets |
| Palette | Molten gold (sun, temporal energy), electric cyan (CHAGY, echo), hot magenta-red (MARU), violet-orange (Squirrels), emerald-gold with red accents (PAKO) |
| Motion | Damped follow camera, FOV kick on dash, 50–80ms hit-stop on heavy hits, subtle camera shake. Nothing snaps; everything eases |
| UI | One type scale, glass panels, safe-area padding, consistent icons, readable on a phone |

## Performance and robustness budgets

- 55+ FPS on a typical laptop at medium; 30+ FPS floor on low.
- `renderer.info.render.calls` under 200 and triangles under 1.2 million in the
  busiest scene.
- Initial JS under 1.5 MB gzipped (assets excluded).
- Zero console errors and warnings in a normal play session. TypeScript strict, no
  `any` without a comment.
- Quality toggle (low, medium, high) controls pixel ratio, shadow size, tree/grass
  counts, and post effects.
- Respect `prefers-reduced-motion` (no camera shake, softer glitches).
- Pause rendering when the tab is hidden.

## Quality tiers (low / medium / high)

| Setting | low | medium | high |
|---|---|---|---|
| Pixel ratio cap | 1 | 1.5 | 2 |
| Shadow map | off or 1024 | 1024 | 2048 |
| Trees | 40 | 80 | 120 |
| Grass blades | 4k | 12k | 30k |
| Post effects | minimal | bloom, haunt | full stack |
| Active squad followers | 2 | 3 | 4 |

The composer render target uses 4x MSAA (`samples: 4`) on every tier. Pause rendering when the
tab is hidden. Respect `prefers-reduced-motion`.

## Hard rules for allies, missions and rewards

- **Nothing an ally, mission or reward does may ever change Time Debt.** Add a property test for it.
- Allies never die permanently: zero health means reboot, then return.
- Gameplay rules for allies, regions and missions live in `src/core` (pure, tested). Allies,
  abilities, regions, missions and balance numbers are data in config files, not logic.
- Every asset load has a procedural fallback and an error path. Record every new asset in `docs/ASSETS.md`.

## Report format (end of every phase)

Files changed, test results, FPS, `renderer.info` draw calls and triangles, and what remains.
Headless software-GL FPS is not a performance claim; say so when it is the only number available.
Commit with a conventional message. Never leave the project in a non-building state.

## Change discipline

- Change only what a task names. Do not refactor unrelated code, rename existing
  systems, or touch Time Debt, Echo Shadow, weapon materialization, or existing
  screens except through a stated integration point.
- Report evidence, not claims: files changed, tests run and results, build result,
  and relevant performance numbers.
