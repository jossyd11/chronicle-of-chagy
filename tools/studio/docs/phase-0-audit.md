# CHAGY Studio: Phase 0 audit and decisions

Branch `feat/chagy-studio`, read at game commit `a783a63` (main), 8 Dec 2026.
Nothing is built yet. This report lists what was verified, what was not, and the decisions that need the owner.

Legend: **Verified** = reproduced in this session. **Read** = seen in code or docs, not run. **Unverified** = could not be checked here.

## 1. Summary

| Question | Answer |
|---|---|
| Can we film the real game headlessly? | **Yes, verified.** Playwright Chromium 1.65.2 with SwiftShader WebGL 2 runs the production build and returns real frames. |
| Is capture deterministic? | **Nearly, not yet exactly. Verified.** With virtual time (rAF, `performance.now`, `Date.now`, timers) and seeded `Math.random`, two runs of the same 60-frame shot differ in 0.72% of pixels (mean delta 0.37/255, localised to small moving objects). The game uses a variable timestep and two `Date.now` seeds, so the in-game capture bridge must own these (section 3). |
| How fast? | **~1 s per frame at 960x540** in software GL (55 to 66 s for 60 frames), with one-off stalls of 17 to 28 s while shaders compile. A 30 s 1080p clip at 30 fps is roughly an hour per shot on this machine. A GPU machine is needed for routine video work. Not measured at 1080p or 4K yet. |
| Composer | **Recommend B (own pipeline: HTML/SVG templates rendered by Playwright, assembled with FFmpeg).** See section 5. |
| Cast exists in the game? | CHAGY: yes. Hedonistic Squirrel: yes (model, 20 clips, variants, fights). PAKO: yes (model, 11 clips, thaw scene, squad member, riding). Details in section 2. |
| Story bibles | **Gap.** Only `docs/story-bible.md` ("YAWA ZONE: The Chronicle of CHAGY", Draft 1) is in the repo. Neither "Chronicle of CHAGY Video Story Bible" nor "PAKOENGINE Story Bible" was found. |
| dApp Store specs | Verified against the live Solana Mobile page today; they match the brief exactly. |
| Telegram specs | Still unverified. The published pages give no sizes; needs test uploads from the owner's account. |
| Licences of the four reference repos | Verified via GitHub API (section 6). |

## 2. Cast audit

