# YAWA ZONE × MagicBlock: "The Rift Goes On-Chain"

**Proposal** · PARDESCO SYNC PLAYABLE PRODUCTS · December 2026 · status: **approved** (defaults); M1 RIFT ORACLE live on devnet (program `3czGc4RuKEviFKwxHLjNcS4wBUNwvgoajpjnjsLM68j4`)

## 1. Summary

YAWA ZONE is a game about a fractured timeline. This proposal puts the parts of that timeline that
players *share* on Solana through MagicBlock's Ephemeral Rollups (ER), without changing how the
game plays:

| Feature | In the game | MagicBlock product | What it proves |
|---|---|---|---|
| **RIFT ORACLE** | Tomorrow's Daily Challenge world is drawn by on-chain randomness | Solana VRF | Nobody, including the studio, chose or knew the day's map in advance |
| **LEGION BOARD LIVE** | The Season board updates in real time on an Ephemeral Rollup and settles to Solana every day | Ephemeral Rollup | The season ranking is public, timestamped and cannot be edited afterwards |
| **CHAT VERDICT** | Kick chat votes (`!1 !2 !3`) show as a live on-chain tally on the stream overlay | Ephemeral Rollup | What chat chose, and when, is on a public record |
| **VANGUARD RELICS** | The season's final board on Solana decides who earns the season's Relic | ER commit + the existing Relics minter | Rewards follow a public record, not a private database |

Players never pay a fee, never see an extra wallet prompt, and the game never waits for the chain.
The studio's server signs and pays. Estimated running cost is **under 0.15 SOL a month**, and it
does not grow with the number of players or streams (section 7). Delivery is **four milestones over about seven weeks**, on devnet first.

## 2. Where the game is today

These are facts from the codebase, and the proposal builds on them rather than replacing them:

- **Daily Challenge:** the same world for everyone each UTC day, from
  `dailySeed(date, version) = hash32("date:major")` (`src/core/social/dailySeed.ts`). The seed is
  predictable: anyone who reads the code knows every future map.
- **Seasons:** 42-day seasons with a free 30-tier track; the board is kept on the server
  (`boardPut` in `netlify/lib/player/ledger.ts`, shown at `/api/leaderboard?scope=season`).
- **Kick Streamer Mode:** viewers vote with `!1 !2 !3` for REPAIR SURGE, ROBOT SWARM or SUPPLY
  DROP (`src/core/kick/poll.ts`). The server already receives Kick's **signed** chat webhooks
  (`verifyKickSignature`, `netlify/lib/handlers.ts`).
- **Relics:** Metaplex Core collectibles minted by the server to a linked wallet, eligibility from
  the server ledger (devnet today).
- **Wallets:** Sign In With Solana through Mobile Wallet Adapter (Seed Vault, Phantom, Solflare,
  Backpack), message signing only.

## 3. Principles

1. **Gameplay never waits on the chain.** The game reads results; it never blocks a run on a
   transaction. If MagicBlock is unreachable, today's behaviour continues.
2. **No player fees, no extra prompts.** The studio's server key signs and pays. Players who never
   link a wallet still appear (by call sign).
3. **Honest about trust.** The chain proves *what our server recorded and when*, and that it cannot
   be changed afterwards. It does not prove a run was played fairly: the game runs on the player's
   phone, and the server cannot replay it. We say so in the game and in the grant materials.
4. **No token, no paid randomness.** VRF draws worlds, never prizes bought with money. This keeps
   clear of loot-box rules and the dApp Store's teen rating.
5. **Least privilege.** A new key (`RIFT_AUTHORITY_SECRET`, server environment only) that can write
   the seed, the board and the verdict log, and nothing else. It holds only a small SOL float.
6. **One switch.** `public/solana-switch.json` gains `"magicblock": false`, plus a server variable
   `MB_ENABLED`. Both must be on, the same pattern as the Magic Eden layer.
7. **Devnet first**, mainnet only after a two-week soak with no mismatch.

## 4. The features

### 4.1 RIFT ORACLE: the world nobody chose

*In the fiction:* the Rift picks tomorrow's battlefield. *On screen:* the Daily Challenge card
gains a line, "Drawn by the Rift Oracle · verify", linking to the on-chain record.

How it works:

1. Once a day the server requests randomness from MagicBlock's VRF for the date **two days
   ahead**, so every phone can cache it while online.
2. The VRF callback writes `RiftDay { date, randomness, slot }` into the game's program.
3. The game derives the seed as `hash32(randomness ‖ major version)`, the same shape as today, so
   `generateDailyChallenge` and everything downstream is unchanged.
4. `/api/rift/day?date=` serves the value with the account address. The app caches the next two
   days.
5. **Fallback:** a phone that has no Oracle seed for the day plays today's `hash32` world, marked
   **PRACTICE**, and its score does not enter the day's ranking. Nobody is ever blocked.

