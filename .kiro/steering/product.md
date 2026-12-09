---
inclusion: always
---
# Product: Chronicle of CHAGY

The first game of the **YAWA ZONE** universe: a 3D open-world time-debt action game. Regions, threat tiers, the boss MARU, the Squirrel arc and a seeded Daily Challenge. Ships on the web, Android, game portals (Playgama) and as YAWA ZONE GENESIS, the Kick Streamer Mode.

## Core fantasy
CHAGY fights and navigates skilfully, and time rewards him. Power-ups are earned by skill (Flow streaks, Phase dodges, brutes, wave clears, boss phases) and each one changes how you play.

## The Echo Shadow is a power-up
- It does not exist at the start of a run. The first one is guaranteed by the 4th kill of wave 1 (`FIRST_ECHO_KILLS`).
- While active (24 s) the shadow replays CHAGY's pose, shots and dashes **0.5 s late** (`ECHO_DELAY` in `src/core/echoEvents.ts`). Never change this without updating docs and tests.
- Echoed shots fire from the recorded position at 85% damage. An echoed dash is an **Echo Strike** (38 damage, radius 1.9, once per enemy per dash).
- Action events are only recorded while the power-up is active. When it ends, events already queued still play out.
- The shadow is also shown on the title screen as the game's signature.

## Other power-ups
Time Dilation, Overclock, Aegis, Slipstream, Chrono Nova. Definitions, durations and drop weights live in `src/core/powerups.ts`. New power-ups need: a def, a visual, an audio stinger, a HUD chip colour, a property-test pass, and a line in the README table.

## Time Debt
- Debt 0 to 100 in four stages: STABLE 0, FLICKER 25, FRACTURE 50, COLLAPSE 75. Weapons, dashes and echoes add debt.
- Reaching 100 triggers a **Temporal Backlash**: debt resets to 45, 20 damage, 1.1 s stun, enemies knocked back. It is never a free pass.
- Risk and reward: higher stages deal more damage and score more, and take more damage. See `src/core/combat.ts`.

## Brand
Treat the product as a growing game brand: YAWA ZONE is the universe, Chronicle of CHAGY its first game, YAWA ZONE GENESIS its Kick streaming product. Keep names, tone and visuals consistent across every surface (game, site, overlay, store listings).

## Never cut
Power-up variety, Time Debt visuals, polish of title/lose/win screens.
