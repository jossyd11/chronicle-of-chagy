# Kiroween 2026 submission pack

## Checklist (all required unless marked bonus)
- [ ] Registered on Devpost; Kiro credits claimed (done)
- [ ] Category selected: **Costume Contest** (change only if you pivot)
- [ ] Public GitHub repo, **MIT LICENSE visible** in the About section
- [ ] `/.kiro` folder committed (steering, specs, hooks); not in `.gitignore`
- [ ] Live playable URL; tested in a clean/incognito browser
- [ ] Demo video **under 3 min**, public on YouTube, shows the game on the device it was built for, no copyrighted music
- [ ] Text description of features and functionality
- [ ] "How I used Kiro" write-up (template below)
- [ ] Pre-existing work disclosed (`docs/ASSETS.md`)
- [ ] Submission made before **Dec 4, 2:00 pm PST**; draft saved early
- [ ] Bonus: **Blog post** (mentions Kiroween 2026; published during submission period; URL in form)
- [ ] Bonus: **Social Blitz** post starting with `#KiroweenHackathon26` + link in form
- [ ] Bonus: Ghost of Kiroween Past (only if you registered for Kiroween 2025)

## Short description (draft for Devpost)
**Chronicle of CHAGY** is a haunting 3D browser action game. You play CHAGY, a mad scientist whose experiments with time
left the world owing him a debt. Fight well (chain kills, dash through attacks) and time lends you power-ups: slow the world,
raise a reflecting shield, or summon your Echo Shadow, which replays every shot and dash half a second late so it strikes
robots a second time. But every weapon you materialize from thin air, every dash and every echo raises your Time Debt, and as
the debt rises the world itself glitches, desaturates and whispers, until time collapses on you. Built with Kiro using spec-driven
development, steering docs, agent hooks and property-based tests.

**Daily Challenge (Social S1).** A seeded run per UTC day with a daily modifier, an 8-minute clock and a win on MARU,
a share card (landscape and story) with Web Share, and a deep link that shows the shared score. Judges should know: scores are
computed and stored **client-side only** and are **unverified** (no server, no network request, no personal data). The share
code has a checksum against typos, not against cheating. The card and banner say *UNVERIFIED*. `?social=0` disables it.

## "How I used Kiro" (honest draft)
Only claims backed by something in the repository are stated as fact. Items marked **TODO (owner)** need your own
experience and must be filled in or deleted before submitting. Do not claim anything that is not in the build.

**Which Kiro:** the Legion-and-World work was done in **Kiro Web**, driven by an agent working on a feature branch.
TODO (owner): add how you used the IDE, CLI or Crew earlier, and how they differed.

**Spec-driven development:** `.kiro/specs/legion-and-world/` holds EARS requirements with stable IDs (G1 to G7, V1 to V7,
L1 to L8, R1 to R7, W1 to W7). Tests cite those IDs in their names, for example "Stasis Shield (requirement L6)", so a
requirement can be traced to the test that guards it. What it did NOT do: it did not stop the scope from outgrowing the
build. The spec lists far more than is built, and `docs/STATUS.md` records the gap honestly.

**Steering docs:** `.kiro/steering/quality-bar.md` turned "top-notch visuals" into numbers the project could be measured
against. Measuring against them found a real violation: **236 draw calls at the highest tier against a budget of under 200**
(`scripts/perf-probe.cjs`). The cause was about 80 calls from six parked vehicles; merging their static parts took the scene to
188. `.kiro/steering/lore.md` was updated to reframe CHAGY's Echo Shadow as a time echo rather than an injury.

**Agent hooks:** three hooks exist (`core-tests-on-save`, `asset-budget-check`, `lore-consistency`).
TODO (owner): say whether any of them fired and what they caught; this build did not verify it. One related fact: the asset
budget script (`npm run check:assets`) was failing on a git-ignored 42 MB backup that is never shipped, so it reported a
failure that was not real. It now skips `source/` folders.

**Property-based testing (fast-check):** 174 tests, including properties for ally and squad rules, the Stasis Shield, BIGBANG,
regions, saves and quality tiers. Specific things the tests caught:
- A property test fed `NaN` as a frame time to `RiftCage.tick` and found that one bad frame would permanently corrupt unbinding
  progress. This is the clearest case where property-based testing found something a hand-written example would not.
- A unit test found that BIGBANG's countdown threw away leftover time when a pause ended mid-tick.
- A test on environment-profile blending found that `a + (b - a) * 1` is not always exactly `b` in floating point, so a finished
  cross-fade could settle slightly off target.
- A static guard test fails if any ally, squad, rift, rescue, hacking or link module imports Time Debt. It was checked by adding a
  forbidden import and watching the test fail.
Not found by tests: an invalid `#00000000` colour that logged a console warning. The perf probe's console capture found that.

**Custom agents / MCP / Powers:** no MCP servers or Powers were used. The agent used a context-gathering sub-agent to map the
codebase, the `@gltf-transform/cli` tool to compress the Squirrel model (2.6 MB to 914 KB), and Playwright from small scripts to
take screenshots and measure draw calls. TODO (owner): add anything you used yourself.

**What I would do next:** build the Cage Chamber, the full Unbinding cinematic, PAKO's Thaw and the BIGBANG arena on top of the
tested rules; supply `pako.glb`; wire the region framework into the game; split `Game.ts`, which is still about 3,600 lines.

## Demo video storyboard (target 2:40)
| Time | Shot |
|---|---|
| 0:00-0:15 | Cold open: lab in ruins, CHAGY's shadow trailing late. Tagline: "Time is not a tool. It is a debt." |
| 0:15-0:40 | Title screen, then gameplay start; weapon materializes from thin air |
| 0:40-1:20 | Echo Shadow demo: lure robots, echo strike lands, show the 0.5 s lag |
| 1:20-1:50 | Time Debt rising: HUD jitter, desaturation, then Temporal Backlash |
| 1:50-2:15 | Boss MARU fight highlights |
| 2:15-2:40 | "Built with Kiro": show `/.kiro` folder, specs, steering, hooks, property tests passing |
| 2:40-2:50 | Live URL + repo link |

Record gameplay at 1080p; voice-over optional. Use only music you own or generate.

## Blog post skeleton (publish on Medium / Dev.to / Hashnode during the submission period)
Title idea: *How I built a haunting 3D game in days with Kiro (Kiroween 2026)*
1. This post was written as part of the **Kiroween 2026 hackathon** (required line).
2. The idea: shadow that lags, Time Debt as the haunting.
3. How specs and steering kept the build coherent.
4. Property-based testing the replay buffer.
5. What surprised me; link to repo, live game, video.

## Social post draft (must START with the hashtag)
> #KiroweenHackathon26 My favorite thing about Kiro: steering docs. I fed it my story bible and art direction, and it built a
> 3D game where your shadow replays your moves 0.5 s late, and stayed on-lore the whole way. Chronicle of CHAGY, play it: [URL]

Add a short video or GIF; the Kiro team judges post quality and original voice, so write it in your own words.
