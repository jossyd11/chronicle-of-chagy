# Shadows, ambient light and the light pool (P2)

What each tier does today, how it is checked, and what was left out.

## Tier matrix as built

| Feature | Low | Medium | High |
|---|---|---|---|
| Sun shadow | none (no shadow map) | one following box, 1024, +-30 m, fades out over its outer 35% | `SunLight`: two cascades (three.js built-in, texel-snapped, blended), 1024 each, to 80 m; the near one ends at about 23 m, and the far one skips small casters it does not need (see below) |
| Decals under characters | **blob shadows** (darker, wider; also under trees) | **contact shadows** (small, light) | none |
| Canopy shadows | no (blobs under trees) | trunks only | trunks and canopies |
| Sky lighting (`SkyEnv`, PMREM) | off | rebuilt at most every 10 s, only on a large sky change | rebuilt at most every 4 s on a small change |
| Ambient occlusion | terrain vertex colours carry baked cavity AO (already in the repo) + decals | same + contact decals | same + shadows. Screen-space AO: **not built** (cut order) |
| Cloud shadows | on | on | on |
| Dynamic lights (light pool) | 0 | 2 | 4 |

All of it is cosmetic. Nothing here reads or writes combat state, Time Debt or Daily Challenge scoring.

## Pieces

| Piece | Files | Notes |
|---|---|---|
| Cascaded shadows | `render/stage.ts` (`setCascades`, `CASCADE_RANGE`) | three.js 0.187 ships `SunLight` with two-cascade CSM in `examples/jsm/lights`; it works with every lit built-in material, so no per-material patching (the old `CSM` add-on would have needed it). Replaces the directional sun while on. |
| Shadow fade | `render/shadowFade.ts` | One patch of `shadowmap_pars_fragment`, installed once: shadows fade over the outer 35% of the map. Silently skipped (and tested) if a three.js upgrade changes the chunk. |
| Blob and contact decals | `core/blobShadows.ts` (planning, tested), `render/blobShadows.ts` (1 instanced draw call), `Game.updateBlobShadows` | Sources: CHAGY, enemies (drones are fainter and wider by hover height), squad, vehicles, and on low the trees. They take the scene fog. |
| Cloud shadows | `core/noise/cloudNoise.ts`, `render/clouds.ts` | One scrolling 128 x 128 tile, read by the ground, terrain and grass shaders. It darkens the colour of what it covers (a stand-in for darkening only the sun's share). None at night, thinner in rain, slower with reduced motion. **The tile is a placeholder: the owner's FastNoise2 texture replaces `cloudTexture()`.** |
| Light pool | `core/lights/lightPool.ts` (tested), `render/lightPoolRender.ts`, `Game.feedLights` | Muzzle flash (priority 4), headlight (3), rift (2), CHAGY's lamp (1). Lights fade in and out over 0.12 s; a light that holds a slot keeps it against a near-equal rival. The four old lights are now plain data holders; no effect adds a light to the scene on its own. |
| Sky light tiers | `render/light/skyEnv.ts` | Throttled per tier. See "Not done" for baked probes. |

## The far cascade draws less (high tier)

three.js splits the view for `SunLight` as the average of a uniform and a logarithmic split, so with an 80 m range the near
cascade covers only about 0 to 23 m (this document used to say 35 m). The far cascade's box is a sphere round its whole
slice, so it also caught everything near the player and drew it a second time. `src/core/shadow/farCascade.ts` (pure,
tested) decides what the far cascade keeps, and `src/render/farCascade.ts` applies it by answering "no" to
`intersectsFrustum` for the far cascade's own frustum only (three.js asks once per cascade, per mesh), so the near cascade
and the main view are untouched. The patch exists only while the cascades are on. `?nofarcull` turns it off for an
A/B comparison. Numbers: `docs/PERF_BUDGET.md`.

Cost to the look: past 36 m, small casters (characters, crates) have no shadow, and tree trunks have none beyond the near
cascade (their canopies still do). The Lab's `shadow` view camera moved from 40 m to 30 m so its pole stands where the far
cascade still draws small casters; the check itself is unchanged.

## Lab checks added

| View | Passes when |
|---|---|
| `shadow` (high, medium) | darker inside the expected shadow than at every lit spot; direction and length match the sun |
| `shadowFar` (high) | the far cascade still throws the shadow at 60 m (3x pole, so it is measurable) |
| `shadowFade` (medium) | shadow darkness rises smoothly toward 1 along the edge of the map: no step |
| `shadow` decal check | a bare patch of ground with a decal source is darker than without it on low and medium, and unchanged on high |
| `canopy` (high) | at least one of the six nearest trees throws a canopy shadow (ratio under 0.96; measured 0.86 by day) |
| `cloud` | ground is 2 to 4% darker with cloud shadows by day (measured 0.96), unchanged at night, on every tier |

Light pool, blob planning, cloud noise and the shadow-fade patch have unit tests (22 new tests).

## Measured (busy scene, worst of 15 samples)

| Tier | Draw calls | Single-frame spike | Triangles | P1 |
|---|---|---|---|---|
| high | 239 | 248 | 1.26M | 193 / 851k |
| medium | 170 | 176 | 639k | 175 / 681k |
| low | 129 | 137 | 411k | 125 / 431k |

Medium and low stay inside the 200 and 1.2M budgets, and medium's spike dropped from about 215 to 176 because the sky environment rebuilds less often. **High is over the 200-call and 1.2M-triangle marks in this stress scene.** Cause: both cascades draw the nearby characters (CHAGY about 62k triangles, the squad about 76k, enemies about 10k each), so every skinned mesh is drawn into the shadow map twice. Planned fix, not done: draw a lower detail mesh into the shadow pass, or give the far cascade a smaller caster set. The plan's budgets apply to medium and low; high is flagged for you to decide (accept, or ask me to cut the second cascade).

## Not done, and why

- **Screen-space AO on high.** On the cut list, and high is already over its triangle and call marks.
- **Baked sky probes on medium.** A scene has one environment map, so blending probes by time of day needs a material change (a shader that mixes two environment maps). Instead medium rebuilds the one map rarely. Revisit if the spikes show up on phones in P7.
- **Alpha-tested canopy proxies.** The canopy casts through its real mesh (three.js draws it unswayed into the shadow map). A proxy would cost fewer triangles; skipped because the canopy is a small share of the high-tier cost.
- **A true "sun's share only" cloud darkening.** Needs a patch of the light loop in every lit material.
- **Real-time frame cost.** All numbers above are software-GL counts, not frame times. Phone frame times are P7.

## Decisions taken as defaults (follow-up to P2)

The open items from P2 were settled with the defaults named in this document. Nothing here changes code.

| Item | Default taken | Why |
|---|---|---|
| High tier over 200 calls and 1.2M triangles | Keep both cascades for now. Re-decide in P7 on phone frame times. | The plan's budgets cover medium and low. A high-tier phone that cannot hold the frame already drops itself to medium (`watchFrameRate`). Counts in software GL do not say whether a real GPU minds. If P7 shows it does, the first two cuts are: lower-detail meshes in the shadow pass, then one cascade. |
| Screen-space AO | Cut | It is on the cut list, and high has no budget left. |
| Baked sky probes on medium | Not built; medium rebuilds the one environment map rarely | Needs a material change to mix two environment maps. |
| Alpha-tested canopy proxies | Not built; the canopy casts through its mesh | Small share of the high-tier cost. |
| Cloud darkening only the sun's share | Not built; the colour is darkened | Needs a patch of the light loop in every lit material. |
