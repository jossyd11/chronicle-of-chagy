# Pure Winter, storms, tornado and the Robotic Crab

Status of the brief's phases 5 to 7 (the earlier phases are in `asset_categorization.md` and `integration_plan.md`).
The asset owner has confirmed the right to use every incoming file, so the manifest `license` column says so.
`hedo-SQRELV1.glb` was excluded at the owner's request and was never downloaded.

## Pure Winter (phase 5)
- Region `winter` in `src/core/map.ts`: centre (72, 78), radius 28 with a 20 m soft edge, south-east of the campus. `regionWeights().winter` is mirrored in GLSL (`winterW` in `regionGlsl.ts`).
- Ground shader (`stage.ts`): snow with drifts and night dimming, glassy ice patches with cracks, sparkle, and a ragged transition band from noise. The world is flat, so there is no slope blending. Snow is blended by region and noise instead.
- Accumulation: `Weather.settled` grows while it snows and melts slowly. It dusts open ground outside the region as well, patchily.
- Cold fog and a cooler horizon over the region, thick white fog in a blizzard.
- Snow flakes: one `Points` draw (`weather.ts`). Grass fades out inside the region. Rain and dust are suppressed there.
- Ice traction: `ICE_TRACTION` (0.38) scales grip and acceleration for every vehicle in the region (`core/vehicle.ts`).
- Cottages can stand in the snow (landmark placement accepts savanna or snow).

## Storms and lightning (phase 6)
- `src/core/storm.ts`: a seeded state machine, clear, building, storm, peak, clearing. Same seed and same player path give the same events (tested).
- Lightning picks a point 18 to 150 m from the player. Thunder is delayed by distance / 343 m/s. Strikes damage enemies within 5 m and the player within 3 m (never in the dome).
- A bolt, a double-flicker screen flash, a scorch and a ring. The **LIGHTNING** button (main menu and pause) switches to reduced flash: one dim pulse. It also starts reduced when the OS asks for reduced motion.
- Procedural thunder and tornado roar (`AudioEngine.thunder`, `rumble`).

## Tornado (phase 6)
- Same state machine file: forming, touchdown, travel, dissipating. It spawns 55 m to 85 m away at the peak (55% chance) and meanders toward the player. It dies on entering the dome or leaving the map.
- Pull and damage fall off with distance (`tornadoPull`). The dome is a sanctuary. Enemies are thrown, and heavy kinds resist.
- Uprooting: `Forest.uproot` hides trees the tornado reaches (`uproots`, with mass and resistance per kind). They fly as pooled instanced pieces (max 8 trees, 24 debris pieces, three draw calls). Landmark buildings, vehicles and anything not listed in `UPROOT` are protected.
- There is no physics engine. The pooled debris uses a small integrator (spin, spiral in, lift, gravity). This is the "recommended" option from `integration_plan.md`.

## Robotic Crab (phase 7)
- A seventh vehicle, parked at (-34, 72). Enter with E like any vehicle. Uses the buggy's driving model and your normal aim.
- Twin gatlings: `src/core/crabWeapon.ts` (data and a heat state machine, tested). 11 shots per second, alternating muzzles, overheat lockout after about 25 shots. They fire on the normal fire button and ignore your arsenal.
- Bullets use the existing pooled bullet system. The model comes from the 52 MB source, now 600 KB, loaded in the background with a plain hull standing in until it arrives.
- The GLB's skeleton has 24 generic joints with no animation clips, so the crab is animated in a shader: tread ripple and barrel shake. Legs do not walk.

## Debug commands (`?debug`)
`__chagy.storm('peak')`, `stormSeed(n)`, `stormState()`, `tornado(dx, dz)`, `lightning(dx, dz)`, `enter(6)` for the crab.

## Not verified
- Real-device frame rate. Headless draw calls and triangles only (high 432k, medium 300k, low 146k triangles in the start view). Initial JS grew from 277 kB to 296 kB gzip.
- Touch controls for the crab use the existing aim stick and fire. I did not test them on a touch device.
- A full storm cycle played at real speed. The headless renderer runs about 1 frame per second, so storm and tornado timing were tested in unit tests, not watched.
