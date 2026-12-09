# Approved CHAGY logo

Owner-approved on 2026-12-09. The Studio uses these files for kits and end cards whenever
`context/brand.json` has `logo.approved: true` (see `currentLogo()` in `compose/logo.ts`).
Local rebuilds in `data/brand/logo/` do not replace them; to change the logo, rebuild on the
Logo page, approve the new one, and commit its files here.

## Source
- Wordmark font: Orbitron (the game's own display font).
- Pose: a real in-game render of CHAGY, isolated, from capture `logo-pose-chagy-1600x1600-mxfnknv5`,
  frame 22 (weapon raised), shot `shots/logo-pose-chagy.json`.
- Game build: commit `d94433a`, plus the capture bridge changes that were later committed in `effa1a6`.
- Details: `primary/logo.json`.

## Files
`primary/`
- `lockup-horizontal-*.png`, `lockup-stacked-*.png`: dark, light, transparent, one-colour white and one-colour dark.
- `mark-silhouette*.svg`: vector mark in cyan, dark and white.
- `mark-32.png`, `mark-64.png`, `mark-512.png`: the mark on a transparent background. Legibility passes at 32 px and 512 px.
- `mark-icon-512.png`: opaque app-icon version.
- `pose-cutout.png`: the transparent pose cut-out.
- `stinger.mp4`: 1.6 s animated logo.
- `usage-sheet.png`: clear space, minimum sizes and do-nots.

`secondary/pako/`, `secondary/hedonistic-squirrel/`
- `mark.svg`, `mark-512.png`, `cutout.png`: the supporting-character marks. They never replace CHAGY's mark.
