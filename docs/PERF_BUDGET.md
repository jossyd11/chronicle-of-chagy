# Performance budget and P0 baseline

Recorded in P0 of `docs/MASTER_PLAN.md` on commit `3ada9d7` (main), 2026-12-09.
Re-measure after every phase and append a row to the history table.

## Budgets (every phase)

| Budget | Limit | Where it comes from |
|---|---|---|
| Draw calls, steady state, medium and low | 200 or fewer | quality bar, master plan section 8 |
| Triangles, busiest scene | under 1.2 million | quality bar |
| Initial JS growth from the P0 baseline | at most 15% (gzip) | master plan rule 4 |
| Console errors in a playthrough | 0 | master plan rule 4 |
| Combat, Time Debt, Daily Challenge scoring | unchanged | master plan rule 2 |

## How to measure

Headless Chromium on software GL. Draw calls and triangles are exact. FPS from this setup is
**not** a performance claim.

```
npm run build
# playwright is not a project dependency; install it somewhere outside the repo
NODE_PATH=<dir>/node_modules node scripts/perf-probe.cjs high medium low      # spawn point, quick
NODE_PATH=<dir>/node_modules node scripts/perf-stress.cjs [high medium low]    # busy scene, worst case
NODE_PATH=<dir>/node_modules node scripts/perf-breakdown.cjs medium 0 60 0.5  # what the calls are made of
```

`perf-stress.cjs` loads a fresh page for each tier (from P3 on; earlier rows ran the tiers one after another in one page, so enemies and rifts piled up and the later tiers read a little high) and spawns 8 enemies, a 4-member squad, 3 time rifts, a peak storm and a grass fire,
then samples 5 places at 3 times of day per tier (15 samples). Each sample waits 6 frames for the
sky environment to settle and takes the **median of 8 frames**. The report keeps the worst median
(`calls`) and the worst single frame (`spike`).

Why median and spike are separate: when the time of day changes by a noticeable amount,
`SkyEnv` (`src/render/light/skyEnv.ts`) rebuilds its PMREM environment. The rebuild runs about
40 to 100 extra fullscreen-quad passes in that one frame and shows up as a draw-call spike
(up to 222 here). It is a few times per in-game day, not a steady cost.

## P0 baseline

### Draw calls and triangles (busy scene, worst of 15 samples)

| Tier | Draw calls (median) | Single-frame spike | Triangles | Budget |
|---|---|---|---|---|
| high | 199 | 222 | 851k | 200 / 1.2M |
| medium | 176 | 221 | 681k | 200 / 1.2M |
| low | 128 | 133 | 431k | 200 / 1.2M |

### Spawn point, quiet (`perf-probe.cjs`)

| Tier | Draw calls | Triangles |
|---|---|---|
| high | 163 | 611k |
| medium | 161 | 484k |
| low | 121 | 287k |

The master plan quotes 229 / 227 / 177 draw calls. Those numbers are older than the current
code (vehicle merging and other work brought them down; `docs/STATUS.md` records 188 after
Phase D). **medium and low already meet the 200 budget; no render change was needed in P0.**
High has about 1 call of headroom in the worst sample, so every later phase that adds draws on
high must offset them.

### Initial JavaScript (gzip, files the entry page loads)

| File | gzip bytes |
|---|---|
| `main` | 1,088 |
| `app` | 198,190 |
| `three` | 182,411 |
| `latin-600` (font loader) | 414 |
| **Initial total** | **382,103** |

Limit for later phases: 382,103 x 1.15 = **439,418 bytes gzip**. Lazy chunks (not counted):
`StreamerController` 20,373, `overlay` 3,837, `esm` (Capacitor) 3,323, `poll` 498, `web` 429.

Note: `.kiro/steering/tech.md` says "initial JS under 250 kB gzip" and `quality-bar.md` says
"under 1.5 MB". The build is at 382 kB, so tech.md is already exceeded. Decision needed (below).

### Assets and WASM

| Item | Size |
|---|---|
| GLB files in `dist/assets` | 10.99 MB total (largest: `chagy` 3.82 MB, `pako` 1.26 MB, `squirrel` 0.91 MB) |
| WASM files | none |
| Playgama zip | 9.4 MB zipped (13.1 MB unpacked) |
| `ca-app-pub` strings in `dist/` (web and Playgama bundles) | none found |

