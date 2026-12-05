# Grass fire VFX: audit and design note

Branch `feat/grass-fire-vfx` (from `feat/ally-ai`). Status: **built.** The owner approved the recommended
answer to every question in section 3. Section 4 records what was built and how it differs from the proposal.

## 1. Audit of the current implementation

Captures were taken in headless Chromium with software GL. Game time runs about 3x slower than
wall time there, so the frame labels give the logged burn age in game seconds.

| Capture | File |
|---|---|
| Single laser hit, 0.3 s to 7 s | [before-hit.jpg](media/grass-fire/before-hit.jpg) |
| Laser line, 0.3 s to 4 s | [before-line.jpg](media/grass-fire/before-line.jpg) |
| Large explosion (r 3 + r 1.8), 0.3 s to 7 s | [before-explosion.jpg](media/grass-fire/before-explosion.jpg) |
| Slopes (-50, 58) and (-89, 25), and night (phase 0.5) | [before-slope-night.jpg](media/grass-fire/before-slope-night.jpg) |

There is no video. This sandbox has no encoder (ffmpeg), so each "clip" is a time-lapse strip.

### Suspected causes from the brief

| # | Cause | Verdict | Evidence |
|---|---|---|---|
| 1 | Perfect circles | **Confirmed** | `smoothstep` on plain `length()`, no noise (`grass.ts`, `stage.ts:329`). A laser line shows as a row of separate stamped discs. |
| 2 | Bright smooth orange ring | **Confirmed** | `stage.ts:335` adds `vec3(1.5,0.5,0.1)·heat²` in a band from 0.45r to r. It reads as a donut, and at night as a neon ring. |
| 3 | Hot blades glow everywhere | **Confirmed, milder than suspected** | `grass.ts` adds `vec3(1.6,0.55,0.12)·heat²·(0.35+y)·1.4` uniformly inside the radius. It is visible in the explosion frames and at night. Bloom does not blow it out at the current settings, but the whole interior glows, not just a front. |
| 4 | No flames or smoke | **Confirmed** | The only effect is `onEmber` → `fx.mote`. |
| 5 | Heat floor 0.06, no recovery | **Confirmed, with a second problem** | `max(0.06, …)`. Scars never regrow. They only vanish when the 40-slot ring buffer evicts the oldest one, which **pops it out instantly**. Holding the laser for about 2 s fills all 40 slots. |
| 6 | Spread always +x | **Confirmed** | `b.x + 1.1 + rand·0.6`. Spread also only happens above heat 0.8, so most fires never spread. |
| 7 | No snow, rain, water or region checks | **Confirmed for scars and spread** | Blades are already culled on water, snow, roads and rock, so no blades burn there. But `addBurn` and the ground scar ignore surface type, so scars do print on asphalt, ice and riverbed. Rain and blizzards don't put fires out. |
| 8 | Terrain meshes don't read `uBurn` | **Confirmed** | `terrainMesh.ts` has no burn input. A heat-1 burn at (-89, 25), on a 4 m-high slope, leaves no scar at all, because the flat ground plane that draws scars is hidden under the terrain mesh. Grass is sparse there, so charred blades are hard to see. At (-50, 58) a scar does show, but I could not tell whether it is on the terrain or on flat ground nearby. |
| 9 | `smoothstep(edge0 > edge1)` | **Confirmed** | `grass.ts` (`smoothstep(b.z, b.z*0.45, d)`) and `stage.ts` (`smoothstep(b.z, b.z*0.35, d)`). GLSL leaves this undefined. It works on current drivers by luck. The same pattern appears elsewhere (push, river); I'll only fix the burn code, as scoped. |

### Other findings
- **Cost:** the ground shader runs a 40-iteration loop for every pixel on screen, and the grass runs one for every vertex, even with no fires. A texture lookup is cheaper.
- **Draw calls are already over budget before any fire work:** spawn scene, `scripts/perf-probe.cjs`: high **229** calls / 576k tris, medium **227** / 455k, low **177** / 270k. The budget is under 200. Fire currently adds 0 calls (shader only).
- **Heat values from callers:** 0.5–0.6 comes from the hammer, ground-pound, landings and wrecks. 0.92 comes from laser segments. 1.0 comes from heavy kills, MARU and explosive props.

## 2. Proposal

