# Android APK for the Solana dApp Store

The Android app is a [Capacitor](https://capacitorjs.com/docs/android) shell around the same
`dist` build that runs on the web. It carries the game inside the APK, so it starts offline and
never depends on a web host. The Android app can show Google AdMob ads (see **Ads** below); the
web build has no ads and no AdMob IDs or code.

| Setting | Where | Value |
|---|---|---|
| Package name (applicationId) | `capacitor.config.ts`, `android/app/build.gradle` | `app.chronicleofchagy` (confirmed; it can never change after the first upload) |
| App name (store and launcher) | `capacitor.config.ts`, `res/values/strings.xml` | `YAWA ZONE` |
| versionName | `package.json` → `version` | `1.0.0` |
| versionCode | `package.json` → `chagy.androidVersionCode` | `1` (raise by 1 for every upload) |
| Min / target Android | `android/variables.gradle` | API 26 (Android 8) / API 37 |
| CPU | `android/app/build.gradle` → `abiFilters` | `arm64-v8a` |
| Orientation | `AndroidManifest.xml` | landscape, both ways (`sensorLandscape`) |
| Signing | environment variables only | see below |

## What you need

- **Node 24** for the Capacitor CLI (`npx cap ...`). The web build itself still works on Node 22,
  which is what Netlify uses.
- **JDK 21**: `java -version`.
- **Android SDK**, with platform `android-37.0` and build-tools `37.0.0`:
  `sdkmanager "platforms;android-37.0" "build-tools;37.0.0" "platform-tools"`.
  Set `ANDROID_HOME` to the SDK folder. Android Studio installs all of this too.
- `apksigner` and `adb` are in `$ANDROID_HOME/build-tools/37.0.0` and `$ANDROID_HOME/platform-tools`.

## 1. Create the release keystore (once)

> **Use a new key that is only for the dApp Store.** Solana Mobile does not accept an APK signed
> with the same key as a Google Play app, so never reuse a Play signing or upload key here, and
> never use this key for Play later.
> ([Solana Mobile: Build and Sign an APK](https://docs.solanamobile.com/dapp-store/build-and-sign-an-apk))

```bash
keytool -genkeypair -v \
  -keystore ~/keys/chronicle-of-chagy-dappstore.keystore \
  -alias chronicle-of-chagy \
  -keyalg RSA -keysize 4096 -validity 10000
```

`keytool` asks for a keystore password, a key password and your name and organisation.

- Keep the keystore **outside this repository**. `.gitignore` already blocks `*.keystore`,
  `*.jks` and `.env*`, but do not rely on that.
- **Back it up** (the file and both passwords) somewhere safe and offline. Every update must be
  signed with this same key; if it is lost, the app can never be updated again.
- Record the certificate fingerprint for your records:
  `keytool -list -v -keystore ~/keys/chronicle-of-chagy-dappstore.keystore -alias chronicle-of-chagy`

## 2. Build the signed release APK

The Gradle build reads the signing key only from these environment variables. A release build
stops with the names of any that are missing; it never produces an unsigned or debug-signed APK.

| Variable | Value |
|---|---|
| `CHAGY_KEYSTORE` | absolute path to the keystore file |
| `CHAGY_KEYSTORE_PASSWORD` | keystore password |
| `CHAGY_KEY_ALIAS` | `chronicle-of-chagy` (the alias above) |
| `CHAGY_KEY_PASSWORD` | key password |

```bash
export CHAGY_KEYSTORE=~/keys/chronicle-of-chagy-dappstore.keystore
export CHAGY_KEY_ALIAS=chronicle-of-chagy
read -rs -p 'Keystore password: ' CHAGY_KEYSTORE_PASSWORD; echo; export CHAGY_KEYSTORE_PASSWORD
read -rs -p 'Key password: ' CHAGY_KEY_PASSWORD; echo; export CHAGY_KEY_PASSWORD

npm ci
npm run android:release     # Vite mode "android" -> cap sync android -> gradlew assembleRelease
```

Reading the passwords with `read -s` keeps them out of your shell history. The APK is written to
`android/app/build/outputs/apk/release/app-release.apk` (about 11 MB).

For a new release: raise `chagy.androidVersionCode` in `package.json` by 1 (and `version` if you
want a new version name), then build again.

### Optional: load the live site instead of the bundled build

For quick device testing of a deployed version, the app can open a URL instead of its bundled
files. This needs a connection on every launch, so use the bundled build for the store.

```bash
npm run build:android-staging
CHAGY_LIVE_URL=https://your-site.example npx cap sync android
cd android && ./gradlew assembleStaging
```

The live site is the web build, so **this mode shows no ads**. Run a plain `npx cap sync android`
(without the variable) afterwards to go back to the bundled build.

### Or: build it on GitHub (no Android tools on your computer)

`.github/workflows/android-release.yml` builds the same signed APK from `main`. Set up once, in
the repository's **Settings → Secrets and variables → Actions**:

| Name | Kind | Value |
|---|---|---|
| `CHAGY_KEYSTORE_B64` | secret | the keystore file as base64: `base64 -w0 chronicle-of-chagy-dappstore.keystore` (macOS: `base64 -i …`) |
| `CHAGY_KEYSTORE_PASSWORD` | secret | keystore password |
| `CHAGY_KEY_ALIAS` | secret | `chronicle-of-chagy` |
| `CHAGY_KEY_PASSWORD` | secret | key password |
| `CHAGY_CERT_SHA256` | variable | the certificate's SHA-256 from `keytool -list -v` (colons allowed) |

Then **Actions → Android release (Solana dApp Store) → Run workflow** on `main`. The run checks the
package name, the Room constructors, that the signer is your release key (the SHA-256 must match the
variable, and test or debug keys are refused), and attaches `YAWA-ZONE-<version>-<code>.apk` with
its `SHA256SUMS.txt` as the artifact `dapp-store-release-apk`. The keystore is deleted from the
runner at the end. Secrets cannot be read back from GitHub, so the offline backup from step 1 is
still the only copy you can restore from.

## 3. Verify the signature

```bash
$ANDROID_HOME/build-tools/37.0.0/apksigner verify --verbose --print-certs \
  android/app/build/outputs/apk/release/app-release.apk
```

Expect `Verifies`, `Verified using v2 scheme ... true`, `Verified using v3 scheme ... true`, and a
`Signer #1 certificate DN` showing your name, not `TEST ONLY`. The `SHA-256 digest` must match the
fingerprint you recorded in step 1. Optionally, check the package details:

```bash
$ANDROID_HOME/build-tools/37.0.0/aapt2 dump badging android/app/build/outputs/apk/release/app-release.apk \
  | grep -E "^package|minSdk|targetSdk"
```

## 4. Install on a phone

1. On the phone: **Settings → About phone**, tap **Build number** 7 times, then
   **Settings → System → Developer options → USB debugging** on.
2. Connect it by USB and accept the "Allow USB debugging" prompt.
3. Install:

   ```bash
   adb devices                      # the phone should be listed as "device"
   adb install -r android/app/build/outputs/apk/staging/app-staging.apk
   ```

   Test with the **staging** APK (Google's demo ads). Install the release APK only on a phone
   registered as an AdMob test device (see **Ads** below).

   `-r` replaces an installed copy and keeps its saved progress. If it fails with
   `INSTALL_FAILED_UPDATE_INCOMPATIBLE`, the installed copy was signed with another key: uninstall
   it first (`adb uninstall app.chronicleofchagy`; this deletes its saved progress).
4. Without a cable: copy the APK to the phone, open it in the Files app, and allow installs from
   that app when asked.

Then run through `docs/DEVICE_TEST.md` and record the results.

## How the app behaves on a phone

- Fullscreen landscape, with the status and navigation bars hidden (swipe from an edge to show
  them briefly). The screen stays on while the game is open.
- **Back button**: closes an open page (About, Terms, Privacy), pauses a run, and keeps a paused
  run paused. On the title screen the first press shows "PRESS BACK AGAIN TO EXIT" and only a
  second press within 2 seconds closes the app. It never exits silently.
- Switching away pauses the run and silences the audio; the sound returns on the first tap.
- If Android resets the GPU (WebGL context loss), the game pauses with "RESTORING GRAPHICS…" and
  carries on when the context returns, or offers a reload after 6 seconds.
- Ads (when switched on) only appear on the menus and the end screen, never during play.
- Graphics start on **low** on phones; the player's own choice (GRAPHICS / DATA SAVER) is saved
  and always wins.

### Reading performance on a test phone

Build a measuring APK with the FPS readout switched on (never upload this one):

```bash
VITE_PERF_HUD=1 npm run android:staging
```

The readout at the top of the screen shows the current FPS, frame time and worst frame. Every
60 seconds the game also logs the rolling average (`console.info`), which you can read in
`chrome://inspect` on a computer if the APK was built with `webContentsDebuggingEnabled: true` in
`capacitor.config.ts`. The web build shows the same readout with `?debug` in the URL.

## Ads (Google AdMob)

Every placement, its caps and how each follows AdMob's rules: **docs/ADS.md** (the Android and iOS apps share it). The v1 placements, all through `src/core/ads` (the policy, consent and reward rules, with tests):

| Placement | Ad unit | When |
|---|---|---|
| Rewarded revive | rewarded | Opt-in button on the end screen after a defeat by damage: "WATCH AN AD · REVIVE WITH HALF HEALTH". Once per run. Granted only when AdMob reports the reward earned. Never in the Daily Challenge, never after a Time Debt collapse. |
| Run-end interstitial | interstitial | When the player taps AGAIN on the end screen. Not in the first 3 runs on the device; at most 1 per 4 minutes and 3 per session. |
| Menu banner | banner | Anchored adaptive banner on the title and end screens only (after the first 3 runs). Hidden for every moment of a run, so it never sits over the touch controls. |
| Native, rewarded interstitial, app open | — | Disabled by flags (`V1_FORMATS` in `src/core/ads/adPolicy.ts`). App open is blocked in v1 even if its flag is turned on. |
| Double shards | rewarded | Wired but hidden: there is no shard bank to double until the reward economy (phase E1) exists. |

Before any ad request the app runs Google's consent flow (UMP); if consent is needed and not
given, or anything fails, there are simply no ads. Ads are limited to teen content
(`maxAdContentRating: Teen`) and the app is not tagged child-directed. When the consent message
requires it, an **AD PRIVACY** button appears on the title and pause screens.

### Which IDs each build uses

| Build | Command | AdMob App ID (manifest) | Ad units |
|---|---|---|---|
| Web (Netlify, Pages) | `npm run build` | none | none: no IDs and no AdMob code in `dist` |
| Android release | `npm run android:release` | production (`src/config/ads.android.json`) | production |
| Android staging (release-like, `app.chronicleofchagy.staging`) | `npm run android:staging` | Google sample App ID | Google demo units only (`src/config/ads.test.json`) |
| Android debug | `npm run android:debug` | Google sample App ID | Google demo units only |

The Gradle build checks the bundled game files before packaging: a release build that contains
Google's test units, or a debug/staging build that contains the production units, stops with an
error. The demo units are copied from Google's
[AdMob test ads page (Next-Gen SDK)](https://developers.google.com/admob/android/next-gen/test-ads),
which the plugin uses.

### Rules that protect the AdMob account

- **Never run a release build on a phone that is not registered as a test device.** Develop and
  test with `npm run android:staging` or `android:debug` (Google's demo ads only).
- To check the production ad units on your own phone, register it first:
  1. Install a staging build, open it, and find the line
     `Use RequestConfiguration.Builder.setTestDeviceIds(...("<ID>"))` with
     `adb logcat | grep -i "test device"`.
  2. Add that phone in AdMob (Settings → Test devices), and also build the release with it:
     `CHAGY_ADMOB_TEST_DEVICES=<ID>[,<ID2>] npm run android:release`. Registered phones get test ads
     even with the production units.
  3. Only then install that release APK on that phone.
- Never tap live ads yourself, and never ask anyone to.

### Test builds and the consent check

Staging and debug builds use Google's sample App ID. Google's consent SDK (UMP) always answers it
with "Publisher misconfiguration", because that App ID has no consent message. Until 2026-12-11 the
game read that error as "no consent", so test builds showed no ads at all, including the revive
offer. Now a test build that gets an SDK error still loads Google's demo ads; a player's "no" still
means no ads, and release builds still need real consent (publish the consent message in AdMob,
step 2 under **AdMob account tasks**). Test builds show a line on the title screen, for example
`TEST ADS · on · revive ad loaded · banner and AGAIN ad after 3 runs (1 done)`.

When each ad can appear (all builds):
- **Revive:** only on the end screen after CHAGY is defeated by damage, once per run. Not after a
  Time Debt collapse, END RUN or a win, and never in a Daily Challenge.
- **Banner and the AGAIN interstitial:** only after the first 3 finished runs on the device.

### Remote kill switch

`public/ads-switch.json` is published with the web site and read by the app at every launch:

```json
{ "v": 1, "android": { "release": false, "staging": true } }
```

- `release: false` (as shipped): store builds show **no ads**. This is the plan: get the first
  dApp Store release approved with ads off, complete the policy check, then set `"release": true`
  and deploy the web site. No new APK is needed. Setting it back to `false` turns ads off again
  within one app launch.
- **Not live yet (checked 2026-12-11):** that address answers 404, because GitHub Pages does not
  serve the site. Until it does, release builds stay off and test builds stay on, and turning
  release ads on from this file will not work.
- The app reads it from `https://jossyd11.github.io/chronicle-of-chagy/ads-switch.json`
  (`scripts/vite-ads-plugin.mjs`). If it cannot be read, the last answer seen on that phone is
  used; on a phone that has never read it, release builds stay off and staging builds stay on.

### AdMob account tasks (by hand)

1. In AdMob, register the app as Android, not yet listed, with the exact package name.
2. Privacy & messaging: create and publish the consent message (GDPR for the EEA, UK and
   Switzerland, plus any regions you choose).
3. Blocking controls: block sensitive categories, set the maximum ad content rating to **T**
   (teen), and leave the app **not** child-directed.
4. Payments profile and account verification.
5. Expect limited ad serving until AdMob's app readiness review passes.

## Submitting

The listing text, links and images are ready in `docs/dapp-store/` (`LISTING.md`). Follow [Solana Mobile: Submit a new app](https://docs.solanamobile.com/dapp-store/submit-new-app).
It expects a release APK signed with your release key, with arm64-v8a support; debug builds are
rejected. The store listing needs the About, Terms of Service and Privacy Policy pages, which ship
with the game (`about.html`, `terms.html`, `privacy.html` in `dist`, linked from the title screen).

_Content from the Solana Mobile documentation was rephrased for compliance with licensing restrictions._
