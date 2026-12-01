# Chronicle of CHAGY

> *Time is not a tool. It is a debt.*

A 3D browser action game built with **Kiro** for **Kiroween 2026** (category: Costume Contest).

CHAGY, a self-proclaimed mad scientist, tampered with time. Now his shadow lags half a second behind him,
a robot apocalypse is at the door, and every weapon he materializes from thin air adds to his **temporal debt**.

## Core mechanic: the Echo Shadow
Your shadow replays your last moves **0.5 s late**. Bait robots into its path, let its echo strike hit them a second time,
but each echo and each materialized weapon raises your Time Debt. Max out the debt and you suffer a Temporal Backlash.

## Run locally
```bash
npm install
npm run dev      # development
npm test         # unit + property-based tests
npm run build    # production build
```

## Built with Kiro
Steering docs, spec-driven development, agent hooks and property-based tests all live in [`/.kiro`](.kiro/).
See [`docs/SUBMISSION.md`](docs/SUBMISSION.md) for the full write-up.

## Pre-existing work (disclosed)
See [`docs/ASSETS.md`](docs/ASSETS.md).

## License
MIT, see [LICENSE](LICENSE).