### Burn map (recommended: world-wide 512 × 512)
One `RGBA8` `DataTexture` covers the whole ±130 m world at **0.51 m per texel**. The same footprint and maths are used as the existing height texture.

| Channel | Meaning |
|---|---|
| R | heat 0..1 (flames, fire line, embers) |
| G | char 0..1 (blade height, ground darkness; decays during regrowth) |
| B | fuel 0..1 (0 on water, snow, ice, roads, rock, Mesa top, steep slopes; burns down, regrows) |
| A | burn phase (time since ignition; drives tip-down burning and per-blade timing) |

**Memory:** 1 MiB on the GPU. About 4 MiB on the CPU (Float32 heat, fuel and char for the simulation, plus the 1 MiB upload mirror). **Upload:** the simulation ticks at 15 Hz. Only the dirty rows of each active area are uploaded, via `texture.addUpdateRange` (Three.js 0.187 supports it). A large fire of 64×64 texels is about 16 KB per tick, roughly 240 KB/s. The number of burning cells is capped (4096), so the worst case is bounded. Nothing is uploaded when no fire is active.

Rejected alternatives:
- **256² world-wide (1 m texels):** 0.8 m laser hits would be 1–2 texels wide and blocky.
- **128² window around the player:** small, but scars would vanish when you walk away and reappear clean when you come back.

Grass (vertex texture fetch, already used for height), the ground and the terrain meshes all sample the map through one shared GLSL chunk. This replaces both 40-iteration loops.

### Pure fire simulation (`src/core/fire/`, no Three.js)
- `fireConfig.ts` holds all the numbers.
- `fuel.ts` bakes the fuel field once from the existing core data: `regionWeights`, `inRiver`, `WATER`, the heightfield's height and slope, and `onMesa`.
- `fireField.ts` has `ignite(x, z, r, heat)`, `step(dt, weather)`, and readers for the renderer.
- It is seeded (`Rng`) and only updates active cells. `dt` is clamped, so long or NaN frames are harmless.

**Per-cell lifecycle** (game seconds, tunable): ignite 0.2 s → flame front 1.2–2.5 s (fuel burns down, timing varies per cell) → embers 4–7 s (uneven pulse, decaying to **exactly 0**) → char and ash held about 25 s → regrowth over about 45 s (char back to 0, fuel back to full). About 75 s from ignition to grass again.

**Spread:** each tick, every burning cell tries its 8 neighbours. The chance depends on the neighbour's fuel, the wind direction (the same wind the grass sways in; it becomes a core constant shared by both), and the slope (faster uphill). Fire stops at zero fuel, so water, rock, snow and roads stop it. Rain, falling snow and settled snow lower the spread chance and speed up cooling, so a downpour or blizzard puts fires out.

**Every fire ends:** each ignition gets a finite spread budget, proportional to r × heat. Fuel only goes down while burning, and regrowth never reignites a cell. There is also a global cap on burning cells.

**`addBurn(x, z, r, heat)` stays as is** and forwards to `ignite`. How existing calls map:

| Heat | Callers | Result |
|---|---|---|
| < 0.7 | hammer, ground-pound, landings, wrecks | scorch and a brief glow, no flames, no spread |
| 0.7–0.95 | laser segments | small flames, about 1 m of creep |
| 1.0 | explosions, heavy kills, MARU | full fire, spreads about 4–8 m downwind |

### Rendering (`src/render/fire/`)
- **Ground and terrain:** the burn map is sampled through noise-warped coordinates, giving ragged edges, and neighbouring burns merge on their own because they share one map. The ground grades from dark char to grey ash as it ages. A thin, broken, flickering fire line appears only where heat and fuel overlap, which is the advancing edge. The interior goes dark. Faint warm light reaches a short distance onto the nearby ground. **The orange donut is removed.**
- **Grass:** blades burn from the tip down. A glowing band moves down each blade, and above it the blade chars, curls, leans downwind and shortens. Timing is offset per blade from its existing random attribute.
- **Particles:** one pooled `InstancedMesh` holds flame cards (soft noise-masked, wind-leaning), sparks (rising, wind-drifting) and thin smoke. It uses premultiplied-alpha blending, so additive flames and normally blended smoke share a **single draw call**. Instances are chosen each tick from burning cells with no allocations.
- **Colour and intensity:** palette amber `#ffb347` into deep red embers. HDR peaks stay around 1.5 so bloom picks them up without blowing out (art direction: "keep bloom moderate"). Fire is an environment effect, so it stays warm and does not take CHAGY's cyan.
- **No new lights.**

