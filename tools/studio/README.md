# CHAGY Studio

An internal admin tool that makes marketing content from the real Chronicle of CHAGY game: stills, key art, social kits, store
listing media, the logo system, promo videos (16:9 and 9:16), ad cuts (6, 15 and 30 s), storyline articles, devlogs and campaign
packs. Every frame is filmed from the game itself; every claim in the copy comes from facts extracted from the game code.

It lives in `tools/studio/`, has its own `package.json`, and is not part of any game build (Netlify, Pages, Playgama or the
Android/dApp Store app). See "Isolation" below.

## Setup

Needs Node 22+, and the game's own dependencies (`npm ci` at the repo root).

```bash
cd tools/studio
npm install
npm run setup        # builds the game with the capture bridge, extracts facts, indexes assets, installs Chromium
npm run dev          # UI on http://localhost:5180, API on http://127.0.0.1:5181
# or, built UI served by the API:
npm start            # http://127.0.0.1:5181
```

Optional `.env` (copy `.env.example`; it is git-ignored):

| Variable | Use |
|---|---|
| `LLM_PROVIDER` | `offline` (default, no network), `openai-compatible` or `anthropic` |
| `LLM_MODEL`, `LLM_API_KEY`, `LLM_BASE_URL` | Model settings. The key stays on the server. |
| `LLM_PRICE_INPUT`, `LLM_PRICE_OUTPUT` | USD per 1M tokens, for the cost log |
| `CAPTURE_GPU=1` | Use the machine's GPU for capture (default is software GL) |
| `STUDIO_ADMIN_TOKEN` | Require `Authorization: Bearer <token>` on every API call (for hosting behind a login) |
| `STUDIO_HOST`, `STUDIO_PORT` | Bind address (default `127.0.0.1:5181`) |
| `FFMPEG_PATH` | Your own FFmpeg instead of the bundled `ffmpeg-static` |

Other scripts: `npm run game` (rebuild the capture build after game changes), `npm run facts`, `npm run assets`,
`npm test`, `npm run typecheck`, `npm run build`, `npm run check:secrets`, `npm run sample` (end-to-end sample campaign).

## How it works

```
app/       React admin UI                     capture/  the Director (headless Chromium on a virtual clock)
server/    API, job queue, SQLite, LLM        compose/  video composer, graphics, logo system, FFmpeg
core/      pure rules: claims guard, cast,    content/  context loaders, offline writer, generator, planner
           preflight, flash, reframe, scoring skills/   prompt packs (SKILL.md per folder)
context/   product-marketing.md, brand.json,  specs/    destination presets (data)
           facts.json, lore/, asset-rights    styles/   style packs (data)
shots/     shot library (data)                checklists/ launch and community checklists
data/      everything generated (git-ignored): captures, renders, exports, database, capture build
```

**Capture.** `npm run game` builds the game with `VITE_CAPTURE=1` into `data/game-build`. Only that build contains
`src/dev/captureBridge.ts`, and it only activates with `?capture=1`. The Director opens it in headless Chromium with a virtual
clock (rAF, `performance.now`, `Date.now`, timers and `Math.random` all replaced), stages the shot through the bridge (fresh run,
fixed seeds, place, time, weather, cast, props), plays scripted inputs, moves the camera, and steps frames one by one. Each frame
is saved with measurements: where CHAGY, PAKO and the Squirrel are on screen, and optional exact masks rendered by the game.
Loading and warm-up run at quarter size; only filmed frames are rendered at full size.

**Compose.** Clips are reframed per aspect around CHAGY's measured box (an enlargement is reported, never hidden), graded,
given the aura (from the real mask), impact moments (capped), titles, captions, end card, synthesised SFX or cleared music,
loudness normalisation to -14 LUFS, and encoded as H.264. Every output is then measured: flash check, loudness, and an energy
report (hook in 2 s, cut density, hero moment, CHAGY on-screen share, end card, resolution).

**Words.** Text goes through a skill (`skills/<name>/SKILL.md`) with the product context first, then the facts and lore. With no
LLM configured, the offline writer builds drafts from facts and lore only. Every draft goes through the humaniser, the PII
sanitiser (before anything leaves the machine) and the claims guard.

## Daily use

1. **Campaigns** → New campaign → Plan → Capture from the game → Compose → Write drafts → Score.
2. Review: side-by-side 16:9 and 9:16 previews, energy reports, cast coverage, drafts with their claims flags and comments.
   Resolve each flag (with a note), edit or "revise with instructions", then approve. Only `admin` approves.
3. Export pack: one zip with a folder per channel (post, alt text, hashtags), videos, stills, articles with schema,
   `schedule.json`, `coverage.json` and a `.provenance.json` for every file. There is no auto-posting.

## Adding a shot

Shots are JSON in `shots/` (or use the Shots page, which has a live preview of the capture build):

```json
{
  "id": "my-shot", "name": "CHAGY vs two scrappers", "kind": "gameplay", "tags": ["combat", "hook"],
  "cast": [{ "id": "chagy", "role": "hero" }],
  "location": { "x": 0, "z": 90 }, "seed": 7, "timeOfDay": 0.08, "hud": false, "warmupSec": 1, "durationSec": 4,
  "timeScale": [{ "t": 0, "s": 1 }, { "t": 1.2, "s": 0.3 }, { "t": 2.0, "s": 1 }],
  "setup": [{ "do": "weapon", "id": "pistol" }, { "do": "spawn", "kind": "scrapper", "dx": 0, "dz": -10 }],
  "actions": [{ "at": 0.2, "do": "fire", "hold": 2 }, { "at": 1.5, "do": "tap", "code": "Space" }],
  "camera": { "mode": "path", "keys": [{ "t": 0, "pos": [1.3, 2.6, 5.2], "look": [0, 1, -5] }] },
  "beats": [{ "t": 2.0, "label": "scrapper down", "hero": true }]
}
```

