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
| @metaplex-foundation/mpl-core, /umi, /umi-bundle-defaults | 1.10.0, 1.6.0, 1.6.0 | Apache-2.0, MIT, MIT | server only: minting Relics (Metaplex Core) from the `player` function |
| com.solanamobile:mobile-wallet-adapter-clientlib-ktx (Android) | 2.1.1 | Apache-2.0 | the app's Seed Vault / MWA wallet plugin |
| com.fyber:marketplace-sdk (Android) | 8.5.1 | **Fyber/Digital Turbine SDK License** (proprietary, <https://www.fyber.com/sdklicense>) | DT Exchange ads, Fire OS (Amazon Appstore) build only (`docs/FIRE_OS.md`); compiled into every Android variant but only called by the `fireos` JS bundle |
| @solana-mobile/wallet-standard-mobile | 0.7.2 | Apache-2.0 | Mobile Wallet Adapter as a Wallet Standard wallet on Android browsers (lazy chunk, loaded only when a player links a wallet; P8 E3) |
| @fontsource/orbitron, /rajdhani | 5.3.0 | OFL-1.1 | fonts |
| EffekseerForWebGL runtime (vendored in `src/vendor/effekseer/`) | 1.7x JS, WASM from commit `accb827` of 2026-10-30 | MIT (Effekseer Project, `src/vendor/effekseer/LICENSE`) | authored particle effects on high and medium; **lazy**: two separate files (JS 216,603 B, about 43 kB gzip; WASM 1,201,973 B, about 301 kB gzip), fetched only when an authored effect exists, never on low or under `?safe` (`docs/VFX.md`) |

`@playgama/bridge` is LGPL. It is bundled by Vite into the web build. Confirm that this is
acceptable for your distribution (LGPL asks for the library to stay replaceable and for notices)
and record the decision here.

`com.fyber:marketplace-sdk` is under Fyber/Digital Turbine's own SDK license, not an open-source
one. **Owner to read <https://www.fyber.com/sdklicense> and confirm its terms before shipping the
`fireos` build**, the same way the Magic Eden API terms below are an owner read, not a decision
made here.

## Services called by the server (no code shipped)

| Service | Use | Terms |
|---|---|---|
| Magic Eden public API (`api-mainnet.magiceden.dev/v2`) | read-only collection activity, stats and wallet holdings, cached on the server (`docs/SOLANA.md`) | Free; asks for attribution and a link to the marketplace (done on the Legion Wall). API Terms: <https://magiceden.us/legal-policies/api-terms>, **owner to read**. Off until `ME_ENABLED` and `solana-switch.json` are set. |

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
| jolt-physics | 1.1.2, measured in the P6 spike and **not added**: no-go (see docs/JOLT_SPIKE.md) | MIT |
| rolldown | via vite | MIT (bundles the blue-noise generator, `npm run gen:blue-noise`) |

Playwright is used for the headless perf probes (`scripts/perf-*.cjs`) but is **not** a project
dependency; install it outside the repo when needed.

## Planned (not yet added; add a row when each lands)

| Library | Phase | Notes |
|---|---|---|
| Material Maker textures, FastNoise2 noise | P2, P3 | authored by the owner; record source and license in `docs/ASSETS.md` |

Game art assets and their sources are tracked in `docs/ASSETS.md`.
