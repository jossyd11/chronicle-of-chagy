# Solana integration: W0 and W1 (read-only Magic Eden layer)

Built from `docs/SOLANA_INTEGRATION_SPEC.md` (the owner's spec; **that file is not in this repository yet**, add it so the
links hold). Scope of this step: the read side only. **There is no wallet code at all**: no connection, no signing, no
nonce, no link flow (that is W2), and nothing on this page changes combat, Time Debt or Daily Challenge scoring (SOL-R8).

## What exists

| Piece | Where | Notes |
|---|---|---|
| Recorded API shapes (W0) | `docs/ME_API_NOTES.md` | Live calls on 2026-12-10. Rate limit header says 180 a minute; the documented default is 120, and the code plans for that. |
| Pure data layer | `src/core/solana/me.ts`, `meBudget.ts`, `solanaSwitch.ts`, `wall.ts` | No network, no DOM. Normalisers drop what they cannot vouch for; addresses are shortened; images must be `https:`. |
| Server proxy (W1) | `netlify/lib/me/{client,serve,das,runtime}.ts`, `netlify/functions/{me-activities,me-stats,relics-holdings}.ts` | Routes `/api/solana/activities`, `/stats`, `/holdings?wallet=`. |
| Kill switch | `public/solana-switch.json` (shipped **off**), env `ME_ENABLED` | Both must say on. Anything unreadable means off. |
| Legion Wall ticker | `src/ui/solana/LegionWall.ts` + `legionWall.css`, started from `app.ts` | Title screen only; web and Android, never Playgama. |
| Secret scan | `scripts/check-secrets.mjs`, `npm run check:secrets`, run in both deploy workflows after the build | Fails on bearer tokens, private keys, key assignments, server-setting names, RPC URLs with keys, 88-character base58 keys, production AdMob ids. |

## How the server behaves

- **Cache first** (Netlify Blobs store `solana-read`): activities 30 s, stats 60 s, holdings 60 s per wallet. Requests that arrive
  together share one upstream call. A hundred players cost one request.
- **Budget:** 90 upstream requests a minute across everything (the documented limit is 120), and holdings lookups may use at most 30%
  of that, so strangers asking about wallets cannot starve the ticker. Over budget: serve the stale copy, or answer 429 "busy".
  The budget lives in one server instance's memory, so a cold start resets it; it is a guard, not a guarantee.
- **Retries:** up to 3 tries on 429 or 5xx, exponential from 500 ms with jitter, never shorter than `Retry-After` (or the time the
  rate-limit window resets), capped at 5 s. A 4xx that is not 429 is not retried. After the last try, an old cached answer beats an error.
- **Holdings** are `verified: false`: they answer "what does this public address hold", which anyone can read on chain. **Nothing may
  be unlocked from this route until W2 binds a wallet to a player with a signed message.** The wallet is echoed shortened and never logged.
- **Secondary source (SOL-R4):** if Magic Eden fails and `SOLANA_RPC_URL` and `RELIC_COLLECTION_MINT` are set, holdings come from a
  Digital Asset Standard `getAssetsByOwner` call. **Written from the specification and tested against a fake; never run against a live DAS RPC.**
- **The key** goes to Magic Eden as a Bearer header and is in no response and no log. The tests check that.

## Turning it on (owner)

1. The chosen collection symbol is **`YAWAZ`** (decided 2026-12-10). **Not yet verifiable:** on that day Magic Eden's API answered HTTP 200 with `listedCount: 0` and no activity for both `YAWAZ` and `yawaz`, which is also what it says for a symbol that does not exist. Once the collection is listed, open `https://magiceden.io/marketplace/<symbol>` and copy the symbol exactly as Magic Eden shows it (symbols are usually lower case with underscores, so the real one may differ from `YAWAZ`); the attribution link is built from it.
2. Netlify, Site configuration, Environment variables: `ME_ENABLED=true`, `ME_COLLECTION_SYMBOL=YAWAZ` (or the exact symbol from step 1); optional `ME_RELIC_SYMBOL`,
   `ME_API_KEY`, `ME_API_BASE` (devnet: `https://api-devnet.magiceden.dev/v2`), `SOLANA_RPC_URL`, `RELIC_COLLECTION_MINT`.
3. Edit `public/solana-switch.json` to `{ "v": 1, "enabled": true, "ticker": true, "holdings": false }` and deploy. To turn it off
   again, set `enabled` to `false` (the site serves it with `no-cache`, so it takes effect on the next visit) or unset `ME_ENABLED`.
