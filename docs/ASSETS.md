# Assets and pre-existing work (disclosure)

The Kiroween rules require disclosure of anything not built during the submission period (Oct 30 to Dec 4, 2026).

## Pre-existing (created before the submission period)
| Item | What it is | How it is used |
|---|---|---|
| CHAGY 3D model | Generated in Meshy AI | Player character and Echo Shadow |
| Story bible "LIMP CITY: The Chronicle of CHAGY" (Draft 1) | Written lore, 6 chapters | Lore steering doc, UI text |
| Xand3dmachine (fork of Sandflow-ai/sand3d) | 3D effect code | Weapon materialization VFX (if integrated). **Check its licence is compatible before including.** |
| CHAGY character and brand | Mascot of @chasingjiggy | Protagonist |

## Created during the submission period
| Item | Source/tool | Licence |
|---|---|---|
| Game code (`src/`) | Built with Kiro | MIT |
| Robot and boss models | Procedural primitives built in code (`src/render/enemyModels.ts`) | MIT (original) |
| Weapon models | Procedural primitives (`src/render/materialize.ts`) | MIT (original) |
| Arena, towers, ruins, Mend Dome, sky | Procedural geometry and shaders (`src/render/stage.ts`) | MIT (original) |
| Audio (music and all effects) | Generated at runtime with WebAudio (`src/audio/AudioEngine.ts`). No sample files | MIT (original) |
| Fonts: Orbitron, Rajdhani | npm `@fontsource/orbitron`, `@fontsource/rajdhani`, bundled | SIL Open Font License 1.1 |
| three.js | npm `three` | MIT |
| Vite, Vitest, fast-check, TypeScript | npm dev dependencies, not shipped in the game | MIT / Apache-2.0 |

## Not integrated
- **Xand3dmachine**: not used. Weapon materialization uses an original dissolve shader. The `MaterializeEffect` interface in `src/render/materialize.ts` is the seam where it could be added once its licence is checked.

## Rules of thumb
- No copyrighted music or third-party trademarks in the game or demo video.
- Record the source and licence of every third-party asset here the moment it is added.
