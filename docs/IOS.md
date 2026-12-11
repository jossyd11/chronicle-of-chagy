# The iPhone and iPad app (outside the App Store)

YAWA ZONE for iPhone and iPad is the same game as the Android app, in a Capacitor shell
(`ios/`). It carries the game inside the app, so it starts offline. It is not listed on the App
Store: GitHub builds it, and each player installs it with their own Apple ID using
[Sideloadly](https://sideloadly.io/) or [AltStore](https://altstore.io/). No Mac and no paid Apple
account are needed.

| | |
|---|---|
| Bundle ID | `app.chronicleofchagy` |
| Needs | iOS or iPadOS 16 or later |
| Orientation | landscape, both ways; no status bar, no home indicator; the screen stays on |
| Built by | `.github/workflows/ios.yml` on a GitHub macOS runner (Xcode 26.6 on the first build), unsigned |

## What works on iPhone, compared with Android

| Feature | iPhone and iPad | Android |
|---|---|---|
| The game, offline, saves | yes | yes |
| Rewarded ads (revive, double, daily chest, supply drop), menu banner, AGAIN interstitial | yes (AdMob for iOS; see **Ads**) | yes |
| Apple's tracking prompt (App Tracking Transparency) | asked once before the first ad; either answer works | not applicable |
| Kick Streamer Mode: chat commands, votes, alerts, channel points, chat posts, leaderboard | yes | yes |
| Kick sign-in back into the app | yes (Safari asks "Open in YAWA ZONE?") | yes |
| GO LIVE straight from the phone | **no**: the panel points to OBS on a computer or the Android app | yes |
| The Debt Exchange | no (web only, as on Android) | no |

Going live straight from an iPhone needs a ReplayKit broadcast extension: a second program inside
the app that receives the screen from iOS and sends it to Kick. Sideloading with a free Apple ID
limits extensions, and the extension needs an App Group to receive the stream key safely, which
a paid account handles reliably. It is the one Android feature not ported yet.

## Get the app file (.ipa)

**The public link, for players** (no GitHub account needed; always the newest build):

    https://github.com/jossyd11/chronicle-of-chagy/releases/download/ios-latest/YAWA-ZONE-ios.ipa

It is the **release version** of the app, from the GitHub Release
[`ios-latest`](https://github.com/jossyd11/chronicle-of-chagy/releases/tag/ios-latest), which also
lists the file's SHA-256 and the commit it was built from. Every push to `main` or
`feature/magicblock-time-market` that changes the game replaces it (the `publish` job in
`.github/workflows/ios.yml`; after the merge, take the feature branch out of that job). The
release version has no ads until the iOS AdMob app exists (see **Ads**). Players can share the
link and the file freely: each person installs it with their own Apple ID.

Every push that changes the game also builds the **test version** (Google's demo ads, safe to tap)
for you, as a workflow artifact:

**In a browser:** the repository → **Actions** → **iOS app (install outside the App Store)** →
the latest green run → **Artifacts** → `ios-ipa-staging`. It downloads as a .zip; unzip it to get
`YAWA-ZONE-<version>-staging-<run>.ipa` and `SHA256SUMS.txt`. Artifacts are kept 30 days.

**From a Windows terminal (PowerShell):**

```powershell
winget install --id GitHub.cli        # once
gh auth login                         # once: GitHub.com, HTTPS, log in with a browser

$repo = "jossyd11/chronicle-of-chagy"
# the newest iOS build and its artifact
$run = gh run list --repo $repo --workflow ios.yml --status success --limit 1 --json databaseId --jq ".[0].databaseId"
gh run download $run --repo $repo -n ios-ipa-staging -D yawa-ios
Get-FileHash yawa-ios\*.ipa -Algorithm SHA256     # compare with yawa-ios\SHA256SUMS.txt
```

To build on demand instead (for example the release version):

```powershell
gh workflow run ios.yml --repo $repo --ref main -f version=staging    # or -f version=release
gh run watch --repo $repo                                              # pick the run, wait for it
```

`gh workflow run` needs `ios.yml` on the default branch (`main`). Until this branch is merged,
builds start from pushes only.

## Install it on an iPhone with Sideloadly (Windows)

1. Install **iTunes** and **iCloud** from Apple's website (the versions from apple.com, not the
   Microsoft Store ones; Sideloadly needs them to talk to the iPhone), then
   [Sideloadly](https://sideloadly.io/).
2. Connect the iPhone by USB, unlock it, and tap **Trust** on the phone.
3. Open Sideloadly, drag the `.ipa` into it, enter your Apple ID, press **Start**. Sideloadly signs
   the app with a certificate Apple gives your Apple ID and installs it. A separate Apple ID just
   for sideloading is a good idea.
4. On the iPhone, iOS 16 and later: **Settings → Privacy & Security → Developer Mode** on, then
   restart. After that: **Settings → General → VPN & Device Management** → your Apple ID →
   **Trust**.
5. Open YAWA ZONE.

Limits Apple sets on a free Apple ID: the app stops opening after **7 days** until it is installed
again (Sideloadly can refresh it over Wi-Fi), at most **3** sideloaded apps at a time, and 10 new
app IDs a week. Progress is kept when the same app is installed again over it.
[AltStore](https://altstore.io/) and SideStore do the same and can refresh on the phone.

## Ads

- **Test version** (`ios-staging`): Google's iOS sample App ID and demo units
  (`src/config/ads.ios.test.json`, from Google's [iOS test ads page](https://developers.google.com/admob/ios/test-ads)).
  Google's consent check rejects the sample App ID; test builds then still load demo ads (as on
  Android). The title screen shows a `TEST ADS · …` line.
- **Release version** (`ios`): needs its own app in AdMob.
  1. In AdMob, add an **iOS** app (not listed in a store), with the same consent message as the
     Android app (Privacy & messaging, including the IDFA explainer).
  2. Create the ad units (banner, interstitial, rewarded, rewarded interstitial, native, app open)
     and put them in `src/config/ads.ios.json`, shaped like `ads.ios.test.json`:
     `{ "appId": "ca-app-pub-…~…", "units": { "banner": "ca-app-pub-…/…", … } }`.
  3. Run the workflow with `version=release`. It refuses Google's sample IDs. Without the file, the
     release version simply has no ads.
  4. Turn release ads on with `"ios": { "release": true }` in `public/ads-switch.json` (served by
     GitHub Pages; see docs/DAPP_STORE.md, **Remote kill switch**).
- AdMob may serve fewer ads to an app that is not in an app store.

## Kick sign-in

The sign-in page on the Netlify site sends iPhones back with the app's own address
(`app.chronicleofchagy://kick/callback?handoff=…`, `netlify/lib/handlers.ts`, `os=ios`) instead
of Android's intent link. Safari asks to open YAWA ZONE; the button on the page always works. The
handoff is the same one-time, two-minute code as on Android. **Deploy the Netlify site** with this
branch before trying it: the live server does not know `os=ios` yet.

## Files

- `ios/App/App/GameViewController.swift`: full screen, landscape, edge gestures, screen kept on.
- `ios/App/App/Info.plist`: orientation, the Kick URL scheme, `GADApplicationIdentifier`
  (`$(ADMOB_APP_ID)`, set by the workflow), the tracking prompt text, SKAdNetwork IDs.
- `src/config/buildMode.ts`: `IOS_BUILD`, `APP_BUILD`, `WEB_BUILD`.
- `scripts/vite-ads-plugin.mjs`: the `ios` and `ios-staging` modes.

## Not tested yet

Nothing here has run on a real iPhone or iPad yet: the build compiles and is checked on GitHub,
and the web part is the same code the Android app runs. Before sharing it, check on a device:
start-up and offline play, touch controls and the notch, sound after the first tap, the tracking
prompt and a demo ad (revive, supply drop), Kick sign-in, and an app switch mid-run (it pauses).