### Quality tiers and accessibility
| | Low | Medium | High |
|---|---|---|---|
| Burn map, char, fire line, tip-down blades | yes | yes | yes |
| Flame cards / sparks | – | 96 / 96 | 160 / 192 |
| Smoke | – | – | 48 |
| Extra draw calls | **0** | **+1** | **+1** |

- Reduced motion: slower flame noise and no flicker.
- Reduced flash: emissive halved and no bright ignition flash.
- **Heat haze:** first deferred because a separate distortion pass would cost a draw call. Built later inside the existing `HauntPass` at no draw-call cost; see 4.

### Files touched
- New: `src/core/fire/*`, `src/render/fire/*`, `tests/fire*.test.ts`.
- Changed: `grass.ts` (burn loop and burn list replaced by the map), `stage.ts` (ground burn loop replaced; the fire module is fed `env` weather), `terrainMesh.ts` (burn chunk injected).
- `Game.ts` gets one line: a `?debug` command, `__chagy.fire(x?, z?, r = 2, heat = 1)`. With no position, it lights a fire 4 m in front of CHAGY.

### Tests (Vitest + fast-check)
- Heat, fuel and char stay in [0, 1].
- Every fire ends within a bounded time.
- Fire never spreads onto zero-fuel cells (water, snow, rock).
- The same seed gives the same field.
- Bad `dt` values (0, negative, huge, NaN) are harmless.
- Rain cools fires faster than dry weather.
- `addBurn` heat below 0.7 never spreads.

