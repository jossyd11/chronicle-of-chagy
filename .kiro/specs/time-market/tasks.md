# Tasks: The Debt Exchange

Status key: [x] done, [~] partial, [ ] not started. One task at a time. After every task: `npm test`,
`npm run build`, `cd onchain && cargo test` if Rust changed; report files, tests and console warnings; commit.
Stop and report if a task fails twice. **(demo)** marks the smallest set that makes a good submission.

## Phase 0: prove what exists
- [x] **TM-T1 (demo)** Merge `main` into `feature/magicblock-time-market` (P5 economy landed after it). Done when: all tests and all three builds pass.
- [x] **TM-T2 (demo)** Deploy with `scripts/deploy-market.sh`; run crack, call, commit, reward, list, buy, cancel on devnet. Done when: `docs/TIME_MARKET.md` records a transaction signature for each. This code has never run on chain: fix what fails before anything else.

## Phase 1: make it CHAGY's world
- [x] **TM-T3 (demo)** `core/market/memories.ts` + `rules.rs`: 19 Memories, rarity-then-Memory roll. Tests: odds, every Memory reachable, TS/Rust parity. (TM-R1, R2)
- [x] **TM-T4 (demo)** Art and metadata: update `scripts/gen-relics.mjs`; record in `docs/ASSETS.md`. Done when: each Memory is distinct at 160 px.
- [x] **TM-T5 (demo)** `src/market/strings.ts`, rename UI to the concept table, add the story bible section "The Debt Exchange" as a proposal for the owner. (lore steering)
- [x] **TM-T6 (demo)** Scene layout, hosts, no-wallet first visit. Check 390x844 and 1200x900.

## Phase 2: make it feel good
- [x] **TM-T7 (demo)** Crack sequence: hold, pending, freeze, shatter, reveal; audio and haptics; reduced motion. (TM-R14 to R16)
- [x] **TM-T8 (demo)** Chase view for Outrun MARU; gap rules pure in `core/market/chase.ts` + tests; program `Duel.gap`. (TM-R6 to R8)
- [x] **TM-T9** Set progress, story cards, "sell spare".

## Phase 3: reasons to return
- [x] **TM-T10** Daily Signal, daily bubble, day streak with grace, paid cap, dry-spell guarantee. Tests across UTC and week boundaries. (TM-R3, R4, R9, R10, R13)
- [x] **TM-T11** Mend the Dome weekly meter. (TM-R11)
- [x] **TM-T12 (demo)** Game bridge: set rewards in the Collection Book, run fragments, title button state. Property test: no combat, Time Debt or Daily score change. (TM-R5)
- [x] **TM-T13** "Race an Echo": pick a Hunted player and chase their best gap (client only).

## Phase 4: ship
- [ ] **TM-T14 (demo)** Real phone pass, first-visit timing (first reveal under 15 s), review TM-R12 line by line, record a 60 s demo.
- [x] **TM-T15** Privacy-respecting counters (local only unless the owner approves a backend): cracks, calls, return days.
