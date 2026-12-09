# Solana dApp Store listing: what to paste into the Publisher Portal

Everything here meets the [Listing Page Guidelines](https://docs.solanamobile.com/dapp-store/listing-page-guidelines)
(name up to 25 characters, short description up to 50, 512 × 512 opaque icon, 1200 × 600 banner,
4 to 8 screenshots of one size). Images are made from the real game by `scripts/store-shots.cjs`;
screenshots taken on a phone (real GPU) look sharper and can replace them, keeping 1920 × 1080.

| Field | Value |
| --- | --- |
| Package name | `app.chronicleofchagy` (must match the APK; can never change) |
| App name | `Chronicle of Chagy` (the name under the icon on the phone; 18 characters) |
| Short description | `Time-bending action. Your Kick chat joins the run.` (50) |
| Category | Games |
| Website | https://yawazoneera.netlify.app |
| Terms of use | https://yawazoneera.netlify.app/terms.html |
| Privacy policy | https://yawazoneera.netlify.app/privacy.html |
| Support / contact email | _yours: the portal needs a real inbox_ |
| Icon | `icon-512.png` |
| Banner | `banner-1200x600.jpg` |
| Screenshots (in this order) | `screenshots/1-title.jpg`, `2-combat.jpg`, `3-rifts.jpg`, `5-ride.jpg`, `6-streamer.jpg` |

## Long description

YAWA ZONE GENESIS: Chronicle of CHAGY is a fast action game where time is not a tool, it is a debt.

Cross a golden savanna, a city of glass and a frozen coast on foot or by hover-buggy. Chain kills and
dash through danger to earn power-ups, summon your Echo Shadow to repeat every shot half a second
late, and open rifts in the world. Every weapon, dash and echo adds to your Time Debt: find the Mend
Dome to breathe before it collapses on you.

- Seven weapons, melee, levitation, boost-hops and a charge visor beam
- Storms, lightning, tornadoes and wildfires that change every run
- A new Daily Challenge every day, the same world for everyone
- Touch controls made for phones, landscape, with graphics settings and a data saver

Stream it on Kick, straight from your phone: connect your channel and GO LIVE from inside the game
in up to 1080p at 60 fps. No stream keys to copy, no other apps. Your chat votes on what happens
next, heals you, sends robot swarms and drops power-ups, alerts appear on stream, and every run counts
on the global streamers leaderboard.

Free to play. Your progress stays on your phone.

## What's new (version 1.0.0)

First release: the full game, Daily Challenges, and Kick Streamer Mode with GO LIVE from the phone.

## Notes for the reviewer (if the portal asks)

- Kick features need a Kick account; the game plays fully without one.
- GO LIVE uses Android's screen-capture permission and a foreground service with an END STREAM
  notification. The microphone is only used when the player turns it on.
- Ads are switched off in this release (remote switch, `public/ads-switch.json`).
