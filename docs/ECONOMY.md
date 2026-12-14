# Economy E1 (P5)

`docs/ECONOMY_SPEC.md` does not exist in the repo, so this is the spec as built. Every number below lives in `src/core/economy/config.ts` and is meant to be tuned after real play; nothing else in the code holds a balance number.

## Rules that cannot bend

- **Sinks are cosmetics and titles only.** Nothing in the economy changes stats, Time Debt, combat or the Daily Challenge's scoring. `src/core/economy` imports nothing outside its own folder (a test reads the files and checks), so it cannot reach them.
- **Currencies:** Time Shards (spent in the shop) and Legion XP (rank only, never spent; the ledger refuses to spend it). No game token.
- **A Daily Challenge pays a fixed reward once a day, whatever its score** (tests: a 10-point run and a 9,999,999-point run pay the same). It earns no contract or rescue shards and cannot be doubled by an ad.
- **No cosmetic outshines the lighting budget.** Each skin has an emissive strength capped at 1.6 (`glowOf` clamps it, tests check every item and the values the renderer receives). Skins stay in the player side's colours: cyan, teal, green, gold, violet, white. Red and red-magenta belong to MARU; a test rejects them.

## Sources

| Source | Pays | Notes |
|---|---|---|
| A finished run | shards: score/220 + kills x 0.5 + 3 per minute, +30 for a win (at least 6); XP: score/18 + kills x 2.5 + 6 per minute, +60 for a win | Paid once per run id. |
| The first run ever | at least 90 shards, +40 XP | So the first session can always afford something (the cheapest item is 80). A first run that is a Daily gets the same floor. |
| A contract | by its template's `rewardRuleId`: hunt 12, defend 18, survive 14, hold the line 30, escort 34, tracker hunt 32, patrol breaker 28 shards (XP about 3 times that) | The 1st and 2nd of the same rule in a day pay in full, the 3rd 60%, later ones 30%. Max 120 shards of contracts per run. |
| A rescue | 8 shards, 30 XP | Up to 5 a run. A Rescue contract that frees a captive also pays its contract reward (26 shards, 80 XP; chosen by the agent, not yet confirmed) on top. |
| The Daily Challenge | 45 shards, 120 XP | Once a day. |
| Rewarded ad: double | the run's shards again, up to 150 | Once per run. |
| Rewarded ad: daily chest | 40 shards | Once a day. |

Caps: 260 non-ad shards in a run, 900 in a day, 4 rewarded-ad payouts a day. After a revive, the run is paid again only for what the extra minutes earned (`topUpRun`), once.

## Rank

Rank 1 at 0 XP; rank *n* needs `120 x (n-1)^1.6` XP in total (rank 5 at 1,090 XP, rank 10 at about 4,800, max 30). Ten names: Recruit, Operative, Vanguard, Warden, Time Keeper, Chrono Knight, Legion Captain, Marshal, Archon, Echo Lord. Rank never falls.

## Ledger

Money moves only by lines in an append-only ledger (`state.ts`). A line has an idempotency key (`run:<id>`, `ad-double:<id>`, `ad-chest:<date>`, `buy:<item>`): posting the same key twice changes nothing. A spend that would overdraw is refused; XP cannot be spent. Property tests run random sequences of lines and check that the balance equals earned minus spent, never goes negative, and XP never falls. The ledger keeps the last 120 lines and remembers the last 400 keys. Saved state is parsed defensively: malformed data starts a fresh profile, unknown items are dropped, negatives are clamped.

This is the local ledger (E1). On the builds that use the server ledger (E2, below) the server holds the real one.

## Cosmetics (16)

| Set | Items |
|---|---|
| Echo Shadows | Echo Cyan (default), Aurora 80, Sunburst 220, Violet Drift 220, Ghost White 320 (rank 3) |
| Visors | Visor Cyan (default), Emerald 160, Solar 240, Amethyst 240, White Hot 360 (rank 4) |
| Titles (earned, not sold) | Time Debtor (default), First Light (finish a run), Contract Breaker (5 contracts), Daily Runner (3 Dailies), Time Keeper (rank 5), Legion Captain (rank 10) |

