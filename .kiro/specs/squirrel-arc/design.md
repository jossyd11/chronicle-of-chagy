# Design: The Hedonistic Squirrel Arc

Source: `docs/blueprint-squirrel-arc.md` Sections 5-8 and Addendum A.2-A.6.
Follows the existing split: `src/core` is pure logic (no three.js imports), `src/render` and
`src/game` own Three.js and orchestration, `src/ui` owns DOM.

## Module layout
```
src/core/
  companion/
    companion.ts          // state machine: IDLE | FOLLOW | ATTACK | HACK | REBOOT
    companionConfig.ts     // per-variant numbers: range, cooldowns, damage, reboot time
  rescue/
    rescueMachine.ts        // RescueState transitions, node counter
  hacking/
    hackable.ts              // Hackable interface and stun bookkeeping
  link/
    linkCombo.ts              // Link Strike / Overclock / Legion Sync trigger rules
  squad/
    squirrelVariants.ts       // SquirrelVariant config table
    squadManager.ts            // roster, active-follower cap, formation slots, rotation
  rift/
    riftCage.ts                  // RiftCageState machine, unbind progress
    spawnDirector.ts              // seeded anchor picking, guard packs, caps

src/render/
  SquirrelActor.ts      // loads/shares squirrel.glb, procedural anim, variant tint/glow
  CageChamber.ts         // cage mesh, shield shader, three power nodes
  HackEffect.ts            // scanline/glitch overlay on hacked targets
  LinkStrikeEffect.ts       // lightning arc effect
  RiftCage.ts                 // rift cage mesh + light column
  UnbindingEffect.ts            // the Unbinding cinematic (full + short)
  GhostEcho.ts                    // translucent echo clones used by the Unbinding

src/ui/
  CompanionHud.ts       // squad portraits, health, cooldown rings
  Subtitles.ts            // dialogue lines with speaker colour
  ParadoxRadar.ts           // HUD ping/arc toward active cages
```

## Core state machines

### RescueState (rescue/rescueMachine.ts)
```ts
export type RescueState = 'LOCKED' | 'INTRO' | 'NODES_ACTIVE' | 'FINAL_NODE' | 'CAGE_OPENING' | 'FREED';
```
Transitions: `LOCKED -> INTRO` (enter chamber) `-> NODES_ACTIVE` (intro done) `-> FINAL_NODE`
(2 of 3 nodes down) `-> CAGE_OPENING` (3rd node down) `-> FREED` (open animation done).
`FREED` is absorbing: no transition leaves it. `nodesRemaining` only decrements, never below 0.

### CompanionState (companion/companion.ts)
```ts
export type CompanionState = 'IDLE' | 'FOLLOW' | 'ATTACK' | 'HACK' | 'REBOOT';
```
Pure function `stepCompanion(state, input, dt, config) -> state'`. No three.js types in the
signature; render layer passes plain `{x,z}` positions. REBOOT always resolves to `IDLE` or
`FOLLOW` after `rebootTime` regardless of prior health — never a terminal state.

### RiftCageState (rift/riftCage.ts)
```ts
export type RiftCageState = 'DORMANT' | 'OPENING' | 'ACTIVE' | 'UNBINDING' | 'FREED' | 'COLLAPSING';
```
Unbind progress `p` in `[0,1]`: increases while held in range at `1/holdSeconds` per second,
decreases while out of range or not held, clamped, never auto-completes or auto-cancels.
`FREED` is absorbing.

