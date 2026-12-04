# Design: Legion and World

## Layering
- `src/core/` pure rules and data (no Three.js, no DOM): allies, abilities, squad, rescue and rift
  state machines, spawn director, regions, missions, liberation, save.
- `src/render/` Three.js views: ally actors, environment, regions, cinematics.
- `src/ui/` DOM: HUD, mission board, subtitles, loading screen.
- `src/game/` orchestration only; new features arrive as small modules that `Game` calls through
  typed interfaces. `Game.ts` is already far over the size limit and must not grow.

## Data model (config, not logic)
```ts
type AllyId = 'prime'|'rookie'|'hacker'|'brawler'|'overclocked'|'pako';
type AbilityId = 'zapDrone'|'hackPulse'|'dashSlash'|'snackBomb'|'swarmDrone'|'legionSync'
               |'stasisShield'|'mercBarrage'|'tauntFire'|'lastPresent'|'absorbRelease';
interface AllyDefinition { id; label; model; archetype; tint; glow; maxHealth; moveSpeed;
                           formationSlot; abilities; introSequence; spawnWeight }
interface RegionDefinition { id; name; dominance; profileId; neighbours; unlockedBy; anchors;
                             allyPool; enemyTable; budget }
interface MissionDefinition { id; title; region; type; act?; objectives; prerequisites; rewards; difficulty }
interface EnvironmentProfile { lighting; fog; sky; grade; propDensity }
```

## State machines (all forward-only, FREED absorbing)
- `RescueState`: LOCKED, INTRO, NODES_ACTIVE, FINAL_NODE, CAGE_OPENING, FREED.
- `RiftCageState`: DORMANT, OPENING, ACTIVE, UNBINDING, FREED. The Stasis Bubble reuses it.
- `Companion`: IDLE, FOLLOW, CHASE, ATTACK, MELEE, HACK, REBOOT (CHASE/MELEE added in PR #2).
- BIGBANG phase: FROZEN_BLAST, COUNTDOWN, COLLAPSE.

## Time Debt isolation
Allies, missions and rewards receive no reference to `TimeDebt`. A property test drives random ally
actions and asserts the debt value is unchanged.

## Streaming
`RegionManager` keeps at most two region scenes (current plus one neighbour). Rift gates cross-fade
`EnvironmentProfile` over 1 to 2 s. Unload walks the region group and disposes geometry, materials
and textures.

## Existing system integration points
- Time Debt, Echo Shadow, weapon materialization: untouched; reached only through existing interfaces.
- `Stage` (sky, ground, grass, trees) becomes profile-driven in Phase D; its public surface stays.
- `Game.applyQuality` is the single entry point for tier changes.

## Known constraints
- `src/assets/pako.glb` is not in the repo; PAKO uses a procedural fallback until supplied.
- Headless CI has no GPU; FPS claims need a real device.
