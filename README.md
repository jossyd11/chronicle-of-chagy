**Test builds. Not for the store.** Chronicle of CHAGY · YAWA ZONE, Android test APKs (build 6).

| File | What | Package |
| --- | --- | --- |
| [YAWA-ZONE-test.apk](https://github.com/jossyd11/chronicle-of-chagy/raw/test-builds/YAWA-ZONE-test.apk) | staging: optimised like the store build | `app.chronicleofchagy.staging` |
| [YAWA-ZONE-test-debug.apk](https://github.com/jossyd11/chronicle-of-chagy/raw/test-builds/YAWA-ZONE-test-debug.apk) | debug: not optimised | `app.chronicleofchagy.debug` |

Build 6 fixes GO LIVE from the phone (Kick streaming):
- the stream had no real picture size (it came out 2 × 2 pixels); it now uses the screen's shape fitted inside the chosen quality (HIGH: up to 1080p60, 6,000 kbps);
- H.264 High profile and constant bitrate when the phone's encoder supports them (the library default was Baseline 3.2, too low for 1080p60);
- Kick sign-in now returns to the exact build installed (staging or debug) and remembers that you pressed ALLOW GO LIVE;
- stream title and category can be set in GO LIVE;
- optional YAWA ZONE overlay (alerts, play card) drawn only into the stream.

The app still opens on the test start screen first (from build 5). Crash reports are sent automatically to the game's site (technical data only, kept 3 days).

Google test ads only; debug signing key.

SHA-256 staging: `f36a76af7d2b7c7e01c84fd937cec923b29e3f9b1de098ee883852c4dcdf46c5`
SHA-256 debug: `8595d406360d0b089f473607535896184677de2fccf2a4e1aaeecf14c1c8f39e`
