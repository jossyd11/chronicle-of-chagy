# Requirements: Legion and World

Notation: EARS. "The system" is the game. IDs are stable so tests and tasks can cite them.

## Global
- **G1** The system shall keep `src/core` free of Three.js imports and DOM access.
- **G2** The system shall never change Time Debt as a result of any ally action, mission or reward.
- **G3** When an asset fails to load, the system shall fall back to a procedural placeholder and log one error, and shall not blank the game.
- **G4** The system shall dispose every geometry, material, texture, render target and listener it creates when the owning object is removed.
- **G5** The system shall keep allies, abilities, regions, missions and balance numbers in config data, not logic.
- **G6** While the page tab is hidden, the system shall pause rendering.
- **G7** Where `prefers-reduced-motion` is set, the system shall disable camera shake and soften glitch effects.

## Visual foundation (Phase D)
- **V1** The renderer shall use `antialias: true`, high-performance power preference, ACES filmic tone mapping, sRGB output and PCF soft shadows.
- **V2** The composer render target shall use 4x MSAA on every quality tier.
- **V3** When the quality tier changes, the system shall apply pixel ratio (2 / 1.5 / 1), shadow map size, tree and grass counts and post effects for that tier.
- **V4** The system shall expose ground height as `heightAt(x, z)` and place trees, grass and actors on it.
- **V5** The system shall describe each region's look as an `EnvironmentProfile` (lighting, fog, sky, grade, prop density).
- **V6** While Time Debt stage rises, the system shall increase chromatic aberration and shift saturation.
- **V7** The system shall stay under 200 draw calls, 1.2M triangles and 1.5 MB gzipped initial JS at medium tier.

## Assets (Phase B)
- **A1** The system shall load the Squirrel and PAKO models once and share geometry and materials across clones.
- **A2** If a model has no animation clips, the system shall animate it procedurally.
- **A3** Each optimised model shall be under 2 MB and 30,000 triangles.

## Allies (Phase E)
- **L1** While an ally's health reaches zero, the system shall reboot it after a delay and return it to the roster; allies shall never die permanently.
- **L2** The system shall cap active followers at 4 (high), 3 (medium) and 2 (low).
- **L3** When an active follower reboots, the system shall promote an idle roster member into the freed slot.
- **L4** When a hackable target is hacked, the system shall stun it for a duration, and the stun shall end exactly once.
- **L5** While a target is a boss, the system shall give it a shorter hack stun and a longer cooldown.
- **L6** The Stasis Shield shall absorb damage up to a capped amount, never below zero or above capacity, and reflect a small pulse.
- **L7** The Legion charge shall stay within 0..1 and shall be separate from Time Debt.
- **L8** When charge is full and 2 or more allies are active, Legion Sync shall freeze enemies for 1.2 s and then fire a synchronised volley scaled by the active ally count.

## Rescue content (Phase F)
- **R1** The Rescue state machine shall move only forward through LOCKED, INTRO, NODES_ACTIVE, FINAL_NODE, CAGE_OPENING, FREED; FREED shall be absorbing.
- **R2** The Rift Cage state machine shall move only forward through DORMANT, OPENING, ACTIVE, UNBINDING, FREED; progress shall be monotonic while held and drain, not cancel, when out of range.
- **R3** The Spawn Director shall be deterministic per seed, keep at most 2 active cages and 5 per run, place cages at least 25 m from the player, never in view, and use one anchor per active cage.
- **R4** The Unbinding shall take 3 s for Prime and 1.5 s for others, and its cinematic shall be skippable.
- **R5** The Stasis Bubble shall use the Rift Cage state machine and shall not unlock while any anchor remains.
- **R6** BIGBANG phases shall be monotonic (Frozen Blast, Countdown, Collapse), and the fight shall be winnable with no allies.
- **R7** In the Countdown phase, the required synchronised hack count shall be min(freed squirrels, 3), falling back to plain damage when none are freed.

## World (Phase G)
- **W1** Region liberation shall stay within 0..100 and shall never decrease.
- **W2** The system shall load only the current region and its neighbours, at most two region scenes, and dispose everything on unload.
- **W3** Every region shall be reachable from the hub and shall have no dangling neighbour id.
- **W4** A mixed region shall require both linked regions liberated before it unlocks.
- **W5** A completed mission shall not pay rewards twice.
- **W6** Contracts shall be deterministic for a given seed and difficulty.
- **W7** If the save fails to parse, the system shall start a fresh save without crashing; saves shall be versioned.
