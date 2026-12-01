---
inclusion: always
---
# Product: Chronicle of CHAGY

A 3D browser action game for Kiroween 2026 (Costume Contest). Top-down arena combat, five waves, boss MARU on wave 5.

## Core mechanic: the Echo Shadow
- The shadow replays CHAGY's pose, shots and dashes **0.5 s late** (`ECHO_DELAY` in `src/core/echoEvents.ts`). Never change this without updating docs and tests.
- Echoed shots fire from the recorded position and deal 85% damage. An echoed dash is an **Echo Strike** (38 damage, radius 1.9, once per enemy per dash).
- Every echo and every materialized weapon adds **Time Debt**. Debt 0 to 100 in four stages: STABLE 0, FLICKER 25, FRACTURE 50, COLLAPSE 75.
- Reaching 100 triggers a **Temporal Backlash**: debt resets to 45, 20 damage, 1.1 s stun, enemies knocked back. It is never a free pass.
- Risk and reward: higher stages deal more damage and score more, and take more damage. See `src/core/combat.ts`.

## Never cut
Echo Shadow, Time Debt visuals, polish of title/lose/win screens, the demo video.
## Cut first if time is short
Visor laser, brute, weapon variants, boss phases.
