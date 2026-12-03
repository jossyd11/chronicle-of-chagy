# Tasks: The Hedonistic Squirrel Arc

Priority order per `docs/blueprint-squirrel-arc.md` Section 10 and Addendum A.8. P0 first,
stop and ship whatever is green if time runs out; P1 only after P0 is fully working; P2 is
a stretch. Addendum B (savanna trees) is tracked separately, outside this spec.

## P0 — must ship

- [ ] 1. Squirrel asset: load/normalise `squirrel.glb`, procedural idle/run/hack animation
      - Fetch the model from the Drive link in Addendum A onto `src/assets/squirrel.glb`
      - `SquirrelActor` in `src/render`: scale ~0.6x CHAGY height, face +Z, feet at origin
      - Procedural idle breathing/tail sway, run bob, hack pose, reboot slump (no anim files)
      - Done when: squirrel appears in-scene at the right size, animated, no console errors
- [ ] 2. `rescueMachine` (src/core/rescue) with property tests
      - State transitions + node counter from design.md; `FREED` absorbing, counter never < 0
      - Done when: unit + property tests pass (see tests/ list below)
- [ ] 3. `CageChamber`: cage mesh, shield shader, three power nodes
      - Procedural cage (bars + hex shield shader), three destroyable pylons with HP bars
      - Shield visibly weakens per node destroyed
      - Done when: nodes are destroyable and the cage shield reacts to each
- [ ] 4. Rescue gameplay loop: two waves + mini-boss
      - Wire `rescueMachine` to real spawns; reuse brute robot as scaled/red-glow mini-boss
      - Done when: a player can complete the chamber start to finish
- [ ] 5. Companion AI: follow, attack, reboot
      - `companion.ts` state machine + config; wire Prime Squirrel as the first companion
      - Done when: squirrel follows, shoots, and never dies permanently
- [ ] 6. Hack Pulse + `Hackable` interface
      - Robots implement `Hackable`; stun pauses AI; visible scanline/glitch effect
      - Done when: robots can be stunned with a visible effect, `onRecover` always fires once
- [ ] 7. Subtitles, objective tracker, companion HUD
      - `Subtitles.ts`, objective counter ("Destroy power nodes 0/3"), `CompanionHud.ts`
      - Done when: dialogue and objectives render correctly during the rescue
- [ ] 8. Cinematic intro (or locked-camera fallback)
      - ~12s camera push + dialogue per design.md; skippable; fallback = locked camera + text
      - Done when: intro plays and can be skipped without breaking state
- [ ] 9. Win-screen variant + doc updates
      - Variant win line ("Time was owed. Together, they paid it.")
      - Update `docs/story-bible.md`, `README.md`, `docs/ASSETS.md`, `docs/SUBMISSION.md`
      - Done when: win text shows the partnership line; docs reflect the new arc

### P0 continued — the Paradox Legion twist (Addendum A)
- [ ] 14. `SquirrelVariant` config + per-variant tint/glow/loadout
      - rookie/hacker/brawler/overclocked/prime table per A.2; spawnWeight favors common ones
      - Done when: rookie, hacker and brawler are visibly distinct in-scene
- [ ] 15. `SquadManager`: formation, follower cap, reboot rotation
      - Roster (unbounded) + active subset (capped by quality tier); arc formation slots
      - Done when: up to the cap fight together without stacking or blocking the player
- [ ] 16. `RiftCage` entity + hold-to-unbind interaction
      - `riftCage.ts` state machine; hold-interact ring fill/drain by range
      - Done when: a cage can be unbound with the ring and releases its squirrel
- [ ] 17. The Unbinding (full for Prime, short for Paradox)
      - `UnbindingEffect.ts` + `GhostEcho.ts`: dissolve, reverse dust, ghost echoes, slow-mo
        tick, saturation snap, boot-up line, banner (full); short 2.5s version for others
      - Quality toggle reduces ghost echoes / drops slow-mo on low
      - Done when: bars unravel, ghost echoes show, colours snap, squirrel joins
- [ ] 18. `SpawnDirector`: seeded anchors + guard packs
      - Seeded RNG reusing `src/core/rng.ts`; hand-placed anchor list; caps from config
      - Done when: cages appear only at valid anchors and respect `maxActive`/distance caps
- [ ] 19. Paradox radar, light column, squad HUD, end-screen count
      - `ParadoxRadar.ts` ping/arc; vertical light column on active cages; "Squirrels freed: X"
        on win/lose screens
      - Done when: player can always find active cages and see squad + freed count

## P1 — strongly recommended
- [ ] 10. Link Strike combo (`linkCombo.ts`, `LinkStrikeEffect.ts`) — weapon summon triggers a
      visible arc to a second enemy per active squirrel, cooldown-capped
- [ ] 11. Overclock buff — timed CHAGY fire-rate/reload buff with a clear HUD indicator
- [ ] 12. Joint boss encounter tuning — finale acknowledges both/multiple characters;
      synchronised-hack shield mechanic (`requiredSyncCount = max(1, min(freedCount, 3))`)
      and Legion Sync (`legion/` core module)
- [ ] 13. Audio pass — all cues from Section 8.3 (cage hum, node destroyed, cage opening,
      hack chirp, link crackle)

## P2 — stretch (cut first)
- [ ] Turn Coat (convert a small robot to a temporary ally)
- [ ] Character swap (CHAGY <-> Squirrel control)
- [ ] Echo Relay (Echo Shadow strikes trigger Link Strike)
- [ ] Collapsing/relocating Rift Cages
- [ ] Per-variant landing emotes/quips beyond the minimum, voice lines, cage lore tags

## Tests to add (tests/, fast-check + vitest, mirroring core.property.test.ts style)
- `tests/rescue.property.test.ts` — nodesRemaining never negative/never increases; FREED absorbing
- `tests/companion.property.test.ts` — reboot always resolves to IDLE/FOLLOW; never permanent
- `tests/companion.cooldown.test.ts` — attacks never exceed `1/attackCooldown` per second
- `tests/hacking.property.test.ts` — every onHacked is followed by exactly one onRecover; stun ends
- `tests/squad.property.test.ts` — active followers never exceed cap; roster never shrinks;
  rebooting member replaced by idle one when available
- `tests/riftCage.property.test.ts` — FREED absorbing; progress monotonic in-range, clamped [0,1];
  leaving range never frees/destroys
- `tests/spawnDirector.property.test.ts` — active cages never exceed maxActive; none within
  minDistanceFromPlayer; no anchor double-booked; same seed -> same sequence
- `tests/legion.property.test.ts` — charge stays in [0,1]; sync impossible below 2 active;
  charge resets after use
- `tests/timeDebtIsolation.property.test.ts` — any sequence of squirrel/squad actions leaves
  Time Debt unchanged
- `tests/finale.property.test.ts` — requiredSyncCount = max(1, min(freedCount,3)), never above
  freedCount except the floor of 1

## Cut order if time slips (replaces nothing, just priority)
1. P2 items first
2. Overclocked variant + Swarm Drone
3. Collapsing/relocating cages
4. Finale sync mechanic (fall back to a normal boss fight)
5. Legion Sync
6. Short-Unbinding polish (keep dissolve + one ghost echo, drop the rest)

Never cut: full Prime Unbinding, at least 3 freeable squirrels (Prime + 2 Paradox), the squad
actually fighting, subtitles, win-screen partnership line, and the freed-count stat.