4. Read the Magic Eden API Terms first (`docs/ME_API_NOTES.md`) and add the wallet-address line to the Privacy Policy before W2.

## What the ticker shows

Up to six recent sales, listings and delistings (market-maker bids and pool updates are left out), the floor price and listed count,
and a "Data from Magic Eden" link to the collection page (SOL-R7). No images are shown (a third-party image request would tell that
host who is looking). On a phone held sideways it shows one line and sits under the settings row; where there is not even room for
that (very small windows, portrait) it hides. It re-reads the switch every five minutes and removes itself if it went off, and hides
after three failed refreshes.

## Checked

`tests/solana.*.test.ts`, `tests/secretScan.test.ts`: normalisers on the recorded shapes and on junk (property tests), switch parsing
(fail closed, never on Playgama), budget never above 90 in any sliding minute, holdings cannot take more than 30%, backoff, cache and
single flight (100 callers, 1 request), stale answers, key never in a response, kill switch off means no upstream request, wallet
validation before any request, DAS fallback. `scripts/solana-probe.cjs` (browser, API mocked): switch off means no element and no
call; on means rows, price, attribution link, hostile text shown as text, no third-party requests, the game starts; layout at seven
window sizes never covers a button or the daily panel; a tampered link is replaced; API down means hidden.

## Not done (W2 onward)

Wallet connection (Wallet Standard), the link flow and nonce store, signed-message verification, entitlements to cosmetics, the Android
MWA bridge, the Relic mint service, and the mainnet decision. W1's "live, attributed data within rate limits" has been shown against a
mocked API and by recording the real one; **no deployed function has been called**, because the server settings do not exist yet.

## Cards switch (listing prep)

`public/solana-switch.json` has a `cards` key (graded-slab ownership for the trading cards). It ships `false`, parses to
`false` when missing or unreadable, and is never on for Playgama. `src/core/solana/cardWallet.ts` gates the feature on
the build flag `cardWallet` (default off in `src/game/features.ts`), `HOST.externalLinks` and this switch. No wallet or
network code for cards exists yet; it starts only after a real slab is listed (docs/CARDS_ROUTE.md).

## RIFT ORACLE (MagicBlock VRF, M1 of `docs/proposals/MAGICBLOCK_INTEGRATION.md`)

| Part | Where |
|---|---|
| Program (Anchor 1.0.2, `ephemeral-rollups-sdk` 0.18.2) | `programs/yawa_rift`; devnet `3czGc4RuKEviFKwxHLjNcS4wBUNwvgoajpjnjsLM68j4`, config PDA `PqxD1uhVTygXMaG1DwyVuRu5JnZCujKBTTAP23f3AQa` |
| Server | `netlify/lib/rift/` (`/api/rift/day?date=`, owner-only `/api/rift/admin/setup` and `/admin/draw`), `netlify/functions/rift-draw.ts` every 6 hours |
| Game | `src/game/social/riftOracle.ts` keeps today's and the next two days' draws; `SocialFeature.challengeFor` uses them; the Daily card shows DRAWN BY THE RIFT ORACLE · VERIFY ON SOLANA |
| Switch | `"oracle"` in `public/solana-switch.json` (shipped **false**); env `MB_ENABLED=true` for the scheduled draw |

How it works: the rift authority calls `request_day(day)` for today to three days ahead; MagicBlock's
oracle answers through `callback_day` (checked by `#[vrf_callback]`), and the 32 bytes are stored
for good. The game's seed is `hash32("rift:<hex>:<major>")`. Days without a draw keep the classic
`dailySeed` world.

Building: `cargo build-sbf --manifest-path programs/yawa_rift/Cargo.toml` with Agave 4.x
(devnet accepts the default SBPF v3 output, not v0). Keys are never in the repository; the
upgrade authority and the rift authority are separate keys.

Turning it on (owner):
1. Deploy the site. Netlify env: `MB_ENABLED=true` (devnet is the default network).
2. Store the devnet rift authority once: `POST /api/rift/admin/setup?key=<reader key>` with
   `{ "secretKey": [...] }`; the answer shows its address and balance (keep about 0.1 devnet SOL).
3. Set `"oracle": true` in `public/solana-switch.json` once every build players use has the Oracle
   client (1.0.1 and the website), so everyone plays the same world.
4. Mainnet: deploy the same program with a mainnet upgrade key, set `RIFT_NETWORK=mainnet` and
   `RIFT_AUTHORITY_SECRET`, initialize, and fund the authority (about 0.0005 SOL per day).
