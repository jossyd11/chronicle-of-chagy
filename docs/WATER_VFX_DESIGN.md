# Water, waterfall and splashes: audit and design note

Branch `feat/water-vfx` (from `feat/ally-ai`, separate from the grass-fire work). Status: **step 2 done (waterfall, impact, mist, wet rock), waiting for approval of the clip.** The owner approved the step 1 defaults and asked for true screen-space refraction as well (section 4).

## 1. Audit

### Captures
Headless Chromium, software GL. The clips are real game time: the browser's animation loop is stopped and `Game.frame` is stepped at 1/24 s, with JPEG frames piped into Playwright's bundled ffmpeg (VP9). Clips show the canvas only, with no HUD.

| Capture | File |
|---|---|
| Front, side, top, lip, pool edge, impact, a dive splash, the stream; night front, side, impact | [before-views.jpg](media/water/before-views.jpg) |
| Frames from the three clips | [before-clip-frames.jpg](media/water/before-clip-frames.jpg) |
| Front of the falls, day, 4 s | [before-front.webm](media/water/before-front.webm) |
| Dive-sized splash (`splash(…, 90, 2.5)`, the largest `onLand` makes), 4 s | [before-dive.webm](media/water/before-dive.webm) |
| Side of the falls at night, 4 s | [before-night.webm](media/water/before-night.webm) |

The dive was triggered by calling `MesaWater.splash` with the numbers `Game.onLand` uses for a 12 m drop. I did not fly CHAGY into the pool, so the camera moment and landing sound are not in the clip.

### What the brief suspected, checked in game

| Brief | Verdict | Evidence |
|---|---|---|
| Falls are two flat ribbons, thin from the side | **Confirmed** | `water.ts` builds two 33×13 ribbons on the same arc, 0.35 m apart. From the side (`side`, `night side`) they read as one curved card. From the front they are a rectangle with straight, hard side edges and a straight lip line. |
| Splashes are round additive dots from one pool of 220 shared by falls and dives | **Confirmed** | `Points` with a soft disc and additive blending. The falls emit about 70/s, each living about 1.1 s, so roughly 77 are always alive. A 90-droplet dive overwrites live falls droplets in the 220 ring. In the dive clip the droplets are round white dots that rise well above the pool. |
| Droplets stop at the pool and leave nothing | **Confirmed** | `y = max(poolLevel, …)`: droplets slide along the surface until their life ends. No ring, no foam. |
| Mist: 80 additive points that can look like glowing blobs | **Confirmed, worse than suspected** | 150 px soft discs, additive, never lit. They rise for the whole 8 s cycle and float **above the cliff top against the sky** (`front 2s`, `front 4s`). At night they are bright white blobs on a dark sky. |
| Pool: flat disc, colour-only rings, no movement, shore foam, depth fade or refraction | **Confirmed, and it reads as mud** | `CircleGeometry` at `poolLevel`, alpha 0.55–0.82 over the dark dug basin. By day the golden sky tint mixes with the dark bed into an **olive-brown, opaque-looking surface** (`top`, `pool edge`, `dive`). The edge is a hard line against the bank. |
| Stream: flat ribbon | **Confirmed** | A pale blue strip with hard edges on the Mesa top (`stream`, `lip`). It ends in a straight line at the lip, where the falls start as a separate flat strip. |
| No water sound | **Confirmed** | `AudioEngine.ts` has no water, splash, river or falls sound. The only match is a comment about the rift filter. Pool landings play the normal `land()` thud. |

### Other findings
- **The falls don't react to light.** The falls shader has no lighting, fog or `uSky`, even though `update` tries to set it. At night the falls stay bright white (`night front`, `night side`).
- **Wet rock is barely visible.** `terrainMesh.ts` darkens Mesa rock within 3–9 m of (-96, -27) in the vertex colours. That point is not centred on the falls face, nothing behind the falls looks wet, and nothing glistens.
- **No wading.** There is no wading code. The pool floor is at -1.40 and the surface at -0.25, so CHAGY stands about 1.15 m deep in the middle with no ripples, wake or sound.
- **Weather and winter don't touch the water.** `MesaWater.update` only gets `dt`, `time` and a sky colour, with no rain, wind, snow or quality tier. The winter region is centred at (72, 78) with r 28, nowhere near the Mesa, so winter only reaches the falls through global snow weather. Rain is streaks only, with no rings anywhere.
- **Draw calls** (`scripts/perf-probe.cjs`):

  | | high | medium | low |
  |---|---|---|---|
  | Spawn view | 229 | 227 | 177 |
  | Looking at the falls (front) | 176 | 176 | 138 |

  `MesaWater` itself is **6 calls**: falls ×2, pool, stream, spray and mist. Spray and mist have `frustumCulled = false`, so they are drawn every frame even when the Mesa is behind the camera.

