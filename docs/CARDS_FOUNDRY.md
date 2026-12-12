# Card Foundry: how to run it

The Foundry turns `cards/series1.json` and the game's own models into print faces. Code is in `tools/card-foundry/` and `src/cardstudio/`. Heavy output goes to `cards/out/` (git-ignored). The contact sheet is committed at `docs/media/cards/contact-sheet-series1.jpg`.

## Setup (once)

Playwright is not a project dependency. Install it anywhere outside the repo and point two variables at it:

```bash
mkdir ~/pw && cd ~/pw && npm init -y && npm i playwright-core
export PLAYWRIGHT_DIR=~/pw                      # folder whose node_modules has playwright-core
export CHROMIUM_PATH=/path/to/chrome            # optional if Playwright can find its own browser
```

## Commands

```bash
npm run cards:studio    # build the capture studio (vite --mode cards) into tools/card-foundry/.studio
npm run cards:capture   # C2: render each card's art, 3000 x 4200 transparent PNG, to cards/out/art
npm run cards:build     # C3: front and back faces, 1650 x 2250 px PNG and one-page PDF, to cards/out
npm run cards:contact   # contact sheet of all faces
npm run cards:gallery   # C6: WebP cards (400 and 800 px, trimmed, rounded), social image, cards.json and the Card Vault page into public/vault
npm run cards:proof     # C4: data check under vitest, then every proof check; fails on any error
```

Add `--only=hero-chagy,ally-prime` to `capture`, `build` and `proof` for a subset (run the CLI directly after `npm run cards:cli`). `gallery` and `contact` always use the whole deck and refuse `--only`: they replace the Vault and the game's card files, and a partial deck would delete the rest. `proof` refuses to run without `--data-checked` (the npm script passes it after the names, stats and ids have been checked against the game); `--skip-data` skips that on purpose.

## Look

Each face is built from layers: a region-coloured sky, an aura in the card's rim colour, light shafts, region silhouettes (campus crystal towers, savanna acacias, burrow stalactites, foundry chimneys, the Mend Dome, Yawa Zone pillars and bubble), dust and bokeh, the studio render with a soft bloom copy, rarity sparkles, grain and a vignette. Decoration is generated from the card id, so a card always looks the same. The print PDF holds the 600 dpi face as one image, so filters and blend modes are never re-rasterised at screen resolution. The outer frame band stays one flat colour; all decoration sits inside it.

## What the numbers are

- Trim 1500 x 2100 px (2.5 x 3.5 in at 600 dpi). Bleed 75 px (3.175 mm). Face 1650 x 2250 px, which is exactly 198 x 270 pt, so the PDF page needs no rounding.
- One flat 64 px frame band on every side of every face. Centering is measured on it and must be within 2 px.
- Text stays 71 px (3 mm) inside the trim. Art must print at 600 dpi or better (the captures give about 1400 dpi).
- The studio is only built with `--mode cards`. The web, Android and Playgama builds do not contain it.

## Proof checks

Size, centering, bleed, die-cut corner arc, safe area, art resolution, colour range (warning), name, number, line and stat text against the card data, rights ledger rows for every model and font, PDF page size, one page, and a full-resolution face image inside the PDF. Names, stats and ids against the game run in `tests/cardFoundry.test.ts`. Each check has passing and failing tests in `tests/cardProof.test.ts`.

Outputs are deterministic: art and face PNGs are byte-identical across runs, and PDF dates are pinned.

## Card Vault (C6)

`npm run cards:gallery` (after `cards:build`) also writes the game's own card pictures (`src/assets/cards`, one 520 px WebP each) and `src/ui/economy/cardsData.ts` for the Collection Book's Cards tab. It writes `public/vault/`, which ships at `/vault/` in the web build only (the Android and Playgama builds drop it). It holds `index.html`, `vault.css`, `vault.js`, `cards.json` (the card data the game's Cards tab will read), `og.jpg` and 36 small WebP files (about 1.4 MB).

- The page repairs a missing trailing slash (`/vault` becomes `/vault/`), ignores unknown `#links` and follows the browser's back and forward buttons.
- Only public fields leave the deck: name, number, type, rarity, stats, the story line and image paths. Studio specs, source paths and todos never do.
- The page has rarity and type filters, name search, a viewer with front and back, previous and next, copy link and `#card-id` deep links. It makes no network calls, stores nothing, and respects reduced motion.
- "Not listed yet" is a disabled placeholder for the later Find this card link.
- `tests/cardVault.test.ts` fails if the committed files differ from what the deck would produce, so run `cards:gallery` after any change to `cards/series1.json` or the faces.
