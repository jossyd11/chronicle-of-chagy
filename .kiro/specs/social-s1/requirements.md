# Requirements: Social S1 (Daily Challenge, Run Summary, Share Card, Deep Link)

Source: `docs/SOCIAL_SPEC.md` §3. Notation: EARS. IDs match the source so tests and tasks can cite them.
Branch: `feat/social-s1`. Not merged to `main` until the checklist in `tasks.md` passes.

## Run summary and scoring
- **S1-R1** WHEN a run ends (win, loss or timer), THE SYSTEM SHALL produce an immutable `RunSummary` containing: score, duration, allies freed, enemies defeated, contracts completed, faction, region reached, modifier id, challenge date, game version.
- **S1-R2** THE SYSTEM SHALL compute score with a pure function `computeScore(stats, config)` whose weights live in config.
- **S1-R3** THE SYSTEM SHALL guarantee score is a finite non-negative integer and never decreases when any contributing stat increases.

## Daily seed and challenge
- **S1-R4** GIVEN the same UTC date and game version, THE SYSTEM SHALL generate an identical `DailyChallenge` (seed, modifier, contract set, weather, cage layout) on every device.
- **S1-R5** THE SYSTEM SHALL derive the day from UTC so players worldwide share the same 24-hour window, and SHALL show the time remaining.
- **S1-R6** WHEN the UTC date changes during a run, THE SYSTEM SHALL let that run finish on its original seed and offer the new challenge afterwards.
- **S1-R7** THE SYSTEM SHALL select at most one daily modifier from a data-driven table and SHALL document it on the intro and the share card.
- **S1-R8** THE SYSTEM SHALL allow unlimited attempts and SHALL keep the best score per day locally.
- **S1-R9** THE SYSTEM SHALL end a daily run on win, loss or an 8-minute timer, whichever comes first.

## Share card
- **S1-R10** WHEN the player taps Share, THE SYSTEM SHALL render a PNG share card (1200 by 630, plus a 1080 by 1920 story variant) from the run's last frame and summary within 1.5 seconds on the medium tier without dropping gameplay frames.
- **S1-R11** THE SYSTEM SHALL use the Web Share API with the image when available, and otherwise SHALL download the image and copy the link.
- **S1-R12** THE SYSTEM SHALL include on the card: title, score, faction badge, allies freed, modifier name, date and the game URL. It SHALL NOT include personal data.

## Deep link
- **S1-R13** THE SYSTEM SHALL encode the share link as a compact versioned code (date, score, allies, faction, checksum) in a URL parameter.
- **S1-R14** WHEN a visitor opens a link, THE SYSTEM SHALL validate the code (length cap, schema, checksum), show the banner marked *unverified*, and offer to play that day's challenge.
- **S1-R15** IF a code is malformed or tampered with, THEN THE SYSTEM SHALL ignore it silently, never throw, and never render unescaped text.

## Faction and progress
- **S1-R16** THE SYSTEM SHALL let the player pick Team Squirrel or Team PAKO once, store it locally, and change it at any time.
- **S1-R17** THE SYSTEM SHALL track days played this week and best score using the existing versioned local save, falling back safely to a fresh state on corrupt data.

## Quality, privacy and accessibility
- **S1-R18** THE SYSTEM SHALL make no network request in this phase other than loading the game itself.
- **S1-R19** THE SYSTEM SHALL keep all new UI strings in a dictionary (English first) so other languages can be added without code changes.
- **S1-R20** THE SYSTEM SHALL respect `prefers-reduced-motion`, meet contrast guidelines on the card, and keep touch targets large.
- **S1-R21** THE SYSTEM SHALL sit behind a feature flag that defaults to on only after tests and the build pass.

## Project rules that apply (from `.kiro/steering/` and the brief)
- `src/core` stays pure TypeScript: no Three.js, no DOM. Randomness goes through the existing `Rng`; no second random system.
- `Game.ts` gets thin integration hooks only; all new logic lives in new modules.
- Time Debt rules, the Echo Shadow, weapons and existing screens are not changed beyond hooks. Allies and sharing never change Time Debt (a modifier may scale debt gain as that day's challenge).

## Interpretation decisions (recorded so they can be reviewed)
- **Win.** The game has no natural win today. In a daily run, **defeating MARU is the win**. Timer expiry is outcome `timeout`. Death is `loss`. Retiring from the pause menu is also `loss` in a daily run, so a retire cannot game the win bonus.
- **"Double Allies, Half Health".** Twice the Rift Cages (total and active), and CHAGY starts the run at half health. Max health is unchanged. Allies have no health value to halve.
- **"Silent Night".** Patrols are 40% smaller and MARU has 1.6× health.
- **Same cages, contracts and weather.** The seed fixes the weather timeline (storm seed), the cage order (cage seed), the contract rotation order, and the start of the shared stream used for patrols and drops. Player actions then make runs diverge. That is expected and fine for a score challenge, but it is not a replay guarantee.
- **Deep link Play.** It plays the code's day if that is today or yesterday (UTC; a friend may open the link after midnight). Otherwise it plays today's challenge.
- **No name on the banner.** The source example "Alex scored…" would need personal data (S1-R12). The banner names the faction instead: "A Team Squirrel player scored 18,420…".
