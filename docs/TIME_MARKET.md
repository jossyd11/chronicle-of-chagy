# The Debt Exchange (the CHAGY Time Market)

MagicBlock Blitz entry, theme "Play the Market: Entertainment Finance". Web only (`/market.html`), Solana devnet. Story and naming: `docs/story-bible.md` ("The Debt Exchange", a proposal), spec in `.kiro/specs/time-market/`. All player-facing text is in `src/market/strings.ts`.

## What a player does
1. **Crack a Stasis Bubble** (0.02 SOL). MagicBlock VRF rolls a rarity (60 / 28 / 10 / 2%), then one of 19 Memories. The callback mints it as a Metaplex Core asset to the player's wallet.
2. **Outrun MARU.** Call MARU's signal (a live price) higher or lower in 30 s on SOL, BTC or ETH, priced by MagicBlock's real-time oracle and settled inside an Ephemeral Rollup. No stake, ever. A won call puts 10 more between CHAGY and MARU, a lost call takes 10 away, a tie changes nothing. The gap runs 0 to 100 from 50. At 100 the player escapes and earns a 0.007 SOL reward bubble. At 0 MARU catches CHAGY, the gap resets to 50 and nothing is taken.
3. **The Back Room.** List a Memory for SOL; another player buys it. The program holds the asset in between.

## MagicBlock pieces
| Piece | Where |
|---|---|
| VRF request (scoped identity) and callback | `open_cache`, `consume_cache` |
| Pricing oracle (Pyth Lazer feeds) | `onchain/programs/chagy-market/src/oracle.rs`, `src/market/feed.ts` |
| Ephemeral Rollup delegate and commit | `delegate_duel`, `commit_duel` |

## Deploy
The page runs in **practice mode** (real prices, local rolls, nothing recorded) until `VITE_MARKET_PROGRAM_ID` is set.

```
scripts/deploy-market.sh ~/.config/solana/id.json
```
Then set the printed `VITE_MARKET_PROGRAM_ID` in Netlify and redeploy. Optional: `VITE_SOLANA_RPC`, `VITE_ER_RPC` (default `devnet-eu`).

## Tests
- `cd onchain && cargo test`: odds and judging; rewrites `tests/fixtures/market-layout.json`.
- `npm test`: the client's rules, instruction layout against that fixture, relic art.

## Devnet run (TM-T2, 2026-12-10)
Program: `GuBMwuogGGUSsiwuesBkH7MFRqB64dW9fR6bBrynLeqL` (devnet, 426,776 bytes). Deploy: `2kMZ9xThvxrmKHju9sEwGTLfybfFk3vuyBWc1kKKov3QakxzPmcDmXoxVN4XhHcFbDhaRMnieFgxS3Rep1VXyqCq`.
Player A is `C4mvqJXSYYWkK4Jtd92kkoVB3FBvWHhHCBfgpRvQuqji`, buyer B is `E6cybH81KsQ1bNtyjqen7K3Qy5vWztw6Abtij6snGL49`. Every signature below was checked as `finalized` on its cluster.

| Flow | Cluster | Signature |
|---|---|---|
| crack (`open_cache`, VRF callback minted a Legendary Overclock Coil) | Solana | `4LEudWEmxTYAAZoNqcbfftPUfepgLEmqDtz9zxj5G4cEEUadRXaJJAeFfdTcnYSwNgomsMKEbNmGRgfiU8M2BzHA` |
| crack (second, Rare Slipstream Fin) | Solana | `49Yhy2ZJFkwXBgNLYWMo3GjAscMpe4CKrSuxmmHPzKhvv51rqxHig9bgGAwgsRJANDDtygSTAY9HvwCKvdpwM9RM` |
| delegate duel to the rollup | Solana | `5htEJtySFzNHjMRbGoPbNxoHgiNezcFoxgeSyE5Kf5P4VuUXoyRfyBAgh8UUkzjrP93Kf3pwbTJUpmGVkEd1Gip8` |
| call: `open_call` (SOL feed, up) | Rollup | `2Dm39x2RNy5qPwi7MUuiLn9kRGLjLtAvGWybqsFtVDPTk5h3ZPQbtVy5t23D8WeT6RjLz59XbUxTgQwRaUwpbgQU` |
| call: `settle_call` (win) | Rollup | `2dHfBkYnrbvMHQQyoQZFhm1METd3jhEud5ddi7Vpkkc4L8eYikKZVhSRqw5kKuMdoWKds6KLd7BoKVFCzf68mwqf` |
| commit (after 1 win; Solana copy then showed 1 win) | Rollup | `2AcDLpsmmzDDSey8ZRo4sJXYoZxiRmrEX2DjcRYdW8iD9Canj1GejmbDEbUbobdqugqrhThFLBdEU7uVp5RWCCZo` |
| commit (after the 3-win streak, `rewards = 1`) | Rollup | `459EwUTrqDHp6QMMP3exW6R4KrFeCqnoaCbtathv8kUUG6MDCKQfQDNU2e7GZYmxsxURhbWgc6X4YF3TPsahZoDq` |
| reward (`open_reward_cache`, minted a Rare Nova Shard) | Solana | `3mw8eQPdv2WvAgNt5aQbKUyC8jLVHz6iAiHkV2LzUXP1z1wDZDybNwmpJSrjcyUXaXCGK9vFHVADHvFBkoSNdBcU` |
| list (A lists the Legendary for 0.01 SOL) | Solana | `59Zp6bbwYdTN7NPDhWMGfxELdVZcZfqEQtn87ztpxGLH3aakjD28xG8YfwhkEnZXpuJuGyd9vVx2rw7SCGZAjMX7` |
| buy (B buys it; owner afterwards is B) | Solana | `5UvkNgCrsMytfZqCEvXv8eQVkWy9pfd8TnNVxbBcpCd4XH6Zzsd6x1knsmzoJJVEaQqV4Jp39bSyHDdWQaummGzc` |
| list (A lists the Rare) | Solana | `5Qf7MiwnBpEvFrQtkLUuuCE85z8SyFwQA3TPbrJCJyxwijLnE9wbd358woR2RteTSnyr4scKqK7FTnk6e32g5qRe` |
| cancel (the Rare returns to A) | Solana | `5PCJFTGCCmxya7PAyBXJ1jmAkntUFGYL6GDKud7P2iNwGcYYSpXeCm91Ye2UGrg8AvTDEZtJgPsg9gGuJ4518paa` |

