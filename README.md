**Test builds. Not for the store.** Chronicle of CHAGY · YAWA ZONE, Android test APKs (build 4).

| File | What | Package |
| --- | --- | --- |
| [YAWA-ZONE-test.apk](https://github.com/jossyd11/chronicle-of-chagy/raw/test-builds/YAWA-ZONE-test.apk) | staging: optimised like the store build | `app.chronicleofchagy.staging` |
| [YAWA-ZONE-test-debug.apk](https://github.com/jossyd11/chronicle-of-chagy/raw/test-builds/YAWA-ZONE-test-debug.apk) | debug: not optimised | `app.chronicleofchagy.debug` |

Build 4 fixes builds 1b–3, which could not start at all (their test start-up code was left out of the APK). It opens on a test start screen (no web view, no plugins). It shows why the last run ended
(Android's exit record, the steps reached, the game's console). It can start the game normally,
without AdMob, without Kick streaming, or without both, and it can test the phone's web view and
3D on their own. COPY or SHARE the report. Crash reports are also sent automatically to the game's site (technical data only, kept 3 days).

Google test ads only; debug signing key.

SHA-256 staging: `7c85ed4dc0d2a45b8199a83580eb492625ccff90491ea24708248f369be22109`
SHA-256 debug: `f26b80e2c97673f7e513be118e050e05c8293c8d44c9c84771208a73680f720f`
