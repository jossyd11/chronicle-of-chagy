# Cards rights ledger (Series 1 pilot)

One row per asset used by the 18 pilot cards. Source and right are copied from `docs/ASSETS.md`, `docs/asset_manifest.csv` and `docs/THIRD_PARTY.md`. Nothing here is a legal conclusion. Anything unknown is a **TODO for the owner**, and the right needed for every row is **commercial print and sale**.

Status key: `recorded` (a source is written down in the repo), `TODO` (owner must supply it).

## Models

| Asset | Used by cards | Source (from repo) | Owner / right held | Date | Proof | Status |
| --- | --- | --- | --- | --- | --- | --- |
| `src/assets/chagy.glb` | 001, 018 | Generated in Meshy AI (`docs/ASSETS.md`) | Project owner holds commercial rights to main character assets (blueprint). TODO: Meshy plan and terms that apply to commercial print | TODO | TODO: Meshy account plan, terms version, export record | TODO |
| `src/assets/squirrel.glb` | 002, 004, 005, 006, 007 | Fetched from IPFS via Pinata, CID `bafybeiedrjbihqfzu67o5yf4ouyv7kbxngnuj7n2hy2b6vzqjudz7yufkq` (`docs/ASSETS.md`) | "Rights to use confirmed by the project owner." TODO: who created it, and whether the right covers print and sale | TODO | TODO: written record from the creator or the tool used | TODO |
| `src/assets/pako.glb` | 003 | Supplied by the project owner (Google Drive, December 2026). Original source and rights are already a TODO in `docs/ASSETS.md` | TODO | TODO | TODO | TODO |
| `src/assets/world/veh_shared_crab_red_a_lod0.glb` | 013 | `loose/Robotic_Crab_Vehicle_Red_20261204_animate.glb` (`docs/asset_manifest.csv`) | "owner confirmed rights to use" (manifest). TODO: the tool or creator, and print and sale scope | TODO | TODO | TODO |
| MARU, Hunter Drone | 008, 010 | Procedural, built in code by this project (`src/render/enemyModels.ts`); no model file | Project code. TODO: owner confirms the look is final for print | n/a | repo history | recorded |
| Weapon models (Horizon Rail, Temporal Lance) | 011, 012 | Procedural, built in code by this project (`src/render/weaponModels.ts`, upgraded for the cards); no model file | Project code | n/a | repo history | recorded |
| BIGBANG model | 009 | Card-art proposal built in code (`src/cardstudio/props.ts`) from the story bible description; not in the game | Project code. TODO: owner approves the design or supplies a model | n/a | repo history | TODO |
| Studio props: Mend Dome, Rift Cage, stasis bubble, Yawa Zone debris | 014 to 017 | Procedural, `src/cardstudio/props.ts` | Project code | n/a | repo history | recorded |

## Scenes and backgrounds

| Asset | Used by cards | Source | Right | Status |
| --- | --- | --- | --- | --- |
| Regions `mend-dome`, `yawa-zone`, `biochemical-campus`, `golden-savanna`, `burrow-labs`, `maru-foundry` | 001 to 018 | Built in this repo (`src/core/regions/regionData.ts`, environment profiles) | Project code and procedural scenes. TODO: confirm no third-party textures or meshes feed these scenes | TODO |
| Frozen Christmas Eve background | 003, 017 | Does not exist in the game | n/a | TODO: build in the studio or drop |

## Fonts

| Asset | Source | Licence | Status |
| --- | --- | --- | --- |
| Orbitron 5.3.0 (`@fontsource/orbitron`) | npm | SIL Open Font License 1.1 (`docs/THIRD_PARTY.md`) | TODO: record the licence text and confirm embedding in print PDFs is permitted for the exact files used |
| Rajdhani 5.3.0 (`@fontsource/rajdhani`) | npm | SIL Open Font License 1.1 (`docs/THIRD_PARTY.md`) | TODO: same as above |

## Text

| Asset | Source | Status |
| --- | --- | --- |
| Flavour lines (CHAGY, PAKO, Thaw) | `docs/story-bible.md`, verified verbatim by the validator | recorded |
| Prime line "Took you long enough." | `docs/blueprint-squirrel-arc.md` section 3.4, not the story bible | TODO: owner confirms |
| Names and stats | Game data, verified by the validator | recorded |

## AI-generated art

Record the tool, version and terms for each model used. Meshy AI is the only generator named in the repo (CHAGY). TODO: evidence for the squirrel and PAKO models.
