**Test builds. Not for the store.** Chronicle of CHAGY · YAWA ZONE, Android test APKs with an on-screen crash report.

| File | What | Package |
| --- | --- | --- |
| [YAWA-ZONE-test.apk](https://github.com/jossyd11/chronicle-of-chagy/raw/test-builds/YAWA-ZONE-test.apk) | staging: optimised like the store build | `app.chronicleofchagy.staging` |
| [YAWA-ZONE-test-debug.apk](https://github.com/jossyd11/chronicle-of-chagy/raw/test-builds/YAWA-ZONE-test-debug.apk) | debug: not optimised | `app.chronicleofchagy.debug` |

Both show Google test ads only, are signed with a debug key, and include Kick Streamer Mode with GO LIVE (Android 10+).
If the app stops, open it again: a report screen opens with the start-up steps, the exit reason and the game's console. Tap COPY or SHARE and send it.

Build 2: crash handler installed before any library starts; reports every abnormal exit on the next launch; recovers from a web view renderer crash.

SHA-256 staging: `10b0faee5a29cab7cdaf7cb44373cd4f9adcc0a64ae4209c5fe56caf5ac37b58`
SHA-256 debug: `6e267693cb36607ddf3338f5873ae294979e79b1d7b57ed7b47d670690d3fe1f`
