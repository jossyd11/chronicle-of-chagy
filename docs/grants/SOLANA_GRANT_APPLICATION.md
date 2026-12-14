# YAWA ZONE · Solana grant application kit

Written for **PARDESCO SYNC PLAYABLE PRODUCTS** (Oyo State, Nigeria), December 2026.

Everything below describes the product as it is in this repository and on the live site.
Anything marked **[FILL]** needs a fact only you have, such as real user numbers, team names or
amounts. Fill those with true numbers: reviewers check them, and a wrong number costs more than a
small one.

---

## 0. Where to apply, and in what order

| Program | Fit | Size and process | Where |
|---|---|---|---|
| **Solana Mobile Builder Grants** (primary) | Best fit. The app is already live on the Solana dApp Store, it is mobile-first, and the proposed work is Solana Mobile Stack (MWA, Seed Vault) and SKR. | Milestone-based funding, plus technical guidance and launch co-marketing. Rolling review, usually 4 to 6+ weeks. | [solanamobile.com/grants](https://solanamobile.com/grants) → Apply now (Airtable form) |
| **Superteam Nigeria Instagrant** (in parallel) | You are a Nigerian team with proof of work. | $1 to $10,000; decisions in about 7 to 30 days; 25% upfront, the rest on milestones; KYC on Superteam Earn. | [superteam.fun/earn/grants](https://superteam.fun/earn/grants) → Nigeria listing |
| **Solana Foundation convertible grant** (later) | A commercial consumer product. The Foundation's standard grants are for open-source public goods; commercial projects go through convertible grants. | Milestone-based; converts to investment only if milestones such as a priced round are reached. | [solana.org/grants-funding](https://solana.org/grants-funding) |

Solana Mobile's guidelines ask for:
1. A mobile-first Android experience that uses native features.
2. Core Solana Mobile Stack use (Mobile Wallet Adapter and Seed Vault).
3. A thoughtful use of SKR.
4. A realistic scope with milestones.
5. A team that can execute.
6. A clear budget.
7. A commitment to open source.

They say they do **not** fund projects that only want SKR to hand out to an existing user base;
they want products that activate Seeker users. This kit is built around those points.

_Program details were summarised from solanamobile.com/grants, the Solana Mobile Builder Grants
blog post (March 2026), solana.org/grants-funding and the Superteam Earn grant listings. Content was
rephrased for compliance with licensing restrictions._

---

## 1. Short answers (copy into the form)

**Project name:** YAWA ZONE (Chronicle of CHAGY)

**Category:** Consumer · Gaming · Creator economy

**One line (under 140 characters):**
> A mobile-first sci-fi action game on Seeker where your Kick chat plays along and you go live straight from your phone.

**Short description (about 60 words):**
> YAWA ZONE is a free open-world action game live on the Solana dApp Store. Players bend time,
> fight robots and climb a seasonal track. Streamers connect Kick and go live straight from their
> phone in up to 1080p60, while chat votes, heals and sends swarms. The grant brings Seed Vault
> wallets, SKR and on-chain collectibles into the core loop for Seeker players.

**Links:**

| | |
|---|---|
| dApp Store | package `app.chronicleofchagy` (deep link `solanadappstore://details?id=app.chronicleofchagy`) |
| App page | https://yawazoneera.netlify.app/app/ |
| Play in the browser | https://yawazoneera.netlify.app |
| Streamer guide | https://yawazoneera.netlify.app/streamers/ |
| Source (MIT) | https://github.com/jossyd11/chronicle-of-chagy |
| Studio channel | https://kick.com/pardescosync |
| Contact | pardescosyncplayableproducts@gmail.com |
| Demo video | **[FILL: a 2-minute screen recording on a phone: title → run → GO LIVE → chat vote → season screen]** |

---

## 2. The problem and the opportunity

- **Seeker owners need reasons to open their phone every day.** Solana Mobile reports 100k+ power
  users and 700+ dApp Store apps, but most of those apps are finance tools: people open them when
  they trade, not daily. Games and creator tools make a crypto phone part of someone's daily life.
- **Streaming a mobile game is still hard.** A phone streamer needs a separate app, a stream key
  copied by hand, and an overlay that only works on a computer. Most never start.
- **Crypto games often lead with the token.** Players can tell when the token comes first and the
  game second. Collectibles and payments keep players when they decorate a game people already like.

**Our answer:** a game that is fun without a wallet, that streamers can broadcast from the phone
with one button, and where Seeker-native features (Seed Vault sign-in, SKR, Seeker Genesis perks,
on-chain Relics) add identity, status and ownership on top of the game.

---

## 3. What is live today (proof of work)

Everything in this list is shipped and can be checked in the repository and on the live site.

**The game**
- An open-world sci-fi action game. Three.js runs it in a Capacitor Android shell, and the whole
  game is bundled in the APK, so it starts offline.
- Seven weapons, melee, levitation and dashes; an Echo Shadow that repeats your moves half a second
  late; open rifts; hover-buggies.
- Weather and hazards: storms, lightning, tornadoes, wildfires.
- Contracts and missions on a navigation mesh, and a Daily Challenge with the same world for everyone.
- Phone-first: touch controls, landscape only, graphics tiers and a data saver. If the GPU resets,
  the game recovers; the back button behaves as players expect.

**Economy and progression**
- **Time Shards**, **Legion XP rank**, a cosmetics shop with a live studio preview, and a 22-item
  collection book. Shards buy cosmetics and titles only; nothing changes combat or the Daily Challenge.
- **A server ledger** (shipped switched off, ready to turn on). The server runs the game's own
  reward rules and adds:
  - checks on how long a run really lasted, with each payout counted once;
  - limits that hold across devices, plus an offline queue;
  - rewarded-ad payouts only after Google's signed confirmation (AdMob server-side verification);
  - a one-tap DELETE MY PROGRESS.
- **Seasons**: 42-day seasons with a free 30-tier track and season-only cosmetics, earned and
  never sold. There is a season board for players (anonymous call signs) and one for streamers.
  Season 1 starts 14 December 2026.

**Kick Streamer Mode**
- **GO LIVE from the phone:** the game fetches the streamer's Kick stream address and key itself
  (nothing to copy), then captures the screen, the game's sound and the microphone. It encodes
  H.264 High profile, CBR, at the level each phone's encoder supports, up to 1080p60, and sends it
  to Kick over RTMPS (HaishinKit). It runs as a foreground service with an END STREAM notification
  and lowers the bitrate when the connection weakens.
- **On desktop:** one-click OBS setup over OBS's WebSocket.
- **Chat plays the game:** viewers vote on what happens next, and type !heal, !swarm and !power.
  Channel point rewards, alerts and a stream overlay show on stream.
- **Stream title and category** are set from the game.
- **A global streamers leaderboard** (weekly and seasonal), and a CREW badge for streamers who
  follow the studio channel.

**Solana, today**
- **Published on the Solana dApp Store** (`app.chronicleofchagy`), with a direct APK download
  signed with the same key for Android phones without the dApp Store.
- **Seed Vault inside the app:** a native Capacitor plugin (`SolanaWalletPlugin.kt`, on Solana
  Mobile's official MWA client library) opens the phone's wallet: the Seed Vault Wallet on a Seeker,
  or Phantom, Solflare or Backpack. It connects and signs a **Sign In With Solana** message for
  `yawazoneera.netlify.app` in one wallet visit; no transaction, no fee.
- **Verified app identity:** `/.well-known/assetlinks.json` lists the store app's release
  certificate, so wallets confirm the app belongs to the site (Google's Digital Asset Links check
  returns `linked: true`). Phantom's identity warning is gone.
- **Wallet link and restore:** a player links a wallet and restores their progress on a new device
  by signing with it, in the app and on the web (Wallet Standard, and MWA on Android browsers).
- **Relics on devnet:** achievement collectibles as Metaplex Core assets, minted free to the linked
  wallet by the server, from server-checked eligibility. Collection
  `6DsBeLhvtdTcm88RaVfosybforkhAhvANUkAAdJwXkF9`; first real mint
  `Dhyi1G3SgSRGh2nwCQdjwm8f764zUVfeFJFEbWaRYAz1`.
- **RIFT ORACLE on devnet (MagicBlock VRF):** our own Solana program, `yawa_rift`
  (`3czGc4RuKEviFKwxHLjNcS4wBUNwvgoajpjnjsLM68j4`), asks MagicBlock's verifiable randomness to draw
  each Daily Challenge world. Each draw is answered in about 1.5 seconds and stored for good, so
  nobody, the studio included, picks or knows the map in advance. The Daily card shows "DRAWN BY THE
  RIFT ORACLE · VERIFY ON SOLANA". Example: the
  [14 December 2026 draw](https://explorer.solana.com/address/Fqn4y72aJtgj6nBJRUEexWyeD6nCX9x9Pcse1x45YQ7n?cluster=devnet).
- **Legion Wall:** a read-only market ticker from Magic Eden for the game's collection, served
  through a cached, rate-limited proxy.

**YAWA ZONE: Chronicles trading cards**
- Series 1, "The Night the Sky Cracked": a 72-card master set. 46 cards are designed, and 29 are in
  the game today, across five rarities. Each card is rendered from the game's own 3D models, and
  its stats are the game's real numbers (checked by tests).
- Cards are earned only by playing: CHAGY from the start, PRIME after the first rescue, PAKO after
  10 Daily Challenges, MARU at rank 12. They appear in a cards tab in the Collection Book, and all
  18 pilot cards unlock the CHRONICLER title. They are cosmetic only.
- A public Card Vault: https://yawazoneera.netlify.app/vault/
- **Next, in milestone 3 of this grant:** print the 18-card pilot, grade a first run of 5 slabs
  (CGC, BGS or PSA), and build the Seed Vault slab check, which verifies a holder's slab on Solana
  and unlocks in-game slab titles (titles only, never stats). Graded slabs are to be listed on
  Solana through Collector Crypt. Grading and listing wait for a written yes from the grader and
  Collector Crypt, and art rights are cleared before printing. No claim of value or returns.

**Engineering quality**
- TypeScript, Kotlin and a Rust (Anchor) Solana program, MIT licensed, with **947 automated tests**.
- Every server route is tested against its real handler, as are the reward rules (property tests).
- A secret scan runs on every deploy.
- Android release checks fail the build if an R8 shrinker problem would make the app crash at
  start-up.

**Traction:** [FILL: dApp Store installs, daily players, Kick streamers connected, streams started,
total streamed hours. Give the date of each number. If it is too early for numbers, say "launched
on the dApp Store on 13 December 2026" and give waitlist or community numbers you can prove.]

---

## 4. Why this belongs on Solana Mobile

| Solana Mobile asks for | YAWA ZONE |
|---|---|
| Mobile-first, native Android features | Native screen capture (MediaProjection) and playback audio capture; a foreground service; a hardware H.264 encoder chosen per phone; offline APK; landscape lock; Android back button and lifecycle handling. Not a website in a wrapper. |
| Mobile Wallet Adapter and Seed Vault | Already in the app: a native MWA plugin with Sign In With Solana and verified app identity (Digital Asset Links). Milestone 1 publishes it as an open-source package. |
| Real-time, on-chain play | RIFT ORACLE runs on devnet with MagicBlock VRF today; milestone 5 adds MagicBlock Ephemeral Rollups for the live season board and Kick chat votes. |
| SKR used in interesting ways | Milestone 2: SKR as the currency for premium cosmetics, plus Seeker-only perks. Not an airdrop. |
| Sticky or viral by default | Daily Challenge, seasons and streaks keep players coming back. Every stream is free distribution: viewers see the game and a link to play. |
| Activates Seeker users | Seeker-only rewards (Genesis Token perks, `.skr` names on the season board), and Seeker streamer events. |
| Open source | The whole game is MIT licensed. Milestone 1 publishes a reusable Capacitor MWA plugin; milestone 4 publishes the GO LIVE plugin. |

---

## 5. Scope and milestones (16 weeks)

Each milestone ends with a store release and a short public demo.

### Milestone 1: Seed Vault inside the app (weeks 1 to 4)

**The gap:** a Capacitor app's web view cannot route Mobile Wallet Adapter intents. We solved it
for YAWA ZONE with a native plugin (already in the app, see section 3); other Capacitor and Ionic
teams still have the problem.

**Already done:** Sign In With Solana, wallet link and restore through Seed Vault and any MWA
wallet, and verified app identity. While building it we found that MWA clientlib-ktx 2.1.1's
sign-in fallback dereferences a null address for wallets that return no sign-in result; the plugin
avoids that path, and we will report it upstream.

Deliverables:
1. **`capacitor-solana-mwa`:** the plugin as an open-source package (Kotlin, built on Solana
   Mobile's official MWA client library): sign-in, `signMessage`, `signAndSendTransactions` and
   deauthorize, with error codes, docs and a sample app, published on npm under MIT.
2. Release 1.0.1 to the dApp Store with the wallet and the server ledger on Android.

Acceptance: on a Seeker, a new player links their Seed Vault wallet in under 15 seconds and restores
their progress on a second phone. The plugin is published and documented.

### Milestone 2: Seeker perks and SKR (weeks 5 to 8)

1. **Seeker Genesis Token perk:** players who hold the Seeker Genesis Token get the "GENESIS
   HOLDER" title and an exclusive Echo skin. The check reads the token's owner on chain and never
   asks for a transaction.
2. **`.skr` names (opt-in):** a player can show their `.skr` name on the season board instead of
   the anonymous call sign.
3. **SKR cosmetics:** a premium shelf of cosmetics priced in SKR. The player pays with an MWA
   `signAndSendTransactions` transfer to the studio's treasury. The server confirms the transfer
   on chain (amount, destination, recent block, no replay) before the item is owned.
   - **What stays the same:** Time Shards stay earned-only, nothing affects play, and there is no
     random reward or loot box.
4. **SKR tips for streamers (stretch goal):** viewers on the season board tip a streamer in SKR
   through Solana Pay.

Acceptance: these flows work on mainnet on a Seeker; the server verification is covered by tests
with recorded mainnet transactions.

### Milestone 3: Relics and Chronicles cards (weeks 9 to 12)

1. **Relics:** achievement collectibles as Metaplex Core assets. Examples: a season completed, a
   Daily Challenge streak, a first stream. They are free to the player: the server pays the mint
   cost and the player signs only a message. There is one of each per wallet, with a daily mint cap.
2. **A Relics page** in the app and on the web, with the gallery, how to earn each Relic, and the
   wallet button.
3. **Legion Wall:** live listings and sales of Relics from Magic Eden, with attribution, using the
   ticker and proxy that already exist.
4. **Print the Chronicles pilot:** the 18 Series 1 pilot cards, printed by a trading-card printer
   from the existing print package (`npm run cards:package`), after the card-art rights are
   cleared (`docs/CARDS_RIGHTS.md`). Five cards go to CGC, BGS or PSA for a first graded run.
5. **The Seed Vault slab check:** a holder signs in with Seed Vault (Sign In With Solana, already
   in the app). The server looks up the wallet's assets on Solana, matches them against the
   graded-slab registry (`cards/registry.json`: certificate number, grade and the slab's on-chain
   address), and unlocks the in-game slab rewards (SLAB HOLDER, CLEAR CASE echo, CURATOR,
   ARCHIVIST). The rewards count different cards only, never grades or prices, and are titles and
   cosmetics only. The reward rules already exist in the game (`src/core/economy/slabRewards.ts`);
   this milestone builds the verified claim route and its tests.

Acceptance:
- Relics: devnet first, then mainnet behind a switch, with server-side mint limits and a tested
  admin key that never leaves the server environment.
- Cards: the pilot is printed and five cards are submitted for grading. The slab check passes its
  tests and works end to end on devnet with a test asset in the registry, then on mainnet with the
  first real slab once it is listed.
- Grading turnaround and a Collector Crypt listing depend on third parties. If a grader or
  Collector Crypt declines, the unspent card lines are returned or moved, with Solana Mobile's
  agreement.

### Milestone 4: Seeker streamer growth (weeks 13 to 16)

1. **Seeker Streamer Cup:** a free-entry monthly event on the season board for streamers who play
   on a Seeker.
   - **Prizes:** SKR from a sponsor or grant-funded pool; their legal form goes through review
     first (see the budget).
   - **Rules:** clear eligibility, no purchase needed, results from the existing server-checked leaderboard.
2. **Creator onboarding:** onboard [FILL: 10 to 20] Kick streamers in Nigeria and West Africa with
   the in-app GO LIVE, including a short video guide.
3. **Open source:** publish the **Kick GO LIVE Android plugin** (screen and audio capture, encoder
   selection, adaptive bitrate, RTMPS) and the **AdMob SSV verifier** as standalone MIT packages.

Acceptance: the cup has run once; [FILL] streamers are onboarded; both packages are published.

### Milestone 5: The Rift goes on-chain, with MagicBlock (alongside M2 to M4, weeks 3 to 10)

Full design, costs and risks: `docs/proposals/MAGICBLOCK_INTEGRATION.md`. Players never pay a fee
or see an extra wallet prompt; the studio's server signs and pays; the game never waits on the chain.

1. **RIFT ORACLE (live on devnet):** MagicBlock VRF draws each Daily Challenge world. Remaining:
   a 14-day devnet soak, then mainnet, and the switch on once 1.0.1 is the store build.
2. **LEGION BOARD LIVE:** the season board on a MagicBlock Ephemeral Rollup, updated in real time
   for free and committed to Solana daily; the season's final board is frozen on Solana.
3. **CHAT VERDICT:** Kick chat votes as a live on-chain tally on the stream overlay, recorded from
   Kick's signed webhooks and committed daily, with a verify link for every result. No viewer
   wallet is needed.
4. **VANGUARD RELICS:** the frozen season board on Solana decides who earns the season's Relic.

Running cost from MagicBlock's published prices: under 0.15 SOL a month, the same at 5 or 500
streams a day.

Acceptance: 14 days of draws published at least 24 hours ahead; the board on Solana matches the
server on every nightly check; 20 test streams whose verdicts all verify; Season 1 Vanguard Relics
minted from the on-chain board; an independent review of `yawa_rift` before mainnet.

---

## 6. Success metrics (targets to agree with Solana Mobile)

| Metric | By end of M2 | By end of M4 |
|---|---|---|
| Seeker installs from the dApp Store | [FILL, e.g. 2,000] | [FILL, e.g. 8,000] |
| Players who link a Seed Vault wallet | [FILL, e.g. 25% of Seeker players] | [FILL] |
| Day-7 retention (Seeker) | [FILL, e.g. 20%] | [FILL, e.g. 25%] |
| SKR cosmetic purchases | first 100 | [FILL] |
| Relics minted | — | [FILL] |
| Streams started from the app | [FILL] | [FILL] |
| Open-source packages published | 1 | 3 |
| Daily worlds drawn on-chain (RIFT ORACLE) | every day since launch | every day, on mainnet |
| Kick votes with an on-chain verdict | — | [FILL, e.g. 1,000] |

The server ledger, seasons and leaderboards already record what is needed to report these numbers.
No third-party analytics are added.

---

## 7. Budget

Total: **USD 18,000** over 16 weeks, paid per milestone. The pitch deck (`docs/grants/deck/`) shows the same figures.

| Milestone | USD |
|---|---|
| M1 · Seed Vault for everyone (open-source plugin, release 1.0.1) | 2,500 |
| M2 · Seeker perks and SKR | 4,000 |
| M3 · Relics and Chronicles cards (pilot print, 5 graded slabs, Seed Vault slab check) | 6,000 |
| M4 · Seeker streamer growth | 2,500 |
| M5 · The Rift goes on-chain, with MagicBlock | 3,000 |
| **Total** | **18,000** |

| Use of funds | USD |
|---|---|
| Engineering: Kotlin, TypeScript, server, Anchor, the slab check | 8,000 |
| Art: Seeker cosmetics, Relic and season artwork | 2,000 |
| Security review: SKR payments, mints, `yawa_rift`, slab claims | 2,000 |
| On-chain and infrastructure: RPC, hosting, mints, SOL float | 1,500 |
| Card pilot: printing 18 cards, grading 5 slabs, insured shipping, listing fees | 1,700 |
| Card-art rights clearance (3D model licences for print) | 300 |
| Seeker test devices | 1,000 |
| Streamer onboarding, guides and the first Streamer Cup | 1,500 |
| **Total** | **18,000** |

The card pilot figure is an estimate until the printer, grader and Collector Crypt quotes arrive
(`docs/CARDS_ROUTE.md`); the real quotes replace it before milestone 3 starts.

Payment schedule: 25% (USD 4,500) on approval, then 75% of each milestone on its acceptance:
M1 1,875 · M2 3,000 · M3 4,500 · M4 1,875 · M5 2,250.


---

## 8. Team

- **Idowu Joseph Oluwadarasimi (Jossydee), founder of YAWA ZONE, PARDESCO SYNC PLAYABLE PRODUCTS.**
  A Nigerian technical designer, Web3 and indie game developer, digital artist and storyteller with
  a multidisciplinary style: code, art, motion and story. Studied Industrial Technology at the
  Federal University of Technology, Minna.
  - **Core skills:** game development and interactive experiences, including AR; Web3 development on
    Solana, TON and Avalanche; digital and NFT art, motion graphics, photography and
    cinematography; storytelling and community brand building.
  - **Related work:** Solana tooling (DeFi and creator tools); ChasingJiggy, a Telegram mini app on
    TON; TikTok AR effect development.
  - **For YAWA ZONE, shipped in December 2026:** the game, Kick Streamer Mode with GO LIVE from the
    phone, a server ledger with seasons, a dApp Store release, Seed Vault sign-in, Relics and a
    MagicBlock program on devnet, with 947 automated tests.
- [FILL: other contributors (art, community, Kick partnerships), or delete this line if you build alone.]
- Location: Oyo State, Nigeria. Studio channel: kick.com/pardescosync.

---

## 9. Open-source commitments

- The game stays MIT licensed and public.
- New, reusable packages (MIT, on npm and GitHub, documented with samples):
  1. **`capacitor-solana-mwa`:** Mobile Wallet Adapter and Seed Vault for Capacitor and Ionic apps (M1).
  2. **Kick GO LIVE for Android:** phone-screen streaming to RTMPS with encoder planning and adaptive bitrate (M4).
  3. **AdMob SSV verifier:** a TypeScript verifier for Google's rewarded-ad callbacks using WebCrypto (M4).
  4. **`yawa_rift`:** the Anchor program for VRF-drawn daily worlds, a live board and verified
     chat votes, as a worked example of MagicBlock VRF and Ephemeral Rollups in a consumer game (M5).
- Write-ups: how to verify SKR payments on a server, and how to mint free collectibles safely for players.

---

## 10. Risks and how we handle them

| Risk | Mitigation |
|---|---|
| Wallet friction drives players away | The game needs no wallet; wallet features are opt-in rewards on top. |
| Abuse of free mints or rewards | The server ledger already enforces caps and once-only payouts. Mints are limited per wallet and per day. Mint keys live only in the server environment. |
| SKR payment fraud or replay | On-chain verification of amount, destination and recent block, with each transaction used once. An external security review comes before mainnet. |
| Prize events and local law | Free entry, no purchase needed, legal review before the first cup; it can run without prizes if review says so. |
| Kick API changes | Streamer Mode fails safe (the game plays without it); the integration is covered by tests against recorded API shapes. |
| Store policy | The listing already passed review; no random paid rewards; ads stay off until their consent setup is complete. |
| MagicBlock or Solana unreachable | The game reads results and never waits: the classic daily world and the server board keep working, and the chain catches up. |
| Players read "on-chain" as "cheat-proof" | The chain proves the record (the world, the board, the vote), not the run; the game says so. |

---

## 11. Superteam Nigeria Instagrant (shorter version, at most $10,000)

**Title:** Seed Vault and Seeker perks for YAWA ZONE, a Nigerian game live on the Solana dApp Store

**Ask:** USD [FILL: up to 10,000]

**Scope (6 weeks):** milestone 1 (the open-source `capacitor-solana-mwa` plugin, and Seed Vault
sign-in, link and restore in the app), plus the Seeker Genesis Token perk from milestone 2.

**Why it matters to the Nigerian ecosystem:**
- A Nigerian studio shipping a consumer game to Seeker.
- An open-source tool that other Capacitor and Ionic teams (common in Nigeria) can use to reach the dApp Store.
- Onboarding Nigerian Kick streamers.

**Proof of work:** section 3, the dApp Store listing, the public repository.

**Milestones:**
1. Plugin published (40%).
2. In-app Seed Vault link and restore released in a store update (40%).
3. Genesis Token perk live (20%).

---

## 12. Before you submit

- [ ] Fill every **[FILL]** with true numbers and names.
- [ ] Record the 2-minute demo on a phone, ideally a Seeker: title → run → GO LIVE → chat vote → season screen → wallet link (web).
- [ ] Add 4 to 6 phone screenshots (sharper than the store's placeholders).
- [ ] Prepare a payout wallet for the grant, separate from the publisher wallet and the treasury.
- [ ] Be ready for KYC/KYB (Superteam Earn requires KYC; Solana Mobile may ask for the same).
- [ ] Turn on the server ledger on the website before applying, so the numbers in section 6 can be measured.
- [ ] Keep a copy of what you submit; milestone reports refer back to it.
- [ ] Send the MagicBlock message (`docs/grants/MAGICBLOCK_OUTREACH.md`) and mention any reply in the application.
