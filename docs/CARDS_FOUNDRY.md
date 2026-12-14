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
npm run cards:package   # C5: press sheets with crop marks, manifest and checksums, to cards/out/print (add -- --copies=3 or -- --template=path)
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

## Print package (C5)

`npm run cards:package` runs the proof first and **refuses to make a package while it has errors** (CS-R5: low-resolution art, text outside the safe area and the like). It then writes `cards/out/print/`:

| File | What it is |
|---|---|
| `sheets/sheet-front-NN.pdf`, `sheet-back-NN.pdf` | Press sheets, one page each, the faces at exact millimetre positions at 600 dpi, vector crop marks and registration targets, a slug line. The pilot set is 18 cards, so it is one front and one back sheet. |
| `cards/<id>-front.pdf`, `cards/back.pdf` | Each face alone with its bleed, for a printer that lays out its own sheets. |
| `manifest.csv` | Every file (bytes, SHA-256) and every placement (card, copy, column, row, position and size in mm, resolution). |
| `checksums.sha256` | `sha256sum` format, every other file. |
| `PRINT-SPEC.txt`, `template.json` | The specification in words, and the template the sheets were made from. |
| `preview/` | PNG previews of the sheets for a quick look. |

The same build gives byte-identical files. `verifyPackage` re-checks a finished package from its files alone (checksums, manifest, page sizes, one page per sheet, counts, no two cards in one slot, nothing off the sheet) and runs at the end of every build.

### The template

`tools/card-foundry/printer.generic.json` is a **stand-in**: a 19 x 13 in sheet, 6 x 3 cards, grid centred, crop marks 1.5 mm outside the grid. Send the printer the package, ask for their template, and put their numbers into a copy of that file (`--template=path`, relative to the repo). Set `"approved": true` only when they have confirmed the files; until then every sheet's slug line says "GENERIC TEMPLATE, NOT CONFIRMED" and the build warns.

What a template can set: sheet size, columns and rows, the gap between cards, where the first card starts (otherwise the grid is centred), the marks (length, offset, weight, registration targets on or off), and how back sheets are mirrored. What it cannot change: the card's trim (63.5 x 88.9 mm) and bleed (3.175 mm); the faces are built to those. A printer that needs more bleed means rendering the faces again, and the template check says so.

### What to ask the printer

1. Their sheet size, grid and template (and a die-line for the corner cut).
2. Their ICC profile and rendering intent. **The faces are sRGB RGB; many printers want CMYK or PDF/X. That conversion is done with their profile, not guessed here.** Run a colour proof before the pilot.
3. Whether they take one PDF per sheet or per card, and how they want marks and bleed.
4. Their tolerance for centering, so it can be set against the 2 px design tolerance.
5. Stock and one uniform varnish. No foil, acetate, metal, die-cut shapes or odd thickness until a grader approves.

A front sheet is large (about 68 MB for 18 cards): the faces are embedded losslessly at 600 dpi. The back sheet is small because one shared image is reused.

## Digital slab view (`npm run cards:slabs`)

Needs `cards:build` first. Writes `cards/out/slab/<id>.png` (900 x 1440, git-ignored) and one preview,
`docs/media/cards/slab-preview.jpg`. The frame is a neutral clear case with a plain label (card name, `YAWA ZONE · NNN/072`
and a grade box). It carries no grader name, logo, colours or label layout; once a verified registry row exists the real grader,
grade and certificate print as plain text. A test fails if the frame ever names a grader.

## C8 waves

CHAGY, PAKO and the squirrels lead the set, so the six humanoid robot enemies planned for wave 1 were dropped (the game's
models for them are near copies of one blocky figure and read as the same card six times). The robots in the set are the
pilot's: MARU, BIGBANG and the Hunter Drone.

**Wave 1 (`cards/master.json`, cards 19 to 29), in the game and the Vault.**
CHAGY with the Temporal Lance, Scatter Coil and Fracture Hammer; the missions The Hack Heist (Hacker), Hold the Line (Brawler)
and Roaming Cages (Rookie in a Rift Cage); and the weapons Chrono Pistol, Scatter Coil, Visor Laser, Fracture Hammer and Rift Seeker.

**Wave 2 (`cards/wave2.json`, cards 30 to 34), Foundry only.**
The power-ups, each with a character: TIME DILATION (CHAGY among shots hanging in slowed air), OVERCLOCK (the Overclocked squirrel
in current), AEGIS (PAKO inside a lattice shield turning bullets back), SLIPSTREAM (CHAGY at a run) and CHRONO NOVA (CHAGY at the
centre of a shockwave). The Echo Shadow power-up is already card 18.

**Wave 3 (`cards/wave3.json`, cards 35 to 46), Foundry only.**
Twelve regions, each with the character its dominance calls for: Biochemical Campus, Golden Savanna, Burrow Labs, Acorn Spire,
Mercenary Row, Paradox Market, Singularity Fields, Fractured Coast, Glass Highway, Maru Foundry, Ancient Ruins and The Knot. Landmarks
are built from primitives in `src/cardstudio/regions.ts`, recorded as card-art proposals in each card's `todos` (the game has no scenes
for most of these regions yet). Limp City is left out until the owner decides its display name (`src/core/regions/regionData.ts`).

Names and stats come from the game's data and are checked, with the pilot, by `tests/cardFoundry.test.ts`. Add `--master` to
`capture`, `build`, `proof`, `contact` and `slabs` to include all three waves (contact sheet: `docs/media/cards/contact-sheet-master.jpg`).
`gallery` always builds the pilot and wave 1 only, regardless of flags. `package` refuses `--master` and stays pilot-only, so the physical
run is the pilot. `tests/cardBundleBoundary.test.ts` asserts directly, by id, that wave 2 and wave 3 never reach the unlock rules table,
the Collection Book views, the shipped card art or the public Card Vault; the other card tests (`economy.cards.test.ts`, `cardVault.test.ts`)
guard the same boundary indirectly, by comparing the shipped files against a pilot+wave1 deck built by value.

**Art detail.** `src/cardstudio/fx.ts` adds studio-only detail: a faceted display stage under each weapon, and an effect that shows what it
does (seven pellets for the Scatter Coil, a piercing bolt with ripples for the Lance, a shockwave and thrown debris for the Hammer, a
homing arc for the Seeker, a rail tracer for the Horizon Rail), plus the five power-up effects. The game's weapon models are unchanged
(at most 4 draws), because the studio is a separate build. The Visor Laser has no held model, so its card shows CHAGY firing it from the visor.

Real game data not yet on a card: 11 missions and the short intro, plus the power-ups of wave 2 and the regions of wave 3 once approved.
