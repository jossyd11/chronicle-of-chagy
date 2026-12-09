# YAWA ZONE Master Build Plan (light, pipeline, missions, economy)

Condensed copy of the owner's plan so the repo carries it. It keeps every decision, rule, phase,
budget and requirement; the tier tables and library notes are shortened. The owner's full document
is the authority if the two differ.

**Source of truth:** the repo you release from (today `jossyd11/chronicle-of-chagy`; confirm in P0).
**Stack:** Vite + TypeScript strict + Three.js 0.187, Capacitor 9 Android with AdMob, Playgama web build.

## Corrections found by the P0 audit (2026-12-09)

The plan was written from a read of the code. These items were already different in the repo.
Re-check each with the Lighting Lab in P1 before building on it.

| Plan says | Repo says |
|---|---|
| No image-based lighting | `src/render/light/skyEnv.ts` already builds a PMREM sky environment into `scene.environment` (intensity 0.32, rebuilt only when the sky moves, off on low). P2 extends it (slow-refresh live on high, baked probes on medium) instead of starting from nothing. |
| Draw calls 229 / 227 / 177 | Busy-scene steady state 199 / 176 / 128 (high / medium / low). See `docs/PERF_BUDGET.md`. |
| 543 tests | 560 tests in 57 files |
| Hypothesis 1: sky and fog disagree at the horizon | Confirmed and fixed in P1 (`docs/LIGHTING_LAB.md`). |
| Hypothesis 8: banding | Mild; film grain hid most of it. The finishing pass now dithers on every tier. |
| Hypothesis 6: late water pass differs in tone | Still open. `src/render/water/refraction.ts` runs a scene-without-late pass plus a late water pass on high; the medium tier uses one pass plus a depth copy. Measure in the Lab. |
| Hypothesis 9: dynamic lights uncapped | Medium already has 2 point lights in the busy scene; there is no pool yet. |

## Goal

One coherent world at every hour and weather: soft believable light and shadow, no visible seams
between sky, ground, water, effects and interface, more to do in it, a reward loop, smooth on a
mid-range phone. Four pillars: **A** light and composition, **B** resource pipeline, **C** missions,
**D** economy and ownership.

## Rules

1. `src/core` stays pure TypeScript (no Three.js, no DOM, no WASM). `Game.ts` gets thin hooks only.
2. No change may alter combat results, Time Debt or Daily Challenge scoring. Cosmetic physics and effects never decide outcomes.
3. Every optional system (navmesh runtime, Effekseer, Jolt, PMREM, screen-space AO) is lazy-loaded, tier-gated, behind a flag, with a fallback. `?safe` disables them all.
4. Budgets (medium and low): draw calls 200 or fewer, triangles under 1.2M, initial JS growth at most 15% from the P0 baseline, zero console errors. Record numbers before and after every phase.
5. No secrets in commits. AdMob production IDs stay out of web and Playgama bundles. Keep `docs/THIRD_PARTY.md` current.
6. After every task: `npm test`, `npm run build` (and Lighting Lab checks once they exist); report files, test counts, draw calls, console warnings; commit. If a task fails twice, stop, commit what is stable, report the blocker, continue with an independent task.

## Pillar A: light, shadow, composition

**Hypotheses to confirm in the Lab (3.1):** horizon/sky seam (sky `fog:false` vs fogged terrain); flat ambient; one shadow map for everything; no canopy shadows; no AO; late water/weather layer tone seam; overlay stacking; 8-bit banding; uncapped dynamic lights.

