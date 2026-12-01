# Chronicle of CHAGY

> *Time is not a tool. It is a debt.*

A 3D browser action game built with **Kiro** for **Kiroween 2026** (category: Costume Contest).

CHAGY, a self-proclaimed mad scientist, tampered with time. A robot apocalypse is at the door, every weapon he
materializes from thin air adds to his **temporal debt**, and when he fights well, time lends him an **Echo Shadow**
that repeats his moves half a second late.

## How to play
| Input | Action |
|---|---|
| `W` `A` `S` `D` | Move |
| Mouse | Aim |
| Hold left mouse | Fire |
| `1` `2` `3` `4` | Materialize a weapon (costs debt: 7, 12, 18, 12). `4`, the Visor Laser, unlocks after wave 2 |
| `Space` | Dash (invulnerable for a moment, costs debt) |
| `Esc` / `P` | Pause |

Clear five waves. Wave 5 is the boss, **MARU**.

### On phones and tablets
Play in **landscape**. Touch controls appear automatically.

| Touch | Action |
|---|---|
| Drag anywhere on the left half | Move (floating stick, analog speed) |
| Drag on the right half | Aim and fire (auto-fire while held, with light aim assist) |
| Weapon buttons `1`-`4` (right edge) | Materialize a weapon |
| `DASH` button | Dash |
| `II` button | Pause |

Move, aim and tap buttons at the same time: every control tracks its own finger. The game starts in `low` graphics on touch devices and drops to `low` by itself if it cannot hold about 30 fps. On Android it asks for fullscreen and landscape when you start. On iPhone, use Share, then **Add to Home Screen** for fullscreen. Add `?touch` to the URL to test touch controls on a desktop.

## Power-ups: earn them by playing well
Orbs drop from enemies and glow with a light beam you can see across the arena. Walk into one to activate it. Picking up one you already have extends it.

| Power-up | Time | Effect |
|---|---|---|
| **ECHO SHADOW** | 24 s | Your shadow appears and repeats every move, shot and dash **0.5 s late**. Echo shots deal 85% damage. Dash through enemies and the shadow cuts through them again (Echo Strike). Echoes add Time Debt |
| **TIME DILATION** | 7 s | The world slows to 45% speed. You do not |
| **OVERCLOCK** | 12 s | Infinite ammo and 40% faster fire |
| **AEGIS** | 15 s | A shield that soaks 70 damage and throws enemy bullets back at 1.6x damage |
| **SLIPSTREAM** | 12 s | 35% faster, dashes recover twice as fast and cost no debt, wider field of view |
| **CHRONO NOVA** | instant | A shockwave: damages, hurls back and stuns everything near, and erases bullets |

**How to earn them**
- **FLOW**: chain kills (each within 3.2 s of the last). Every 6th point in a streak drops a power-up and your score multiplier climbs up to x1.8. Taking damage breaks the streak.
- **PHASE**: dash through an attack that would have hit you. It scores 50 and counts as a Flow point.
- **Brutes** always drop one. Drones and scrappers sometimes do, and a pity timer guarantees one every 28 s of kills.
- **Wave clears** and **each MARU phase** drop one.
- Your first Echo Shadow is guaranteed by your 4th kill in wave 1.

## Time Debt
Weapons, dashes and echoes raise your **Time Debt** (0 to 100).

| Stage | Debt | Effect |
|---|---|---|
| STABLE | 0-24 | Clean world |
| FLICKER | 25-49 | +8% damage, glitching HUD, whispers begin |
| FRACTURE | 50-74 | +20% damage, +12% damage taken, with Echo Shadow active a second ghost echo appears |
| COLLAPSE | 75-100 | +40% damage, +30% damage taken, heavy distortion |

At 100 you suffer a **Temporal Backlash**: a stun, 20 damage, and debt falls back to 45. Debt also decays when you stop gaining it, and **Time Shards** from fallen robots pay it down by 10. Higher stages multiply your score up to x2.

## Run locally
```bash
npm install
npm run dev      # development
npm test         # unit + property-based tests
npm run build    # typecheck + production build into dist/
npm run preview  # serve the production build
```
Needs a browser with WebGL 2: desktop (mouse and keyboard), or Android, iOS and iPadOS (touch). The `GRAPHICS` toggle switches to a lighter `low` mode.

## Project layout
```
src/core     pure game logic (no three.js): replay buffer, Time Debt, weapons, waves, combat math
src/game     game loop and rules, enemy AI, input, story text
src/render   renderer, haunting post-process, stage, effects, CHAGY rig, enemy models
src/audio    procedural WebAudio (no sample files)
src/ui       HUD
tests        property-based tests (fast-check) and unit tests
.kiro        steering, spec, hooks
docs         story bible, build plan, submission pack, asset disclosure
```

## Built with Kiro
Steering docs, the spec and agent hooks live in [`/.kiro`](.kiro/). The ten correctness properties are in
[`.kiro/specs/chronicle-core/design.md`](.kiro/specs/chronicle-core/design.md) and are tested in `tests/core.property.test.ts`.
See [`docs/SUBMISSION.md`](docs/SUBMISSION.md) for the write-up template.

## Pre-existing work (disclosed)
See [`docs/ASSETS.md`](docs/ASSETS.md).

## License
MIT, see [LICENSE](LICENSE).

## Environment (golden-hour Limp City)

- Low molten sun, light shafts and a glass skyline with fake refraction, all procedural (no new assets).
- Living grass that parts around CHAGY and burns under the visor laser.
- Crystal spires block shots until shattered, then stitch themselves back together. A spire that stands between the camera and CHAGY ghosts out.
- Time rifts (from wave 2) slow and desaturate the world and pitch the audio down.
- The Mend Dome pulses on wave clear. Overuse desaturates the city.
- Wreckage persists. Hidden Pizzarophuges slices are collectibles.
- Per-chapter colour grade: amber, amber to cyan, alarm red, dusk blue to gold, teal and gold.

Not built from the Environment Bible: separate lab and savanna maps, frozen-raindrop and reverse-debris districts, time-scrub rewind, silhouetted herds.