| Character | In-game model | Animation | In-game behaviour (read in code) | In story bible | Proposed status |
|---|---|---|---|---|---|
| CHAGY | `src/assets/chagy.glb` (Meshy AI, owner's mascot) | Hand-posed FK rig in `src/render/chagy.ts` | Player: 6+ weapons, punch `X`, boost-hop `Z`, visor beam `V`, jump/levitate `C`, dash, Echo Shadow, buggy, hoverbike, Robotic Crab | Yes, lead of chapters 1 to 7 | `available` |
| Hedonistic Squirrel | `src/assets/squirrel.glb` (owner confirmed rights, ASSETS.md) | 20 Mixamo clips, `src/render/SquirrelActor.ts` | Captive in Rift Cages, unbinding with `G`, squad member with melee/ranged AI, variants Rookie/Hacker/Brawler/Overclocked/Prime (`squirrelVariants.ts`) | Yes: personality, captivity, paradox twist, growth to human height (`docs/story-bible.md`, `.kiro/steering/lore.md`, `docs/blueprint-squirrel-arc.md`) | `available` for footage. Ad use pending the "hedonistic" policy check (brief 3.2). |
| PAKO | `src/assets/pako.glb`, **rights not confirmed** (ASSETS.md: "TODO owner to confirm") | 11 clips, `src/render/ally/PakoActor.ts` | Frozen in a stasis bubble, thaw lines, joins squad as `tank` archetype, rides vehicles (`src/game/allies/PakoRide.ts`) | Chapter 7 (Christmas Eve, garage, BIGBANG) | `internal-only` until rights are cleared. PAKO weapon combat: STATUS.md says ability effects are not live; treat as `planned` until filmed. |

Enemies and vehicles that exist (read in code and `src/assets/world/`): brute, gold humanoid, white humanoid, blue tracker, MARU boss, gunship, buggies, hoverbikes, **Robotic Crab** (a drivable vehicle with twin gatlings; its legs do not walk). Not playable: BIGBANG, the Knot, Cage Chamber, the full Unbinding cinematic (STATUS.md).

Regions and events that exist (read): Biochemical Campus (confirmed on screen), savanna, city, coast, desert, industrial, dome, lair, **Pure Winter** (`winter`, centre 72, 78), waterfall and plunge pool, storms, lightning, tornado with uprooting trees, grass fire, day/night, Rift portals.

**Action shots available today** (for the shot library): CHAGY combat and finishers, Echo Shadow, levitate and ground-pound, vehicle chases (buggy, hoverbike, crab), storm/tornado/lightning, grass fire, waterfall, Pure Winter, Rift opening, squirrel unbinding and squirrels fighting beside CHAGY, PAKO thaw, PAKO riding. **Not filmable yet:** PAKO weapon combat, BIGBANG, crab walking.

## 3. What the game exposes for capture

| Item | Finding |
|---|---|
| Main loop | `Game.frame` (`src/game/Game.ts` ~L1171): `requestAnimationFrame`, variable `dt = min((now - last)/1000, 0.05)`. **No fixed timestep.** Slow-mo, hit-stop and finisher scales already exist. |
| RNG | `src/core/rng.ts` mulberry32 `Rng` with `reseed()`. But the game's `rng` and storm are seeded from `Date.now()` (Game.ts L337, L349, L1016), and **54 `Math.random` calls** remain in Game.ts, audio, fx, rift, storm FX, weather, HUD and terrain noise. |
| Replay buffer | `src/core/replayBuffer.ts` holds 2.5 s of player poses for the Echo Shadow. **It is not a session replay**, so "capture from replay" (brief 4.4.5) would need a new input recorder. Proposed as later work. |
| Camera | `src/core/camera/cameraRig.ts` (shoulder sides, damped follow, FOV/roll impulses), `scenicFraming.ts`, debug `cam(px,py,pz,lx,ly,lz)` and `closeup()`. Usable for authored shots. |
| Cinematics | `src/core/cinematics.ts`: summit orbit, long shot, dive, splash. Pure state machine; reusable. |
| Existing debug API | `?debug` exposes `window.__chagy` (Game.ts ~L5582): `setTime`, `stormSeed`, `storm`, `tornado`, `lightning`, `weather`, `fire`, `spawnRift`, `teleport`, `spawn`, `enter`, `pakoRide`, `joinSquad`, `spawnSquirrel`, `cam`, `closeup`, `givePower`, and more. Most of what the bridge needs already exists. |
| Build flags | Vite modes: default, `playgama`, `android`, `android-staging`. `import.meta.env` is used, so a `VITE_CAPTURE` flag can compile the bridge out. |
| **Finding: the debug API ships to production** | `__chagy` and `debugApi` strings are in `dist/assets/app-*.js`; any visitor can open `?debug`. It is not part of this brief, but the owner should know. The capture bridge will be gated by a build-time flag so it cannot be reached the same way. |
| HUD | DOM overlay over the WebGL canvas. HUD-off stills come straight from the canvas; HUD-on needs a page screenshot. |

### Determinism probe (verified)

Script: `tools/studio/docs/probes/determinism-probe.cjs`. Method: serve `dist/`, inject an init script that puts rAF, `performance.now`, `Date.now`, `setTimeout`/`setInterval` on a virtual clock and replaces `Math.random` with seeded mulberry32; step frames manually; read the canvas with `toDataURL` in the same task as the render.

| Attempt | Result |
|---|---|
| Real time, freeze after 4 s of play | Hashes differ (expected) |
| Virtual time from page load, timers real | 0.7%-ish differences, `Math.random` calls 792 vs 798 |
| Virtual time + virtual timers | **0.72% of pixels differ by more than 8/255, mean 0.37/255**, calls 796 vs 798 |

Remaining divergence: GLBs that load in the background arrive on different frames. Fix in Phase 2: the bridge waits for all models, then resets run state with a fixed seed (`rng.reseed`, `stormSeed`, a seeded replacement for the `Date.now` seeds) before frame 0. Target: identical pixels. If that fails, document the tolerance and label those captures accordingly.

Headless pitfalls found (now handled in the probe): the GPU watchdog kills the page during long shader compiles (fix: `--disable-gpu-watchdog`); Playwright's `page.screenshot` waits for a native frame and hangs under virtual time (fix: read the canvas, or release the clock for one frame); wrapping rAF naively starts a frame storm (fix: one pending native frame).

## 4. Build isolation (read, verified build)

- `npm run build` writes `dist/` from `index.html` and `src/`; Netlify publishes `dist`. Android uses the same `dist` via Capacitor. A separate `tools/studio/` package with its own `package.json` is not reached by Vite's graph, so it stays out of every game build. Phase 1 adds a check that lists build outputs and asserts no studio files.
- Deploys: Netlify workflow runs on `main` and `MAIYAWAZONE`; Pages on `main` and `feat/winter-weather-assets`. **`feat/chagy-studio` triggers neither.**
- The game's root `.gitignore` already ignores `node_modules`, `dist` and `.env*`.

## 5. Composer decision: B (own pipeline)

| | A. Remotion | B. Playwright + FFmpeg |
|---|---|---|
| Licence | Free for individuals and for-profit companies with up to 3 people; a paid Company License above that ([Remotion licence](https://remotion.dev/license)) | No licence issue (FFmpeg LGPL build via `ffmpeg-static`, or a system binary) |
| Fit | React templates, good motion tooling | The game already runs in Playwright; one browser renders both game frames and overlay templates |
| Work | Less template plumbing | More: timeline, easing and caption timing written by us |
| Risk | Licence changes with company size; a second rendering stack | Slower to build Phase 3 |

**Recommendation: B.** It avoids a licence that depends on headcount and uses the stack already proven here. If Pardesco Sync has 3 or fewer people and the owner prefers faster template work, A is acceptable. **Owner to confirm company size.**

FFmpeg: not installed system-wide. Playwright's bundled ffmpeg only encodes VP8 for its own recordings, so it cannot make H.264. Plan: `ffmpeg-static` (5.3.0 on npm) in `tools/studio`, overridable with `FFMPEG_PATH`.

## 6. Reference repos (GitHub API, 8 Dec 2026)

| Repo | Licence | State | Use |
|---|---|---|---|
| coreyhaines31/marketingskills | MIT | active (pushed 6 Dec 2026) | Adapt skill structure and selected skills, keep MIT notice in `skills/NOTICE.md` |
| ericosiu/ai-marketing-skills | MIT | active (pushed 8 Dec 2026) | Port patterns (scoring panel, variants, approval loop, humaniser, PII sanitiser); telemetry stays off |
| goabstract/Marketing-for-Engineers | NOASSERTION (no recognised licence) | archived | Link and paraphrase only |
| EdoStra/Marketing-for-Founders | CC-BY-SA-4.0 | active | Link and paraphrase only; no copied text |

## 7. Destination specs

**Solana Mobile dApp Store**: re-read today at the [listing page guidelines](https://docs.solanamobile.com/dapp-publishing/listing-page-guidelines). Matches the brief: icon 512x512 with a background colour; banner 1200x600; name up to 25 characters; short description up to 50; 4 to 8 previews; images JPG/PNG/GIF/WebP up to 3 MB; videos MP4 up to 30 MB, 1920x1080 strongly recommended; first preview 9:16 or 16:9 and all others the same dimensions; at least 1080 px recommended; working website, terms and privacy links. Preset will carry `verifiedOn: 2026-12-08`.

Existing repo facts relevant to the listing: the Android app is locked to landscape (`sensorLandscape`, `docs/DAPP_STORE.md`), so **landscape 16:9 previews** match the real app. `public/privacy.html`, `terms.html` and `about.html` exist; their live URLs must be checked before submission.

**Telegram**: not verified. Preset ships as `unverified`, with generous masters (square 1024 and 2048, 16:9 1920x1080, 9:16 1080x1920) until the owner runs test uploads in @BotFather.

## 8. Other decisions

- **LLM adapter:** a provider-agnostic interface in `server/llm/` with one `complete({system, messages, maxTokens})` method, plus two adapters (OpenAI-compatible HTTP, which also covers many hosted and local models, and Anthropic). Keys in `tools/studio/.env`, never in the client. **Owner picks the provider.**
- **Wordmark fonts:** the game already ships Orbitron and Rajdhani (SIL OFL 1.1). They are the obvious first option; Phase 3c will still present 3 options.
- **Banned-term check:** the game itself contains the contest name (e.g. `index.html`, `public/about.html`, `README.md`, `.kiro/steering/product.md`, `docs/ASSETS.md`, `docs/SUBMISSION.md`). That is outside the tool and left alone. The facts extractor must therefore **filter that term** out of anything it copies into `tools/studio/context/`, and the repo-level check covers `tools/studio/` and generated output only.

## 9. Open questions for the owner

1. **Story bibles:** please add "Chronicle of CHAGY Video Story Bible" and "PAKOENGINE Story Bible" (or confirm `docs/story-bible.md` is the only one). Until then, articles use `docs/story-bible.md` and `.kiro/steering/lore.md` only.
2. **PAKO model rights:** source and licence of `pako.glb`. Until cleared, PAKO is internal-only.
3. **Company size** (for the Remotion option) and agreement with composer choice B.
4. **LLM provider** and who holds the key.
5. **GPU machine:** is one available for video renders? Without one, Phases 2 to 3 will produce stills and short clips at reduced resolution in this sandbox.
6. **Telegram:** can you run test uploads from your account to confirm media limits?
7. **Squirrel in paid ads:** confirm the "hedonistic" framing to use (playful, snack-obsessed, per lore) so I can check it against ad policies.
8. **`?debug` in production:** do you want it gated to dev builds (a separate change to the game, not part of this brief)?

## 10. Proposed order given the 10 Dec launch

Phases 0 to 3 first, as the brief says. Realistic for launch week in this sandbox: Phase 1 foundation, Phase 2 bridge with 10 named stills (HUD on and off, up to 2x), and short landscape preview clips at reduced resolution. Full 1080p promo video needs the GPU machine or more render time.
