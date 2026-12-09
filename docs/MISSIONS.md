# Missions (P4)

Contracts are data. `src/core/mission/templates.ts` lists them; `MissionDirector` (`src/core/missions.ts`) rolls one by region, tier and seed; four of them are new and run on navigation.

## Rotation

| Run | Order |
|---|---|
| Daily Challenge | its seeded order of the original three (`hunt`, `defend`, `survive`), exactly as before |
| Normal | `hunt, holdLine, defend, trackerHunt, survive, escort, patrolBreaker` (`EXTENDED_MISSION_ORDER`) |

A contract that does not fit (wrong region, too early a tier, or a system that is missing) rolls as its template's `fallback` instead: hold the line becomes defend, escort and tracker hunt become hunt, patrol breaker becomes survive (MP-R8). With navigation not ready, a normal run plays the original three.

**Seeded (MP-R9):** the navigation contracts' parameters come from `new Rng(runSeed ^ cycle)`, not from the shared random stream, so the same run seed rolls the same contracts with the same numbers (`tests/mission.compat.test.ts`).

**The original three are unchanged:** `tests/fixtures/classicMissions.ts` is a copy of the pre-refactor director. A property test runs both with 200 random seeds and up to 150 random events each and requires every state to match, which is what protects the Daily Challenge.

**Time Debt:** none of the four new contracts relieves it (`debtRelief: 0`). They pay score and name a `rewardRuleId` that the economy (P5) reads.

## The four contracts

| Contract | Offered in | From tier | What the player does | Lighting cue |
|---|---|---|---|---|
| **Hold the Line** | savanna, city, industrial, campus | 1 | Hold a marked point through 3 to 4 waves. Each wave comes from two sides and routes round terrain to the point. Enemies standing on it wear its integrity down; at zero the line breaks. | A ground ring, teal to amber to red as the point wears down |
| **Escort Convoy** | savanna, coast, city | 1 | Walk a slow hover cart along the navigator's route (100 to 148 m). It waits while CHAGY is more than 24 m away and stops while enemies are on it, which also wears it down. Flankers cross its path every 13 s. | A lamp (a pooled light) on the convoy and a ring at the destination |
| **Tracker Hunt** | desert, winter, savanna, coast | 2 | Run down one marked tracker with 2.2 times the health. It does not stand in the open: when CHAGY closes in, it picks a reachable spot out of his sight and runs there. 150 s. | A violet ring that follows the tracker |
| **Patrol Breaker** | industrial, campus, city | 1 | Switch off 3 to 4 beacons (stand within 3 m for 2.2 s) while guards walk loops and see in cones (15 m, 76 degrees; they also hear within 3.5 m). Being in a cone fills a meter in 1.1 s: an alarm turns that guard into a hunter and brings two more. Three alarms fail the contract. | An amber light shaft over each beacon, cyan once off; the cones drawn as lines on the ground |

## Structure

| Layer | Files | Rule |
|---|---|---|
| Rules, pure | `core/mission/holdLine.ts`, `escort.ts`, `trackerHunt.ts`, `patrolBreaker.ts`, `pick.ts`, `templates.ts` | No Three.js, no DOM. State machines that ask for spawns and are told what happened. 22 unit tests. |
| World side | `game/missions/*Run.ts`, `MissionRuntime.ts`, `convoyActor.ts` | Sees the game only through `MissionWorld` (`game/missions/world.ts`). Spawns enemies, moves the convoy, draws the cues. |
| Hooks in `Game.ts` | `missionWorld()`, `updateMissions`, `feedLights` | A few lines each. Enemies spawned by a contract carry `tag` and `script` (`EnemyScript` in `game/enemies.ts`): where to go and what to notice, never how hard to hit. |

An enemy whose script has a `target` heads for that point and shoots at it (harmlessly) until CHAGY comes within 8 m, then fights him as normal.

## Checked

`scripts/mission-probe.cjs` plays each contract end to end in headless Chromium with a bot (it kills what spawns, follows the convoy, walks to the beacons) and a clumsy bot for the failure path:

| Contract | Result | Frames | Paid |
|---|---|---|---|
| Hold the Line (4 waves) | completed | 462 | 700 |
| Tracker Hunt (it fled 36 m to cover, then was killed) | completed | 121 | 750 |
| Patrol Breaker (4 beacons) | completed | 251 | 650 |
| Escort Convoy (136 m route) | completed | 945 | 1,000 |
| Patrol Breaker, clumsy bot | failed after the third alarm | 71 | 0 |

Every contract removed its entities on finishing, and the console stayed empty.

## Not done in P4

Demolition, Rift Defense, Salvage Run, Rescue and Boss Hunt (the plan's later templates) are P6. The plan's `needs` field names `navmesh`; here that means "a route finder is ready", which the grid satisfies, so the contracts also run on low and under `?safe`.
