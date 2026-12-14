**Test builds. Not for the store.** YAWA ZONE, Android test APKs (build 9).

| File | What | Package |
| --- | --- | --- |
| [YAWA-ZONE-test.apk](https://github.com/jossyd11/chronicle-of-chagy/raw/test-builds/YAWA-ZONE-test.apk) | staging, build 9: optimised like the store build | `app.chronicleofchagy.staging` |
| [YAWA-ZONE-test-debug.apk](https://github.com/jossyd11/chronicle-of-chagy/raw/test-builds/YAWA-ZONE-test-debug.apk) | debug, build 6: not optimised | `app.chronicleofchagy.debug` |

New in build 9:
- **Sign In With Solana.** LINK WALLET and RESTORE WITH WALLET now ask the wallet for a proper sign-in for `yawazoneera.netlify.app`, instead of a raw "sign this message" request. Wallets that don't support sign-in still get the old message.
- **Explainer first.** The first time, a "LINK YOUR WALLET IN 3 TAPS" card says what will happen (sign in only, no transaction, no SOL spent) before the wallet opens.
- **Verified app identity.** The site publishes `/.well-known/assetlinks.json` for this test app.

Also in builds 7 and 8: the WALLET button on the title screen, the in-app wallet (Seed Vault on a Seeker, or Phantom or Solflare), Relics on devnet (minting is live), the server ledger and season 1, and the Kick title and CREW changes.

The app opens on the test start screen first (test builds only). Crash reports are sent automatically to the game's site (technical data only, kept 3 days). It installs beside the store app.

Google test ads only; debug signing key.

SHA-256 staging: `9eebc0e7165f4d0f99db5cff0902d12b459313510e9744a393f6860f4df5f5b1`
SHA-256 debug: `8595d406360d0b089f473607535896184677de2fccf2a4e1aaeecf14c1c8f39e`