The streak reward took 10 calls in total (7 W / 3 L). Calls were driven by a script that reuses `src/market/chain.ts`, not through the page.

Observed while testing:
- `getProgramAccounts` reads on the public devnet RPC can lag a few seconds behind a confirmed transaction. Right after `list`, `fetchListings()` returned nothing and, after `cancel`, `fetchRelics(owner)` returned nothing, although the accounts were correct. The listing showed up on retry. The UI should retry or poll rather than trust the first read.
- The market page itself (wallet, UI, the 5 s settle timing in a browser) is **not** tested here, only the program and client instructions.
- `scripts/deploy-market.sh` expects the build in `onchain/target/deploy`. It fails if `CARGO_TARGET_DIR` points elsewhere.

## Known limits
- A player picks the moment inside the 5 s settle window, a small edge. Settle with a crank before any call carries value.
- The treasury has no withdraw instruction; leftover cache fees stay in it.
- Guest wallets are devnet keys kept in the browser. No Mobile Wallet Adapter yet.
- Relics are cosmetic collectibles; they change no gameplay stats (`docs/MASTER_PLAN.md`).
- Real-money cache sales and price calls may count as gambling in some places. Get advice before mainnet.

## Memories on chain (TM-T4, 2026-12-10)
`consume_cache` now mints one of the 19 Memories (`rules::roll_memory`) instead of a relic kind. The asset name is the Memory name, its URI is `relics/<set>-<slug>.json` (`relics/the-knot.json` for the Legendary), and its attributes are `set` and `rarity`. The program was upgraded in place at the same address (`solana program deploy`, signature `5GcSPM9gN9MLG2ZpemeYXBYo7QeBz491eSa82AATBKkJh8mH54hXz8hUfPyYjZ7L6H2uZUuivfGVrwBigZoMrPk7`, 431,000 bytes).

Re-run of the crack flow, all `finalized` on devnet:

| Memory minted | Signature |
|---|---|
| Lab Ablaze (Rare) | `rVkW8byJNMq5DP2wUbtnCKmxQkF5UizSPN13QdxConzt3F8M2G5bzFdn34ci5QEw84eAVceMcEdhRLV3YAbFQzx` |
| The Thaw (Epic) | `BvtHsY11GEjBA3npNmQZf6ZJNqhRUR31KBmJPqoeGJuUJK5MgakQMWJSJAHLqBdFtEmif6S5MYvxfzALVtkT1bn` |
| The Open Cage (Rare) | `2XRRxQkxvbMyyrjnNhQbFrmcRNj7bgDoahkDohbM8WwaJqHKUxuxWqDiMEXcjSpN3v17RAKk54xUpZgUY4NhhSiM` |
| Bad Spa (Common) | `tNK1TgS2DEfVdc1hRS1W4nvKjLvfUMh7heWBB7azNGgVboVVhgZKrXKXjUrGaDUqSMHpTpydQXsxfU4xJ8syfje` |

- Only the crack flow was re-run after the upgrade. List, buy, cancel, calls and commit did not change.
- Metadata URLs point at the Netlify site, so the art resolves only after the site is deployed with these files. The relics minted in the TM-T2 run above point to files that no longer exist, which is fine on devnet.
- The one-line descriptions in each metadata file are drafts for the owner to approve (`scripts/gen-relics.mjs`).

