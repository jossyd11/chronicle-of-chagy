# Android APK for the Amazon Appstore (Fire OS)

A second build of the same Capacitor shell as the Solana dApp Store build (`docs/DAPP_STORE.md`),
with one real difference: **ads come from DT Exchange (Digital Turbine, formerly AdColony/Fyber),
never Google Mobile Ads (AdMob).** Fire OS devices mostly lack Google Play Services, which AdMob
needs to serve ads at all; DT Exchange's standalone SDK does not require it (Play Services is an
optional add-on there, only for the advertising ID, not a hard requirement).

Everything else — the bundled web build, the signing discipline, the version numbers living in
`package.json`, the permissions — is identical to the dApp Store build. This is a Fire OS **tablet**
app (touch, landscape), not a Fire TV app: Fire TV's newer Vega OS is not Android at all and cannot
run an APK, so it is out of scope here (a from-scratch build on Amazon's Vega SDK, a separate effort).

## What's different from the dApp Store build

| | dApp Store build (`release`) | Fire OS build (`fireos`) |
|---|---|---|
| Vite mode | `android` | `fireos` |
| Gradle task | `assembleRelease` | `assembleFireos` |
| Ads | AdMob (`src/config/ads.android.json`) | DT Exchange (`src/config/ads.fireos.json`) |
| Ads kill switch key | `android.release` | `android.fireos` (its own key: one store can be turned off without touching the other) |
| `applicationId` | `app.chronicleofchagy` | `app.chronicleofchagy` (same identity, submitted to a second store) |
| Signing | `signingConfigs.release` (the same release keystore) | `signingConfigs.release` (reused: not a separate identity question unless you decide otherwise) |

The AdMob native plugin (`@capacitor-community/admob`) still compiles into the `fireos` variant:
Capacitor links every registered plugin into every build type (`capacitor.build.gradle`, generated,
never hand-edited). It is harmless there, because the `fireos` JS bundle's `virtual:chagy-ads`
resolves to the DT Exchange config and never calls into AdMob's JS API at all (checked: a `fireos`
build's JS has no `ca-app-pub-` strings anywhere).

## 1. DT Exchange account setup (once, by the owner)

1. Create a publisher account at the [DT Console](https://console.fyber.com/).
2. Register the app (Monetization → App Management) and note its **App ID**.
3. Create three ad placements (ad spots) and note their **placement IDs**: one each for banner,
   interstitial and rewarded. (v1 only ever shows these three formats; see `docs/SOLANA.md`'s ads
   section and `core/ads/adPolicy.ts`'s `V1_FORMATS`.)
4. Put the real values in `src/config/ads.fireos.json`, replacing every `PENDING_...` placeholder:
   ```json
   {
     "appId": "<your DT Console App ID>",
     "placements": { "banner": "<banner spot id>", "interstitial": "<interstitial spot id>", "rewarded": "<rewarded spot id>" }
   }
   ```
   Until every placeholder is replaced, `src/ui/ads/dtExchangeProvider.ts` refuses to initialise
   the SDK and the build simply shows no ads (checked by `tests/adPolicy.test.ts`'s
   `isPlaceholder` tests) — the Fire OS build is never blocked on this step; it degrades
   gracefully, same as Amazon's own porting guidance recommends for anything phone-only.
5. Turn ads on for this build when ready: set `"fireos": true` in `public/ads-switch.json`'s
   `android` object and deploy. It is its own key, independent of `release`/`staging`.

## 2. Build the APK

```bash
export CHAGY_KEYSTORE=~/keys/chronicle-of-chagy-dappstore.keystore   # the same release key as the dApp Store build
export CHAGY_KEY_ALIAS=chronicle-of-chagy
read -rs -p 'Keystore password: ' CHAGY_KEYSTORE_PASSWORD; echo; export CHAGY_KEYSTORE_PASSWORD
read -rs -p 'Key password: ' CHAGY_KEY_PASSWORD; echo; export CHAGY_KEY_PASSWORD

npm ci
npm run android:fireos      # Vite mode "fireos" -> cap sync android -> gradlew assembleFireos
```

The APK is written to `android/app/build/outputs/apk/fireos/app-fireos.apk`. Raise
`package.json`'s `chagy.fireosVersionCode` by 1 for every new upload (kept separate from
`chagy.androidVersionCode`, since the two stores' submissions can update on different schedules).

Verify the signature exactly as in `docs/DAPP_STORE.md` §3, substituting the `fireos` APK path.

## 3. Amazon's own porting requirements

Summarised from [Port Existing Android App to Fire OS](https://developer.amazon.com/docs/app-porting/port-existing-app.html):

- **Minimum API level 10** is recommended for the widest Fire tablet coverage; this app's
  `minSdkVersion` is 26 (`android/variables.gradle`), already well above it, so no change needed.
- **No unsupported features** are used: no themes, wallpapers, screen savers, custom keyboards,
  home-screen widgets or lock-screen customisation. Confirmed by inspection; nothing to remove.
- **No Google Play Services dependency that would block the app from working**: the one Google
  dependency this app has is AdMob, replaced for this build by DT Exchange (above). The Solana
  Mobile Wallet Adapter (`wallet/SolanaWalletPlugin.kt`) and the Kick live-streaming plugin
  (HaishinKit) do not depend on Google Play Services at all.
  - The Mobile Wallet Adapter degrades gracefully by design: `available()` checks whether any
    MWA-compatible wallet app resolves on the device and the game hides the wallet UI when it
    does not (`src/ui/economy/nativeWallet.ts`). No Fire tablet ships an MWA wallet, so this
    simply stays hidden there — not a crash, not a broken button.
- **Testing on real Fire OS hardware or the Fire OS emulator** has not been done from this
  sandbox (no device or emulator available here). Do this before submitting: install the
  `fireos` APK on a Fire tablet (or the emulator in Amazon's App Tester), confirm ads load or
  cleanly show nothing, and confirm wallet linking is correctly hidden with no error.

## 4. Submit to the Amazon Appstore

Follow Amazon's own submission flow in the [Amazon Developer Console](https://developer.amazon.com/apps-and-games).
The listing needs the same About, Terms of Service and Privacy Policy pages already shipped with
the game (`about.html`, `terms.html`, `privacy.html`), and a description, icon and screenshots —
the existing press kit (`public/press/`) and dApp Store listing copy (`docs/dapp-store/LISTING.md`)
are both good starting material to adapt; Amazon's listing page specs may differ in exact image
sizes, so check the Amazon Developer Console's own requirements before reusing them as is.

## What is still open

- **No DT Console account exists yet.** `src/config/ads.fireos.json` is a placeholder; the build
  ships correctly with no ads until the owner creates the account and fills in real IDs (step 1).
- **Not yet tested on real Fire OS hardware or the emulator.**
- **The native ad plugin (`android/app/src/main/java/app/chronicleofchagy/ads/DtExchangeAdsPlugin.kt`)
  is written directly from DT Exchange's documented Android API** (`InneractiveAdManager`,
  `InneractiveAdSpot`, the fullscreen and ad-view unit controllers), but has not been compiled or
  run: this sandbox has no Android SDK or Gradle toolchain. Build it once (`npm run android:fireos`)
  and smoke-test every placement (banner, interstitial, rewarded) on a real device before shipping.
- **Vega OS (newer Fire TV sticks) is explicitly out of scope.** It is not Android, cannot install
  an APK, and would need a separate app built on Amazon's Vega SDK (React Native) with a TV-remote
  interface — a different project, not a build variant of this one.

_Content from the Amazon Developer and DT Exchange documentation was rephrased for compliance with
licensing restrictions._
