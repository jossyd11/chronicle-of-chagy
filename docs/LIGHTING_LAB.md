# Lighting Lab

`?lab` (implies `?debug`) loads `src/lab/lab.ts` as a lazy chunk and installs `window.__lab`. It drives the real renderer with fixed cameras, six times of day, four weathers and three tiers, hides characters and enemies, and measures the frame. Runner: `scripts/lab-check.cjs`.

```
npm run build
NODE_PATH=<dir with playwright> node scripts/lab-check.cjs              # check against goldens
NODE_PATH=<dir with playwright> node scripts/lab-check.cjs --update     # rewrite goldens (a human reviews the diff)
  --only=horizon,sky,shadow,layer,rig   --out=report.json   SHOTS_DIR=<dir> keeps every frame as a JPEG
```

Software GL (SwiftShader) in headless Chromium: right for composition, not for frame rate. Goldens only compare with goldens from the same Chromium build.

## What it shoots

| View | Camera | Measures |
|---|---|---|
| `horizon` | 118 m out toward the world edge nearest the sun's (or moon's) azimuth, eye height 2.2 m, pitch 0, neon edge curtain hidden | colour step across the horizon row |
| `sky` | same stand, pitched 12 degrees | mean run of identical pixels along rows (banding), with the dither off and on, with film grain off and on |
| `shadow` | straight down from 40 m over a 3 m pole | shadow inside/outside the expected direction and length (same frame with and without the pole) |
| `layer` | an opaque wall 4 m ahead, an additive glow 3 m behind it | pixel leak into the wall, plus a positive control with the wall removed |
| `rig` | grey, chrome, rough spheres, white card, cliff slice, water-colour strip | golden images only |

Times: golden (0), sunset (0.12), dusk (0.22), midnight (0.5), dawn (0.78), day (0.9). Weathers: clear, rain, dust, storm. 102 shots per run.

The `rig` water strip is a flat reflective plane, a stand-in, not the Mesa water material.

## Limits

| Check | Limit |
|---|---|
| Horizon colour step (mean absolute RGB difference, 0..1) | 0.07 |
| Banding with dither on | mean run at most 1.6 px, and at least 1.5 times shorter than with the dither off |
| Shadow | darker inside the expected shadow than at every lit spot by 3 points, inside under 0.97, lit spots within 0.06 of 1 |
| Layer leak | at most 0.003, and the control must show the glow |
| Golden diff | 0.035 (0.12 for rain and storm, whose streaks and lightning are random; 0.06 for the terrain cliff, whose grass sways and whose cloud shadows drift with game time). The run-to-run noise floor measured here is 0.012 to 0.015 mean and 0.027 max, with rare single-shot outliers up to 0.10 when a full run carries state from earlier shots, so a failing shot is retaken once before it counts |
| Additive materials writing depth | 0 |
| `renderOrder` outside the table | 0 |

## P1 findings: the hypotheses in plan section 3.1

| # | Hypothesis | Result |
|---|---|---|
| 1 | Horizon and sky seam | **Real, large.** Before: horizon colour step 0.05 to 0.23 (mean 0.16) on medium, 0.15 to 0.27 on high, 0.23 to 0.30 on low. Cause: the sky showed the bright horizon colour while the fog colour was a separate, darker grade value (dusk: pink sky over navy ground), and the ground plane had no fog at all. Fixed by the Atmosphere module. After: medium 0.002 to 0.040 (mean 0.013), high 0.018 to 0.049, low 0.047 to 0.064. |
| 2 | Flat ambient | **Not true.** `SkyEnv` (PMREM) already lights standard materials; the chrome sphere shows the sky. Tier handling is P2. |
| 3 | One shadow map for everything | Shadows are correct in direction and length on high and medium (Lab). Whether distance quality is good is a P2 question; low has none. |
| 4 | Canopy shadows | Not tested in P1. |
| 5 | No ambient occlusion | Not tested in P1. |
| 6 | Late water pass tone seam | Not tested in P1 (the rig has no real water); the Mesa water needs its own Lab view in P2. |
| 7 | Overlay stacking | Audit: 0 additive materials write depth. The layer check shows no glow through a nearer wall. All 514 materials now sit in a documented bucket. 16 translucent solids write depth (listed in `docs/LAYERS.md`). |
| 8 | Banding | **Small on its own.** Without grain and dither, rows have runs of 2.3 to 5.5 px (the vignette bends the iso-lines). The film grain in the haunt pass already hides most of it. The dither takes runs to 1.1 to 1.3 px, and the finishing pass now guarantees it with the grain off or low. |
| 9 | Dynamic lights | Not tested in P1. |

One thing the Lab found that the plan did not list: the sky dome was fixed at the world centre with radius 300, so near the world edge parts of it passed the 400 m far plane. It now follows the player.

## Reading the numbers

Before values come from the same Lab at the same camera, run on the P0 code with the camera moved to the edge stand. They are not comparable with the first, interior-camera run, which looked at the Mend Dome and measured nothing about the horizon.

## P2 additions

New views: `shadowFar`, `shadowFade`, `canopy`, `cloud`, and a decal check inside `shadow`. 121 shots per run. Their limits and what they prove are in `docs/SHADOWS.md`. The shadow limit is now: inside the expected shadow under 0.97 of the same spot without the pole, and 3 points below every lit spot.
