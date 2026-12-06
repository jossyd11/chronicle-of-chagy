# The Chronicle of CHAGY

## Community and Social Spec (Kiro-Ready)

*Share cards, a daily challenge, factions, leaderboards, clips, ghost races and co-op, built in the order that grows a loyal global fan base for the least cost and risk.*

**Audience:** Kiro (spec mode) and the human lead. **Repo reality check:** Vite + TypeScript (strict) + Three.js, static hosting on Netlify, no backend today, `src/core` pure TypeScript with Vitest and fast-check tests, `Game.ts` already far over the size limit (put all new logic in new modules, add thin hooks only).

> Phase S1 is being built in `.kiro/specs/social-s1/` (requirements, design, tasks). This file is the source those were derived from.

---

## 1. Goals and Principles

1. **Make the game worth talking about, make sharing effortless, then add real-time play.** Multiplayer comes last.
2. **Everyone sees the same thing on the same day.** A shared daily challenge gives people something to compare and discuss without live servers.
3. **Identity before features.** Players belong to a faction (Team Squirrel or Team PAKO) and a country, and their actions move a shared story.
4. **Global by default.** Low-end Android, small downloads, short sessions, many languages, time-zone-fair events.
5. **Trust and safety by design.** No personal data in Phase 1, no free-text chat before moderation exists, no dark patterns, nothing financial.
6. **Never break the shipping game.** Every phase is behind a feature flag, on a branch, with tests and a green build before merging.

---

## 2. Phases at a Glance

| Phase | Name | Needs a server? | Outcome |
| --- | --- | --- | --- |
| **S1** | Share Card and Daily Challenge | **No** | A daily seeded run, a shareable result card and deep link, local progress |
| **S2** | Factions, Leaderboards and Events | Yes (small) | Country and faction leaderboards, global liberation meter, community events |
| **S3** | Clips and Streamer Mode | No | One-tap clips and photo mode, a clean streamer HUD, optional chat voting |
| **S4** | Ghost Races | Light | Race or fight beside a friend's recorded Echo Shadow |
| **S5** | Two-Player Co-op | Yes (relay) | Invite-link co-op with pings and emoji, no free-text chat |

**Build S1 first.** It needs no backend, makes every run shareable, and gives the data model the later phases reuse.

---

## 3. Phase S1: Share Card and Daily Challenge

### 3.1 What the player experiences

1. On the title screen a **Daily Challenge** panel shows today's modifier, a countdown to the next one, their best score today and a Play button.
2. They play a short run (5 to 8 minutes) with the day's seed: the same cages, contracts and weather as everyone else.
3. At the end screen they see a **Run Summary** and a **Share** button.
4. Share produces a **PNG share card** and a **link**. On a phone it opens the native share sheet; on desktop it downloads the image and copies the link.
5. A friend who opens the link sees a banner: *"Alex scored 18,420 on today's Daily. Can you beat it?"* with a Play button.

### 3.2 Requirements (EARS)

**Run summary and scoring**

- **S1-R1.** WHEN a run ends (win, loss or timer), THE SYSTEM SHALL produce an immutable `RunSummary` containing: score, duration, allies freed, enemies defeated, contracts completed, faction, region reached, modifier id, challenge date, game version.
- **S1-R2.** THE SYSTEM SHALL compute score with a pure function `computeScore(stats, config)` whose weights live in config.
- **S1-R3.** THE SYSTEM SHALL guarantee score is a finite non-negative integer and never decreases when any contributing stat increases.

**Daily seed and challenge**

- **S1-R4.** GIVEN the same UTC date and game version, THE SYSTEM SHALL generate an identical `DailyChallenge` (seed, modifier, contract set, weather, cage layout) on every device.
- **S1-R5.** THE SYSTEM SHALL derive the day from UTC so players worldwide share the same 24-hour window, and SHALL show the time remaining.
- **S1-R6.** WHEN the UTC date changes during a run, THE SYSTEM SHALL let that run finish on its original seed and offer the new challenge afterwards.
- **S1-R7.** THE SYSTEM SHALL select at most one daily modifier from a data-driven table and SHALL document it on the intro and the share card.
- **S1-R8.** THE SYSTEM SHALL allow unlimited attempts and SHALL keep the best score per day locally.
- **S1-R9.** THE SYSTEM SHALL end a daily run on win, loss or an 8-minute timer, whichever comes first.

**Share card**

- **S1-R10.** WHEN the player taps Share, THE SYSTEM SHALL render a PNG share card (1200 by 630, plus a 1080 by 1920 story variant) from the run's last frame and summary within 1.5 seconds on the medium tier without dropping gameplay frames.
- **S1-R11.** THE SYSTEM SHALL use the Web Share API with the image when available, and otherwise SHALL download the image and copy the link.
- **S1-R12.** THE SYSTEM SHALL include on the card: title, score, faction badge, allies freed, modifier name, date and the game URL. It SHALL NOT include personal data.

