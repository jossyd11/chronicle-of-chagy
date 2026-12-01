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
Steering docs, the spec and agent hooks live in [`/.kiro`](.kiro/). The seven correctness properties are in
[`.kiro/specs/chronicle-core/design.md`](.kiro/specs/chronicle-core/design.md) and are tested in `tests/core.property.test.ts`.
See [`docs/SUBMISSION.md`](docs/SUBMISSION.md) for the write-up template.

## Pre-existing work (disclosed)
See [`docs/ASSETS.md`](docs/ASSETS.md).

## License
MIT, see [LICENSE](LICENSE).