## 2. Proposal

Everything stays procedural: **no new textures, models or libraries.** `water.ts` is already over the 300-line rule, so it is split by job into `src/render/water/`. The maths that can be tested goes in `src/core/water/`.

### Waterfall: one mesh, three layers (6 → 4 calls overall, see the budget)
- **Shape.** A single merged geometry with three shells: back, core and front. Each shell is a curved cross-section, bowed outward and thicker in the middle, so it has volume from the side. The vertex shader varies the edges and thickness with low-frequency noise that travels down with the water, so the sides are never straight.
- **Lip.** The mesh starts about 1.2 m upstream on the stream bed and follows the terrain over the edge, so the stream rolls over the lip in one smooth surface. It then follows the existing ballistic arc.
- **Look.**
  - Flow speed follows the real fall speed, `v = √(v0² + 2gΔy)`, so streaks stretch as the water accelerates.
  - Strands and clumps come from noise stretched along the flow. Gaps open lower down.
  - In the bottom third the sheet tears into separate lumps and spray (alpha-tested, with dither on low).
- **Light.** Lit by the sun and sky with a Fresnel sky reflection, darkened by `night` and fogged like the terrain, so it no longer glows at night. Foam crests go slightly above 1.0 so bloom catches them a little (moderate, per the art direction).
- **Wet rock.** A small patch in the existing terrain shader, with no new draw call. Rock behind and beside the falls, along the stream banks and around the pool turns dark and glossy, with thin drip streaks and a slow sheen moving down the face. Positions come from the `WATER` constants.

### Impact, splatter and mist: one particle mesh for everything (2 → 1 call)
- **One `InstancedMesh`**, with premultiplied blending as in the fire particles, so additive glints and alpha-blended mist share one draw call. It holds four kinds:
  - **Droplets:** cards stretched along their velocity, on ballistic arcs. The falls fire them in irregular pulses, not as a steady fountain.
  - **Foam flecks:** flat on the water, spreading outward and dissolving.
  - **Crown sheet:** for dives, a ring of droplets thrown up and out in a crown shape, scaled by the height of the dive.
  - **Mist:** large, soft, lit (sun and sky colour, darker at night, never additive), drifting with the wind, and staying below the cliff top. Mist fades near geometry. With no depth buffer I do this analytically, from its distance to the pool surface and to the cliff face, whose position is known.
- **Separate pools.** Falls spray and player splashes get their own slot ranges in the same buffer, so a dive never deletes the falls' spray.
- **Landings.** A larger droplet that falls back into the pool adds a ripple event (see below) and sometimes a foam fleck. Every pool is fixed-size, with no per-frame allocation, and only the slots in use are uploaded.
- **Culling.** The whole system is skipped when the Mesa is far away or behind the camera.

### Pool and stream
- **Ripples.** Ripples are worked out analytically in the shader, so no extra render passes are needed. This needs a pure module, `core/water/ripples.ts`, which keeps a ring of up to 16 events (x, z, start time, strength).
  - Events come from droplet landings, dives, wading and rain.
  - The shader adds damped travelling rings from each event, plus a steady churn at the falls impact.
  - Normals use the exact derivative, so the lighting moves rather than just the colour. The rings fade to calm.
  - On high the pool mesh is subdivided near the impact and displaced a little.