Why it matters: it turns a known weakness (predictable maps) into a public guarantee, and it is
small enough to ship first.

### 4.2 LEGION BOARD LIVE: the season in real time

*On screen:* the SEASON BOARD gets a pulsing **LIVE ON SOLANA** tag and an explorer link.

How it works:

1. At the season start, the server creates one `SeasonBoard` account (season id, the top 100
   entries: a 16-byte hash of the player id, the call sign, XP and tier) and **delegates** it to an
   ER validator. The EU validator (`eu.magicblock.app`) is the nearest public one to Nigeria.
2. Whenever a player's season XP changes (`boardPut` already runs then), the server sends a free ER
   transaction that updates the entry. The board on the ER reflects it within a second.
3. Once a day the server **commits** the board to Solana. At the season's end it commits and
   **undelegates**, which freezes the final board on Solana for good.
4. The game keeps reading the server board as it does today; the chain is the public mirror. A
   nightly job compares them and alerts on any difference.

**Why not SOAR?** MagicBlock's SOAR program provides ready-made leaderboards, but each score
submission is a base-layer Solana transaction with its own fee. A single delegated board updates
for free in real time and settles once a day, which suits a game where XP changes after every run.
SOAR stays an option for cross-game achievements later.

### 4.3 CHAT VERDICT: the stream's votes on a public record

*On the stream overlay:* the vote bar shows **CHAT VERDICT · LIVE ON SOLANA**, and the result line in
chat (`✅ Chat chose SUPPLY DROP (14 votes)`) gains a short verify link.

How it works:

1. The server keeps one `VerdictLog` account per UTC day, delegated to the ER.
2. As Kick's signed webhooks arrive, the server applies `!1 !2 !3` to the open vote on the ER (one
   vote per viewer, changeable while open, the same rules as `poll.ts`). The overlay can read the
   live tally straight from the ER.
3. When a vote closes, the server writes the result and a hash of the Kick message ids that formed
   it, so anyone with Kick's data can check the count.
4. Once a day the log is committed to Solana as one root of all that day's verdicts. A single proof
   per vote is served from `/api/rift/verdict/<id>`.

Viewers need no wallet. Streamers gain something to show their audience: *the vote really was
yours.* This is the most distinctive part of the proposal, because no other Kick game tool does it.

### 4.4 VANGUARD RELICS: rewards that follow the public record

At the season's end, the finished `SeasonBoard` on Solana decides who earns that season's Relic.
For example, **VANGUARD OF SEASON 1** for the top 100 and **TRACK COMPLETE** for tier 30. The
existing Relics minter (`netlify/lib/player/relics.ts`) reads eligibility from the committed board
instead of the private database. Minting stays free for players and one per wallet.

This ties MagicBlock, Metaplex Core and the Magic Eden layer into one story: **play → public board
on Solana → collectible → visible on Magic Eden.**

## 5. Out of scope, and why

| Idea | Why not now |
|---|---|
| Running the game's simulation or runs on-chain | A real-time 3D action game runs on the phone at 60 fps; putting it on a rollup would not stop a modified client, and it would make every run depend on the network |
| Player-signed actions with Session Keys | There is no player action that needs the player's signature yet. Session Keys become useful if players later own on-chain items they act with |
| A game token, or VRF prize draws bought with money | Loot-box and securities concerns, and the teen rating |
| Private Ephemeral Rollups for sealed votes | Kick votes are typed in public chat, so there is nothing to hide |

## 6. Architecture

```
 phone (game)                 Netlify server                         MagicBlock / Solana
 ───────────                  ──────────────                         ───────────────────
 Daily card  ── GET /api/rift/day ──► reads RiftDay ◄──────────────── VRF callback (Solana)
 Season board ─ GET /api/leaderboard ► server board ── ER tx ───────► SeasonBoard (ER, delegated)
                                                    ── daily commit ► SeasonBoard (Solana)
 Overlay ────── reads live tally ─────────────────────────────────── VerdictLog (ER, delegated)
 Kick chat ──► signed webhook ──► server ── ER tx ──────────────────► VerdictLog
                                        ── daily commit ────────────► VerdictLog root (Solana)
 Relics ◄────── mint (existing) ◄── reads final SeasonBoard (Solana)
```

- **One Anchor program**, `yawa_rift`, with three account types (`RiftDay`, `SeasonBoard`,
  `VerdictLog`) and MagicBlock's delegation hooks. The only signer it accepts is the rift authority.
- **Server code** in `netlify/lib/rift/`, loaded lazily and pre-bundled like the Relics chain
  client (`relicChain.gen.mjs`), so a dependency problem can never crash the player function again.
- **No new data about players goes on-chain:** a hash of the player id, the call sign they already
  show, XP and tier. A wallet address appears only if the player linked one and opted in.

