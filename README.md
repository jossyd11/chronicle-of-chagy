**Test builds. Not for the store.** Chronicle of CHAGY · YAWA ZONE, Android test APKs (build 5).

| File | What | Package |
| --- | --- | --- |
| [YAWA-ZONE-test.apk](https://github.com/jossyd11/chronicle-of-chagy/raw/test-builds/YAWA-ZONE-test.apk) | staging: optimised like the store build | `app.chronicleofchagy.staging` |
| [YAWA-ZONE-test-debug.apk](https://github.com/jossyd11/chronicle-of-chagy/raw/test-builds/YAWA-ZONE-test-debug.apk) | debug: not optimised | `app.chronicleofchagy.debug` |

Build 5 fixes the start-up crash found by the uploaded reports: R8 removed the constructor of WorkManager's database (WorkDatabase_Impl), so the app died before any screen on every phone. It opens on a test start screen (no web view, no plugins). It shows why the last run ended
(Android's exit record, the steps reached, the game's console). It can start the game normally,
without AdMob, without Kick streaming, or without both, and it can test the phone's web view and
3D on their own. COPY or SHARE the report. Crash reports are also sent automatically to the game's site (technical data only, kept 3 days).

Google test ads only; debug signing key.

SHA-256 staging: `151162edc04d011874a641f307e3e7750272ead681525e4da1b8faaadf4db495`
SHA-256 debug: `0accef91152a62e133a421a54370415a93712e622097eac3bf0ab59c72e75f53`
