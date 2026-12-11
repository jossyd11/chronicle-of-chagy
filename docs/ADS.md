# Ads in YAWA ZONE

One ad system for every build: the game talks to an `AdProvider` (AdMob on the Android and iOS
apps, the Playgama Bridge on the portal build, none on the web build), every placement asks
`canShow` in `src/core/ads/adPolicy.ts`, and every number lives in `src/core/ads/adPolicy.ts` or
`src/core/economy/config.ts`. Tests: `tests/adPolicy.test.ts`, `tests/adRewards.test.ts`,
`tests/economy.test.ts`.

## Every placement

| Placement | Format | Where and when | Pays |
|---|---|---|---|
| Revive | rewarded | end screen, after CHAGY is defeated by damage; once per run | the run goes on with half health |
| Double | rewarded | end screen, after a run that paid shards | the run's shards again, up to 150 |
| Daily chest | rewarded | end screen, title, shop; once per UTC day | 40 shards |
| Supply drop | rewarded | title and shop, whenever the player chooses; 3 a day, 10 minutes apart | 25 shards |
| AGAIN interstitial | interstitial | when the player taps AGAIN, after the first 3 runs; at most 1 per 4 minutes and 3 per session | nothing |
| Menu banner | banner | title and end screens, after the first 3 runs; hidden for every moment of a run | nothing |
| Native, rewarded interstitial, app open | | off | |

Double and daily chest share a cap of 4 rewarded payouts a day. Rewards are Time Shards
(spent on cosmetics) and the revive; no ad ever changes Time Debt, Daily Challenge scoring or a
stat. Nothing is offered in a Daily Challenge, and the Debt Exchange has no ads.

## How it follows AdMob's rules

Rewarded ads ([AdMob rewarded ads policy](https://support.google.com/admob/answer/7313578)):
- **Opt-in only.** An ad plays only after the player taps a button marked **AD** that says
  what it pays ("WATCH AN AD · SUPPLY DROP · +25"). Nothing plays by itself.
- **Paid only when earned.** The reward is granted when AdMob reports it earned (`Rewarded`
  event); a closed or failed ad pays nothing and says so.
- **No empty waits.** A button appears only while an ad is loaded.
- **Rewards are in-game only** (shards, the revive): never money, never anything for clicking.

Interstitials and banners ([interstitial guidance](https://support.google.com/admob/answer/6066980), [disallowed interstitials](https://support.google.com/admob/answer/6201362)):
- **Natural breaks only.** The interstitial plays between runs, when the player chooses AGAIN,
  with "AD LOADING…" on the button first. Never during play, on launch, or on leaving the app
  (app-open ads are blocked in code).
- **Banners never sit on game controls.** They show on menus only, the layout makes room for
  them (`--ad-banner-h`), and they are hidden the moment a run starts.
- **Frequency caps** keep ads from crowding the game (above): never two interstitials in a row,
  and the interstitial is loaded before the run ends, so it never appears late, over new content.

Consent and privacy:
- Google's consent message (UMP) runs before any ad request; a "no" means no ads, and the
  **AD PRIVACY** button appears when UMP asks for it. iOS also asks Apple's tracking question
  before the first ad; either answer works (ads are then not personalised).
- Content rated **Teen** at most; the app is not tagged as child-directed.
- Test builds use Google's demo units only, and the build refuses production IDs in a test build
  and demo IDs in a release build. Never tap live ads yourself.

Remote switch: `public/ads-switch.json` turns release ads on or off per app without a new build
(docs/DAPP_STORE.md, **Remote kill switch**).
