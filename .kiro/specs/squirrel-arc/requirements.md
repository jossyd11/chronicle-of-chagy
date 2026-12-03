# Requirements: The Hedonistic Squirrel Arc

Source: `docs/blueprint-squirrel-arc.md` (Sections 1-9) and Addendum A (the Paradox Legion).
Written in EARS form. IDs are referenced by `design.md` and `tasks.md`.

Scope note: Addendum B (savanna trees) is a separate, unrelated render-only module and is
NOT covered by this spec. It ships as its own task outside `.kiro/specs/squirrel-arc/` per
the blueprint (Addendum B is cosmetic world-dressing, not part of the Squirrel story).

## 1. Rescue (the Cage Chamber, Prime Squirrel)
- R1. WHEN the player enters the Cage Chamber for the first time, THE SYSTEM SHALL play the intro and activate the rescue objective.
- R2. WHILE the rescue is active, THE SYSTEM SHALL show the three power nodes with health and display the remaining count.
- R3. WHEN a power node is destroyed, THE SYSTEM SHALL decrement the node counter and weaken the cage shield visual.
- R4. WHEN the last node is destroyed, THE SYSTEM SHALL open the cage, set the Prime Squirrel as the player's companion, add him to the squad roster (see Section 7), and start the Spawn Director.
- R5. THE SYSTEM SHALL NOT allow the rescue to advance backwards (a freed Squirrel stays freed; `FREED` is an absorbing state).

## 2. Companion (applies to every squirrel, Prime and Paradox)
- C1. WHILE a squirrel is an active follower, THE SYSTEM SHALL keep him within the configured follow distance of the player.
- C2. WHEN an enemy is in range and the attack is off cooldown, THE SYSTEM SHALL fire a Zap Drone shot at the nearest enemy.
- C3. WHEN a squirrel's health reaches zero, THE SYSTEM SHALL put him into REBOOT and restore him after the reboot time, never removing him permanently.
- C4. THE SYSTEM SHALL NOT let any squirrel's actions change the player's Time Debt.
- C5. THE SYSTEM SHALL NOT let a companion's position block the player's line of fire or a doorway.

## 3. Hacking
- H1. WHEN Hack Pulse hits a hackable target, THE SYSTEM SHALL stun it for its hack duration, then restore it and call `onRecover` exactly once per `onHacked`.
- H2. WHEN the target is a boss or mini-boss, THE SYSTEM SHALL apply a shorter stun and a longer cooldown.
- H3. WHILE a target is stunned, THE SYSTEM SHALL show the hack visual effect on it and pause its AI.

## 4. Link Combo (P1)
- L1. WHEN the player summons a weapon and a squirrel is alive within range, THE SYSTEM SHALL fire a Link Strike to a second enemy if one exists.
- L2. THE SYSTEM SHALL cap Link Strike frequency by cooldown so combos cannot be spammed.
- L3. WHEN the Legion charge is full and at least 2 squirrels are active, THE SYSTEM SHALL allow Legion Sync, then reset the charge to 0.

## 5. The Unbinding and Rift Cages (the Paradox Legion twist)
- U1. WHEN the player holds the interact key within range of an active Rift Cage, THE SYSTEM SHALL fill the unbinding ring, and WHEN it completes THE SYSTEM SHALL play the Unbinding sequence and release the squirrel.
- U2. WHEN the player leaves range during unbinding, THE SYSTEM SHALL pause and drain the ring rather than cancelling the cage.
- U3. THE SYSTEM SHALL play the full Unbinding sequence for the Prime Squirrel and the short sequence for every other cage.

## 6. Spawn Director
- S1. THE SYSTEM SHALL spawn Rift Cages only at validated anchors, at least `minDistanceFromPlayer` from the player, and never more than `maxActive` at a time.
- S2. GIVEN the same seed and the same player actions, THE SYSTEM SHALL spawn the same cages in the same order.
- S3. WHEN a cage reaches FREED, THE SYSTEM SHALL add the variant to the squad roster and SHALL NOT return it to a caged state.
- G1. WHEN a Rift Cage opens, THE SYSTEM SHALL show a paradox-radar ping and a visible light column over the cage.

## 7. Squad
- S4. THE SYSTEM SHALL keep the number of active fighting squirrels at or below `maxActiveFollowers` for the current quality tier.
- S5. WHEN an active squirrel is in REBOOT and a roster member is idle, THE SYSTEM SHALL rotate the idle member into the fight.
- S6. THE SYSTEM SHALL NOT let any squirrel action, of any variant, change the player's Time Debt (extends C4 to the whole squad).

## 8. Finale
- F1. THE SYSTEM SHALL require `min(freedCount, 3)` synchronised hacks to break MARU's core shield nodes, with a minimum of 1.
- E1. THE SYSTEM SHALL show "Squirrels freed: X" on the win and lose screens.

## 9. Performance and Quality
- Q1. THE SYSTEM SHALL maintain the project's existing frame-rate target with the squad, cages and effects active.
- Q2. THE SYSTEM SHALL keep new assets within the existing asset budget; the Squirrel model SHALL be optimised or compressed if over budget.
- Q3. THE SYSTEM SHALL provide a quality toggle that reduces new effects (shield shader, glitch pass, Unbinding effect, active-follower cap) on low settings.

## Priority map
- P0 (must ship): R1-R5, C1-C5, H1-H3, S1-S6, G1, Q1-Q3, E1, and tasks 1-9 plus 14-19 in `tasks.md`.
- P1 (strongly recommended): L1-L3, F1, and tasks 10-13.
- P2 (stretch): Turn Coat, character swap, Echo Relay, voice lines, collapsing cages, per-variant emotes beyond the minimum.