**Deep link**

- **S1-R13.** THE SYSTEM SHALL encode the share link as a compact versioned code (date, score, allies, faction, checksum) in a URL parameter.
- **S1-R14.** WHEN a visitor opens a link, THE SYSTEM SHALL validate the code (length cap, schema, checksum), show the banner marked *unverified*, and offer to play that day's challenge.
- **S1-R15.** IF a code is malformed or tampered with, THEN THE SYSTEM SHALL ignore it silently, never throw, and never render unescaped text.

**Faction and progress**

- **S1-R16.** THE SYSTEM SHALL let the player pick Team Squirrel or Team PAKO once, store it locally, and change it at any time.
- **S1-R17.** THE SYSTEM SHALL track days played this week and best score using the existing versioned local save, falling back safely to a fresh state on corrupt data.

**Quality, privacy and accessibility**

- **S1-R18.** THE SYSTEM SHALL make no network request in this phase other than loading the game itself.
- **S1-R19.** THE SYSTEM SHALL keep all new UI strings in a dictionary (English first) so other languages can be added without code changes.
- **S1-R20.** THE SYSTEM SHALL respect `prefers-reduced-motion`, meet contrast guidelines on the card, and keep touch targets large.
- **S1-R21.** THE SYSTEM SHALL sit behind a feature flag that defaults to on only after tests and the build pass.

### 3.3 Design

**New modules (no god files, `src/core` has no Three.js imports):**

```
src/core/social/
  runSummary.ts        // RunSummary type + builder from existing run stats
  score.ts             // computeScore + scoreConfig (weights in config)
  dailySeed.ts         // UTC day key, stable string hash, seed derivation
  dailyChallenge.ts    // DailyChallenge generation, modifier table
  shareCode.ts         // encode/decode/validate share codes (pure, never throws)
  socialProgress.ts    // best score, days played, faction (versioned save)
src/render/social/
  shareCard.ts         // canvas compositor for the PNG card
  captureFrame.ts      // grab the last rendered frame safely
src/ui/social/
  DailyPanel.ts        // title-screen panel with countdown
  EndShare.ts          // end-screen summary and Share button
  DeepLinkBanner.ts    // incoming-link banner
src/i18n/
  strings.ts           // dictionary, English first
public/og.png          // static link-preview image
```

**Key types (guide, not gospel):**

```ts
export type FactionId = 'squirrel' | 'pako';

export interface RunSummary {
  v: 1;
  date: string;              // 'YYYY-MM-DD' (UTC) of the challenge
  gameVersion: string;
  modifierId: string;
  faction: FactionId;
  score: number;
  durationSec: number;
  alliesFreed: number;
  enemiesDefeated: number;
  contractsCompleted: number;
  regionReached: string;
  outcome: 'win' | 'loss' | 'timeout';
}

export interface DailyChallenge {
  date: string;
  seed: number;
  modifierId: string;
  weatherId: string;
  contractIds: string[];
  cageAnchorSeed: number;
}

export interface ShareCodeV1 { v: 1; d: string; s: number; a: number; f: FactionId; c: number } // c = checksum
```

**Seed derivation:** `seed = hash32(dateKey + ':' + gameMajorVersion)`, fed into the **existing seeded RNG** and the existing deterministic spawn director and contract generator. Do not add a second random system.

**Daily modifiers (data table, start with 7):** *Fire Season* (grass burns easily), *Low Gravity*, *Double Allies, Half Health*, *Rain Day* (water and rain effects, no fire), *Glass Cannon* (heavier damage both ways), *Silent Night* (fewer enemies, bigger boss), *Time Surge* (Time Debt fills faster). Each modifier is config only.

**Share card layout:** the last frame as a darkened background, a bold title, the score in large type, a faction badge, three small stat chips (allies freed, defeated, duration), the modifier tag, the date and the URL at the bottom. Draw with `OffscreenCanvas` where available and a regular canvas as fallback. Capture the frame by rendering once and reading the canvas, never by forcing `preserveDrawingBuffer` on.

**Link preview:** a static `public/og.png` plus Open Graph and Twitter meta tags in `index.html`. (Per-result previews need a server; that comes in S2.)

**Honest limits to state in the UI and docs:** scores in S1 are **client-side and unverified**, the date comes from the device clock, and a shared code can be edited. That is acceptable for sharing; it is not acceptable for prizes. Verified leaderboards arrive in S2.

### 3.4 Tasks (Phase S1)

