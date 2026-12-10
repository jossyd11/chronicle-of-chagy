# Hand playtest (before P8)

About 20 minutes on the web build, on a phone or a desktop. `scripts/playthrough.cjs` has already checked the plumbing
with a bot (see the end of this page). What it cannot judge is feel, pacing and clarity: that is what this list is for.
Write answers in the Notes column; "no idea" is a valid answer.

Start a fresh profile (a private window, or clear the site data) so the first-session path is real. Add `?debug` only
if you want the FPS readout.

## 1. First session (5 minutes)

| Check | Pass | Notes |
|---|---|---|
| The title shows RANK 1 and a shards row without explanation being needed | ☐ | |
| The first run is playable within a few seconds of tapping ENTER | ☐ | |
| After a short first run the end screen shows a reward, and it is at least 90 shards | ☐ | |
| Shop: you can buy something right away (Aurora costs 80) and the preview shows what it does before you buy | ☐ | |
| Closing the shop returns to the end screen; AGAIN starts a new run with the item still worn | ☐ | |
| Reload the page: shards and the worn item are still there | ☐ | |

## 2. Contracts (8 minutes)

Play one normal run for at least 6 minutes and note each contract that comes up. The rotation is Cull, Hold the Line,
Hold the Camp, Rift Defense, Tracker Hunt, Stand Your Ground, Salvage Run, Escort, Patrol Breaker, Demolition,
Boss Hunt (the later ones appear as the threat tier rises). On low graphics or with `?safe`, the effect contracts
come up as Hold the Camp or Cull instead.

| Contract | Did you know what to do without reading? | Too easy / right / too hard | Too long / right / too short | Could you find the target (ring, beam, light)? |
|---|---|---|---|---|
| Rift Defense | | | | |
| Salvage Run | | | | |
| Demolition | | | | |
| Boss Hunt (watch the ground before the slam) | | | | |
| Rescue (only comes up once a Rift Cage has spawned; hold G at the cage) | | | | |
| Hold the Line / Escort / Tracker / Patrol | | | | |

Also look for:

- ☐ A contract that cannot be finished (crate or rig out of reach, stuck enemy, convoy stuck).
- ☐ A contract that starts while you are in a fight so heavy that you cannot read it.
- ☐ The contract line on the HUD is readable and the numbers move.
- ☐ A contract ends and nothing of it is left behind (rings, beams, marked enemies still chasing a spot).
- ☐ No contract changes how much Time Debt you have (none should).

## 3. Pause, resume, end (2 minutes)

- ☐ Pause mid-contract: the world stops, including the rings and lights of the cue. Resume: it carries on.
- ☐ Switch tabs or apps for 10 seconds and come back: nothing is lost or frozen.
- ☐ END RUN from the pause menu shows the end screen with the reward.
- ☐ Slow-motion moments (hit-stop, finisher): effects slow with the world and nothing flickers.

## 4. Daily Challenge (2 minutes)

- ☐ The daily panel is on the title screen; PLAY starts it.
- ☐ Only Cull, Hold the Camp and Stand Your Ground come up as contracts.
- ☐ The first daily of the day pays a bonus of 45 shards; a second one the same day pays no bonus.

## 5. Economy feel (the part only you can judge)

Play three normal runs of different lengths and note what each one paid.

| Run | Minutes | Score | Kills | Contracts done | Shards paid | Felt fair? |
|---|---|---|---|---|---|---|
| 1 | | | | | | |
| 2 | | | | | | |
| 3 | | | | | | |

How a run pays (`src/core/economy/config.ts`): score / 220, plus 0.5 per kill, plus 3 per minute, plus 30 for a win,
plus the contract rewards (12 to 40 each; doing the same contract again the same day pays 100%, 100%, 60%, then 30%),
at most 260 per run and 900 per day. The cheapest item costs 80.

Questions to answer:

1. After three runs, can you afford a second item? Should you be able to?
2. Does any item feel too expensive to ever buy, or so cheap there is nothing to save for?
3. Is a contract worth doing for its shards, or only for its score?
4. Is the daily bonus (45) noticeable?

## 6. Graphics tiers (2 minutes)

On the title or pause screen, step GRAPHICS through HIGH, MEDIUM, LOW.

- ☐ Each tier looks right (no missing sky, no black ground, shadows present on HIGH and MEDIUM, blob shadows on LOW).
- ☐ Switching tiers mid-run does not break a running contract.
- ☐ The game steps down by itself if it is slow, and does not step up again.

## What the bot checked

`scripts/playthrough.cjs` (software GL, so it says nothing about speed). Last run on `main` at `0432a0c`:

| Area | Result |
|---|---|
| Pause: the pause screen shows, game time stands still for 30 frames, resume restarts it | pass |
| Salvage Run on medium: starts as itself, pays score, leaves no tagged enemies | pass |
| END RUN, reward block, first run pays at least 90 | pass |
| AGAIN: clean world (no old contract, no tagged enemies, no stray effect lights); the same contract works again | pass |
| Shop: Aurora costs 80 and is worn; reload keeps shards, item and skin | pass |
| Daily: has a clock; only Cull, Hold the Camp and Stand Your Ground roll; pays 45 once, 0 the second time | pass |
| `?safe` on high and low tier: the four effect contracts come up as simpler ones; the effects backend is off and no Effekseer file is fetched | pass |
| Console errors or warnings across all sessions | none |

Not covered by the bot: whether anything is fun, readable or fairly paid, speed on any real device, the Android build,
ads, and sound.
