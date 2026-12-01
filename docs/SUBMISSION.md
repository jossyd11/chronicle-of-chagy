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

## "How I used Kiro" write-up template
**Kiro IDE / CLI / Web / Crew:** which you used, for what, how they differed. (Tip: try Kiro Web for a small task such as README or a bug fix PR and compare.)
**Spec-driven development:** how the requirements (EARS), design and tasks were structured; what it caught early; compared with vibe-coding the visual polish.
**Steering docs:** the story bible and art direction as steering; the moment it kept Kiro on-lore (give an example).
**Agent hooks:** the three hooks (core tests, asset budget, lore consistency); a concrete time they caught something.
**Property-based testing:** the 7 properties in design.md; the bug PBT found that unit tests would have missed (be honest and specific).
**Custom agents / MCP / Powers:** note anything you used. If not used, say why. Don't invent usage.
**What I would do next.**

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
