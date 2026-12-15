# Clip tracker

One row per clip in the playbook's capture list (`docs/MARKETING_PLAYBOOK.md`, Section 4). How to record each one: [`CLIP_RUNBOOK.md`](CLIP_RUNBOOK.md).

**Status:** `planned` → `captured` → `cut` (captions and end card, both shapes) → `published`.
**Owner:** who records it. **Raw link:** shared storage, not the repo. **Hardware:** PC with GPU, or the phone model.

## Capture list

| # | Clip | Length | Status | Owner | Hardware | Raw link | Cut-downs | Published at |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Echo Shadow dash that cuts through enemies (Echo Strike) | 8 s | planned | Jossydee | | | | |
| 2 | LONG SHOT: Horizon Rail kill with the slow-mo callout | 8 s | planned | Jossydee | | | | |
| 3 | Hoverbike melee swing from the saddle at speed | 8 s | planned | Jossydee | | | | |
| 4 | Grass fire spreading with heat haze | 10 s | planned (stand-in below) | Jossydee | | | | |
| 5 | Waterfall dive into the plunge pool | 8 s | planned (stand-in below) | Jossydee | | | | |
| 6 | Unbinding a Rift Cage | 10 s | planned | Jossydee | | | | |
| 7 | PAKO thawing from his stasis bubble | 10 s | planned | Jossydee | | | | |
| 8 | Time Debt from STABLE to COLLAPSE | 12 s | planned | Jossydee | | | | |
| 9 | Chat sends a robot swarm (`?kicksim` test recording, or a real stream) | 12 s | planned | Jossydee | | | | |
| 10 | Daily Challenge card and a friend opening the link | 10 s | planned | Jossydee | | | | |
| 11 | Phone touch controls in landscape | 10 s | planned | Jossydee | real phone | | | |
| 12 | MARU boss opening | 10 s | planned | Jossydee | | | | |

## Stand-ins already in the repo

Real in-game footage from the effect work, usable until a full-quality take replaces it.

| For clip | File | Length | Status | Published at |
| --- | --- | --- | --- | --- |
| 4 | `docs/media/grass-fire/heat-haze.webm` | 5 s | captured (landscape only, no captions) | `/streamers/kit/clips/grass-fire.webm` |
| 5 | `docs/media/water/after-dive.webm` | not recorded | captured (landscape only, no captions) | `/streamers/kit/clips/waterfall-dive.webm` |

## Cut-downs to make

| Cut-down | From clips | Status |
| --- | --- | --- |
| Trailer A, 15 s (combat: Echo, Long Shot, hoverbike) | 1, 2, 3 | planned |
| Trailer B, 15 s (world: fire, water, rift, PAKO) | 4, 5, 6, 7 | planned |
| Trailer C, 15 s (Time Debt and the Daily Challenge) | 8, 10 | planned |
| Launch trailer, 45 s, landscape | all | planned |
| Ad-ready video, 30 s, portrait, captions | 1, 2, 8, 10 | planned |
| Six looping GIFs | 1, 2, 4, 5, 6, 7 | planned |

## Checks before a clip is marked `published`

- [ ] Real game footage, with the real game visible from the first second
- [ ] Only the game's own audio
- [ ] Captions burned in, title card and link in the last 2 seconds
- [ ] Both shapes exported (9:16 and 16:9), each under 30 MB
- [ ] Staged or simulated material labelled where it matters (clip 9 is simulated chat unless it comes from a real stream)
- [ ] File added to `docs/ASSETS.md` if it ships on the site