## Interfaces (guide, not gospel)
```ts
export interface CompanionConfig {
  followMin: number; followMax: number; attackRange: number; attackCooldown: number;
  hackCooldown: number; hackStun: number; rebootTime: number; maxHealth: number;
}

export interface Hackable {
  id: string;
  canHack(): boolean;
  hackDuration(): number;   // bosses return a shorter value
  onHacked(): void;
  onRecover(): void;
}

export interface RescueSnapshot { state: RescueState; nodesRemaining: number; waveIndex: number }

export type SquirrelVariantId = 'prime' | 'rookie' | 'hacker' | 'brawler' | 'overclocked';
export type AbilityId = 'zapDrone' | 'hackPulse' | 'dashSlash' | 'snackBomb' | 'swarmDrone' | 'legionSync';

export interface SquirrelVariant {
  id: SquirrelVariantId; label: string; cyberLevel: 0 | 1 | 2 | 3;
  tint: string; glow: string; maxHealth: number; moveSpeed: number;
  abilities: AbilityId[]; spawnWeight: number; // 0 for prime, hand-placed
}

export interface SpawnDirectorConfig {
  seed: number; maxActive: number; totalToSpawn: number; minDistanceFromPlayer: number;
  anchors: { id: string; x: number; y: number; z: number }[]; respawnDelaySeconds: number;
}
```

## Integration points with existing code
| Existing system | Integration |
|---|---|
| Weapon materialization (`src/core/weapons.ts`) | Emit a `weaponSummoned` event `linkCombo` listens to |
| Enemy robots (`src/game/enemies.ts`) | Implement `Hackable`; add a stunned flag that pauses AI update |
| Brute robot | Reused as rescue mini-boss (scaled stats, red glow) and later as cage guards |
| Time Debt (`src/core/timeDebt.ts`) | Read-only from squad/companion code; never mutated by squirrel actions |
| Post-processing (`src/render/haunt.ts`) | Brief cyan-violet glitch pulse on hack and cage opening |
| Screens / HUD | Variant win line; "Squirrels freed: X" stat; companion panel; paradox radar |
| Audio (`src/audio`) | New cues: cage hum, node destroyed, cage opening, hack chirp, link crackle |

## Presentation
- Cage Chamber intro: ~12s skippable camera push + dialogue; locked-camera + subtitle fallback
  acceptable if cinematic time runs out.
- Companion HUD: bottom-left panel, portrait + health + Hack Pulse cooldown ring per active
  follower (cap applies, see squad design below).
- Subtitles: coloured speaker tag (CHAGY cyan, Squirrel violet-orange, MARU red).
- The Unbinding: full ~9s sequence for Prime (dissolve, reverse time-dust, ghost echoes,
  slow-mo tick, saturation snap, boot-up line, banner); ~2.5s short version for Paradox cages
  (dissolve, one ghost echo, shockwave, quip, hop out). Quality toggle drops ghost echo count
  and the saturation/slow-mo tween on low.

## Squad design (Addendum A.5)
- `SquadManager` holds the full roster (every freed squirrel, no cap) and an active-follower
  subset bounded by `maxActiveFollowers` (4 high / 3 medium / 2 low).
- Formation: active followers take fixed slot offsets in a loose arc behind/beside the player
  (polar offsets, not fixed world positions) so they never stack or block the player's forward
  cone.
- Rotation: when an active follower enters REBOOT, if a roster member is IDLE (not already
  active), it is promoted to FOLLOW and takes a formation slot; the rebooting member rejoins
  the idle roster once its timer completes.
- Targeting bias: prefer the enemy CHAGY last damaged; fall back to nearest hostile in range.

## Legion Sync (Addendum A.6)
- `legionCharge` in `[0,1]`, fed by kills/hacks (core, Time-Debt-isolated).
- Requires `legionCharge === 1` and `activeFollowers.length >= 2` to trigger; on trigger,
  resets charge to 0 and returns the list of active followers for the render layer to draw
  converging strike lines from.
- Finale: `requiredSyncCount = Math.max(1, Math.min(freedCount, 3))`.

## Spawn Director (Addendum A.4)
- Deterministic seeded RNG (project already has `src/core/rng.ts`; reuse it rather than adding
  a second RNG implementation).
- Anchors are a fixed, hand-authored list (not raycast at runtime) — passed in via config so
  the map module stays the source of truth for valid positions.
- Never spawns a cage within `minDistanceFromPlayer`, never exceeds `maxActive` concurrently,
  never reuses an anchor that already holds an active cage.

## Test strategy
Property tests (fast-check) live in `tests/`, one file per new core module, mirroring the
existing `core.property.test.ts` style. See `tasks.md` for the mapping of tests to tasks.
