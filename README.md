# Chronicle of CHAGY

> *Time is not a tool. It is a debt.*

A 3D browser action game built with **Kiro** for **Kiroween 2026** (category: Costume Contest).

CHAGY, a self-proclaimed mad scientist, tampered with time. Now his shadow lags half a second behind him,
a robot apocalypse is at the door, and every weapon he materializes from thin air adds to his **temporal debt**.

## How to play
| Input | Action |
|---|---|
| `W` `A` `S` `D` | Move |
| Mouse | Aim |
| Hold left mouse | Fire |
| `1` `2` `3` `4` | Materialize a weapon (costs debt). `4`, the Visor Laser, unlocks after wave 2 |
| `Space` | Dash (invulnerable for a moment, costs debt) |
| `Esc` / `P` | Pause |

Clear five waves. Wave 5 is the boss, **MARU**.

## Core mechanic: the Echo Shadow
Your shadow replays your last moves **0.5 s late**, including your shots and dashes.
- **Echo shots** fire from where you stood, in the direction you aimed, at 85% damage.
- **Echo Strikes**: dash through a line of robots and your shadow cuts through them half a second later.
- Every echo and every materialized weapon raises your **Time Debt** (0 to 100).

| Stage | Debt | Effect |
|---|---|---|
| STABLE | 0-24 | Clean world |
| FLICKER | 25-49 | +8% damage, glitching HUD, whispers begin |
| FRACTURE | 50-74 | +20% damage, +12% damage taken, a second ghost echo appears |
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
Needs a desktop browser with WebGL 2. Mouse and keyboard only. The `GRAPHICS` toggle switches to a lighter `low` mode.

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
Steering docs, the spec and agent hooks live in [`/.kiro`](.kiro/). The seven correctness properties are in
[`.kiro/specs/chronicle-core/design.md`](.kiro/specs/chronicle-core/design.md) and are tested in `tests/core.property.test.ts`.
See [`docs/SUBMISSION.md`](docs/SUBMISSION.md) for the write-up template.

## Pre-existing work (disclosed)
See [`docs/ASSETS.md`](docs/ASSETS.md).

## License
MIT, see [LICENSE](LICENSE).
