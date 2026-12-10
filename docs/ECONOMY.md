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

This is a local ledger (E1). It is not tamper-proof: a player can edit local storage. Signed claims, a server ledger and rewarded-ad verification are P8 (E2) and need your decisions.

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