The defaults reproduce the colours the game always had (a test checks the exact values), so wearing them changes nothing. An Echo skin tints the Echo Shadow and its shots, rings and sparks; the debt reddening still shows through (the skin multiplies the debt colour). A visor skin recolours the beam. A title is text on the title screen.

## Where it appears

- **Title screen:** shards, rank bar, equipped title, SHOP and BOOK.
- **End screen:** the reward block under the verdict: the total, each line, the rank bar filling, new unlocks, and (where an ad can play) DOUBLE and DAILY CHEST.
- **Rank-up moment:** a banner, a gold shard burst, a ring and a pooled light (the pool is 4, 2 and 0 lights by tier; the end screen's own glow is the low-tier fallback).
- **Shop:** a panel on the right with CHAGY left open in a studio: the game's own golden-hour light, his Echo Shadow beside him, the visor beam firing now and then, the camera circling. Tapping an item shows it on him; BUY pays and wears it. Opened from the title or the end screen (the world is handed back as it was). It is the game's own scene, so the preview is exactly what a run shows. (The Lighting Lab's studio rig, a probe card and spheres, would have shown the skin on a sphere.)
- **Collection book:** every item by set, owned or not, with how to get the missing ones.

## Ads

Through the existing `AdProvider`, nothing new on the provider side: AdMob on Android, Playgama on the web build and portals, no ads (and so no ad buttons) anywhere else. The economy sees only `ui/ads/adBonus.ts`, which `AdsController` fills in when a provider is ready. DOUBLE and the chest use the existing `rewarded-bonus` placement, so the policy is unchanged: end screen only, never in a Daily Challenge, consent and the platform's frequency rules apply, and only a `completed` ad pays. The kill switch and the revive offer are untouched.

## Checked

- 28 economy tests (`tests/economy.test.ts`), 4 on what the renderer is given (`tests/cosmetics.test.ts`).
- `scripts/economy-probe.cjs` plays it through in headless Chromium at 844x390 (20 checks): a fresh player's first run pays 90, the reward block shows, a mock provider's DOUBLE adds 90 and the chest 40 (a second of either is not offered), the shop opens the studio, previewing Aurora and Emerald changes the echo and beam, buying spends exactly 80, closing hands the scene back to the end screen, everything survives a reload, the book lists all 16, and `?economy=0` leaves the page as it was.
- The Lighting Lab (127 shots) and `--safe` still pass.

## Not done, and why

- **Screen-size and i18n:** the economy text is English only, like the HUD it sits beside; the strings are in the UI files, not in `i18n/strings`.
- **An on-screen emissive check in the Lab.** I built one and removed it: tone mapping and bloom clip a bright beam, so a visor 8 times over the cap measured only 12% brighter on screen, which means the check could not catch a violation. The cap is enforced where it can be: in the data and in the values the renderer is given.
- **Relics, wallet link, seasons, creator codes, social-action rewards, streamer-chat rewards:** E2 to E4 and later.
- **Emotes and conveniences** as sinks.

## Tuning

Change numbers in `config.ts`; the tests that pin a number (first run at least the cheapest price, caps hold, defaults unchanged) tell you if a change breaks a rule. To add a cosmetic, add a row to `catalog.ts` (colour in linear RGB, emissive at most 1.6, a source) and a price; the book and shop pick it up.


# Server ledger (P8 E2)

Owner decisions (2026-12-12): a silent account, server-side checks, a capped one-time import, an
offline queue with online-only buying, our website and the Android app only, a DELETE MY PROGRESS button.

## How it works

- **The same rules on both sides.** The server (`netlify/lib/player/ledger.ts`, function `player`,
  Blobs store `player-ledger`) imports `src/core/economy` and pays with `applyRun`, `topUpRun`,
  `claimAdBonus` and `buy`, so it pays exactly what the end screen showed. The game still pays at
  once from its own copy (no waiting at the end screen); every payment is queued
  (`src/game/economy/ledgerSync.ts`) and the server's answer replaces the local state.
- **Silent account.** `POST /api/player/register` returns a random player id and a 32-byte secret
  token (kept in `chagy.player`; only its SHA-256 is stored on the server). No login, nothing
  personal. At most 20 new accounts an hour per network address (stored as a salted hash, one hour).
- **One-time import** (`importLocal`): items in full (unknown ones dropped, titles re-earned from
  stats), shards up to 3,000 and XP up to 20,000. Only into an account that has not played on the server.
- **What the server checks** (`boundRun`): a run started with `POST /api/player/run/start` may last
  at most the time since then plus 30 s; a run played offline (no start token) counts at most 60
  minutes and must be sent within 7 days. Every operation id and every run is paid once; the
  per-run (260), per-day (900) and contract caps hold across devices. Writes use compare-and-set
  (Blobs `onlyIfMatch`), so two devices syncing at once lose nothing.
- **Rewarded ads** are paid only after Google confirms them: each rewarded ad is loaded with the
  player id and a one-time nonce (AdMob server-side verification, `src/ui/ads/ssv.ts`); Google
  calls `GET /api/player/ssv`, the signature is checked against Google's rotating keys
  (`netlify/lib/player/ssv.ts`), and the claim spends the nonce. A claim that arrives before
  Google's callback stays queued and is retried; unconfirmed claims are dropped after an hour.
- **Buying** needs a connection ("CONNECT TO THE INTERNET TO BUY"); runs, ads and equips wait in the
  queue (up to 200 operations, kept across restarts) when offline.
- **DELETE MY PROGRESS** (collection book) erases the account on the server and the local economy.
- **Limits that remain:** the server cannot replay a run, so a determined player can still claim
  made-up runs; the daily cap (900 shards) bounds what that is worth. Offline runs are the softest
  point and have the 60-minute bound.

## Turning it on (owner)

1. Deploy, then check `GET /api/player/status` answers `{ "ok": true, "enabled": true }`.
2. Website first: set `"web": true` in `public/economy-switch.json` and deploy. Players are moved
   over at their next visit; nothing changes for them on screen.
3. Android: the ledger client ships in the next APK (1.0.1). After it is live, set `"android": true`.
4. Before ads are switched on: in AdMob, open the rewarded ad unit → Server-side verification →
   callback URL `https://yawazoneera.netlify.app/api/player/ssv`, and use AdMob's test button.
5. To switch the server off at once, set the environment variable `LEDGER_DISABLED=true` (the game
   falls back to its local economy); to stop moving players, set the switch back to false.

## Checked

`tests/player.server.test.ts` (11) runs the real handler: registration and token hashing, the capped
one-time import, run length bounded by the start token, once-only payment, offline runs and the
daily cap, the revive top-up, buying, ads paid only after a correctly signed Google callback (a
forged one is refused; a nonce is spent once), three parallel syncs losing nothing, deletion,
the sign-up limit, CORS and the off switch. `tests/ledgerSync.test.ts` (5) runs the client against
the real handler: the switch, registration and import once, the offline queue surviving a restart,
an unconfirmed ad not blocking the queue, and deletion.


# Seasons (P8 E4)

All numbers in `ECONOMY.season` (`config.ts`); the rules are pure (`src/core/economy/season.ts`).

- **Calendar:** season 1 starts 2026-12-14 00:00 UTC (a Monday, so a season is exactly six ISO
  weeks, like the weekly streamers board); each season lasts 42 days and the next follows at once.
  Before season 1 the title screen counts down and nothing accrues. Change `firstStart` before
  launch if you want another date (never after a season has started).
- **Track:** 30 tiers filled by the same Legion XP a run pays (tiers 1-10 cost 400 XP each, 11-20
  500, 21-30 600: 15,000 in all, about 50 runs). Rank never falls; the track starts again each
  season. Shards, items and titles never reset.
- **Rewards** (paid once per tier, ledger keys `season:<id>:<tier>`): season 1 has six items,
  earned and never sold: RIFT RUNNER title (5), TIDE TEAL echo (10), SEASON VANGUARD title (15),
  VERDANT visor (20), HALO GOLD echo (25), SEASON LEGEND title (30). Every other tier pays 20
  shards (480 a season). A season with no items defined pays shards on every tier: **add the next
  season's items to `catalog.ts`** (`{ kind: 'season', season: 2, tier: n }`) before it starts.
- **Boards:** the player season board (top 100 by season XP, shown with automatic call signs made
  from the anonymous player id; `GET /api/player/season`) needs the server ledger; the streamers
  board has a SEASON tab with each streamer's best run of the season (`/api/leaderboard?scope=season`).
- **Where it shows:** a season line under the rank bar on the title screen, a SEASON screen (the
  track, the tier bar, the board), a season line on the end screen with any tiers and items reached.
- **Old saves** without season data start at the beginning of the track; season items are never
  imported (only earned on the track), and an equipped item that was not kept falls back to the default.

Checked: `tests/season.test.ts` (7: calendar, tier prices, the full track paying 30 tiers once with
six items and 480 shards, a new season resetting only the track, nothing before season 1, season
items unsellable and never imported, old saves loading, call signs), a season-board test in
`tests/player.server.test.ts` (no player id in public, the player's own place, deletion removes the
row), and a season streamers-board test in `tests/kick.server.test.ts`. Economy probe 20/20.


# Wallet link (P8 E3)

A Solana wallet can be linked to the anonymous player, so the progress survives a new device. It
only signs a message (Ed25519, the wallet's signMessage): no transaction, no fee, nothing on chain.

- **Server** (`netlify/lib/player/wallet.ts`, routes in `ledger.ts`):
  - `POST /api/player/wallet/nonce { purpose }` stores a one-time plain-text message (10 minutes).
  - `/wallet/link` checks the signature against the base58 address and claims `w/<address>` for
    the player with compare-and-set: one wallet, one player.
  - `/wallet/restore` (on a new device) issues the linked player's token to this device and drops
    the device's own account if it never played.
  - `/wallet/unlink` and DELETE MY PROGRESS free the wallet.

  Every message is used once.
- **Client:** BOOK → YOUR PLAYER shows the call sign and the linked wallet, with LINK WALLET,
  RESTORE WITH WALLET and UNLINK WALLET (`ShopUi`). Wallets are found through the Wallet Standard
  (`src/ui/economy/walletConnect.ts`): browser wallets register themselves, and on Android browsers
  the Mobile Wallet Adapter (`@solana-mobile/wallet-standard-mobile`, lazy) offers the phone's
  wallet app.
- **In the Android app:** the native `SolanaWallet` plugin
  (`android/app/src/main/java/app/chronicleofchagy/wallet/SolanaWalletPlugin.kt`). It uses Solana
  Mobile's Mobile Wallet Adapter client 2.1.1, the newest built with the Kotlin that AGP 9.4
  compiles with, and talks to the phone's wallet app: the Seed Vault Wallet on a Seeker, or
  Phantom, Solflare and others.
  - It authorizes, reuses the wallet's approval token, and signs the one-time message detached.
  - It never builds a transaction.
  - The web view only sees `src/ui/economy/nativeWallet.ts`.
  - The manifest declares a `<queries>` entry for `solana-wallet:`, and `gradle.properties` sets
    `android.uniquePackageNames=false`: MWA 2.1.x ships two libraries with one namespace, which AGP 9
    would otherwise refuse.
- **Turned on 2026-12-14** (`economy-switch.json`: web and Android) after a live check: register,
  run start, sync, season board, delete.
- **Relics/NFTs** are not part of this: the collectibles work (wallet sign-in, devnet minting, the
  NFT page) uses this link as the player's wallet.

Checked: one test in `tests/player.server.test.ts` covers all of this with a real Ed25519 key:
- wrong text or wrong wallet refused;
- a message used once;
- one wallet per player;
- restore on a new device (its empty account dropped, its new token reaching the old player);
- an expired message refused;
- unlink and delete freeing the wallet.


## Cards (C7, `docs/CARDS_BLUEPRINT.md` D1 and D2)

The Collection Book has a **Cards** tab beside the cosmetics: the 18 Series 1 pilot cards. A card you have shows its art, stats and story line (with a flip to the shared back); one you have not is a silhouette that says how to get it and how far you are ("Free 8 allies from the rift, 5/8").

- **Unlocks are derived, not saved.** A card is unlocked when your existing numbers (rescues, contracts, runs, kills, Daily Challenges, rank) meet its rule in `src/core/economy/cards.ts`. Nothing new is stored, so cards work offline, survive the server ledger and the one-time import, and cannot be gained or lost by anything but play. CHAGY is free; the rest are tuning rows in that file (see "Card pacing" below).
- **Set reward:** unlocking all 18 grants the **CHRONICLER** title through `grantUnlocks`, like the other earned titles. It is a title: no glow, no stats.
- **End of run:** the reward block adds "NEW CARD: ..." for the cards that run unlocked.
- **Fairness (CS-R9):** cards and the reward are cosmetic. The card rules import only from the economy folder, nothing outside the economy refers to them (a test scans `src`), and `grantUnlocks` is tested to change only `owned`.
- **Offline (CS-R8):** the pictures are one 520 px WebP per card plus the back in `src/assets/cards`, bundled with every build and precached by the offline worker. The tab makes no requests.
- **Find this card:** locked cards can show a link from `CARD_LISTINGS` in `cards.ts`. It is empty now. Only plain https links are shown, and never on a host that blocks external links.
- **Flag:** the tab lives in the economy UI, so `?economy=0` removes it with the rest of the Book.
- **Telling the player (no motion, no nagging):** a small amber dot on BOOK (and on the CARDS tab) while there are unlocked cards the player has not been shown. Opening the Cards tab shows a NEW pill on each of those cards for that visit only, then counts them as seen, so the dot goes. A player who already has cards when this ships and has never opened the tab gets one short welcome ("Your progress has already unlocked N of the 18") instead of a pill on every card. What was shown is stored apart from the economy save (`chagy.cards.seen`), so a server correction cannot touch it, and DELETE MY PROGRESS erases it.
- **Importing old progress:** the one-time import now bounds the counters (`ECONOMY.sync.importStatsMax`): no count can exceed what the runs could have produced (a Daily is a run; a run frees at most 5 cages and finishes at most 12 contracts). Honest saves are copied unchanged. It stops nonsense, not a determined cheat; the cards it could unlock are cosmetic.
- **Regenerating:** `npm run cards:gallery` rewrites `src/assets/cards` and `src/ui/economy/cardsData.ts`. A test fails if they drift from `cards/series1.json`.


### Card pacing

The unlock thresholds in `src/core/economy/cards.ts` were tuned with a simulator (`tools/card-foundry/pacing.ts`, `npm run cards:pacing`) that plays made-up players through the economy's real reward and unlock code. **The three profiles are assumptions, not measurements.** Replace them with real numbers from `docs/PLAYTEST.md` or telemetry when there are some.

| Profile | Days a week | Normal runs a day | Daily Challenges a week | One run |
|---|---|---|---|---|
| casual | 3 | 1 | 1 | 4 min, 40 kills, score 5,000, 1 contract, 1 rescue |
| regular | 5 | 2 | 3 | 7 min, 80 kills, score 11,000, 2 contracts, 2 rescues |
| dedicated | 7 | 3 | 7 | 12 min, 130 kills, score 30,000, a win, 3 contracts, 4 rescues |

Goals: about four cards on the first day (a hook, not the set); common and uncommon cards in the first days; epic and legendary cards behind rank or volume; a new card every few days for a regular player; the last card (PAKO, ten Daily Challenges) about 3 weeks away for a regular player, 10 days for a dedicated one and about 9 weeks for a casual one (the set is a collection to grow into, not a gate). Day numbers below are calendar days, 1 = the first day played.

| # | Card | Rarity | Rule | casual | regular | dedicated |
|---|---|---|---|---|---|---|
| 1 | hero-chagy | legendary | start | 1 | 1 | 1 |
| 2 | ally-prime | legendary | rescues 1 | 1 | 1 | 1 |
| 3 | ally-pako | legendary | dailies 10 | 64 | 22 | 10 |
| 4 | ally-rookie | common | rescues 3 | 2 | 1 | 1 |
| 5 | ally-hacker | uncommon | rescues 15 | 23 | 3 | 1 |
| 6 | ally-brawler | uncommon | dailies 5 | 29 | 9 | 5 |
| 7 | ally-overclocked | rare | dailies 8 | 50 | 16 | 8 |
| 8 | enemy-maru | legendary | rank 12 | 23 | 3 | 1 |
| 9 | enemy-bigbang | epic | rank 18 | 45 | 8 | 2 |
| 10 | enemy-hunter-drone | common | kills 60 | 1 | 1 | 1 |
| 11 | weapon-horizon-rail | epic | runs 6 | 8 | 2 | 2 |
| 12 | weapon-temporal-lance | rare | kills 600 | 23 | 3 | 2 |
| 13 | vehicle-robotic-crab | rare | contracts 6 | 10 | 2 | 1 |
| 14 | region-mend-dome | epic | dailies 6 | 36 | 10 | 6 |
| 15 | region-yawa-zone | rare | runs 36 | 59 | 18 | 9 |
| 16 | moment-unbinding | epic | rescues 10 | 15 | 2 | 1 |
| 17 | moment-thaw | epic | dailies 4 | 22 | 8 | 4 |
| 18 | relic-echo-shadow | rare | runs 1 | 1 | 1 | 1 |
| | Set complete (day) | | | 64 | 22 | 10 |

- ✔ rolldown v1.3.4 Finished in 22.82 ms
- casual: 4 cards on day 1, set complete on day 64
- regular: 5 cards on day 1, set complete on day 22
- dedicated: 9 cards on day 1, set complete on day 10

Per-week rates behind the table: casual 4 runs, 160 kills, 3 contracts, 4 rescues, 1 Daily, about 1.3k XP; regular 13 runs, 1,040 kills, 20 contracts, 26 rescues, 3 Dailies, about 8.9k XP; dedicated 28 runs, 3,640 kills, 63 contracts, 112 rescues, 7 Dailies, about 45k XP. Rank is the fastest stat to grow (a regular player reaches rank 12 in about 3 days), so it gates only MARU (rank 12) and BIGBANG (rank 18). Contracts completed in a Daily Challenge do not count. Dailies count once a day, so the Daily rule cannot be rushed: it narrows the gap between a casual player (1 a week) and a dedicated one (7 a week) to about 1 to 7, where rescues, contracts and kills differ by about 1 to 28. Five cards use it: THE THAW (4), BRAWLER (5), MEND DOME (6), OVERCLOCKED (8) and PAKO (10), spread so a regular player gets one every few days.

To retune: edit the rows in `cards.ts`, run `npm run cards:pacing`, read the table, and keep `tests/cardPacing.test.ts` green (its bands are wide on purpose).

### Slab rewards (wired in, dormant until a real slab exists)

`src/core/economy/slabRewards.ts` lists cosmetic rewards for holding real graded slabs: SLAB HOLDER (1 card), CLEAR CASE echo (5),
CURATOR (10) and ARCHIVIST (all 18 of the pilot). The trigger is the count of different cards, never the grade, price or copies.
Titles and echo shadows only, player-side colours, under the emissive cap, no money wording.

The table is in `CATALOG` (`catalog.ts` builds its `kind: 'slab'` entries from `SLAB_REWARDS`, so the two cannot drift), and
`unlocked()`/`grantUnlocks()` in `shop.ts` read it the same way as every other earned cosmetic. What makes it dormant is
`EconomyState.slabCardIds`: a new, server-attested-only field (no client import or local save may ever set it; `sync.ts` clears
it on import exactly like `earn`/`season` owned items are stripped) that lists which cards the player holds a verified slab of.
It stays `[]` for every real player until a server route exists that can verify a slab claim and set it — which in turn needs
gates G-A and G-B in `docs/CARDS_ROUTE.md` answered first (Collector Crypt and a grader confirming they will take an original,
self-published set) and `cards/registry.json` to hold real rows. None of that exists yet. `tests/slabRewards.test.ts` checks
both halves: that a fresh or imported save can never reach a slab reward, and that the grant path works once `slabCardIds` is
(hypothetically) set, the same way the rest of the catalog is tested.


### Card wave 1 (cards 19 to 29)

Wave 1 adds eleven cards after the pilot (docs/CARDS_FOUNDRY.md). The CHRONICLER title still counts only cards 1 to 18
(`pilotUnlockedCount`), so it never moves for players who earned it, and the whole series bar reads `SERIES 1  n/29`.
Thresholds were set with `npm run cards:pacing`. Wave 1 is the long tail: none of it unlocks on the first day, and it leaves the
pilot's pace unchanged (pilot set on day 64 casual, 22 regular, 10 dedicated). The whole set takes about day 92, 30 and 14.
Hold the Line (14 Daily Challenges) is the last card, because a Daily counts once a day and cannot be rushed. The pacing profiles
are assumptions, not measurements.

# Relics: on-chain collectibles

Achievements as **Metaplex Core** assets in the *YAWA ZONE RELICS* collection, minted **free** to
the player's linked wallet. The server's authority key pays and signs; the player never approves a
transaction.

- **Catalog** (`src/core/economy/relics.ts`): FIRST LIGHT, CONTRACT BREAKER, DAILY RUNNER, TIME
  KEEPER, LEGION CAPTAIN, SEASON 1 VANGUARD, SEASON 1 LEGEND. Every condition reads the **server
  ledger's** state, so only the server decides what was earned.
- **Art and metadata:** `scripts/gen-relics.cjs` writes `public/relics/` (1024 × 1024 PNG cards,
  Metaplex JSON, the collection JSON, and the public page `/relics/`). Run it again after changing
  the catalog. The folder is left out of the Android and Playgama builds; the app loads the art
  from the site.
- **Server** (`netlify/lib/player/relics.ts`, chain client `relicChain.ts`):
  - mints only with a linked wallet, one of each per wallet and per player;
  - a site-wide daily cap (`RELICS_DAILY_CAP`, default 200), a per-mint lock, and nothing
    recorded when a mint fails;
  - routes `GET /api/relics/status`, `GET /api/player/relics`, `POST /api/player/relics/mint`.
- **Where it shows:** BOOK → RELICS (art, status, MINT, VIEW ON SOLANA).

## Setting up (owner)

1. **Devnet first** (default, `RELICS_NETWORK` unset). Fund the devnet authority
   `rHBdAkC32yayxzw8D1VJvi7o9MpREYYyzEEmwWjBJW6` at https://faucet.solana.com (1 SOL lasts
   hundreds of mints).
2. Store the authority sealed (with `KICK_CLIENT_SECRET`) and create the collection:
   `POST /api/relics/admin/setup?key=<owner key>` with `{ "secretKey": [64 numbers], "createCollection": true }`.
   The owner key is the diagnostics reader key; only its SHA-256 is in the repo.
3. `GET /api/relics/status` should then say `"ready": true`.
4. **Mainnet later:**
   - generate a new key and put it in `RELICS_AUTHORITY_SECRET` (environment only; the admin route
     refuses stored keys on mainnet);
   - set `RELICS_NETWORK=mainnet` and `SOLANA_RPC_URL` to a paid RPC;
   - fund the key, and run setup with `createCollection` only.

Checked: `tests/relics.server.test.ts` (4) with a fake chain covers:
- owner-only setup, the stored key sealed, and a stored key refused on mainnet;
- minting only what the ledger shows was earned, to the linked wallet, with no second mint per
  wallet or per player;
- the daily cap, and a failed mint not being recorded;
- metadata for every Relic.

The real chain client was run against devnet (it reads the authority and its balance). No mint has
been sent yet, because the authority has 0 SOL.
