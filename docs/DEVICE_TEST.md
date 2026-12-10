# Device test: Android APK

Fill this in on real phones before the dApp Store upload. Test at least the **weakest** phone you
want to support and one **recent** phone. Install as described in `docs/DAPP_STORE.md` (step 4).

## Build under test

| Field | Value |
|---|---|
| Date | |
| Tester | |
| Git commit (`git rev-parse --short HEAD`) | |
| versionName / versionCode | |
| APK | ☐ staging (Google demo ads) ☐ release, on a registered AdMob test device only |
| FPS readout build (`VITE_PERF_HUD=1`) | ☐ yes ☐ no |

## How to measure

- **Cold start**: force-stop the app (Settings → Apps → YAWA ZONE → Force stop), then
  tap the icon. Time from the tap until the title screen's **ENTER** button is enabled (it reads
  LOADING… until then). Use a stopwatch, or a screen recording. Note the first launch after install
  separately: it is slower.
- **Warm start**: press Home, wait 10 s, open the app from the app switcher; time until the title
  screen (or the paused run) is back.
- **Quality tier**: the GRAPHICS button on the title screen. A first launch on a phone should
  read **LOW**. Test on the tier it picked; if you have time, repeat on MEDIUM.
- **Average FPS / worst frame**: install the FPS readout build (`VITE_PERF_HUD=1 npm run android:staging`).
  Play 2 minutes in the savanna and 2 minutes in the city with a fight on screen, and read the
  readout at the top (current FPS, frame time, worst frame). The 60 s rolling average is also logged.
- **Memory**: Settings → Developer options → Memory (average over 3 hours, or "Memory used by apps"),
  or `adb shell dumpsys meminfo app.chronicleofchagy | grep TOTAL` after 10 minutes of play.
- **Crash**: any crash, freeze, black screen, or "app isn't responding" dialog counts.

## Results

| Device | Android version | Quality tier | Cold start (s) | Average FPS | Worst frame (ms) | Memory (MB) | Crash | Notes |
|---|---|---|---|---|---|---|---|---|
| | | | | | | | | |
| | | | | | | | | |
| | | | | | | | | |
| | | | | | | | | |

## Per-tier frame time, memory and thermals (P7)

Only you can fill this in: it needs real phones. Run it once per tier on each device (the GRAPHICS button on the
title screen cycles HIGH, MEDIUM, LOW; the game does not pick HIGH on its own, and its frame-rate watcher steps
down by itself if the phone struggles, so watch the tier label and note any step-down). Use the FPS readout
build. Play the same 3 minutes each time: 1 minute in the savanna, 1 minute in the city, then 1 minute of a
contract (the table below says which).

| Device | Tier | Frame time median (ms) | 95th percentile (ms) | Worst (ms) | Memory after 10 min (MB) | Battery temp start / end (C) | Thermal status at end | Stepped down? |
|---|---|---|---|---|---|---|---|---|
| | HIGH | | | | | | | |
| | MEDIUM | | | | | | | |
| | LOW | | | | | | | |

How to read the numbers:

- **Frame time**: the readout at the top shows current FPS, frame time and worst frame. Note what it shows during
  a fight, not on the title screen. 16.7 ms is 60 FPS and 33 ms is 30 FPS. Every 60 s of play the game also logs one
  line, `[perf] 60 s average: ... ms avg, p50 ... ms, p95 ... ms, ... ms worst`. Read it from Chrome on a computer
  (`chrome://inspect`, the phone connected by USB, the console of the app's WebView). Use p50 and p95 from the
  third minute on, once shaders have compiled; the first minute includes start-up stalls.
- **Thermals** (USB debugging on): `adb shell dumpsys battery | grep temperature` (tenths of a degree, so 380 is
  38.0 C) at the start and the end, and `adb shell dumpsys thermalservice | grep -i "status"` at the end. Status
  `NONE` or `LIGHT` is fine; `MODERATE` or worse fails the tier. Without a cable, note whether the back of the
  phone is too hot to hold.
- **Memory**: `adb shell dumpsys meminfo app.chronicleofchagy | grep TOTAL` after 10 minutes.

Decisions these numbers feed (record the answer in the Issues table below):

1. **High-tier cascades.** HIGH draws two shadow cascades, which is over the 200 draw-call and 1.2M triangle budget
   in the busiest scene (docs/PERF_BUDGET.md). If a recent phone holds 45 FPS or better on HIGH, keep both. If not,
   set `CASCADE_RANGE` and the cascade count lower in `src/render/` (one cascade is the fallback).
2. **Effects on MEDIUM.** Play each effect contract (the debug hooks are not in the release build; wait for one to
   come up in a normal run, or use the staging build with `?debug`): Rift Defense, Salvage Run, Demolition, Boss
   Hunt. These are offered on HIGH and MEDIUM only. Note any frame-time spike when a pulse, a blast or a boss slam
   lands, and whether the amber crate beams and the stabilizer ring can be seen in daylight.
3. **Authored effects (once you have made them).** Compare each tier with and without; the cap is 16 live
   effects on HIGH and 8 on MEDIUM (`src/core/vfx/catalog.ts`, `vfxPolicy`).

Tuning, once the numbers are in (change one thing at a time and repeat the same 3 minutes):

| What you see | Try first | Where |
|---|---|---|
| HIGH p95 above 33 ms on a recent phone | One shadow cascade instead of two (the largest saving: the characters are drawn twice) | `src/render/stage.ts`: `CASCADE_RANGE` and `setCascades` |
| MEDIUM p50 above 22 ms | Lower `pixelRatioCap` from 1.5 to 1.25, then `grassBlades` | `src/render/qualityConfig.ts`, `QUALITY_TIERS.medium` |
| LOW p50 above 33 ms | `pixelRatioCap` 0.85, fewer `trees`, `landmarkFar` 70 | `QUALITY_TIERS.low` |
| Spikes only when a contract starts or an effect plays | Fewer `fxDensity`; lower `vfxPolicy` `maxActive`; `?safe` to confirm it is the optional systems | `qualityConfig.ts`, `src/core/vfx/catalog.ts` |
| Thermal status MODERATE or worse after 10 minutes | Drop the default tier for that class of phone in `core/platform/qualityDefaults.ts`; HIGH is never auto-picked already | `defaultTier` |
| Frame time good with `?safe` but bad without | One of the optional systems (cascades, SkyEnv, terrain detail, cloud shadows, navmesh, effects): turn them off one at a time | `src/render/flags.ts` |

Keep every change inside the budgets in `docs/PERF_BUDGET.md` and re-run `npm test`, `npm run build` and
`scripts/lab-check.cjs` afterwards. Record what you changed in the Issues table.

## Pass criteria

A device passes when every box is ticked.

### Speed
- [ ] Warm launch: the title screen is ready in **under 10 s**.
- [ ] Weakest phone, LOW tier: about **30 FPS or better** on average.
- [ ] Recent phone: about **45 FPS or better** on average.

### Stability (play for 10 minutes)
- [ ] No crash or freeze.
- [ ] No black or frozen screen, including after switching away and back.
- [ ] No severe overheating (warm is fine; too hot to hold comfortably fails), and no thermal
      warning from Android.

### Phone behaviour
- [ ] **Audio** plays after the first tap, and stays in sync with the game.
- [ ] **Back button**: mid-run it opens the pause menu; pressed again while paused, the run stays
      paused; on an open About / Terms / Privacy page it closes the page.
- [ ] **Back on the title screen**: the first press shows "PRESS BACK AGAIN TO EXIT"; only a second
      press within 2 s closes the app. It never closes silently.
- [ ] **Resume**: press Home mid-run, reopen: the run is paused, nothing is lost, and the sound comes
      back on the first tap.
- [ ] The app opens in **landscape**, fullscreen (no status or navigation bar), and turns with the
      phone between the two landscape directions.
- [ ] No touch control covers another, and none covers the hint text at the top of the screen.
- [ ] With **flight mode on**, the app still opens and plays.

### Ads (staging build; `"staging": true` in `ads-switch.json`, as shipped)
- [ ] First launch in the EEA/UK (or with a VPN there): the consent form appears before any ad;
      declining still lets you play, and AD PRIVACY reopens the choice.
- [ ] No ad of any kind during a run, including the pause menu. No banner over the touch controls.
- [ ] Die to enemies: "WATCH AN AD · REVIVE WITH HALF HEALTH" appears; watching to the end
      revives at half health; closing early gives no revive. Not offered after a Time Debt
      collapse, after a win, or in a Daily Challenge, and only once per run.
- [ ] After the 4th finished run, AGAIN plays a test interstitial, then the new run starts; no
      second one within 4 minutes.
- [ ] After 3 finished runs, a test banner shows on the title and end screens and nothing on the
      screen is hidden under it.
- [ ] Flight mode: no ad, no error, no delay.

## Issues found

| # | Device | What happened | Steps to reproduce | Severity |
|---|---|---|---|---|
| | | | | |

## Kick GO LIVE from the app (before the dApp Store release)
Needs a Kick test channel and the staging APK on a real phone (Android 10+), sideways.
1. KICK STREAMERS → CONNECT → ALLOW GO LIVE: the browser sign-in returns to the app.
2. GO LIVE: Android asks for the microphone and (Android 13+) notifications, then screen capture. Pick "Entire screen" (or the YAWA ZONE app).
3. Within about 10 s the channel is live on kick.com with game sound and the microphone; the GO LIVE panel shows the encoder line (e.g. "H.264 High 4.2 · CBR · 60 fps") and a send rate near the preset.
4. The LIVE notification shows, with END STREAM. Tap it: the stream ends on Kick and the panel says stopped.
5. Go live again, then tap "Stop sharing" in the status bar chip (Android 14+) or the screen-cast tile: the stream ends and the panel says "Screen sharing was stopped, so the stream ended."
6. Turn Wi-Fi off for 10 s mid-stream: the panel shows reconnecting, then live again (five tries).
7. Chat `!heal` in the channel mid-run: the effect plays in the game and the alert is in the stream (overlay drawn in the video only).
8. Lock the phone for 30 s and unlock: note what happens to the stream.
Record the phone model, Android version and results here.