## The scene and the first visit (TM-T6, 2026-12-10)
`market.html` is one scene: the unfinished Mend Dome behind three stations (Stasis Bubbles with PAKO, Outrun MARU with MARU's silhouette, the Back Room with the Squirrel). From 720 px wide all three show; on phones one shows at a time with a bottom tab bar. The wallet is one chip in the top strip; its buttons open below it. The day streak and Dome fill belong in that strip too, but they come with TM-T10 and TM-T11, so the strip has no placeholders for them.

First visit (`<html class="first">`, see `src/market/visit.ts`):
- Only the Stasis Bubble station shows, with one floating bubble. No wallet chip, tab bar, other stations, SOL or chain words. No wallet or storage key exists yet; the guest wallet is created only when the player taps "Keep the next one".
- Tapping the bubble is a practice roll, labelled "Practice roll: this one is not kept." With the program deployed, "Keep the next one" then creates the guest wallet, asks for a devnet airdrop and opens the full scene. In practice mode (no program) the full scene opens after the first roll.
- Returning visitors (a stored guest wallet when the program is deployed, or a stored flag in practice mode) skip all of this.

Checked in headless Chromium against the build with the program ID set, at 390x844 and 1200x900: the visible first-visit text had no chain words, `localStorage` stayed empty until "Keep the next one", then the guest key and the seen flag were written, and the tab bar switched stations. No horizontal scroll at 390 px.

Known limits:
- **A new player's wallet starts with 0 SOL.** The devnet RPC faucet is closed right now (HTTP 410), so the airdrop in "Keep the next one" fails and the player has to fund the address (copied to the clipboard) from faucet.solana.com. A first real crack therefore needs outside help until a rent-only daily bubble or a sponsored first crack exists. This is a product decision for the owner.
- The practice roll's Memory art loads from `relics/`, which is fine, but the floating bubble is still the placeholder CSS shape. The crack sequence (hold, pending, shatter, reveal) is TM-T7.
- In headless Chromium the arrows (← ▲ ▼) show as empty boxes: Orbitron has no arrow glyphs and the sandbox has no fallback font. Real devices fall back to a system font. Not verified on a phone.

## The crack sequence (TM-T7, 2026-12-10)
Hold the bubble or the button to charge (700 ms, six haptic ticks, six rising sound ticks). At full charge the bubble cracks and the roll starts: a new crack every 500 ms while it is pending (at least 700 ms, so the cracks are seen). When the result exists: 120 ms freeze, a 450 ms shatter, then the Memory rises with its rarity's light and chime, tagged NEW or DUPLICATE. A tap is enough on the first visit. Space and Enter hold too. Releasing early cancels and nothing is sent.

- State machine: `src/core/market/crackSequence.ts` (pure). It cannot leave `pending` without a result (TM-R15), checked by a property test over random event sequences.
- Page: `src/market/crack.ts` and `crack.css`. Sounds: `src/audio/bubbleAudio.ts` (procedural, with the game's half-second echo). All motion is CSS.
- Sound follows the game's setting: `chagy.muted` is read at every sound, so muting in the game silences the page at once (checked, no reload).
- Reduced motion: shakes, the flash, flying shards and the pop become fades. Haptics are unchanged.

Measured in headless Chromium on the practice build (1200x900), not on a phone:

| What | Result |
|---|---|
| Press to first motion, sound and haptic | 3.8, 2.3 and 3.7 ms (TM-R14 asks for 100 ms) |
| Hold 900 ms, release | charging to 690 ms, pending from 700 ms, freeze 134 ms, shatter 450 ms, reveal at about 1.98 s |
| Release after 350 ms | back to idle, nothing pending, no reveal |
| Muted in the game | 0 oscillators and 0 noise sources through the whole sequence |
| The crack button after a reveal | does not move (874 to 874 at 1200 px, 968 to 968 at 390 px) |
| Console messages | none |

On chain, through the page, with the program deployed: holding the button signed `4jqNCwHGn7ZYDjMzYzssriWvEmPR3gubHk1GW6JcDG97JAR4MjYK9foSia5NYDnWMSdwisXaWcDJhfnN4V34SLC7` (`open_cache`). The VRF callback `2DeepLJn2wHFtqD9e3T1UunGePbUuBwGCMgW6oZ7jnJVBMxTkw2fJW5sEVNFcigQt8x7KsoTgkpCjYAGCuUQVDhQ` minted Bad Spa (log: `memory ... singularity-bad-spa common`), and that is what the page revealed, after 1.7 s of pending and not before. The oracle then sent a second fulfilment that failed (`43dvHY2aDf...`, fee payer `vrfkfM4...`, error from the VRF program: the request was already fulfilled). That duplicate belongs to the oracle, not to our program.

Known limits:
- The cost button sits at the bottom of a 900 px screen (bottom edge 897 px). On phones it can be under the fold; the bubble itself is the main control.
- The sounds and the haptics are untested on a phone, and the sound is untested by ear. Only the sound calls were measured.
- Practice rolls on a returning visit label NEW and DUPLICATE from this visit only. On chain, they use the Memories seen at the last refresh.

## Outrun MARU: the gap (TM-T8, 2026-12-10)
Rules, pure, in `src/core/market/chase.ts` and mirrored in `rules.rs` (`apply_gap`): start 50, win +10, loss -10, tie 0, reaching 100 is an escape (one reward bubble, gap back to 50), reaching 0 is a catch (gap back to 50, nothing taken). Rules and `Duel` account bytes are checked against fixtures that `cargo test` writes (`market-chase.json`: all 101 gaps x 3 outcomes, and a serialized `Duel`).

- **Program:** `Duel.gap: u8` added (set to 50 in `init_duel`); the "every third win" rule and `STREAK_PER_REWARD` are gone; `rewards` now counts escapes. The upgrade changes the `Duel` layout by one byte, so a `Duel` account created before it no longer decodes. The earlier test wallet's record (TM-T2) is one of these. No real player is affected.
- **No stake (TM-R8):** `open_call` and `settle_call` take a non-writable signer and no system program, so they cannot move lamports. A test reads that from the layout fixture.
- **The Hunted** now ranks by gap (furthest ahead), then best streak.
- **Reward bubble button** shows only while the program would accept it (rewards earned > redeemed).
- **View:** `src/market/chaseView.ts`. The price line is the ground. CHAGY (sprite rendered from `chagy.glb`) runs on the left with the Echo Shadow half a second behind, MARU's silhouette closes in from the right. A win makes CHAGY surge, a loss makes MARU lunge, the last five seconds of a call have a heartbeat (sound follows the game's mute flag; a red vignette fades in and out). An escape or catch sends MARU to the end of the range and back to 50, with a line of text. Reduced motion: no bobbing, lunging or pulsing, positions change at once.

On chain, devnet, wallet `E6cybH81KsQ1bNtyjqen7K3Qy5vWztw6Abtij6snGL49`, program upgraded with `2kjfy6sG4wYAXdN3EawrSYL6xQgRDdqgEe3k9kpYqvmwErmDEqhRPw9LWqJHaf92APWdiQtXGGBXE8fxfQ2SdaSo`. All finalized.

| What | Signature |
|---|---|
| `init_duel` + `delegate_duel` (gap read back as 50) | `4DB7Cgzm1DuAhve2pfAv7aVMPF2EskZuKeRFBteSWoYPgkhwxCVybgjyKX45t8yymTmSGCweqQxpeJgQrVkUZq6G` |
| Caught: five calls left to expire (a late settle is a loss) took the gap 50, 40, 30, 20, 10, then 50. Fifth call, `open_call` | `5tSTRmzMPAaLov7CnsQxKNQmR16pys3hGSduFynbxDyeLVqsLbq9V8m6dq9NN6JYFgRRhmKHop1L9jzteK2b5c49` |
| Caught: fifth call, `settle_call` (rewards stayed 0) | `2roJS8NQFzuVZH3AeauLDUihrvwPpWJXCZyApSCxecRoaqVcD8dqTj5UGUyS17tpgTCjjjJEiu8i9U7YwawENS2q` |
| Escaped: `open_call` at gap 90 | `N4WGDzuMtYAUXpPYZTj1Cz6iVZWwHb6kMZc9Ar7zSPFpMjfbjp1qWJ1egDk5E3BSU3XFhNUTiQ3LJDHdhytG7fD` |
| Escaped: `settle_call`, a win: gap back to 50, `rewards` 0 to 1 | `5AQ2WZMoCnWPYKZJYEifppSR5iiPdbj1vkBAcNMVDAh8bMhryUYE1isMHGrGGxnVjsmGKTwjjZxdE97p7LbLrNdK` |
| `commit_duel` (rollup to Solana) | `2UScRugxXGCi4G1rxLaDmZdnTuKL4hB2vuofvAS1jz3iwkij7itqfFRGTAPVjey8RCXPH62N5U6ACouMVzJE8HzP` |
| `open_reward_cache` redeemed the reward bubble: What Was In The Garage, `free_used` 1 | `iBRwmwdW18humcePpXtXEdTXyLcgkD3Tw6FZYnYSM9t5zPoXPL5wFkJnU3HHZQyCpBHghkGsUpAkXAHDPuC1fE9` |

Over about 60 calls the gap moved by exactly 10 each time (a tie never moved it). The escape took 17 calls in its last run because wins are close to a coin flip: settling at a favourable price inside the 5 s window gave no measurable edge, since the transaction lands after the price read. The window is still a known limit (below).

Browser check (headless Chromium, practice build, a fake clock and a controlled price feed so five wins and five losses run in seconds): the gap went 60, 70, 80, 90, then 50 with "You outran MARU...", and 40, 30, 20, 10, then 50 with "MARU caught you. Nothing is taken...". No console messages or error toasts. In practice mode the escape line says "In the real chase this earns a reward bubble", since practice grants nothing.

Not checked: the chase view under reduced motion, on a phone, or against a real call through the page (the on-chain calls above went through a script). The heartbeat sound was not heard, only its calls and the vignette were seen.

## Sets, story cards and "sell spare" (TM-T9, 2026-12-10)
- **Set progress.** `src/core/market/sets.ts` (pure, tested incl. property tests): each set has six slots in table order (3 Commons, 2 Rares, the Epic); a Memory counts once however many copies are held; `completedBy(before, file)` says which set a new Memory completes. The Back Room shows "Your sets": one row per set with its slots filled by art, and the Knot as a seventh row. On the reveal, a NEW Memory shows "THE LAB 3/6" with one tick per slot, the new one lit. Duplicates show no progress line.
- **Story cards.** Finishing a set plays a three-panel card (native `<dialog>`: Escape closes it, focus stays inside). Each panel uses the art of one of the set's Memories and one line from `STORY` in `src/market/strings.ts`. All nine lines are drafts, listed in the story bible proposal for the owner, and a test keeps the two in sync. A finished set can replay its card from its row. The reward (a colour kind and a title: MAD SCIENTIST, CAGE BREAKER, EXPENSIVE CHRISTMAS; the Knot: OWED AND PAID) is named on the last panel. **It cannot be worn yet**: the game link is TM-T12 and the card says so. TM-R5 (unlock in the Collection Book) is therefore not done.
- **Sell spare.** For a Memory held more than once, all copies but one are marked SPARE (the kept copy is the lowest address). A spare has a one-tap "SELL SPARE · 0.01 SOL" button that lists it at a fixed price by rarity (0.01, 0.03, 0.1, 0.5 SOL on devnet).
- **Stale reads.** After list, buy, cancel or sell the Back Room now reads again at +2.5 s and +6 s, because the public RPC can lag a few seconds. Withdrawing a listing showed up in the page after 3.5 s.

On chain (devnet) through the page, as wallet `E6cy...GL49` (finalized): holding two Bad Spa (bought from the other test wallet, `2goqxf2kfKujYMS4J8DFEi2JzvD4t293HziCM4S1xFCKCTpnxRyLkjNEetcTz1V7N1qDpwf5BLuuBsW5JqPszzWi`), the page showed The Singularity 1/6, The Garage 1/6 (What Was In The Garage in slot 3), one Bad Spa marked SPARE, and "SELL SPARE · 0.01 SOL". Tapping it sent `ListRelic` (`63dNpxW7nRXViTSUpANXJpg3EgBsw1GxF6EN8VSaAT2oQYEr7twyEpXsd1EnHkoxeXS58J3y7P7zbcaYG1Tq5ns5`) and the listing was on chain at 0.01 SOL. Withdrawing it sent `CancelListing` (`4bLUxfr3P8CZGwH37oyRGD2YEJ5111UNmmZbuPBFj6k6mfGEEUbaUMH2nFVaUcm79RMFqdwCzBsPEe8kx1JHPTWw`) and the spare came back.

Practice build, headless Chromium, with the random bytes forced to roll the Lab set (three Commons, one repeat, two Rares, the Epic): NEW with 1/6 to 6/6 and the right tick lit, DUPLICATE with no progress line for the repeat, the card opened after the sixth Memory with three panels, the reward line only on the last (in practice: "Practice: nothing here is kept."), and it closed. No console messages.

Not checked: the story card on a phone, reduced motion for the card and the ticks (the CSS has fade-only twins), the card for the Singularity and the Garage sets, and a real completed set on chain (it needs 6 distinct Memories of one set in a wallet).

## Coming back: daily bubble, day streak, paid cap, dry-spell guarantee (TM-T10, 2026-12-10)
Rules are pure in `src/core/market/days.ts` and `memories.ts` and mirrored in `rules.rs` and `days.rs`. `cargo test` writes `market-days.json` (timestamps around every UTC midnight and Monday, and 50 random 30-day streak runs), pity vectors in `market-memories.json`, and `Hunter` and `Duel` account bytes in `market-chase.json`. The TypeScript replays all of them.

- **Daily bubble (TM-R4):** `open_daily_cache` charges the rent of the Memory only (0.003 SOL) and works once per UTC day (`Hunter.free_day`). It is not a paid crack, so it does not use up the cap. A second try in a day is refused with `DailyUsed` (`0x177a`).
- **Paid cap (TM-R13):** `open_cache` and `open_reward_cache` count towards 10 a day (`paid_day`, `paid_today`); the eleventh is refused with `DailyCap` (`0x177b`). The page says so before anything is signed. A new UTC day starts the count at 0.
- **Dry-spell guarantee (TM-R3):** `Hunter.dry` counts Commons in a row. At 20 the next bubble is Rare or better, drawn 28 : 10 : 2 over Rare, Epic and Legendary. The page shows "20 Commons in a row guarantee a Rare or better. Yours so far: N." and says when the next one is guaranteed.
- **Day streak (TM-R10):** a day counts when a call settles on it (`Duel.day`, `day_streak`, `grace_week`). Each new day adds one. Missing exactly one day keeps the streak if that week's free day is unused (weeks start on Monday, and the missed day decides which week); missing two days, or a second one in the same week, starts over at 1. The streak shows as a chip in the top strip once it exists, with a tooltip saying whether this week's free day is still free.
- **Daily Signal (TM-R9):** one feed per UTC date (`dailySignal(day)`: SOL, BTC, ETH in turn). The page opens on it, tags it TODAY, and says it changes at 00:00 UTC. It only features a feed: no feed scores differently and the streak does not need it. It is client-side only.

On chain, devnet, fresh wallet `BRcLqghrBvqL1vbrNXYKh9RGXMdQffsDMhzN1KmCqHje`, program upgraded with `34CinzzyjEFo2ZW6A3pr9TqzBTP4rMnGkVxQwmfVPNfQDrwyMMRsLNwKusxuszkvG1GDqxuuCUMZDzr99ZTrfWy4` (436,608 bytes). Day 20797 is 2026-12-10. All finalized.

| What | Result | Signature |
|---|---|---|
| Daily bubble | minted The Switch; `free_day` 20797; `paid_today` stayed 0 | `2V3Uqvur7ddXB4mN5XJphGTARpz2efMWNdwdMCbKX5W1mETJ6qLMwaVfET8UtNA9nKc1S3i9jRTY3cvcZt1pDrxa` |
| Daily bubble again, same day | refused, `0x177a` | (not sent) |
| Paid bubble 1 of 10 | `paid_today` 1 | `wwEAVK1Ppeiqs7d1MhYstw2Pzb8LkDnsqnYMTwovonNcnRWwwhNPFwc7W9PSFQy9JYbc2Ut6snFEQdcZypFFaqD` |
| Paid bubble 10 of 10 | `paid_today` 10 | `32FVA7zvXftwWFL76WfJG8BscSv4ow6KG4NWGxdbtGctTJXXcmDzGTjfZeQGtgA3a31WaGgjE9za1XdMtsb2NZum` |
| An eleventh paid bubble | refused, `0x177b` | (not sent) |
| Day streak: first call settled | `day` 20797, `day_streak` 1 | `46X5v1UtZTYoU4hm8PJGAYmZuYKQzA4xKyidSLoZaEnMRpK27FfsuJX3LASy92d2sLEx1HMjHhpcCtW2QuJXNBwM` |
| Day streak: a second call the same day | still 1 | `4vFuChS7MZN4WYgCeL7T52kj1HPfVDepJGsKsRZWvyAVWTaHHFVtUni5cP9q3Q2Fj7jsHxb36tWDfoUnJX9xQveb` |

The on-chain `dry` counter followed the minted rarities across the ten paid bubbles (it rose on each Common and went to 0 on each Rare).

Through the page, on the live build: wallet at the cap showed "Paid bubbles today: 10 of 10", the pity line, the daily-used note, "DAY STREAK 1" with its tooltip, and BTC as today's signal; holding the paid bubble then raised the cap message and signed nothing. A fresh wallet showed "HOLD · DAILY BUBBLE · 0.003 SOL"; holding it minted Bad Spa on chain, and the button hid with the daily-used note.

Also fixed on the way:
- A `Duel` account left from an older layout made the whole Hunted list fail to load (a "Could not load onchain data" toast). Records that cannot be read are now skipped.
- A failed read is tried once more after 3 s before the player is told. Reading `Hunter` and `Duel` is shared and not repeated for the same event.
- The program layouts changed twice since TM-T2 (`Duel` for the gap, then for days; `Hunter` for the limits), so earlier test accounts no longer decode.

Not tested on chain: a streak across two real days, the free missed day, and the guaranteed Rare after 20 Commons. None can be waited for or forced on devnet, so they rest on the pure rules, the Rust unit tests and the parity vectors. Also untested: the page on a phone, and the page across a UTC midnight.

## Mend the Dome (TM-T11, 2026-12-10)
A weekly goal that everyone's calls fill together (TM-R11).
- **Counting:** every settled call adds one to `Duel.week_calls` for the UTC week it was settled in (`Duel.week`); the count starts again when the week changes, Monday 00:00 UTC (`days::count_call`, mirrored in `core/market/days.ts`, with 40 random runs as parity vectors). A call left to expire and settled as a loss counts too.
- **The total:** `core/market/dome.ts` adds up `week_calls` over every player whose `week` is the current week. It reads each player's own record (the rollup copy while delegated, else the Solana one) and needs no shared account to write to. The first copy listed wins, so a player is counted once. A record from an earlier week counts for nothing, so the Dome empties by itself on Monday.
- **The goal:** `DOME_WEEKLY_GOAL = 500` calls, a placeholder for the owner to tune. Reaching it shows "The Dome is mended for this week." and nothing else: no reward, no timer.
- **On the page:** a "DOME 3/500" chip in the top strip with a fill bar and a tooltip ("Everyone's calls mend the Dome. It starts again every Monday at 00:00 UTC."), the dome backdrop brightening a little as it fills, and "Your calls this week: N." under the chase. It refreshes once a minute while the page is visible, and 3 s and 7 s after a call.
- **Reads:** The Hunted and the Dome share one read of all records (rollup and Solana), kept for 20 s. Records in an older layout are skipped.

On chain, devnet, program upgraded with `5i1kbcseGfFzrWVa5DiYHAUjKV5cUn5agaX51cDTzMg38Gw6fz8fexnPomfv9ovWJkNW5g6XqytacejrKUKAxRLo` (436,488 bytes). Two fresh wallets played at the same time in week 2971 (the current week): E made 2 calls (`week_calls` 1, then 2; settle `2mBMuoRzx9yMAdFp...`, `4tUYiAFC6XEVKj6i...`), F made 1 (`4DTK9tTgxwgiVB7J...`). Loaded as E and as F, the page showed the same "DOME 3/500" (fill 0.6%), "Your calls this week: 2." and "1.", and The Hunted listed both players.

Fixed on the way: the page's first load repeated every read three times, which with a second page open made the public RPC answer 429 and web3.js log a stream of console errors. Repeat reads now follow actions only; a page load makes 6 requests to the Solana RPC (measured twice in a row: no 429s, no console messages).

- **Layout:** `Duel` grew by 8 bytes again. Earlier test accounts, including wallet C from TM-T10, no longer decode and are skipped. No further `Duel` or `Hunter` change is planned in the spec's remaining tasks.
- **Not tested:** the Monday rollover on chain (it rests on the parity vectors), a Dome with many players, the page on a phone. There is no per-player cap, as the requirement says everyone's total: one player making 500 calls (about four and a half hours at 30 s each) could fill it alone, and several wallets would fill it faster. It is a goal, not a reward, so nothing is gained by it.

## Game link (TM-T12, 2026-12-10)
The market page and the game are two pages on one origin and talk through `localStorage` only. Web only: Android and Playgama builds have no market, and there the 7 reward items stay out of the shop and the Collection Book unless already owned.

**Keys**
- `chagy.memories` `{v:1,files:[...]}`: the market writes the Memories the wallet owns. The game reads it at boot, on `storage` events, and when the tab becomes visible.
- `chagy.fragments` `{balance,day,earnedToday}`: the game writes run fragments (1 per run, 2 on a win, 6 a day, counted from the `chagy:run-start` and `chagy:run-end` window events; a revived run counts once). The market spends them.
- `chagy.market.state`: facts the title button reads (`at`, `freeDay`, `fragmentDay`, `rewardsLeft`, `gap`, `played`). The label is worked out when read, so "BUBBLE READY" appears at 00:00 UTC without the market open.

**Set rewards** (cosmetic or title only; granted through the economy source `{ kind: 'memory', set }`; added to `owned`, never equipped, never taken away, saved at once). Names and colours are the agent's picks, for the owner to approve.
| Set | Reward |
|---|---|
| Lab | `visor.prototype` PROTOTYPE BLUE, `title.scientist` MAD SCIENTIST |
| Singularity | `echo.neural` NEURAL MAGENTA, `title.cage` CAGE BREAKER |
| Garage | `echo.stasis` STASIS LIME, `title.christmas` EXPENSIVE CHRISTMAS |
| Knot | `title.owed` OWED AND PAID |

Tests show a grant changes no shards, Time Debt, Daily score or payout (the isolation tests fail if `grantMemoryRewards` also adds shards).

**Fragment bubble:** 6 fragments buy one rent-only bubble through the new `open_fragment_cache`, limited on chain to 1 per UTC day (`Hunter.fragment_day`, error `FragmentUsed` `0x177c`). The fragment count itself is client-trusted, so the day limit is the bound. It does not count towards the paid cap.

**On chain** (devnet, program upgraded with `5PMCBvEAPscVLg3ivrQK4USp7T8Wj8rezuSrY6fTRjRHao1UY66jb1ytHcTZBk92Uj2fdKm5hwD4pBiDHtj1odWv`, 438,656 bytes): wallet G `open_fragment_cache` minted Christmas Eve (`3ytAr7NvNVPBUxjSrEdLUasJmRMkWza52HytAhcL41LMaa6VjYBus9LjYdNrffLAgv6X857AaHT2ngRN9LkEztGZ`); a second try the same day was refused `0x177c`; the daily bubble still worked (`6SUxjoxuyWn38dJaxHt1H7WsemR5cdHbv7DqXkj1HY2WM5F3uU79J8nGB5uBpyTo7XfXEGqbzd5d2wH6k1VdvJU`). Through the page, wallet H with 6 fragments minted The Thaw; fragments went to 0 and the button hid.

**In the game (browser):** title link showed "BUBBLE READY", "MARU IS 20 BEHIND" and the plain name; fragments counted 1, 3, 5 and capped at 6; the Collection Book showed the finished Lab's two items owned and the rest as "???", and a storage event granted the Singularity items live. Console: only headless WebGL performance warnings.

**Not tested:** a phone, a real run's `chagy:run-end` (events were simulated), reduced motion, an Android or Playgama visual check, fragments in practice mode. Title facts are written by the client and not verified. `Hunter` grew by 4 bytes, so older test accounts no longer decode.

## Race an Echo (TM-T13, 2026-12-10)
Pick a player in The Hunted and run against their gap. Client only: nothing is sent to the chain, nothing is staked or awarded, and Time Debt is not touched.
- **Pick:** each row of The Hunted (except your own) has a RACE button. The pick is one wallet address, saved in this browser as `chagy.market.echo` (`{v:1,owner}`, checked when read). STOP RACING or pressing RACING again clears it.
- **Panel:** a line ("You are 10 ahead of 829z…tHKW's Echo." / "behind" / "level") and a 0 to 100 track with a YOU marker and an ECHO marker. Cyan markers only, no MARU red. It follows your gap after each call and the Hunted list refresh. If the picked player has no readable record, it says so.
- **"Their best gap":** the chain keeps one gap per player, the one they hold now, so the Echo is that gap as last read (shared read, up to 20 s old). A true best would need a new `Duel` field, which the spec said it would not need; not added.
- **Code:** `core/market/echoRace.ts` (pure; imports only the gap constants, checked by a test) and `market/echoRace.ts` (page). Tests in `tests/echoRace.test.ts`.
- **Browser (live build, devnet, wallets E and F):** the panel was hidden with no pick; picking F from E's page showed "You are 10 ahead", markers at 70% and 60%, RACING on that row; the pick survived a reload; STOP removed it and the stored value. The row buttons follow a pick and a stop. At 390 px the panel fits without sideways scroll. No console errors or warnings.
- **Not tested:** a call made while racing (the line follows the same `showRecord` path), a picked player who left the list, a real phone, reduced motion. The Echo moves only when the Hunted list is read again.

## Ship pass (TM-T14, 2026-12-10): partly done
Two parts of the task need a person and a device and are NOT done: a pass on a real phone, and recording the 60 s demo. What could be done from the sandbox is below, with a script for the person who records.

### First visit timing (target: first reveal under 15 s)
Practice build, headless Chromium with a 390x844 touch viewport, files served from disk (no network delay), real tap through the touchscreen:
| | page ready to tap | tap to reveal | total |
|---|---|---|---|
| normal CPU | 0.10 s | 1.32 s | 1.4 s |
| CPU 4x slower | 0.32 s | 1.39 s | 1.7 s |

The first-visit page asks for 20 files, 212 KB gzipped (budget 600 KB before art). On a 4G phone at 1.6 Mbit/s that is about 1.1 s of transfer plus connection setup; I did not measure a real network. The tap-to-reveal time is mostly the crack animation (`MIN_PENDING_MS` 700 ms, a 120 ms freeze, the shatter). The remaining time to 15 s is the player reading the page. No overflow at 390 px, no console errors or warnings.

### TM-R12 review, line by line
"No fake near-misses, invented countdowns or scarcity, or prompts to buy right after a loss."
- **Near-misses:** the crack animation reads only the sequence state, never the rarity; the rarity is read only inside `showReveal`, after the result exists. Cracks show for at least 0.7 s even in practice rolls, labelled "Practice roll". Nothing hints at a rarer result than the one rolled.
- **Countdowns:** the only timers are the 30 s call (the real settle time, `live.endsAt`) with a heartbeat in its last 5 s, and notes that give a real reset ("00:00 UTC", "every Monday at 00:00 UTC"). There is no random timer.
- **Scarcity:** the figures shown are the program's own: paid bubbles used of 10, Commons since the last Rare, fragments of 6, the Dome count of its weekly goal (the goal is a placeholder and nothing is lost by missing it). Nothing says "limited", "last" or "only N left".
- **After a loss:** a lost call plays MARU's lunge and a line ("He came for you."). Being caught says "Nothing is taken." No bubble, price or buy button changes, appears or moves after a loss. One soft spot for the owner: "Run again." in MARU's caught line and "The chase starts again." invite another call, not a purchase.
- **Desktop layout:** the bubble buttons are on screen next to the chase, as they always are. They do not react to a loss.
- `tests/noPressure.test.ts` keeps this from regressing: banned wording across every string, no buying words in the loss lines, `calls.ts` never references bubbles or caches, the call timer comes from the real end time, and the crack code reads rarity only after the result.

### Not checked
- A real phone: touch feel, haptics, sound, safe-area insets, the bottom tab bar over a keyboard.
- In the headless browser the arrows in "← PLAY THE GAME" and "▲ HIGHER" draw as boxes, because the headless fonts have no fallback glyph. A phone's system font should draw them; please look on a real one.
- First visit over a real network, and with the live program (guest wallet creation happens at "Keep the next one", after the first reveal).

### 60 s demo script (for the person recording; phone, screen recording with sound)
1. 0:00 Open the market page fresh. One bubble floats. Say nothing; let the title and lead line show (3 s).
2. 0:03 Tap the bubble. Let it crack and show the Memory and its one-line story (8 s).
3. 0:12 Tap "KEEP THE NEXT ONE", hold to crack; the Memory rises with its rarity's light (12 s).
4. 0:25 Back Room tab: the set grid ticking forward, then a duplicate and "sell spare" (8 s).
5. 0:33 Outrun tab: pick HIGHER, watch the 30 s chase with the price line and the Echo Shadow; speed up the middle in the edit (15 s on screen).
6. 0:48 Result, then The Hunted and RACE on another player's row (6 s).
7. 0:54 Open the game's title screen: "BUBBLE READY" on the link and the Collection Book with a set reward (6 s).
Keep every claim true: devnet, test money, cosmetics only. Do not film a loss followed by the bubbles.

## Your log (TM-T15, 2026-12-10)
Privacy-respecting counters: local only. No backend was approved, so nothing is sent anywhere.
- **What is kept** (`chagy.market.stats` in this browser, `core/market/stats.ts`): bubbles cracked, practice bubbles, calls made, practice calls, days visited, and three UTC day numbers (first day, last day, count of days). No wallet address, no id, no time of day. Counts stop at 1,000,000; bad stored values read as empty.
- **When:** a bubble counts when its reveal shows; a call counts when it settles (a stale call that is thrown out does not count); a day counts once per UTC day when the page opens, and a clock that goes backwards changes nothing. Practice and real are counted apart.
- **Shown to the player:** "YOUR LOG" in the Back Room, with the line "Counts kept in this browser only. They are never sent anywhere." and a CLEAR MY LOG button (clearing keeps today as one day).
- **Not used by anything:** the game does not import or read it (a test checks this). It sets no reward, title or streak.
- **Tests** (`tests/stats.test.ts`, 6): counting, day rules, a round trip over random inputs, clamping, exactly 8 fields, and a static check that the log code has no network, wallet or chain calls.
- **Browser (practice build):** a first practice bubble gave practice 1, days 1; a reload kept it; CLEAR zeroed the counts; a practice call settled (WIN) and gave practice calls 1. The only hosts the page contacted were its own and the MagicBlock devnet endpoint it already used for the price feed. No console errors or warnings.
- **Not tested:** a real (on-chain) crack and call raising the real counters (the same hooks run, the flag is the only difference), the log on a phone.
- **If a backend is wanted later:** this log is the place to build a "send my counts" opt-in on. It needs the owner's approval first, and a privacy note.

## Inside the game (2026-12-10, after TM-T15)
The Debt Exchange now has a place in the game's own screens, web build only. Android and Playgama start every new element `hidden`, and only the web-only bridge (`src/game/marketBridge.ts`, loaded from `main.ts` outside Android and Playgama) unhides them.
- **Pause menu:** "⧗ THE DEBT EXCHANGE · NEW TAB" under RESTART RUN. It opens a new tab, so the paused run is kept (the game pauses itself while hidden and waits for a tap on return).
- **End screen:** under the stats, a fragment line and a link to the page in the same tab (the run is over).
  - "+2 RUN FRAGMENTS · TOTAL 5". A revived run adds both ends up.
  - "RUN FRAGMENTS · TOTAL 6 · TODAY'S LIMIT REACHED" when the day's 6 are in.
  - The line is the same after a win or a loss and never says a bubble is ready or waiting (TM-R12; tested).
- **HUD:** a small fragment count under DEBT BONUS in the score block, hidden at 0, refreshed at each run start (it only changes at a run's end). The diamond is drawn in CSS because the display font has no ◆.
- **Collection Book:** a "DEBT EXCHANGE MEMORIES n/18" section with each set's progress and a link to the page (new tab). Set rewards stay in the grids above it.
- **Title link:** it also shows the Echo being raced, e.g. "⧗ MARU IS 30 BEHIND · 10 AHEAD OF ECHO". The market page writes `chagy.market.echoLead` (`{v:1,at,lead}`, clamped to ±100, ignored after a day). A ready bubble keeps the line to itself.
- **Tests:** `tests/gameLink.test.ts` (11) covers the end line, the no-offer property, the HUD text, the Echo lead round trip and its age and clamping, the label, the set progress, and that the new links start hidden and are unhidden only by the bridge.
- **Browser (web build, headless Chromium):** the title showed the Echo label; the Book showed the Memories section and link; a started run showed 3 in the HUD; Escape opened the pause menu with the link; END RUN gave "+2 RUN FRAGMENTS · TOTAL 5" with storage at 5 and `earnedToday` 2. That was a real run end, not a simulated event. No page errors.
- **Not tested:** a phone, a revived run through the real revive button, reduced motion. The ⧗ on the existing links still draws as a box in the headless browser (it was already used on the title link); check it on a phone and swap it for CSS if it shows there too.