| # | Task | Done when |
| --- | --- | --- |
| S1-T1 | **Audit** the existing run stats, end screen, save utility, seeded RNG, spawn director and contract generator. Write the findings to `docs/STATUS.md` and list exactly which stats exist for the score. Do not change code. | Findings recorded, gaps listed |
| S1-T2 | `runSummary.ts` and `score.ts` (pure) with config weights | Summary builds from real stats; score tests pass |
| S1-T3 | `dailySeed.ts` and `dailyChallenge.ts` with the modifier table, wired into the existing spawn director and contract seed | Same date gives the same challenge across two simulated devices |
| S1-T4 | `shareCode.ts` (encode, decode, validate, checksum, safe failure) | Round-trip and tamper tests pass |
| S1-T5 | `socialProgress.ts` on the existing versioned save with corrupt-save fallback | Best score, days played and faction persist |
| S1-T6 | Daily run mode: start from the title screen, 8-minute timer, modifier applied, rollover rule from S1-R6 | A full daily run starts, ends and produces a RunSummary |
| S1-T7 | `DailyPanel.ts` and `EndShare.ts` UI with countdown and strings dictionary | Panel and end screen work on desktop and a phone-sized viewport |
| S1-T8 | `shareCard.ts` and `captureFrame.ts`: PNG generation, Web Share with fallback | Card renders in under 1.5 s on medium with no frame hitch |
| S1-T9 | `DeepLinkBanner.ts`, parse on load, escape all text | A valid link shows the banner; a bad link is ignored |
| S1-T10 | Static `og.png`, meta tags, feature flag, README and `SUBMISSION.md` notes, final QA | Build green, zero console errors, flag defaults on after verification |

### 3.5 Tests (Vitest + fast-check, in `src/core`)

- **Determinism:** for any date, two calls to `generateDailyChallenge` return deeply equal objects; changing the date or major version changes the seed.
- **Score:** always finite, integer and non-negative; monotonic in each contributing stat; stable under reordering of equal inputs.
- **Share code:** `decode(encode(x))` equals `x`; any single-character change is rejected or flagged; oversized and malformed input never throws and never returns unescaped markup.
- **Progress:** best score never decreases; days played is within 0 and 7 for the week; a corrupt save yields a fresh valid state.
- **Rollover:** a run started before 00:00 UTC keeps its seed after midnight.
- **No Time Debt coupling:** daily modifiers may change Time Debt *rules* as a challenge, but allies and share features never alter it.

### 3.6 Kiro prompt for Phase S1 (copy and paste)

> Read `docs/SOCIAL_SPEC.md` Phase S1 (I will paste it) plus `.kiro/steering/*`, `docs/STATUS.md`, `src/core/save*`, the seeded RNG, `SpawnDirector`, the contract generator and the end screen. First do **S1-T1 only**: audit and report. Then create `.kiro/specs/social-s1/` with requirements (S1-R1 to S1-R21), design and tasks (S1-T1 to S1-T10) and continue. Work on branch `feat/social-s1`. Rules: all new logic in new modules; `src/core` has no Three.js imports; `Game.ts` gets thin hooks only; reuse the existing seeded RNG and deterministic generators; no network requests; feature-flagged. After each task run `npm test` and `npm run build`, report files changed, test counts, draw calls and any console warnings, and commit. Stop and report on any blocker. Do not merge to main until the full checklist passes.

---

## 4. Phase S2: Factions, Leaderboards and Events

**Needs a small backend.** Pick the one you already know. Netlify Functions with Netlify Blobs keeps everything on one platform, and Firebase is a strong fit if you already use it. Decide before starting S2 and record the choice in the spec.

### Requirements (EARS)

- **S2-R1.** THE SYSTEM SHALL submit a run result with a daily challenge id, score and a client-generated run token, and SHALL receive an accepted or rejected response.
- **S2-R2.** THE SYSTEM SHALL validate on the server: date equals the server's UTC day, score within a plausible range for the duration and modifier, one best score per anonymous player id per day.
- **S2-R3.** THE SYSTEM SHALL show daily and weekly leaderboards by country and by faction, labelling verified and unverified entries.
- **S2-R4.** THE SYSTEM SHALL keep a **global liberation meter** per faction that adds each accepted run's allies freed, and SHALL show it on the title screen.
- **S2-R5.** WHEN a community milestone is reached, THE SYSTEM SHALL unlock a defined reward for everyone (a cosmetic effect, a story beat, a new modifier).
- **S2-R6.** THE SYSTEM SHALL use an anonymous player id stored locally, collect no personal data, and let the player reset it.
- **S2-R7.** THE SYSTEM SHALL rate-limit submissions and degrade gracefully (the game works fully offline; failed submissions queue and retry).
- **S2-R8.** THE SYSTEM SHALL serve per-result Open Graph previews through an edge function so shared links show the actual score card.

### Tasks