### Tests and build

560 tests in 57 files pass. `npm run build` passes (web, Playgama).

### Console

Zero errors from the game. The only error in the headless run is `404 /api/kick/status`, a Netlify
function that the static probe server does not serve. Software GL also prints "GPU stall due to
ReadPixels" driver warnings; they come from the headless GL driver, not the game.

## Real-device numbers

Not yet recorded: no phone has been tested. Fill in `docs/DEVICE_TEST.md` (P7 does this for all
tiers). Until then the frame-rate claim for phones is unverified.

## Decisions for the owner

1. **Package name: decided.** The owner confirmed `app.chronicleofchagy` on 2026-12-09.
   (and its `.staging` and `.debug` suffixes). `capacitor.config.ts` marks it a placeholder. It can
   never change after the first store upload. Needed before any store build.
2. **Source-of-truth repo.** The plan says "today `jossyd11/chronicle-of-chagy`" and warns about two
   repos drifting. Only this repo is visible to me. Please confirm it is the one to release from.
3. **Initial JS limit.** tech.md (250 kB) and quality-bar.md (1.5 MB) disagree and the build is
   382 kB. P0 adopts "baseline plus 15%" (439 kB) as the working limit. Confirm, or change tech.md.
4. **`@playgama/bridge` is LGPL-3.0-or-later.** It is bundled into the web and Playgama builds.
   Check this with Playgama's terms and your legal advice (see `docs/THIRD_PARTY.md`).

## History

| Date | Commit | Phase | high / medium / low calls | Triangles (high) | Initial JS gzip | Notes |
|---|---|---|---|---|---|---|
| 2026-12-09 | 3ada9d7 | P0 | 199 / 176 / 128 | 851k | 382,103 | baseline |
| 2026-12-09 | (P1 branch) | P1 | 193 / 175 / 125 | 851k | 388,780 (+1.7%) | Lab chunk 3.5 kB gzip is lazy and not counted; random enemy spawns move the calls by a few |
| 2026-12-09 | (P2 branch) | P2 | 239 / 170 / 129 | 1.26M | 393,215 (+2.9%) | high exceeds 200 calls and 1.2M triangles in the stress scene (two shadow cascades draw the characters twice); medium and low are inside budget |
| 2026-12-09 | (P3 branch) | P3 | 242 / 178 / 131 | 1.29M (high), 644k (medium), 330k (low) | 394,942 (+3.4%) | fresh page per tier; terrain detail array (placeholders), no new draw calls; high still over 200 calls and 1.2M triangles |
| 2026-12-09 | (P4 branch) | P4 | 240 / 179 / 125 | 1.23M (high), 624k (medium), 322k (low) | 404,777 (+5.9%) | navigation and missions; lazy navmesh chunk 7.8 KB gzip + 119 KB gzip JSON, no WASM; no new draw calls except the convoy while an escort runs |
| 2026-12-09 | (P5 branch) | P5 | 252 / 176 / 128 | 1.29M (high), 627k (medium), 334k (low) | 411,833 (+7.8%) | economy; shop and book are their own lazy chunk; the reward light is one pooled request for about a second |
| 2026-12-10 | (P6 branch) | P6 | 239 / 177 / 127 | 1.29M (high), 635k (medium), 330k (low) | 416,360 (+9.0%) | effects player and four contracts; measured +4,527 B over `main` with the same gzip method (the P5 figure above plus that); Effekseer is not in this number: it is two lazy files (JS 43 kB gzip, WASM 301 kB gzip) that are fetched only when an authored effect exists, so today never; the cues add no draw calls (pooled `Fx` meshes) |
| 2026-12-12 | (cards branch) | C7 | not re-measured: the Cards tab is DOM only, and each held weapon is now at most 4 draws (was 3 to 6) | unchanged | about 428,700 (about +12%), from the Vite gzip sizes: app 240.8 kB + three 186.6 kB + index | lit weapon models and card unlock rules in the main chunk (+5 kB gzip over `main`); the Cards tab and its data are in the lazy EconomyUi chunk (8.4 kB gzip); 19 card WebPs (0.56 MB) ship in every build and are precached (13.2 MB total, was 12.7); Playgama zip 10.0 to 10.5 MB. Headroom to the limit is about 10.7 kB gzip |

