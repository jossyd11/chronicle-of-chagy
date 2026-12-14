**Test builds. Not for the store.** YAWA ZONE, Android test APKs (build 10).

| File | What | Package |
| --- | --- | --- |
| [YAWA-ZONE-test.apk](https://github.com/jossyd11/chronicle-of-chagy/raw/test-builds/YAWA-ZONE-test.apk) | staging, build 10: optimised like the store build | `app.chronicleofchagy.staging` |
| [YAWA-ZONE-test-debug.apk](https://github.com/jossyd11/chronicle-of-chagy/raw/test-builds/YAWA-ZONE-test-debug.apk) | debug, build 6: not optimised | `app.chronicleofchagy.debug` |

New in build 10: **the wallet sign-in is fixed** (Phantom, Solflare, Backpack, Seed Vault).
- One visit to the wallet: tap **CONNECT**, then **SIGN IN** for `yawazoneera.netlify.app`. Before, the request could fail after Connect, and the game then opened the wallet a second time.
- If something goes wrong, the game says what happened: not approved, wallet closed early, no answer. It never reopens the wallet on its own.
- A failed sign-in is reported to the developer automatically (which step failed and the wallet's error, never your address).

Also in builds 7 to 9: the WALLET button on the title screen, Sign In With Solana, the explainer card, Relics on devnet, the server ledger and season 1, and the Kick title and CREW changes.

The app opens on the test start screen first (test builds only). Crash reports are sent automatically to the game's site (technical data only, kept 3 days). It installs beside the store app.

Google test ads only; debug signing key.

SHA-256 staging: `3570347fea2159b73e5727d74fadf2f1d36a24e1e9c7c8f5930b870e24809a1a`
SHA-256 debug: `8595d406360d0b089f473607535896184677de2fccf2a4e1aaeecf14c1c8f39e`