**Target (3.2):**
1. **Atmosphere module**: one function of (time, weather, biome) giving sun, sky colour, fog colour and density, and an aerial-perspective function. Sky, fog, terrain, props, trees, grass, water and effects all call it.
2. **Shadows by tier**: high 2 to 3 cascades with fade into fog; medium following frustum 1024 with distance fade and contact decals; low blob shadows (instanced decals) plus baked terrain shading. Canopy: alpha-tested proxies (high), trunk-only (medium), none (low).
3. **IBL**: PMREM from the sky. High slow refresh with cross-fade; medium 4 baked probes (midnight, dawn, noon, dusk); low hemisphere only.
4. **AO**: high half-res screen-space (check cost); medium and low baked AO in vertex colours and textures plus contact decals.
5. **Cloud shadows**: scrolling baked noise multiplied into the sun term over terrain, all tiers.
6. **One finishing pass**: tone map, grade, vignette, grain, chromatic effects, **blue-noise dithering**, in a fixed order. Keep ACES; compare Neutral and AgX in the Lab.
7. **Light pool**: high 4, medium 2, low 0 dynamic point lights; effects request lights from the pool.
8. **Distance**: height fog, sun scattering, radial god rays on high, sprite shafts on medium.

**Render order (3.3), to be written to `docs/LAYERS.md` and code constants:**
`-10` sky dome, `0` opaque world, `10` alpha-tested, `20` transparent surfaces (back to front), `30` late layer (water refraction, weather), `40` additive effects (no depth write), `50` world-space UI, then composer (bloom, finishing pass, output), `60` screen UI (DOM). No layer writes depth unless opaque or alpha-tested. Additive layers use the Atmosphere module's fog colour. The late layer uses the same tone, fog and light inputs as the main scene.

**Lighting Lab (`?lab`)**: grey sphere, chrome sphere, rough ball, white card, cliff slice, water strip; fixed cameras at six times of day and four weathers; checks for horizon continuity (luminance step across the horizon under a threshold), banding (distinct levels vs a dithered target), shadow sanity (length and direction), layer sanity (additive never in front of nearer opaque), golden images per biome, time, weather and tier (a human approves changes).

**Tier matrix:**

| Feature | Low | Medium | High |
|---|---|---|---|
| Shadows | blob decals | following frustum 1024 + contact decals | 2 to 3 cascades |
| Canopy shadows | none | trunks | alpha-tested proxies |
| IBL | hemisphere | 4 baked probes | live PMREM, slow refresh |
| AO | baked | baked + contact | baked + screen-space |
| Cloud shadows | on | on | on |
| Dithering and finishing pass | on | on | on |
| God rays | off | sprite shafts | radial pass |
| Dynamic lights | 0 | 2 | 4 |

## Pillar B: resource pipeline

G0 baseline (P0). G1 asset pipeline: meshoptimizer-based optimise, LOD and budget scripts; terrain texture array with slope and triplanar blending; baked noise masks. G2 navigation: Recast (or navcat; measure both) at build time, lazy runtime; enemies, squad and PAKO follow paths. G3 Effekseer, lazy, tier-gated, tied to world time scale and the light pool. G4 optional Jolt cosmetic physics, measured first, never affecting gameplay. G5/G6 crowd and animation LOD, crater deformation spike.

## Pillar C: missions

Existing: hunt, defend, survive. New data-driven templates, picked by region, difficulty and seed: Escort Convoy, Hold the Line (upgrade of defend), Patrol Breaker, Tracker Hunt, Demolition, Rift Defense, Salvage Run, Rescue, Boss Hunt.

```ts
export type MissionKind =
  | 'hunt' | 'defend' | 'survive'
  | 'escort' | 'holdLine' | 'patrolBreaker' | 'trackerHunt'
  | 'demolition' | 'riftDefense' | 'salvage' | 'rescue' | 'bossHunt';

export interface MissionTemplate {
  id: string;
  kind: MissionKind;
  regions: string[];
  difficulty: 1 | 2 | 3 | 4 | 5;
  objectives: { kind: string; target: number; params?: Record<string, unknown> }[];
  rewardRuleId: string;
  lightingCue?: 'beacon' | 'ring' | 'lamp';
  needs?: ('navmesh' | 'vfx' | 'cosmeticPhysics')[];
}
```

Rules: outcomes come from the deterministic core; contracts are generated from a seed (Daily Challenge uses a fixed set); every mission has a lighting cue; missions last 2 to 6 minutes; regions offer 3 to 5 templates; missions degrade gracefully when an optional system is missing.

