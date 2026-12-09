# Layers: draw order, depth and the finishing chain

One table, enforced in code by `src/render/layers.ts` and checked by the Lighting Lab audit.

## Render order

| Order | Constant | What lives here | Blending | Depth write |
|---|---|---|---|---|
| -10 | `SKY` | sky dome | none | off |
| 0 | `WORLD` | opaque terrain, buildings, props, characters | none | on |
| 10 | `ALPHA_TESTED` | foliage, grass | alpha to coverage or alpha test | on |
| 20 | `TRANSPARENT` | glass, water, ghosts, portals, decals | normal | off (see exceptions) |
| 30 | `LATE` | weather; the late layer drawn after the scene copy on high | normal or additive | off |
| 40 | `ADDITIVE` | beams, glows, fire, sparks, shafts, storm funnel | additive | **never** |
| 50 | `WORLD_UI` | markers drawn in the world | normal | off |
| n/a | | screen UI is DOM above the canvas | | |

Rules:
- Use `RENDER_ORDER.X` plus a small offset (0 to 9) to put an effect in front of or behind a sibling. Never write a bare number. The Lab fails if any object's `renderOrder` falls outside a bucket.
- Three.js sorts the opaque and transparent queues separately (by `renderOrder`, then depth or material), so only the order inside each queue matters. P1 moved every existing value into a bucket without changing its order inside its queue.
- Additive layers never write depth (Lab audit: 0 violations).
- Additive effects set `fog: false` on purpose: a glow should not be fogged out. An effect that needs to fade with distance reads `aerialAmount()` from `src/core/atmosphere`.
- The late layer uses three.js layer 1 (`LATE_LAYER` in `render/water/refraction.ts`). It must read the same fog, tone and light inputs as the main scene.
- Every new effect states its layer and cost in its file header.

### Known exceptions (transparent and writing depth)

The Lab audit lists 16 materials that are `transparent` with `depthWrite` on and normal blending. They are deliberate translucent solids, left alone in P1 because changing them risks sorting artefacts: the ground plane (alpha only at the world edge), the shadow catcher (`ShadowMaterial`), glass panes and a few translucent props. Revisit in P2 when the shadow work touches the catcher.

## Finishing chain (MP-R3)

Scene (MSAA half-float target) -> bloom (medium and high) -> haunt grade (`render/haunt.ts`: Time Debt tint, glitch, vignette, film grain) -> `FinishPass` (`render/finish.ts`: tone mapping, sRGB encode, **blue-noise dither**).

- Dither runs last, after the 8-bit encode, on every tier. It is a triangular-distribution offset of one 8-bit level read from a 64 x 64 blue-noise tile (`src/render/blueNoiseTile.ts`, baked from `src/core/noise/blueNoise.ts` by `npm run gen:blue-noise`). The tile offset moves each frame.
- Tone mapping stays ACES at exposure 0.92. Comparing Neutral and AgX is a P2 item; the Lab makes it a one-line experiment.
- The film grain in the haunt pass has a `uGrain` multiplier (1 in play). The Lab sets it to 0 to test the dither on its own.

## Atmosphere

`src/core/atmosphere/atmosphere.ts` computes horizon glow, zenith, fog colour and fog density from the grade, Time Debt, alarm and weather. Consumers:

| Consumer | How |
|---|---|
| Sky dome | `uFog`: the sky is exactly the fog colour at and below the horizon, rises through a haze band (`ATMOSPHERE.hazeBand`) into the glow, and the sun's halo fades into that band. The dome now follows the player so every edge of the world has a horizon. |
| Scene fog | `scene.fog` colour and density (terrain meshes, floor, props, trees, standard materials) |
| Ground plane | `uFogColor` and `uFogDensity` (the ground shader had no fog before P1) |
| Grass | `setColors(..., fog colour, fog density)` |
| Glass | `glassShared.uFogColor`, `uFogDensity` |
| Water | `waterLook.fogColor`, `fogDensity` |
| Additive effects | no fog by design (see above) |
