# Effects (P6)

Every effect the game plays goes through one interface, `VfxPlayer` (`src/render/vfx/VfxPlayer.ts`).
Game code says *what* (`play('rift.open', x, z)`), never *how*. Effects are cosmetic: they never change
damage, Time Debt, scoring or the Daily Challenge (master plan rule 2).

## How an effect is drawn

| Situation | What plays |
|---|---|
| Low tier, `?safe`, backend failed to load, or the effect has no authored file | The built-in cue from `src/core/vfx/catalog.ts` (rings, bursts, beams, ground telegraphs on the existing `Fx` system) |
| High or medium tier, backend loaded, authored file exists, budget has room | The Effekseer effect |
| Same, but the budget is full (16 on high, 8 on medium) | The built-in cue |

The light flash of an effect always goes through the light pool (priority 1 to 3; the muzzle flash, priority 4,
always wins a slot). The pool allows 4 / 2 / 0 lights on high / medium / low, so on low an effect is a ring or
burst with no light, and it is still readable.

## Time

The player is told the world's speed each frame (`update(raw, timeScale)`). Effekseer advances
`raw * timeScale * 60` frames, so hit-stop (0.08), slow-mo and finishers slow an effect with the world. A paused
game does not update it. Light flashes age with the same scaled time. (The older `Fx` particles still use real
time; the new cues use the player's clock only for lights and authored effects.)

## What is loaded, and when

Nothing of Effekseer is downloaded until an authored effect exists **and** the tier allows it. Today
`src/assets/vfx/` is empty and no catalog entry names a file, so the runtime is never fetched in the shipped game.
When it is fetched, it is two files that are separate from the main bundle:

| File | Raw | Gzip |
|---|---|---|
| `effekseer.js` (runtime, MIT) | 216,603 B | about 43 kB |
| `effekseer.wasm` | 1,201,973 B | about 301 kB |

If the download, the WASM start-up or the first effect load fails, the player marks itself failed and the
built-in cues keep playing. Dropping to low (the frame-rate watcher does this on its own) unloads the backend and
removes its render pass.

## Adding an authored effect (owner)

1. Make the effect in the Effekseer editor. Export `.efkefc` (or `.efk`) with its textures next to it.
2. Put the files under `src/assets/vfx/` (subfolders are fine). Keep one effect under about 1,000 live particles on
   medium; the backend is created with 2,400 instances on high and 1,000 on medium.
3. In `src/core/vfx/catalog.ts` set `file: 'name'` (the path without extension, relative to `src/assets/vfx/`) on the
   entry it replaces. Leave `fallback` and `light` in place: they are what low tier and `?safe` show.
4. Run `npm test`, `npm run build`, then `NODE_PATH=<playwright dir> node scripts/vfx-probe.cjs` and look at the
   effect on high and medium. Effekseer draws into the linear HDR scene target before bloom and tone mapping, so
   colours that look right in the editor may need pulling down.

Effects the contracts ask for: `rift.open`, `rift.pulse`, `rift.seal`, `salvage.crate`, `salvage.pickup`,
`demo.rig`, `demo.blast`, `boss.mark`, `boss.slam` (what each is for is in the catalog).

## The probe

`scripts/vfx-probe.cjs` checks in a browser that: no Effekseer file is fetched before it is needed; the backend loads
on high, draws a sample effect into the scene and does not advance while the game is paused; dropping to low unloads
it; the built-in cue plays on every tier; `?safe` never starts it; the console is empty. The sample effect
(`Laser01.efk`) comes from the EffekseerForWebGL repository's `Release/Resources` and is never shipped.

## Version note

The vendored runtime is the prebuilt `docs/effekseer.js` and `effekseer.wasm` from EffekseerForWebGL commit
`accb827e32e60d3986fe9924237ebe81d98b55f0` (SHA-256 of the JS `515bf5f0...b7ad`, of the WASM `ad29bcee...6ff775`).
The typings in `src/render/vfx/effekseer.d.ts` come from the same repository's `Release/` folder and are slightly
older than the runtime: `effekseer.setSetLogEnabled` is typed but does not exist in the shipped JS, so the backend
does not call it.
