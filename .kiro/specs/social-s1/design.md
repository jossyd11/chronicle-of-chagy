# Design: Social S1

## Modules

| Module | Layer | Role |
|---|---|---|
| `src/core/social/score.ts` | core | `SCORE_CONFIG` (weights and caps), `computeScore(stats, config)` |
| `src/core/social/runSummary.ts` | core | `RunSummary` type, `buildRunSummary(...)` (frozen result) |
| `src/core/social/dailySeed.ts` | core | `utcDayKey`, `msToNextUtcDay`, `hash32` (FNV-1a + fmix32), `dailySeed`, `majorVersion` |
| `src/core/social/modifiers.ts` | core | `RunMods` (all knobs, neutral defaults), the 7-row `DAILY_MODIFIERS` table |
| `src/core/social/dailyChallenge.ts` | core | `generateDailyChallenge(date, version)`, `challengeDateForLink` |
| `src/core/social/dailyRun.ts` | core | `DailyRun`: holds the challenge it started with (rollover), the 8-minute clock and the outcome |
| `src/core/social/shareCode.ts` | core | `encodeShareCode`, `decodeShareCode` (never throws, canonical base64url, checksum) |
| `src/core/social/socialProgress.ts` | core | Versioned progress (best per day, days played, faction), parse-or-fresh |
| `src/core/social/index.ts` | core | Barrel |
| `src/i18n/strings.ts` | pure | `STRINGS.en`, `t(key, vars)` |
| `src/game/features.ts` | game | `FEATURES.socialS1` (default, `?social=0/1`, `chagy.flag.social`) |
| `src/game/social/SocialFeature.ts` | game | Glue between `Game` and the social modules: run setup, ticking, end-of-run, capture |
| `src/render/social/captureFrame.ts` | render | Copies the WebGL canvas into a 2D canvas right after `gr.render()` |
| `src/render/social/shareCard.ts` | render | Composes the 1200×630 and 1080×1920 PNGs on `OffscreenCanvas` (canvas fallback) |
| `src/ui/social/DailyPanel.ts` | ui | Title panel: modifier, countdown, best today, faction, Play |
| `src/ui/social/DailyHud.ts` | ui | In-run pill: modifier and time left |
| `src/ui/social/EndShare.ts` | ui | End-screen run summary, Share and Story buttons, fallback |
| `src/ui/social/DeepLinkBanner.ts` | ui | Incoming-link banner (unverified) with Play |

## Seeding (S1-R4) with the existing `Rng`
- `seed = hash32(date + ':' + majorVersion)`. A fixed `Rng(seed)` then draws, in a fixed order: the modifier, the contract order (a shuffle of `hunt`, `defend` and `survive`), the cage seed and the storm seed. The same date and version give a deeply equal object.
- At daily run start, the hooks:
  - reseed `Game.rng` (new `Rng.reseed`, same mulberry32)
  - rebuild `StormController(stormSeed)`
  - rebuild `SpawnDirector({ seed: cageAnchorSeed, ... })`
  - set `MissionDirector.setOrder(contractIds)`

  Normal runs keep `Date.now()` seeds, cage seed 1337 and the default contract order.
- Rebuilding `SpawnDirector` for every run also fixes the carry-over bug found in the audit.

## Modifiers (S1-R7), config only

`RunMods`: `fireHeat`, `gravity`, `allyMult`, `startHealth`, `forceRain`, `damageDealt`, `damageTaken`, `enemyScale`, `bossHp`, `debtGain`. Neutral values are all 1 (`forceRain` false).

| id | knobs |
|---|---|
| `fire-season` | `fireHeat` 1.6 (most hits cross the wildfire threshold) |
| `low-gravity` | `gravity` 0.55 |
| `double-allies` | `allyMult` 2, `startHealth` 0.5 |
| `rain-day` | `forceRain`, `fireHeat` 0 |
| `glass-cannon` | `damageDealt` 1.6, `damageTaken` 1.6 |
| `silent-night` | `enemyScale` 0.6, `bossHp` 1.6 |
| `time-surge` | `debtGain` 1.35 (the only knob touching Time Debt; tested) |

Hook points in `Game.ts` (one line each):
- `addDebt`
- `hurtPlayer`
- `damageEnemy`
- MARU spawn
- the patrol call
- the weather override
- `AirState.gravityScale` (new field, default 1)
- `Grass.heatScale` (new field, default 1)
- start HP

## Daily run (S1-R6, S1-R9)
`DailyRun` stores the challenge and the sim start time. `remaining(simNow)` returns 480 s minus elapsed sim time (pauses excluded). Ending rules:
- MARU's death ends a daily run as `win` (cause `victory`).
- Timer expiry ends it as `timeout`.
- Death is `loss`. The pause-menu "end run" also counts as `loss`.

The run keeps its challenge through midnight. After it ends, the title panel regenerates the challenge from the current UTC day.

## Share code (S1-R13, S1-R15)
13 bytes, encoded as 18 base64url characters:

| Bytes | Field |
|---|---|
| 1 | version |
| 2 | days since 2020-01-01 |
| 4 | score |
| 1 | allies |
| 1 | faction |
| 4 | checksum |

The checksum is `hash32` of the first 9 bytes with a fixed salt. Decoding:
- rejects anything that is not 1–64 characters of `[A-Za-z0-9_-]`;
- rejects any version other than 1;
- rejects a bad faction, a date out of range, or a bad checksum;
- rejects non-canonical encodings (the input must re-encode to itself, so the unused bits of the last character cannot carry silent edits).

It returns plain numbers, a date and an enum, never strings taken from the input.

## Progress (S1-R8, S1-R16, S1-R17)
Stored under key `chagy.social`, with the same `SaveStorage` interface and never-throw parse as `src/core/regions/saveGame.ts`. The state holds:
```
{ v: 1, faction: FactionId | null, best: { [date]: score }, played: date[] }
```
The best-score map and the played list keep at most 21 days. Days played counts the ISO week (Monday to Sunday, UTC). `recordRun` returns a new state, and a day's best only ever increases.

## Frame capture and card (S1-R10 to S1-R12)
- `showEnd()` asks for a capture. Right after that frame's `gr.render()`, `captureFrame` draws the WebGL canvas into a 2D canvas at most 1200 px wide, in the same task, so the drawing buffer is still valid.
- `preserveDrawingBuffer` stays off.
- The card is composed only when Share is tapped:
  - darkened frame, title, score, faction badge, three stat chips, modifier tag, date and URL
  - encoded with `OffscreenCanvas.convertToBlob`, which encodes off the main thread, or `canvas.toBlob`
  - fonts come from the bundled Orbitron and Rajdhani
- Share order:
  1. `navigator.share({ files })` when `canShare` accepts the file.
  2. Otherwise a download and a clipboard copy of the link.
  3. If clipboard access is refused, the link is shown as text.

## Deep link (S1-R14, S1-R15)
On load, `?c=` is decoded. A valid code shows the banner (built with `textContent` only), marked UNVERIFIED, with Play and Close. An invalid code does nothing.

## Feature flag (S1-R21)
`FEATURES.socialS1` is checked in this order: the URL `?social=0|1`, then `localStorage chagy.flag.social`, then the default. When it is off, `SocialFeature` adds no DOM, and the hooks see neutral mods and no daily run. The default flips to on in S1-T10, after tests and the build pass.

## Strings (S1-R19)
All new text is in `src/i18n/strings.ts` as `STRINGS.en`. `t(key, vars)` fills `{name}` placeholders. The UI inserts it with `textContent`, so it is never parsed as HTML.
