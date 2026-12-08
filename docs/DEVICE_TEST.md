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

- **Cold start**: force-stop the app (Settings → Apps → Chronicle of Chagy → Force stop), then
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