## Pillar D: economy and ownership

Currencies: Time Shards (spend), Legion XP (rank, never spent), Relics (collectibles); no game token. Sources: runs, missions (`rewardRuleId`), rescues, Daily Challenge, rewarded ads, verifiable social actions, community codes. Sinks: cosmetics, titles, emotes, small conveniences; **never** stats, Time Debt or Daily Challenge scoring. Logic in `src/core/economy` (pure). Ads through the one `AdProvider` (AdMob on Android, Playgama on web); the existing revive is the first rewarded offer. Cosmetics carry capped emissive and bloom contribution. Chat-driven rewards follow the same caps and viewers cannot mint Shards. E1 local economy and shop (P5); E2 server ledger, E3 wallet and Relics, E4 seasons are P8 and need owner decisions.

## Phases

| Phase | Content | Depends on |
|---|---|---|
| P0 | baseline, draw calls at or under 200, perf budget, repo and package-name decisions | none |
| P1 | Lighting Lab, Atmosphere module, finishing pass with dithering, layer table | P0 |
| P2 | tiered shadows, IBL, AO, cloud shadows, light pool | P1 |
| P3 | asset pipeline and material library, terrain texture array | P0 |
| P4 | navigation and mission framework, Hold the Line, Escort Convoy, Tracker Hunt, Patrol Breaker | P0, P3 |
| P5 | economy E1: shards, shop with first-session purchase, rank, collection book, reward presentation, ad offers | P1 |
| P6 | Effekseer, Rift Defense, Salvage Run, Demolition and Boss Hunt telegraphs, optional Jolt spike | P2, P4 |
| P7 | phone verification of every tier; tune; update `docs/DEVICE_TEST.md` | P2 to P6 |
| P8 | server ledger, ownership, seasons (owner decisions first) | P5 |

**Cut order if time runs short:** Jolt and crater deformation; Demolition and Boss Hunt polish; live PMREM on high (keep baked probes); screen-space AO.
**Never cut:** P0, the Atmosphere module and finishing pass, shadows for medium and low, navigation, the shop with a first-session purchase, phone verification.

## Requirements (EARS)

- MP-R1 Sky colour, fog colour and distance fade come from one Atmosphere module used by every layer that draws distance or sky.
- MP-R2 The luminance step across the horizon stays below the configured threshold at every time of day and weather in the Lab.
- MP-R3 Blue-noise dithering is applied in the finishing pass on every tier.
- MP-R4 Shadows suit each tier and fade into the fog without popping.
- MP-R5 Metal, glass and water are lit from an environment derived from the current sky.
- MP-R6 Every layer draws in the documented order; additive layers never write depth.
- MP-R7 Dynamic lights are capped per tier; effect lights go through the light pool.
- MP-R8 When a mission template needs an unavailable optional system, it falls back without error.
- MP-R9 Contracts are generated deterministically from a seed.
- MP-R10 Every cosmetic's emissive and bloom contribution is capped.
- GX-R1 to GX-R10 and EC-R1 to EC-R19 from the earlier plans also apply.

## Tests and QA

Lab checks (horizon, banding, shadow, layers, goldens). Atmosphere unit tests (fog and sky agree at the horizon for every grade; aerial perspective monotonic with distance). Light pool never exceeds its cap. Mission director deterministic per seed; every template resolves with and without optional systems. Economy: ledger invariants, caps, idempotency, rank monotonicity, no effect on combat or Daily Challenge. Device runs recorded in `docs/DEVICE_TEST.md`.

## Risks

Seam causes differ from hypotheses (Lab first, fix only what is measured). Lighting blows the phone budget (tier matrix, baked fallbacks, measure after each task). Too many pillars at once (strict phase order). Heavy optional libraries (lazy-load, measure, drop physics first). Cosmetics distorting light (emissive caps, studio-rig preview). Two repos drifting (settle in P0). Platform differences in the late pass (same Atmosphere and finishing pass everywhere).
