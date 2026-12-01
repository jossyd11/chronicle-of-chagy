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

## Touch and mobile
- Touch mode turns on for coarse pointers, on the first touch, or with `?touch`. It is driven by `Input.touchMode` and the `touch` class on `<body>`.
- Touch input goes through `src/ui/TouchControls.ts` into `Input` (`setStick`, `virtualPress`). Game rules must read `Input`, never touch DOM events directly.
- Every touch control tracks its own `pointerId`. Never use shared "is pressed" state for a stick or button.
- The page must never scroll, zoom or select: `touch-action: none`, `position: fixed`, `viewport-fit=cover`, and safe-area insets on all edge-anchored UI.
- Touch devices start on `low` graphics. `Game.watchFrameRate` drops `high` to `low` once if the average frame time is above ~34 ms.
- Landscape only on phones: a portrait phone shows `#rotate` and the game pauses.
- Test touch layouts at 844x390 (phone), 667x375 (small phone), 1024x768 (tablet), and portrait 390x844.

## Animation
- CHAGY has no animation clips. Never add keyframe data for him; extend the procedural rig in `src/render/chagy.ts`.
- Bone names (`bone_N`) and what they are are listed in the comment above `POSED`. New bones must be added to `POSED` parent-first.
- Drive animation from measured motion and game events (`shoot`, `draw`, `hit`, `setDead`, `setArmed`), not from per-frame flags passed in by `Game`.
- Gait phase must advance with movement only, never with world position or wall-clock time.
- Use `?debug` and `window.__chagy.closeup(true)` for a close-up camera when reviewing poses.