| # | Task |
| --- | --- |
| S2-T1 | Choose backend, write an API contract (`submitRun`, `getLeaderboard`, `getMeter`) and mock it in tests |
| S2-T2 | Anonymous id, offline queue and retry in `src/core/social` |
| S2-T3 | Server validation and per-day uniqueness |
| S2-T4 | Leaderboard and meter UI with country flags |
| S2-T5 | Community milestone rewards (data-driven) |
| S2-T6 | Per-result Open Graph previews |

**Anti-cheat honesty:** client-submitted scores can be spoofed. Plausibility checks reduce abuse; true verification needs replay validation, which is a later step.

---

## 5. Phase S3: Clips and Streamer Mode

- **S3-R1.** THE SYSTEM SHALL record the last 15 seconds of gameplay on demand using `MediaRecorder` on the canvas, add a small watermark with the game URL, and offer download or share.
- **S3-R2.** WHEN the browser lacks recording support, THE SYSTEM SHALL fall back to a still photo mode with a free camera and the same watermark.
- **S3-R3.** THE SYSTEM SHALL provide a Streamer Mode: clean HUD, no copyrighted audio, and larger on-screen prompts.
- **S3-R4.** WHERE Twitch or chat integration is enabled, THE SYSTEM SHALL let chat vote between a small set of safe events (spawn a Rift Cage, change weather, trigger a boss), with rate limits and an off switch for the streamer.
- **Tasks:** capture module, ring-buffer recorder, watermark, photo mode, streamer HUD preset, optional chat-vote adapter, tests for the ring buffer and the vote tally.

---

## 6. Phase S4: Ghost Races

The Echo Shadow already replays movement. Reuse it as asynchronous multiplayer.

- **S4-R1.** THE SYSTEM SHALL record a run as a compact, versioned stream of timed positions and key actions, capped at a fixed size.
- **S4-R2.** THE SYSTEM SHALL replay a friend's ghost beside the player on the same seed, translucent and non-colliding.
- **S4-R3.** THE SYSTEM SHALL share a ghost by short code or link and validate its size and schema before replay.
- **S4-R4.** THE SYSTEM SHALL keep a ghost's timeline deterministic for the same seed and version.
- **Tasks:** recorder, compressor, replay actor, ghost share code, tests for round-trip, size cap and malformed input.

---

## 7. Phase S5: Two-Player Co-op

- **S5-R1.** THE SYSTEM SHALL let a host create a room code or invite link and a guest join as a Squirrel or PAKO.
- **S5-R2.** THE SYSTEM SHALL use pings and a fixed set of emotes instead of free-text chat.
- **S5-R3.** WHEN a player is downed, THE SYSTEM SHALL let the other player revive them with a hold-to-revive action.
- **S5-R4.** THE SYSTEM SHALL be host-authoritative with simple state interpolation and SHALL end gracefully when the host leaves.
- **S5-R5.** THE SYSTEM SHALL include report and block controls before any free-text feature is considered.
- **Tasks:** WebRTC or WebSocket relay, room codes, state sync for CHAGY and one ally, interpolation, ping and emote wheel, revive, reconnect handling, safety controls.
- **Do not start S5 until S1 to S3 have real players.** Co-op is the most expensive and riskiest phase.

---

## 8. Global Reach Checklist (apply to every phase)

- **Low-end Android first:** fix the crowded touch layout (SCRUB, HOP, JUMP and VISOR overlap at about 844 by 390) before promoting anything social.
- **Small and fast:** keep the first load small, lazy-load heavy assets, add a data-saver mode, and make the game an installable PWA.
- **Languages:** English first; then Spanish, Portuguese, French, Indonesian and Arabic. Use icons and short strings; keep layouts right-to-left safe.
- **Time-zone fairness:** daily windows follow UTC and events run 24 to 48 hours.
- **Distribution:** a Telegram mini app, game portals, short video, and an AR effect of the characters.
- **Safety:** minimal data, clear privacy text, no free-text chat until moderation exists, and a report and block flow.
- **Economy:** reward contribution (titles, recognition, cosmetics), not spending. Keep any Web3 element optional and cosmetic, and get proper legal advice before anything with financial value.

---

## 9. Metrics (privacy-friendly)

Next-day, 7-day and 30-day return rates; daily challenge participation; shares and card exports per 100 sessions; invite-link conversion; average session length; load failures and crashes by device class; leaderboard submission success rate.

---

## 10. Cut Order and Definition of Done

**If time is short:** cut S5, then S4, then chat voting in S3, then per-result previews in S2. **Never cut** the share card, the daily challenge and the deep link: they are S1, and they are what makes the game spread.

**S1 is done when:** a player on a phone finishes a daily run, taps Share, and a friend opening the link lands on a banner with that score and a Play button, with every new rule covered by a test, zero console errors, no new network calls, and the full test suite and build green.
