# Design: The Debt Exchange

## Memories (19)
Rarity is rolled first, then one Memory of that rarity, uniformly.

| Set | Common (3) | Rare (2) | Epic (1) | Set reward |
|---|---|---|---|---|
| **The Lab** (CHAGY) | The Reassembled Glass · Eleven Seconds · The Hairline Crack | The Prototype Lens · Lab Ablaze | MARU Arrives | visor colour + title MAD SCIENTIST |
| **The Singularity** (Squirrel) | Bad Spa · Day One · The Neural Port | The Reinforced Frame · The Open Cage | Prime | echo colour + title CAGE BREAKER |
| **The Garage** (PAKO) | Christmas Eve · The Switch · What Was In The Garage | Stasis Shield · Mid-Detonation | The Thaw | echo colour + title EXPENSIVE CHRISTMAS |

Legendary: **The Knot** (one Memory, outside the sets; title OWED AND PAID).

Each Memory has art, a name and one present-tense line of at most 90 characters. Completing a set plays
a three-panel story card. Table: `src/core/market/memories.ts`, mirrored in `rules.rs`, with a parity test.

## Screen: one place, not a dashboard
`market.html` becomes a single scene, the back room under the Mend Dome, with three stations and a
bottom tab bar on phones. Top strip: day streak, Dome fill, wallet (collapsed to one chip).

- **First visit:** no wallet, SOL or chain words. One bubble is already floating; tap it (practice roll),
  then "Keep the next one" creates the guest wallet.
- **Crack:** hold to charge (haptic ticks) → surface cracks while VRF is pending → on result, freeze
  120 ms → shatter → the Memory rises with its rarity's light and sound → "new" or "duplicate" → set progress ticks.
- **Chase:** CHAGY at left, MARU's silhouette closing from the right; their distance is the gap.
  The price line is the ground they run on. During the 30 s the Echo Shadow trails half a second behind.
  Win: CHAGY surges. Loss: MARU lunges. Last 5 s: heartbeat.
- **Back Room:** the Squirrel reacts to listing, buying and empty shelves. Duplicates show a one-tap "sell spare".

Reuse the game's palette, fonts, audio engine and existing GLB renders (pre-rendered PNG or WebP
sprites, no Three.js on this page). Page budget: 600 KB gzipped before art.

### Host lines (draft; owner approves, then they live in `src/market/strings.ts`)
- PAKO: "I only look inside. Mostly." · "That one was in my garage."
- Squirrel: "No refunds. Snacks, maybe." · "You'd sell THAT? Bold." · "Shelf's empty. So is the snack jar."
- Chase: "MARU hears you." · "You're pulling ahead." · "He came for you."

## On chain (program is not deployed yet, so layouts can change freely)
- `Hunter` add: `dry: u8` (TM-R3), `free_day: u32`, `paid_day: u32`, `paid_today: u8`.
- `Duel` replace `rewards` rule with `gap: u8`; add `week: u32`, `week_calls: u32`, `day: u32`, `day_streak: u16`, `grace_week: u32`.
- `consume_cache`: rarity then Memory; apply and reset `dry`; metadata `relics/<set>-<slug>.json`.
- New `open_daily_cache`: price = rent only, once per `free_day`.
- Day = `unix_timestamp / 86400`; week = `(day + 3) / 7` (Monday start).
- Dome fill = sum of `week_calls` for the current week across `Duel` accounts (read, no shared write account).
- Regenerate `tests/fixtures/market-layout.json`; update client decoders.

## Game bridge
- The market writes owned Memory ids to `localStorage['chagy.memories']`; the game reads it and grants
  set rewards through a new economy source `{ kind: 'memory', set }`. Cosmetic only, so a spoofed value
  changes nothing that matters.
- A finished run writes fragments (1 per run, 2 on a win, cap 6 a day); 6 fragments = one rent-only
  bubble in practice or devnet. Client-trusted: fine for devnet cosmetics, not for mainnet.
- Title screen button shows state: "BUBBLE READY", "MARU IS 20 BEHIND", or the plain name.

## Known limits
Outcome timing inside the 5 s settle window, no treasury withdraw, no Mobile Wallet Adapter
(see `docs/TIME_MARKET.md`).