## 3. Decisions needed before step 2
1. **Burn map:** world-wide 512² (recommended), or 256² to save memory?
2. **Draw-call budget:** high and medium are already at 227–229 before any fire work. The fire adds at most +1. Is that acceptable, with getting under 200 handled as a separate task? Or should this branch also find savings elsewhere? (That would go beyond the brief's scope.)
3. **Gameplay:** fire stays cosmetic and damages no one. Please confirm.
4. **Spread amounts** as in the table above (laser about 1 m, explosions 4–8 m downwind). Too much, too little?
5. **Heat haze:** OK to defer?

**Answers (owner: "complete the whole thing"):** 1. world-wide 512². 2. +1 call accepted; getting under 200 is a separate task. 3. cosmetic. 4. as proposed. 5. deferred.

## 4. As built

### Results
Same cameras and timings as the before captures. Game time was stepped by hand through the simulation, so the labels are exact game seconds.

| Capture | File |
|---|---|
| Single laser hit, 0.3 s to 31 s | [after-hit.jpg](media/grass-fire/after-hit.jpg) |
| Laser line, 0.3 s to 11 s | [after-line.jpg](media/grass-fire/after-line.jpg) |
| Large explosion (r 3 + r 1.8), 0.3 s to 31 s | [after-explosion.jpg](media/grass-fire/after-explosion.jpg) |
| Slope (-89, 25) and night (phase 0.5), burning and charred | [after-slope-night.jpg](media/grass-fire/after-slope-night.jpg) |
| Visor laser stream fired through `fireBeam`, and a fire in rain | [after-laser-rain.jpg](media/grass-fire/after-laser-rain.jpg) |

What changed against the audit:
- **Shape (causes 1, 2):** edges are noise-warped and ragged, burns merge, and a laser line is one continuous strip. The orange donut is gone. Only a thin, broken front glows, and the interior turns dark with scattered embers.
- **Lifecycle (5):** embers cool to exactly 0, char turns to grey ash, and the grass grows back about 75 s after it caught. Nothing pops out.
- **Spread (6, 7):** fire runs downwind and uphill, stops at zero-fuel ground, and goes out in rain. In the capture, rain left 4 burning cells after 2.2 s.
- **Slopes (8):** the terrain meshes read the burn map. The (-89, 25) slope, which showed no scar before, now chars together with its grass.
- **GLSL (9):** the burn code has no reversed `smoothstep`.

**Draw calls** (`scripts/perf-probe.cjs` scene, measured with and without a fire kept alive during the window):

| Tier | No fire | Fire burning |
|---|---|---|
| high | 228–229 | 229 |
| medium | 227–228 | 227–228 |
| low | 177 | 177–178 (no particle mesh; the ±1 is scene noise) |

With no fire, the particle mesh is hidden and nothing is uploaded. The per-pixel and per-vertex 40-iteration burn loops are gone.

### Differences from the proposal
- **Channel layout:** R heat, G char, **B flame** (heat of cells that are burning right now, which drives the fire line and the blade band), **A ash age** (char turning to ash). Fuel and phase stay on the CPU in `FireField`, so the GPU does not need them.
- **Lifecycle numbers** (`src/core/fire/fireConfig.ts`): ignite 0.2 s, flames 0.8–1.6 s per cell, footprint delay 0.9 s per metre (a blast reads as an expanding ring rather than a disc lit at once), embers 4–7 s, char held 25 s, regrowth 45 s.
- **Spread numbers:** 1.25 attempts/s per neighbour, wind bias 0.85, upwind cost 1.6, crosswind cost 0.7 (a fire runs out as a downwind tongue), slope bias 1.4. Wildfire reach is 1.6·r + 2.2 m; laser-strength hits reach 1 m; below heat 0.7 a hit only scorches.
- **Weather quench:** rain 1.3, falling snow 1.0, settled snow 0.8, wet ground 0.4.
- **Fixed step:** 15 Hz, at most 4 ticks per frame, so results do not depend on frame rate (tested).
- **Particles:** a flame for about every 5 burning cells, only on cells that have just caught, so overlapping additive cards don't wash out to white. Wind `{0.91, 0.41}` at 1.4 m/s is a core constant (`WIND`) shared by spread, the flame lean, sparks, smoke and the burn-edge drift. The grass sway shader keeps its own wind and was not rewired.
- **Accessibility:** reduced flash scales all fire glow by 0.6, and reduced motion runs the flicker clock at 0.35×.

### Heat haze
Added after the first PR review round, at the owner's request ("creatively build heat haze").

- **No new pass or draw call.** The distortion runs inside the existing full-screen `HauntPass` (`src/render/haunt.ts`), which already runs on every tier. It offsets the sample position before the chromatic-aberration fetches, so it adds no texture reads either.
- **Where:** `HazeFinder` (`src/core/fire/fireHaze.ts`, pure, tested in `tests/fireHaze.test.ts`) sums burning cells, and embers at 0.3 weight, into 6 m bins at the fire's 15 Hz tick. It keeps the hottest bins and merges overlapping ones, then hands back up to 4 columns with a centre, a radius of 1.2–7 m and a strength of 0..1.
- **Smoothing:** `HeatHaze` (`src/render/fire/heatHaze.ts`) matches each new column to the nearest existing one, so a moving front keeps its column. Strength eases in and out over about 0.3 s. A new fire only takes a free slot, so no column ever slides across the screen.
- **Look:** each frame a column is projected from the ground to 1.8 + 0.9·r m up. In the shader it is a plume whose edges and top are eaten by upward-drifting noise. Inside it, the wobble is two octaves of noise rising through the column, strongest just above the flames and fading with height. A slight colour fringe imitates dispersion. The wobble is sized to the column on screen, so near and far fires shimmer alike, capped at 1.2% of the screen width.
- **Accessibility:** reduced motion cuts the strength to 0.35 and slows the wobble to 0.35×.
- **Limits:** there is no depth buffer, so an object standing inside the column in front of the fire is warped too, for example a tree trunk between the camera and the flames.

| Capture | File |
|---|---|
| Same frame with haze off and on, plus the difference ×8 (day and night) | [after-heat-haze.jpg](media/grass-fire/after-heat-haze.jpg) |
| 5 s clip in real game time (canvas only, no HUD) | [heat-haze.webm](media/grass-fire/heat-haze.webm), frames: [clip-frames.jpg](media/grass-fire/clip-frames.jpg) |

The clip was recorded by stopping the browser's animation loop and stepping `Game.frame` at 1/24 s, piping JPEG frames into Playwright's bundled ffmpeg (VP9). This also gets round the slow headless game time.

### Not verified
- Frame rate and look on a real GPU. The captures use software GL.
- A long laser hold in the live game loop. Headless game time runs too slowly to hold the trigger for a realistic time, so the laser capture calls `fireBeam` directly.
