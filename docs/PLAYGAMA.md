# Playgama build (HTML5 game portals)

`npm run build:playgama` builds the game for [Playgama](https://playgama.com) and the portals it
publishes to (CrazyGames, Poki, Yandex, GameDistribution and others), through the
[Playgama Bridge SDK](https://wiki.playgama.com/playgama/bridge-sdk/api) 2.5.1.

It writes `dist-playgama/` and **`chronicle-of-chagy-playgama.zip`** (about 9 MB, index.html at
the root). Upload the zip in the Playgama developer cabinet.

The normal web build (`npm run build`, Netlify and GitHub Pages) and the Android app are not
affected: they contain no Bridge code.

## What the Playgama build does

| Playgama requirement | How |
|---|---|
| Config next to index.html | `playgama/playgama-bridge-config.json` is copied into the archive |
| Bridge first in `<head>`, initialised before the game loads | `@playgama/bridge/vite` (local copy, `mode: 'local'`); `src/main.ts` awaits `bridge.initialize()` and only then loads the game (`src/app.ts`) |
| Loading progress, then `game_ready` | 0-90% while files load, 100% and `game_ready` when the title screen is playable (`src/game/playgama.ts`) |
| Language from `platform.language` | Used when the game has that language; the game is English-only today, so English |
| Saves only through Bridge storage | Every saved value (settings, best score, daily progress) lives in one Bridge entry `chagy`, read before the game starts, written shortly after a change and when the tab hides (`src/game/persist.ts`); the build has no `localStorage` code |
| Pause and audio states | The platform's pause pauses a run and silences the game; its audio state mutes and unmutes; checked at start too |
| Interstitials at natural pauses | When the player taps AGAIN on the end screen. The Bridge decides how often (the game adds no timer of its own, as Playgama requires) |
| Rewarded ads opt-in, once per attempt, reward only on `rewarded` | "WATCH AN AD · REVIVE WITH HALF HEALTH" on the end screen after a defeat by enemies, once per run, never in the Daily Challenge (`src/ui/ads/playgamaProvider.ts`) |
| Hide what the platform does not support | The revive button only appears when `isRewardedSupported`; the banner only where `isBannerSupported` |
| Banners only on idle screens | Title and end screens, hidden for the whole run |
| No third-party ads | Only the Bridge serves ads in this build (no AdMob, no other network) |
| Nothing loaded from outside the archive | Fonts, models and the Bridge are all inside; no service worker in this build |
| Outside links only when `isExternalLinksAllowed` | Share buttons on the Daily end screen hide, and the About/Terms/Privacy pages show their outside links as plain text |
| Esc is not used (1.5.2) | **P** pauses and resumes; the touch pause button too; the controls help says P |
| Desktop vs touch controls follow `device.type` (1.5.4) | The Bridge's device type sets the starting mode; a real touch still switches to touch controls |

## Before uploading

1. In the Playgama developer cabinet, create the game and set its orientation to **landscape**
   (the game shows a "rotate your device" card in portrait).
2. Run `npm run build:playgama` and upload `chronicle-of-chagy-playgama.zip`.
3. Test with the cabinet's sandbox link: the mock platform used on localhost reports every ad
   format as unsupported, so ads can only be seen there.
4. Some portals need their own IDs in `playgama/playgama-bridge-config.json` under `platforms`
   (for example `game_distribution.gameId`). Add them from the Playgama cabinet when you publish
   to those portals; [config reference](https://wiki.playgama.com/playgama/bridge-sdk/config).

## Playgama ads on our own site (ads.txt)

`public/ads.txt` authorises Playgama to sell ads on our own domain:

```
playgama.com, p_74e87966-9133-419d-a384-b32602b9c812, DIRECT
```

It is served at the web build's root (`https://yawazoneera.netlify.app/ads.txt`), never
cached by the service worker, and left out of the portal archive (portals publish their own).
ads.txt is only read at the **root of a domain**, so on GitHub Pages it would have to live in the
`jossyd11.github.io` repository, not in this project's folder.

### The /play/ page (Playgama Ad, standalone)

`https://yawazoneera.netlify.app/play/` shows the game with Playgama ads, set up as in Playgama's
[Deploy by yourself](https://wiki.playgama.com/playgama/guides/deploy-a-game-on-your-own-domain/deploy-by-yourself)
guide:

- `npm run build` now builds the site twice: the normal game at the root, and the Playgama build
  into `dist/game/`. `public/play/index.html` holds `/game/index.html?platform_id=standalone` in a
  full-screen iframe, loads Playgama's `common.v0.2.js` then `wrap-host.v1.js`, and starts the host
  with `clid: p_74e87966-9133-419d-a384-b32602b9c812`, `gameId: chronicle-of-chagy` and the site's
  own origin.
- The game's Bridge runs in standalone mode: rewarded and interstitial ads are available, banners
  are not. Ads are the same as on the portals: the interstitial when AGAIN is tapped, the opt-in
  revive after a defeat by enemies.
- Preloading: on standalone the Bridge's own preload calls do nothing, and a show with nothing
  loaded first runs Playgama's whole ad waterfall (20+ s before an ad opens or the answer is
  "empty"). So the game preloads one rewarded and one interstitial at start-up through Playgama's
  wrap client (`window.PLAYGAMA_WRAP.advService`), and loads the next one after each show. The
  revive button and the AGAIN interstitial only appear when an ad is already loaded, so they open
  straight away. An empty load is retried after 15 s, 30 s, 60 s, 120 s, then every 180 s
  (`src/ui/ads/playgamaProvider.ts`). An ad that has not opened 10 s after a show is given up on.
- Fill: whether an ad comes back is up to Playgama's demand. `sdk-config` for this clid returns
  `account: null` and `rolloutPercentage: 0` for the domain, which points at account setup still
  pending on Playgama's side. Headless browsers from data-centre IPs (our probes) get no fill.
- The main page (`/`) has no ads. To make the ad version the main page, swap what `/` serves.
- `gameId` is our own label for the game in Playgama's stats; change it in `public/play/index.html`
  if the partner console gives one.

## Known gaps to check in moderation

- Square (1:1) windows and the smallest phones (requirements 1.6.4, 1.6.8) were not checked.
- `platform.language` is read, but the game has only English text.
