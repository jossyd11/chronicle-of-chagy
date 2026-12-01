# Design: Chronicle of CHAGY core

## Layers
`src/core` (pure logic, no three.js) is driven by `src/game/Game.ts`, which owns the world and feeds `src/render` and `src/ui`.

## Echo Shadow
- `ReplayBuffer` stores `{t, pose}` samples. `readDelayed(0.5)` returns the interpolated pose at `latest - 0.5`, clamped to the retained range.
- `EchoEventLog` queues discrete actions (`fire`, `dash`). `drainDue(now)` returns events whose `t + 0.5 <= now`, once each, in order.
- Game time (not wall time) stamps both, so slow motion and hit stop keep the lag consistent.

## Time Debt
`TimeDebt.add()` returns true when it crossed 100 and has already reset to 45, so the caller only has to run the backlash effects. Negative, NaN or infinite amounts are ignored.

## Correctness properties (fast-check, `tests/core.property.test.ts`)
| # | Property | Requirement |
|---|---|---|
| P1 | `readDelayed(d)` equals the pose recorded `d` seconds ago (linear motion, any delay in the window) | 1.1 |
| P2 | Buffer size never exceeds `maxSamples` and history never exceeds `capacitySeconds` | 1.4 |
| P3 | Echo events are delivered exactly once, in order, never before `t + delay` | 1.2, 1.3 |
| P4 | Debt stays in [0, 100) under any op sequence; stage is monotone in value; adding never lowers debt | 2.2, 2.5 |
| P5 | `add` returns true iff the sum reaches 100, and the value then equals 45 | 2.4 |
| P6 | Wave threat is non-decreasing; the boss exists iff wave is the final one | 5.1, 5.2 |
| P7 | `applyDamage` keeps HP >= 0, never increases HP, and conserves hp + dealt; debt multipliers grow with stage | 4.3, 4.4 |

## Rendering
One `EffectComposer`: RenderPass, Bloom (high only), `HauntPass`, OutputPass. `HauntPass` takes `uDebt`, `uGlitch`, `uBacklash`, `uHurt`.

## Materialize
`MaterializeEffect` interface with a dissolve-shader implementation. Weapon meshes carry their dissolve materials in `userData.dissolve`.

## Boss
`updateMaru` is a phase machine. Phase 1: ring volleys. Phase 2: plus aimed fans and summons. Phase 3: plus spiral stream and blink-slam. MARU's bullets add Time Debt on hit.

## Touch
`TouchControls` owns the DOM (two half-screen zones, floating sticks, buttons) and feeds `Input`: `setStick('move'|'aim', x, y, active)` and `virtualPress(code)`. `Input.move()` returns analog movement with a dead zone; `Input.aimStick()` returns the aim vector or null. `Game.updatePlayer` uses the stick on touch and the mouse ray on desktop, and applies a mild aim assist (up to 0.24 rad toward the nearest enemy) only for touch.

## Known limits
- No gamepad support.
- Touch behaviour was verified with emulated viewports and synthetic pointer events, not on physical devices.
- CHAGY is animated procedurally (arms, hips, bob, limp) because the GLB has no clips.
