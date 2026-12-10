# Jolt Physics spike: cosmetic debris (P6)

**Decision: no-go for now.** Reasons below. Revisit only if the P7 phone numbers show frame-time headroom.

## What was tested

Jolt Physics 1.1.2 (`jolt-physics` on npm, MIT) as a cosmetic-only system: a crumbling wall or a toppled rig as
24 to 96 dynamic boxes on a flat floor, launched upward and left to settle. It would never decide an outcome.
`scripts/jolt-spike.mjs` is the benchmark (not part of the build; run with `JOLT_DIR=<dir with node_modules/jolt-physics>`).

## Numbers

| Item | Value |
|---|---|
| WASM (`jolt-physics.wasm.wasm`) | 2,027,832 B raw, 753,161 B gzip, 511,895 B brotli |
| Glue JS (`jolt-physics.wasm.js`) | 970,094 B raw, 138,692 B gzip, 95,044 B brotli |
| Start-up (Node 22, desktop CPU) | 45 ms |
| 24 boxes, 300 steps | median 0.001 ms, p95 0.55 ms, max 1.8 ms |
| 48 boxes | median 0.09 ms, p95 0.48 ms, max 0.9 ms |
| 96 boxes | median 0.41 ms, p95 0.92 ms, max 1.3 ms |

The median is near zero because boxes fall asleep once they settle; p95 is the figure for the first second of a
collapse. These are desktop numbers. A mid-range phone is commonly three to six times slower in WASM, which would put
a 96-box collapse at about 3 to 5 ms for the first second, on a frame budget of 16.7 ms that the high and medium tiers
already spend (docs/PERF_BUDGET.md). Nothing here was measured on a phone.

## Why no-go

1. **Weight.** About 890 kB gzip of lazy download (WASM plus glue), 2.6 times the Effekseer runtime, for one cosmetic.
   On Android it also grows the APK or the first-run download.
2. **Phone cost is unknown and probably not free.** Debris needs a physics step and a transform copy into instanced
   meshes every frame, on tiers that are already at or past the draw-call and triangle budget on high.
3. **A cheaper stand-in exists.** `Fx.burst` with gravity, plus the `demo.blast` and `rift.seal` cues, already
   sells a rig falling. A pure-TypeScript hop-and-settle for 20 boxes (no collision between them) costs well under
   0.1 ms and adds no download.
4. **Rule 3 cost.** Every optional system needs a tier gate, a flag, a fallback and a `?safe` path. For a cosmetic
   that the master plan itself puts first in the cut order, that is a lot of surface.

## If it is revisited

Use `jolt-physics/wasm` (not `wasm-compat`, which embeds the WASM in the JS and is 912 kB gzip by itself), load it
lazily on high only, cap at 48 bodies, put the step on the world's time scale, and make the result nothing more than
transforms of instanced boxes. The `cosmeticPhysics` capability already exists in `core/mission/types.ts` and is
false everywhere.