- `timeOfDay`: 0 golden hour, 0.22 dusk, 0.5 night, 0.78 dawn. `timeScale` is real in-game slow motion.
- Setup and timeline steps: `weapon`, `spawn` (scrapper, drone, brute, trooper, sentinel, tracker, colossus, maru), `squirrel`
  (prime, rookie, hacker, brawler, overclocked), `pako` (frozen, thaw, squad), `enter` (vehicle index; 6 is the Robotic Crab),
  `pakoRide`, `rift`, `fire`, `tornado`, `lightning`, `power`, `scenic`, `gunship`, and inputs `key` / `tap` (key codes),
  `fire` (hold), `aim` (`nearest` or an offset).
- Camera offsets are in CHAGY's frame: `+z` behind him, `-z` in front, `+x` his right (`"relative": false` for world axes).
  Modes: `follow` (the game camera), `closeup`, `orbit` (`from`/`to` radians around him, 0 = behind), `path`.
- `kind: "isolated"` with `"isolate": "chagy" | "pako" | "squirrel"` draws only that character on a flat background
  (logo and marks).
- `requires` lists fact ids; a planned fact blocks the shot from gameplay use.

## Cast and billing

`context/brand.json` → `cast`: CHAGY is `lead`; PAKO and the Hedonistic Squirrel are `supporting`. Status is `available`,
`planned` or `internal-only`. Change it on the Context page; no code changes. The rules (`core/cast.ts`):

- A supporting character can never be the hero of a shot, a key-art asset or a headline; CHAGY must be the hero of any shot he shares.
- `planned` characters or shots that need planned facts cannot be used as gameplay footage or in ads.
- Coverage: CHAGY in every asset; each available supporting character in at least `coverage.supportingMinShare` of assets
  (default 1 in 3). The campaign's cast coverage report shows the matrix.

## Brand Asset Studio

Destination presets are JSON in `specs/` (editable in the UI) with `sourceUrl` and `verifiedOn`. The Solana Mobile dApp Store
preset was verified on 8 Dec 2026; Telegram and the social presets are `unverified` until someone checks them (Telegram publishes
no limits: verify with test uploads in @BotFather). "Render kit" films every required asset at its exact size, builds icons,
pfps, banners and cards from real frames and brand templates, encodes to the preset's format and size limits, and runs
**preflight** (size, aspect, format, bytes, duration, count, transparency, first-preview orientation, flash, captions). Failing
kits are not zipped. The format engine renders any shot at any ratio or pixel size, 1x to 4x (rendered, not upscaled), as PNG,
JPG, WebP or GIF, with a quality slider and a size-target mode.

## Logo and style packs

Logo page: capture pose candidates (CHAGY isolated mid-action), pick a frame, build the system in each wordmark option
(Orbitron, Russo One, Audiowide): pose cut-out, vector silhouette mark (traced from the game's own mask), horizontal and stacked
lockups, light/dark and one-colour versions, an animated stinger, a usage sheet and a legibility check at 32 px and 512 px.
The owner approves one; `brand.json` records it. Secondary marks for PAKO and the Squirrel come from their isolated captures.
Style packs (`styles/`: hype, epic, chill-cool, ad-safe) have intensity sliders for impact, glow, speed ramp, shake and grain.

## Approval flow

Brief → Plan → Capture → Compose → Score → Review → Approved → Exported. Approval is blocked while a draft has unresolved
claims flags (financial flags need a written human-approval note; banned terms can only be fixed by editing), while a video
fails the flash check, or while a cast rule is broken. Every approval and edit goes to the audit log.

## Adding a skill

Create `skills/<name>/SKILL.md` with front matter (`name`, `description`, `kind`, `version`), rules, output format and a
"Related skills" list. Call it through `content/generate.ts` (`generate({ skill: '<name>', ... })`).

## Isolation and checks

- The game build never includes the studio: Vite only bundles what `index.html` imports, and the bridge is behind
  `import.meta.env.VITE_CAPTURE === '1'`, which production builds do not set. CI (`.github/workflows/studio.yml`) builds the
  game and fails if `captureBridge` appears in `dist/`.
- `node scripts/check-banned-terms.mjs` (repo root) fails if a term from `banned-terms.json` appears under `tools/studio/` or in
  generated output. The extractor scrubs it from anything copied from the game.
- `npm run check:secrets` scans the built UI for keys and for the values of secrets in `.env`.

## Speed (measured in this sandbox, software GL)

About 2.7 s per 1920x1080 frame and about 1 s per 1280x720 frame, plus about 70 s to load and warm up per capture. A GPU
machine (`CAPTURE_GPU=1`) is much faster; not measured here.

## Known limits

- Game audio is procedural Web Audio and is not captured; videos use synthesised SFX or cleared music.
- Capture from a recorded play session is not available: the game's replay buffer only holds 2.5 s of poses for the Echo Shadow.
- No auto-posting (v1). Telegram and social presets are unverified until checked.