### P6 sizes

| Item | Size |
|---|---|
| Effekseer runtime JS (lazy, not in the initial bundle) | 216,603 B raw, about 43 kB gzip |
| Effekseer WASM (lazy) | 1,201,973 B raw, about 301 kB gzip |
| Effekseer loader chunk (`effekseerBackend`) | 2.4 kB raw, 1.1 kB gzip |
| Playgama zip | 9.9 MB zipped (15.6 MB unpacked); the two Effekseer files are in it |
| Tests | 705 in 76 files |
| Lab | 127 shots, 0 failures, empty console; `--safe` run: 0 failures |

The WASM now exists in the build (the P0 note "WASM files: none" no longer holds). Jolt was measured and is not
in the build (docs/JOLT_SPIKE.md).
| 2026-12-10 | (perf/high-tier-cascade) | high-tier fix | 204 to 209 / 175 / 133 to 137 (fixed scene, high before: 248 to 252) | 1.16M to 1.19M (high), 626k to 634k (medium), 326k (low) | unchanged within 1 kB | the far shadow cascade no longer redraws what the near one has; see below |

### High-tier fix: the far shadow cascade (2026-12-10)

Cause: the far cascade's box is one big sphere round everything from about 20 m to 80 m, so it redrew every
character, prop and tree trunk standing near the player, which the near cascade (out to about 23 m) already drew.

Measured with `SEED=7 node scripts/perf-stress.cjs high` (the same busy scene each run; `?nofarcull` is the old
behaviour, the build is the same), `scripts/shadow-breakdown.cjs` for the split:

| High tier, busy scene | Before (`?nofarcull`) | After |
|---|---|---|
| Draw calls, worst spot (2 runs each) | 248, 252 | 204, 209 |
| Triangles, worst spot | 1.259M, 1.285M | 1.159M, 1.188M |
| Far cascade at the worst spot (calls / triangles) | 54 / 266k | 10 / 165k |
| Near cascade (unchanged) | 28 / 207k | 27 / 207k |

What the far cascade still draws: terrain, buildings, tree canopies, instanced sets whose single instance is 2.5 m or
more, single meshes of 4 m or more, and small things and characters only between 20 m and 36 m from the camera (where
it is the cascade being sampled, and where CHAGY herself stands in the blend). What it drops: tree trunks (under a
metre wide), rocks and posts, and small things nearer than 20 m (the near cascade has them) or farther than 36 m
(a few pixels on a phone). Policy: `src/core/shadow/farCascade.ts` (tested); patch: `src/render/farCascade.ts`.

**Result: triangles are now inside the 1.2M budget. Draw calls are down about 17% but still 4 to 9 over 200 in this
scene (earlier unseeded runs ranged 198 to 212 from where the random enemies stood).** The rest is not the second
cascade: the near cascade is 27 calls and the main view is about 165. Medium and low have no cascades and are
untouched (175 / 133 to 137 with and without the filter; the small differences are the storm and fire in the scene).
The remaining options, if you want them under 200 on high: drop tree canopies from the far cascade (3 calls, 23k
triangles, but far trees then cast no shadow), drop the smallest terrain piece from it (1 call, 17k), or draw rocks
only in the main view on high. Each has a visible cost; I have not applied them.


### Weapon shader warm-up (cards branch)

Every held weapon uses one shader program (all four material roles share a cache key). It is compiled once on the idle title screen (`GameRenderer.warmCompile`, against a throwaway half-float target like the composer's, so the program matches the one the frame asks for), 1.5 s after the title is ready, and the probe model is kept out of the scene but alive so three.js does not free the program. Checked in a browser: 1 weapon program on the title screen, still 1 after the first weapon is drawn. If the quality tier changes after the warm-up the lighting setup differs and the first weapon compiles when drawn, as it would have without the warm-up.
| 2026-12-14 | (cards branch) | C8 wave 1 | not re-measured at runtime: 11 more card WebPs, unlock rules and one more header line | unchanged | about 429,700 from the Vite gzip sizes (app 241.7 kB, EconomyUi 9.9 kB) | 30 card WebPs (0.84 MB) ship in every build and are precached (13.4 MB total); the Playgama zip grows by about the same. Headroom to the limit is about 9.7 kB gzip |