- **Depth colour.** The basin depth is known exactly (it is the `bakeMesa` formula), so the shader shades by real depth: clear green-teal at the rim, deep blue-green in the middle. The shoreline softens to transparent with a thin, noise-broken foam line, and foam gathers against the cliff foot and rocks.
- **Reflection.** A sky gradient, sun glint and Fresnel, using the same sky colours as the dome.
- **Refraction on high.** This is a fake: the shader draws the pool bed itself (rock and sand colour, caustics) and offsets it by the ripple normals. Real screen-space refraction would need a copy of the scene and a depth texture, which means an extra full-screen pass (see question 1).
- **Stream.** Its UVs follow the arc length of the channel. It speeds up and gets whiter towards the lip, with a light chop, soft banks and flow lines bending round the channel curves. It joins the falls at the lip.

### Interaction, weather and audio
- **Wading.** When CHAGY moves in the pool or stream, he leaves a V-shaped wake and ripple events, scaled by speed. Small splashes kick up when he is running. This is visual and audio only: **no change to speed or gameplay** unless you ask for it (question 4).
- **Dives.** `onLand` in the pool triggers the crown splash, rings and foam, all scaled by drop height. The existing slow-motion moment stays.
- **Weather.**
  - `MesaWater.update` gets `env`. Wind pushes spray and mist.
  - Rain adds small procedural rings across the pool and stream, computed in the shader with no particles, and roughens the surface.
  - Snow melts on contact, so it does nothing visible beyond darker, calmer water under a heavy fall.
  - No ice: winter never reaches the Mesa (question 3).
