# Tasks: Social S1

Status key: [x] done, [~] partial, [ ] not started. After every task: `npm test`, `npm run build`, report files, tests, draw calls and console warnings, commit.

- [x] **S1-T1** Audit run stats, end screen, save utility, RNG, spawn director, contracts. Findings in `docs/STATUS.md` ("Social S1 audit"). No code changed.
- [x] **S1-T2** `score.ts`, `runSummary.ts` (pure, weights in config) + tests (S1-R1 to S1-R3)
- [x] **S1-T3** `dailySeed.ts`, `modifiers.ts`, `dailyChallenge.ts` + `Rng.reseed`, `MissionDirector.setOrder` + tests (S1-R4, S1-R5, S1-R7)
- [x] **S1-T4** `shareCode.ts` + round-trip, tamper and malformed-input tests (S1-R13, S1-R15)
- [x] **S1-T5** `socialProgress.ts` on the versioned save pattern + tests (S1-R8, S1-R16, S1-R17)
- [x] **S1-T6** Daily run mode: `dailyRun.ts`, `SocialFeature`, feature flag, Game hooks (seeding, modifiers, 8-minute timer, win on MARU, rollover) + tests (S1-R6, S1-R9, Time Debt coupling)
- [x] **S1-T7** `strings.ts`, `DailyPanel`, `DailyHud`, `EndShare` (desktop and phone-sized viewports) (S1-R5, S1-R19, S1-R20)
- [x] **S1-T8** `captureFrame.ts`, `shareCard.ts`, Web Share with fallback, timing under 1.5 s (S1-R10 to S1-R12). Measured on medium: card 41 ms (4× CPU 195 ms), story 82 ms (4× CPU 403 ms), tap to share 1–3 ms with the pre-rendered card. Draw calls 234/232/182, unchanged.
- [x] **S1-T9** `DeepLinkBanner.ts` (S1-R14, S1-R15). Banner takes the Daily panel slot while open; first-time visitors pick a team in the banner and the pick starts the run; `?c=` is removed from the address bar after reading.
- [x] **S1-T10** `public/og.png`, meta tags, flag default on, README and `SUBMISSION.md` notes, final QA (S1-R18, S1-R21). og.png is a placeholder rendered from the title scene; meta tags use the absolute Netlify URL.

## Merge checklist
- [x] All tests and the build green (361 tests, no build warnings)
- [x] Zero console errors in a full daily run (headless, 844×390 touch, real UI: team gate, run, end, Share)
- [x] No new network requests (request log during load, a daily run and Share)
- [x] Draw calls unchanged by the social layer (high tier, 3 probes each: flag off and on both sample 227/234/241; the spread is scene sampling noise)
- [x] Phone-sized viewport checked (844×390 and 390×844 portrait, where the game shows rotate); reduced motion turns the banner animation off
- [x] Feature flag on by default (`?social=0` turns it off; verified no social DOM when off)
- [ ] Owner: real phone test, card look review, og.png artwork, deploy approval
