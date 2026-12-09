# Third-party software

Keep this file current whenever a dependency, library, asset pack or tool is added (master plan rule 5).
Versions are pinned in `package.json`. Licenses read from `node_modules` on 2026-12-09.

## Shipped in the game bundle

| Package | Version | License | Use |
|---|---|---|---|
| three | 0.187.0 | MIT | rendering |
| @capacitor/core, /android, /app | 9.1.1, 9.1.1, 9.0.2 | MIT | Android shell |
| @capacitor-community/admob | 9.0.0 | MIT | AdMob on Android only (see `docs/DAPP_STORE.md`) |
| navcat | 0.4.1 | MIT | navigation mesh queries (lazy chunk, pure JavaScript, no WASM) |
| @playgama/bridge | 2.5.1 | **LGPL-3.0-or-later** | Playgama and portal ads and platform API (web and Playgama builds) |
| @fontsource/orbitron, /rajdhani | 5.3.0 | OFL-1.1 | fonts |

`@playgama/bridge` is LGPL. It is bundled by Vite into the web build. Confirm that this is
acceptable for your distribution (LGPL asks for the library to stay replaceable and for notices)
and record the decision here.

## Server side (Netlify functions)

| Package | Version | License |
|---|---|---|
| @netlify/blobs | 11.1.12 | MIT |

## Development only

| Package | Version | License |
|---|---|---|
| vite | 8.4.0 | MIT |
| vitest | 5.1.2 | MIT |
| fast-check | 4.11.0 | MIT |
| typescript | 5.9.3 | Apache-2.0 |
| @capacitor/cli, @netlify/functions, @types/three | see `package.json` | MIT |
| @gltf-transform/core, @gltf-transform/extensions | 4.5.1 | MIT (asset budget script) |
| meshoptimizer | 1.3.0 | MIT (decoder for the asset budget script) |
| @gltf-transform/cli | 4.5.1, run with `npx` by `scripts/build-assets.mjs`, not in `package.json` | MIT |
| recast-navigation | measured in P4 and **not added** (see docs/NAVIGATION.md) | MIT |
| rolldown | via vite | MIT (bundles the blue-noise generator, `npm run gen:blue-noise`) |

Playwright is used for the headless perf probes (`scripts/perf-*.cjs`) but is **not** a project
dependency; install it outside the repo when needed.

## Planned (not yet added; add a row when each lands)

| Library | Phase | Notes |
|---|---|---|
| EffekseerForWebGL | P6 | lazy-loaded, tier-gated |
| Jolt Physics | P6 spike | cosmetic only, go or no-go |
| Material Maker textures, FastNoise2 noise | P2, P3 | authored by the owner; record source and license in `docs/ASSETS.md` |

Game art assets and their sources are tracked in `docs/ASSETS.md`.