- **Audio** (procedural, matching `AudioEngine`'s noise-buffer style):
  - **Waterfall roar:** a looping noise bed with layered low-pass and band-pass filters and a slow wobble, louder the closer you are to the impact, and panned left/right relative to the camera.
  - **Splashes:** a band-passed noise burst plus a few short pitched "plips", scaled by size, for dives and big droplets.
  - **Wading:** a soft swish loop whose volume follows speed while in the water.
  - All of it goes through the existing SFX bus, so mute, volume and the rift "underwater" filter apply.

### Quality tiers and budget

| | Low | Medium | High |
|---|---|---|---|
| Falls | 1 shell, dithered breakup | 3 shells | 3 shells, finer mesh |
| Droplets / foam / crown | 48 / 16 / 24 | 140 / 40 / 64 | 260 / 72 / 96 |
| Mist | none | 20 | 36 |
| Ripple events | 6 | 12 | 16 |
| Rain rings, depth colour, shore foam, wet rock | yes | yes | yes |
| Fake refraction and caustics, impact displacement | – | – | yes |
| **MesaWater draw calls** | **4** | **4** | **4** (now 6) |

- Net: −2 draw calls when the Mesa is in view on every tier, and −2 at spawn (spray and mist currently draw even when off-screen).
- No new textures. Ripple uniforms are 16 × vec4. Particle buffers are under 40 KB.
- Expected GPU cost is shader work on pool and falls pixels only. I will measure calls and triangles with `scripts/perf-probe.cjs` at spawn and at the falls, for every tier.
- Tests (Vitest and fast-check) for the pure parts:
  - Ripple events: ring buffer, decay to exactly calm, bounded strength.
  - Fall speed and arc maths.
  - Pulse emitter: it averages the target rate and never exceeds its pool.
  - Wading wake spacing: independent of frame rate.

### Delivery (as the brief asks)
1. This note. Approved with the defaults.
2. Waterfall, impact and mist first, with a clip, then wait for approval.
3. Pool, stream, wading, weather, audio and tiers.
4. PR into `feat/ally-ai` with before and after clips, perf results, `npm test` and `npm run build`, and anything not verified.

## 3. Decisions needed
1. **Refraction:** is the fake "pool bed drawn inside the water" on high acceptable? Real screen-space refraction needs a scene copy and a depth texture: one more full-screen pass and an MSAA depth resolve.
2. **Ripples:** analytic event rings (recommended, no extra passes) or a simulated GPU height field? The height field would be more physical but adds 2 render passes per frame on medium and high.
3. **Winter:** the Mesa is outside the winter region. Should snowstorms do more than calm and darken the water, for example a thin ice rim on the pool while snow has settled?
4. **Wading:** visual and audio only, or should deep water also slow CHAGY a little?
5. **Palette:** natural teal-green water with white foam (it's an environment effect, so not CHAGY's cyan), with foam just above 1.0 for light bloom. OK?

**Answers (owner: "go ahead with the defaults and also build the true version"):**
1. Build **true screen-space refraction** as well. Plan: high gets real refraction (a scene copy and depth, one extra full-screen pass), and medium keeps the fake bed drawn in the water.
2. Analytic ripple events.
3. No ice: snow calms and darkens the water.
4. Wading is visual and audio only.
5. Palette as proposed.

## 4. Step 2: waterfall, impact and mist (built)

### Results
Real game-time clips, canvas only, from the same cameras as the before clips:

| | Before | After |
|---|---|---|
| Front, day | [before-front.webm](media/water/before-front.webm) | [after-front.webm](media/water/after-front.webm) |
| Dive-sized splash | [before-dive.webm](media/water/before-dive.webm) | [after-dive.webm](media/water/after-dive.webm) |
| Side, night | [before-night.webm](media/water/before-night.webm) | [after-night.webm](media/water/after-night.webm) |
| Side, day | – | [after-side.webm](media/water/after-side.webm) |
| Lip | – | [after-lip.webm](media/water/after-lip.webm) |

Frames: [after-clip-frames.jpg](media/water/after-clip-frames.jpg). Side by side: [compare-front.jpg](media/water/compare-front.jpg).

What changed:
- **The falls** (`src/render/water/falls.ts`) are three curved shells in one mesh (one on low).
  - The mesh starts 1.4 m upstream on the stream and follows the exact ballistic arc.
  - Edges wander with the water. Strands and clumps move at the water's real speed.
  - Gaps open lower down, and the bottom third tears into lumps.
  - The falls are lit by the sun and sky, with Fresnel sky reflection and glints, and fogged.
  - At night they are dark blue instead of glowing white.
- **Spray, foam, rings and mist** (`src/render/water/waterParticles.ts`) are one instanced mesh with premultiplied blending.
  - Spray comes off the impact in pulses (`PulseEmitter`) as velocity-stretched droplets.
  - Droplets that land in the pool leave rings, and the bigger ones leave foam flecks.
  - Foam spreads from the impact and dissolves.
  - The mist is pale, lit and alpha-blended. It stays below the cliff top and fades at the pool surface and the cliff face.
  - Dives throw a crown and a column, with rings and a foam burst.
  - The falls, the player, foam and mist each have their own pool.
  - Anything within about 4 m of the camera fades, so close droplets don't smear.
- **Wet rock** (`src/core/water/wet.ts`, baked per vertex in `terrainMesh.ts`): rock behind and beside the falls, round the pool rim and along the stream banks is darker and glossier, with thin streams running down the steep faces.
- **Layout and maths** (`src/core/water/`, pure, tested in `tests/water.test.ts`): lip, direction, arc, fall speed, the pulse emitter and wetness.
- `src/render/terrain/water.ts` is gone. The pool and stream moved unchanged to `src/render/water/poolStream.ts` for step 3.

### Draw calls
Measured with the same harness, toggling each water object in one frame (`renderer.info`):

| | Before | After |
|---|---|---|
| Water at spawn | 4 | 2 (the old pool and stream; spray and mist are culled beyond 80 m) |
| Water looking at the falls | 6 | 4 |
| Scene at the falls, high / medium / low (`perf-probe`, falls camera) | 176 / 176 / 138 | 174 / 174 / 136 |

Whole-scene counts at spawn wander by up to about ±8 between runs, because waves spawn and the camera follows CHAGY. The per-object toggle above is the reliable number.

### Bug found on the way
The first droplet cards were mirrored, so back-face culling removed them, and the flat foam and rings faced down. The material is now double-sided and the droplet axis is fixed.

## 5. Step 3: pool, stream, ripples, refraction, wading, weather and audio (built)

### Results
Real game-time clips, canvas only, on high:

| | Clip |
|---|---|
| Two dive-sized splashes: ripples, crown, foam | [step3-splash.webm](media/water/step3-splash.webm) |
| CHAGY wading through the pool | [step3-wade.webm](media/water/step3-wade.webm) |
| Rain on the pool | [step3-rain.webm](media/water/step3-rain.webm) |
| Night, with a splash | [step3-night.webm](media/water/step3-night.webm) |

Stills on every tier: [step3-tiers.jpg](media/water/step3-tiers.jpg) (rows: high, medium, low).

What changed:
- **The pool** (`src/render/water/pool.ts`) is a grid over the basin. It discards wherever the real terrain (height texture) rises above the water, so the shore follows the dug basin instead of a drawn circle.
  - Colour comes from the water depth under each point (absorption, teal-green), with foam at the shore, the cliff foot and the impact, plus a foam trail streaming away from it.
  - The sky reflects with Fresnel and the sun glints. Snow calms and darkens the water (no ice, as decided).
- **The stream** (`stream.ts`) uses the same surface and speeds up over its last 10 m into the lip.
- **Refraction**, set per tier in `qualityConfig.ts`:
  - **high, true screen-space** (`refraction.ts`): water and weather sit on `LATE_LAYER`. The scene without them renders into an MSAA target with a depth texture. `LateWaterPass` copies colour and depth into the other buffer in one full-screen draw, then draws the late layer. The water samples the copy offset by its ripples and reads the depth for how much water it looks through. It never pulls in something standing in front of the water. The copy is needed because three.js discards MSAA colour after resolving it.
  - **medium**: a drawn bed under the water with moving caustics.
  - **low**: depth colour only, and the surface is not displaced.
- **Ripples** (`src/core/water/ripples.ts`, pure): up to 16 damped rings (12 on medium, 6 on low). Each slot is an analytic event the shader evaluates (`RIPPLE_GLSL`). A new event takes the weakest slot. Dives, landings, big droplets and wading all add them.
- **Wading** (`core/water/wade.ts`): `waterAt` finds the pool or stream under a point. `WakeEmitter` lays a ripple every 0.45 m travelled, so the wake is the same at any frame rate. A teleport is not a wake. Running kicks up small splashes. Wading is visual and audio only.
- **Rain** pops procedural rings on the water (no particles). **Wind** drives the chop. Rain, dust and snow are on the late layer, so the pool never covers them.
- **Audio** (`src/audio/waterAudio.ts`, `core/water/audioMix.ts`): a procedural roar (rumble plus hiss) panned to the falls, quieter and duller with distance, silent beyond 110 m. Wading adds a swish that follows speed. Splashes scale with size, and a pool landing plays a splash instead of the thud. All of it goes through the SFX bus, so mute and volume apply. It fades out on every non-play screen.
- **Reduced motion**: `prefers-reduced-motion` scales the pool's swell, chop and impact rings to 40%. The stream keeps flowing.

### Draw calls
Toggling each water object in one frame at the falls (`renderer.info`):

| | high | medium | low |
|---|---|---|---|
| Whole scene, falls camera | 182 | 181 | 143 |
| Without the water | 178 | 177 | 139 |
| Water (falls, pool, stream, particles) | 4 | 4 | 4 |
| Copy quad (refraction) | +1 | – | – |

Close-up falls camera with `perf-water`: 171 / 170 / 134. Software GL frame rates are not a performance claim.

### Bugs found on the way
- **The pool was invisible.** The world's flat floor disc (y = -0.08) and the shadow catcher that follows the player (y = 0.02) both covered the dug basin, while the pool sits at -0.25. The ground shader already cut a hole there; the floor now has the same hole in its geometry, and the shadow catcher discards there too (the basin terrain receives its own shadows). Found by copying depth = 1.0 (the pool appeared), then drawing linear depth bands (flat stripes over the basin).
- **Blocky noise.** The water hash was `fract(sin(dot(p, …)) * 43758)`. At world coordinates around x = -96 the `sin` argument is about 10⁵, where GPU `sin` loses precision, so the noise came out in blocks. It is now a sin-free hash, which also affects the falls.
- **Foam everywhere.** The cliff-foot foam mask was 1 over the whole pool in front of the impact. It is now a band behind the impact line.
- **Leaked passes.** A quality change rebuilt the composer without disposing the old passes (bloom, copy quads). Now they are disposed, except the shared `HauntPass`. Texture and geometry counts stay the same across repeated tier switches.

### Not verified
- Frame rate and look on a real GPU; MSAA depth resolve on real drivers (tested only in SwiftShader).
- A real dive by CHAGY: the clips call `splash` with the numbers `onLand` uses.
- Audio by ear: only that it builds, runs without errors and is silent when it should be.
