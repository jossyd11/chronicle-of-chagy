---
inclusion: always
---
# Tech

- Vite + TypeScript (strict) + Three.js + Vitest + fast-check. Versions are pinned in `package.json`.
- Scripts: `npm run dev`, `npm run build` (typechecks first), `npm test`, `npm run check:assets`.
- **`src/core` must never import `three` or touch the DOM.** It is pure, deterministic and property-tested.
- Randomness in core goes through `Rng` (`src/core/rng.ts`).
- No external audio files. All sound is procedural WebAudio (`src/audio/AudioEngine.ts`).
- No CDN fonts. Fonts come from `@fontsource/*` (OFL) and are bundled.

## Performance budget
- 60 fps on a mid-range laptop at 1080p, `high` quality. `low` quality (no bloom, no shadows, no MSAA, no ghost echo) must hold 60 fps on integrated GPUs.
- Model: `chagy.glb` stays under 6 MB (checked by `scripts/check-assets.mjs`). The Echo Shadow and ghost share its geometry.
- At most ~2600 live particles (pooled), 28 rings, 24 beams, 12 telegraphs. No per-frame allocation in hot loops where avoidable.
- Initial JS under 250 kB gzip.

## Replaceable seams
- `MaterializeEffect` (`src/render/materialize.ts`) is an interface. The default is a noise dissolve. Another effect only has to implement it.
