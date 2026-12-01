# Build plan: Chronicle of CHAGY

**Deadline: Friday Dec 4, 2026, 2:00 pm PST (22:00 UTC). No extensions.** Aim to submit Thursday night.

## Before you open Kiro (30 min)
1. Create a **public GitHub repo** `chronicle-of-chagy`; push this kit as the first commit (LICENSE and /.kiro included).
2. Paste your full story bible into `docs/story-bible.md`.
3. Put the CHAGY `.glb` (and the Xand3dmachine fork link/licence) into `docs/ASSETS.md`.
4. Open the repo in **Kiro IDE**. Make sure you're signed in with the account that received the credits.
5. Confirm steering files show up in Kiro's steering panel and hooks are listed.

## Schedule
| Day | Goal | Done when |
|---|---|---|
| Sun Nov 29 | Repo, steering, spec approved, scaffold, core logic (tasks 1 and 2) | `npm test` green, property tests pass |
| Mon Nov 30 | Render foundation + Echo Shadow visible (task 3) | CHAGY moves, cyan echo trails 0.5 s late |
| Tue Dec 1 | Combat slice (task 4) | One wave playable, weapons materialize |
| Wed Dec 2 | Haunting layer (task 5) | Debt changes the look, backlash works, all screens styled |
| Thu Dec 3 | Content + ship (tasks 6 and 7) | Boss, perf pass, **live URL deployed**, video recorded |
| Fri Dec 4 | Buffer only | Submit before noon PST if not already done |

If a day slips, cut in this order: visor laser, brute robot, second weapon variants, boss phases. **Never cut** the Echo Shadow, Time Debt visuals, polish of title/lose/win screens, or the demo video.

## Kiro credit budget (4,000 credits; redeem before Dec 4)
| Share | Use |
|---|---|
| ~20% | Spec and steering refinement, scaffold |
| ~45% | Core logic + combat + render implementation |
| ~20% | Haunting layer and UI polish (highest scoring per credit) |
| ~10% | Bug fixing, performance, deploy |
| ~5% | Reserve for the last day |

Credit-saving habits:
- Use **spec mode** for the core systems, and **plain chat (vibe)** for small visual tweaks. Note the comparison for your write-up.
- Keep steering files short and factual; every run reads them.
- Ask for targeted edits ("change only `timeDebt.ts`"), not full-project rewrites.
- Hooks trigger agent runs, so keep only the three provided. Disable one if credits run low.
- Do manual work yourself where faster: art, Meshy generation, audio sourcing, video capture, deployment clicks.
- Check your credit balance at the end of each day.

## Copy-paste prompts for Kiro (in order)
**1. Spec kickoff** (Kiro spec mode, if the provided spec isn't already detected)
> Use the existing spec in `.kiro/specs/chronicle-core`. Review requirements.md, design.md and tasks.md for gaps or contradictions with the steering docs. Fix only real problems, then start task 1.

**2. Scaffold**
> Execute task 1: scaffold Vite + TypeScript (strict) + Three.js + Vitest + fast-check with the folder structure in steering. Add npm scripts dev, build, test. Pin versions.

**3. Core logic**
> Execute tasks 2.1 to 2.4 test-first. For each module write the property-based tests listed in design.md before the implementation. Keep `src/core` free of three.js imports.

**4. Render foundation**
> Execute task 3. Load `src/assets/chagy.glb`; if it has no animations, add procedural bob/lean animation. Render the Echo Shadow as a translucent cyan copy driven by `readDelayed(0.5)`.

**5. Combat**
> Execute task 4. Build `MaterializeEffect` as an interface with a dissolve-shader implementation first; I will integrate the Xand3dmachine effect later behind the same interface.

**6. Haunting layer**
> Execute task 5 following `art-direction.md` exactly. Tie post-processing intensity to `timeDebt.stage()`. Make the title, pause, win and lose screens look designed. Show me screenshots or describe what changes at each stage.

**7. Ship**
> Execute task 7: performance pass against the budget in tech.md, add a quality toggle, produce a production build, and add Netlify/Vercel config.

## Where you add the most value (do these yourself)
- Art direction taste calls, colours, camera feel, title screen composition.
- Meshy generation of robots + any rigging/animation.
- Sound design. The cinematic demo video (this is 20% of the score).