## 7. Costs

MagicBlock's published prices, checked on 1 December 2026 against
[MagicBlock pricing](https://docs.magicblock.gg/pages/overview/additional-information/pricing) and
[ER fees and commit economics](https://docs.magicblock.gg/pages/ephemeral-rollups-ers/introduction/fees-and-commit-economics):

- ER transactions are free in the current release.
- 0.003 SOL session charge per delegated account, taken from the delegation deposit at undelegation.
- With a delegated fee payer, commits 1 to 25 add no live fee; from commit 26, 0.001 SOL per
  account per commit.
- VRF requests on Solana: 0.0005 SOL (1–2 s) or 0.0008 SOL (under 500 ms); free inside an ER.

| Item | Volume | Cost |
|---|---|---|
| RIFT ORACLE | 1 VRF request a day (1–2 s tier is enough) | about 0.015 SOL a month |
| LEGION BOARD | 1 delegated board per 42-day season, 1 commit a day | about 0.02 SOL a season (0.003 session + 17 live commits × 0.001) |
| CHAT VERDICT | 1 delegated log a day, 1 commit a day | about 0.09 SOL a month (0.003 × 30), **the same at 5 or 500 streams a day** |
| Account rent | board about 4 KB, refundable when closed | about 0.03 SOL held, not spent |
| Solana transaction fees | a few a day | negligible |

**Total: under 0.15 SOL a month**, held in a small float on the rift authority key. Prices can
change; the server logs every fee it pays, and the switch turns the feature off if costs move.

## 8. Milestones

| # | Deliverable | Acceptance test | Time |
|---|---|---|---|
| M1 | `yawa_rift` program with RIFT ORACLE on devnet; Daily card shows "Drawn by the Rift Oracle" | 14 days of seeds published at least 24 h ahead; every phone in testing plays the same world; offline fallback marked PRACTICE | 1.5 weeks |
| M2 | LEGION BOARD LIVE on devnet | ER board matches the server board on every nightly check for 14 days; updates visible in under 2 s; season end freezes the board on Solana | 2 weeks |
| M3 | CHAT VERDICT on devnet, overlay live tally and verify links | 20 test streams: every verdict proof verifies; overlay tally in under 1 s; vote counts equal `poll.ts` results | 2 weeks |
| M4 | Mainnet, VANGUARD RELICS for Season 1, docs, public explorer links in the grant kit | Independent code review of the program; kill switch tested; Season 1 Relics minted from the on-chain board | 1.5 weeks |

Each milestone ships behind the switch and can be turned off without a new APK.

## 9. Risks

| Risk | Mitigation |
|---|---|
| A MagicBlock public node is slow or down | The server board and the hash seed keep working; the chain mirror catches up on the next commit |
| Fees or the 10-commit limit change | Fee payer path, daily rather than per-event commits, costs logged, switch to turn off |
| A program bug | Small program with no funds in it; devnet soak; code review before mainnet; no upgrade without the owner's approval |
| The authority key leaks | It can only write game records and holds a small float; rotate it from Netlify settings |
| Players read "on-chain" as "cheat-proof" | Clear wording in the game and the grant: the chain proves the record, not the run |
| Privacy | No player id or wallet on-chain without opt-in; the privacy policy gets a paragraph before M2 |

## 10. Decisions needed from the owner

1. **Approve the four features**, or choose a subset (recommended start: M1 RIFT ORACLE, the
   smallest and the most visible).
2. **Fund a devnet key** for development (free devnet SOL) and, before M4, a mainnet key with about
   0.5 SOL (several months of float).
3. **Naming:** RIFT ORACLE, LEGION BOARD LIVE, CHAT VERDICT, VANGUARD RELICS, or your own.
4. **Grant:** add M1 to M4 to `docs/grants/SOLANA_GRANT_APPLICATION.md` as the "real-time on-chain"
   milestone, and contact MagicBlock (development@magicblock.xyz) about ecosystem support.

## Sources

- [MagicBlock: real-time on-chain games](https://docs.magicblock.gg/pages/get-started/use-cases/games), architecture of delegation, ER transactions, commit and undelegate
- [MagicBlock pricing](https://docs.magicblock.gg/pages/overview/additional-information/pricing) and [fees and commit economics](https://docs.magicblock.gg/pages/ephemeral-rollups-ers/introduction/fees-and-commit-economics) (values MagicBlock checked on 19 November 2026)
- [MagicBlock Session Keys](https://docs.magicblock.gg/pages/tools/session-keys/introduction) and [SOAR](https://docs.magicblock.gg/pages/tools/open-source-programs/SOAR)
- [ER with native Rust](https://docs.magicblock.gg/pages/ephemeral-rollups-ers/how-to-guide/rust-program) (public validator regions)

Content from MagicBlock's documentation was rephrased for compliance with licensing restrictions.
