# YAWA ZONE · Solana dApp Store publishing kit (version 1.0.1)

Everything to paste into the [Solana dApp Publisher Portal](https://publish.solanamobile.com), in the
order the portal asks for it. Limits are from the
[Listing Page Guidelines](https://docs.solanamobile.com/dapp-store/listing-page-guidelines) and
[Submit a New App](https://docs.solanamobile.com/dapp-store/submit-new-app); the content rules are from
the [Publisher Policy](https://legal.solanamobile.com/publisher-policy-web).

---

## 0. Before you submit (blockers first)

| | Item | Status |
|---|---|---|
| 🟢 | Legal pages complete: PARDESCO SYNC PLAYABLE PRODUCTS, Oyo State, Nigeria; Nigerian law; support email. Live after the next Netlify deploy. | done |
| 🟢 | Support email: pardescosyncplayableproducts@gmail.com | done |
| 🟠 | **Legion Wall (Magic Eden ticker) is switched on** in `public/solana-switch.json`, but the `YAWAZ` collection has no listings yet, so the title screen shows an empty NFT panel linking to an empty marketplace page. Recommended: set `"enabled": false` for the review, turn it on once the collection is live (no new APK needed). | your decision |
| 🟢 | Kick Streamer Mode configured on the live site (`/api/kick/status` → `configured: true`). | done |
| 🟢 | Signed release APK, `app.chronicleofchagy` 1.0.0 (versionCode 1), arm64-v8a, min Android 8 / target API 37. Check: `apksigner verify --print-certs` shows your name, not "TEST ONLY". | done |
| 🟢 | Icon, banner, 5 screenshots in this folder. | done (phone screenshots recommended, see §4) |
| ⚪ | Publisher account, KYC (individual) or KYB (company), and a **new** Solana wallet extension with about 0.2 SOL, used only for publishing. Keep this wallet forever: every update needs it. | yours |

---

## 1. Publisher profile

| Field | Value |
|---|---|
| Publishing as | Individual or Organization (must match your KYC/KYB) |
| Publisher name | PARDESCO SYNC PLAYABLE PRODUCTS (must match your KYC/KYB documents) |
| Website | https://yawazoneera.netlify.app |

## 2. dApp details

| Field | Value |
|---|---|
| **Package name** | `app.chronicleofchagy` (case-sensitive, permanent) |
| **App name** (max 25) | `YAWA ZONE` |
| **Short description** (max 50) | `Time-bending action. Your Kick chat joins the run.` (50) |
| Category | Games (Action) |
| Language | English |
| App website | https://yawazoneera.netlify.app |
| Terms of use | https://yawazoneera.netlify.app/terms.html |
| Privacy policy | https://yawazoneera.netlify.app/privacy.html |
| Support email | pardescosyncplayableproducts@gmail.com |
| Contact email | pardescosyncplayableproducts@gmail.com |
| Age guidance (if asked) | 13+ · stylised, non-graphic combat against robots and creatures; no blood or gore; no gambling; no purchases |

Alternative short descriptions, if you prefer another angle:
- `Open-world sci-fi action, streamable to Kick` (44)
- `Borrow time, break robots, stream it live` (41)

### Long description (paste as is)

```
YAWA ZONE: Chronicle of CHAGY is an open-world sci-fi action game where time is not a tool. It is a debt.

Cross a golden savanna, a city of glass and a frozen coast on foot or by hover-buggy. Chain kills and dash through danger to earn power-ups. Summon your Echo Shadow and it repeats every shot and dash half a second late. Open rifts in the world. Every weapon, dash and echo adds to your Time Debt, so find the Mend Dome to breathe before time breaks around you.

WHAT'S INSIDE
• Seven weapons, melee, levitation, boost-hops and a charge visor beam
• Storms, lightning, tornadoes and wildfires that change every run
• A new Daily Challenge every day, the same world for every player
• Touch controls built for phones, played in landscape
• Graphics settings and a data saver; the game is inside the app and starts without a connection

STREAM IT ON KICK, STRAIGHT FROM YOUR PHONE
Connect your Kick channel and go live from inside the game in up to 1080p at 60 fps. No stream keys to copy and no other apps. Your chat votes on what happens next, heals you, sends robot swarms and drops power-ups. Alerts appear on stream, and every run counts on the global streamers leaderboard.

Free to play, no purchases. Your progress stays on your phone.

Kick is a trademark of its owner. YAWA ZONE works with Kick's public API and is not affiliated with or endorsed by Kick.
```

### Images (in this folder)

| Asset | File | Spec |
|---|---|---|
| Icon | `icon-512.png` | 512 × 512, opaque |
| Banner | `banner-1200x600.jpg` | 1200 × 600 |
| Screenshots, in this order | see below | 1920 × 1080 landscape, all the same size, under 3 MB |

| # | File | Caption (if the portal asks) |
|---|---|---|
| 1 | `screenshots/1-title.jpg` | Enter the YAWA ZONE: a new Daily Challenge every day |
| 2 | `screenshots/2-combat.jpg` | Fight robot drones with seven weapons and touch controls |
| 3 | `screenshots/3-rifts.jpg` | Open rifts and bend time, but every move adds to your Time Debt |
| 4 | `screenshots/5-ride.jpg` | Cross the open world by hover-buggy |
| 5 | `screenshots/6-streamer.jpg` | Stream to Kick: your chat votes, heals and sends swarms |

## 3. Release (Releases → New Version)

| Field | Value |
|---|---|
| APK | `YAWA-ZONE-1.0.1-2.apk` (from `out\` or the GitHub workflow) |
| Version | 1.0.1 (versionCode 2) |

**What's new** (paste):

```
Wallet and collectibles: link your Solana wallet (Seed Vault on Seeker, Phantom, Solflare, Backpack) with Sign In With Solana, restore your progress on any phone, and mint free Relics for your achievements (on the Solana test network for now). Progress is now saved on our server, Season 1 with a free 30-tier track, an editable Kick stream title, and the PARDESCO SYNC CREW badge.
```

1.0.0: First release of YAWA ZONE: the full open-world game, Daily Challenges, and Kick Streamer Mode with GO LIVE straight from your phone.

Approve every wallet request the portal shows; skipping one leaves the submission incomplete.

## 4. Notes for the reviewer (if there is a notes field, or for a support ticket)

```
YAWA ZONE is a free action game. No account, wallet or login is needed to play: open the app and press ENTER YAWA ZONE.

Optional Kick features: KICK STREAMERS on the title screen connects a Kick channel (sign-in opens in the phone's browser). GO LIVE uses Android's screen-capture consent and a foreground service with an ongoing notification and an END STREAM button. The microphone is used only when the player turns it on. Viewer names shown on screen are filtered, ordinary chat messages are never stored, and the streamer can stop all chat effects at any time. DISCONNECT in the Streamer Mode window deletes the streamer's Kick sign-in, overlay and supporter data on our server.

Advertising: ads are switched off in this release.

Permissions: INTERNET, ACCESS_NETWORK_STATE (online features); RECORD_AUDIO (only for GO LIVE with the microphone on); FOREGROUND_SERVICE, FOREGROUND_SERVICE_MEDIA_PROJECTION, FOREGROUND_SERVICE_MICROPHONE, POST_NOTIFICATIONS (the live-stream service and its notification); WAKE_LOCK; the AD_ID and ad-services permissions and READ_BASIC_PHONE_STATE come from the Google Mobile Ads SDK, which shows nothing while ads are off.
```

**Analytics:** the app sends no analytics. The optional anonymous usage counts exist only in the web version on the website (`docs/ANALYTICS.md`), so the app's data-safety answers and permissions do not change.

Why each policy point is covered:

| Publisher Policy point | How YAWA ZONE meets it |
|---|---|
| Privacy policy for user data | `privacy.html`, linked in the app (title screen) and the listing |
| A way to delete account data | Streamer Mode → DISCONNECT deletes the Kick sign-in, overlay, presence and supporter data on our server; game progress stays on the phone and goes with the app |
| User-generated content | Only Kick viewer names and chat commands appear; names are filtered (`src/core/kick/names.ts`), chat is not stored, STOP ALL CHAT EFFECTS in the panel and pause menu |
| No misleading affiliation | The Kick disclaimer in the long description |
| Webviews load only trusted content | The game is bundled in the APK; the stream overlay loads only the game's own `https://…/overlay.html` (checked in `KickLimits.isOverlayUrl`) |
| No disruptive ads | Ads off in v1; when on, never during play (`docs/DAPP_STORE.md`) |

## 5. Better screenshots (recommended)

The five screenshots were rendered in a browser without a graphics card and all show the starting area.
Screenshots from a phone look sharper and sell the game better:

1. Hold the phone sideways, set GRAPHICS to HIGH, play into different areas (savanna, city, coast, a storm, a rift).
2. Take screenshots (Power + Volume down). Most phones are wider than 16:9, so crop each to **16:9**
   (Photos → Edit → Crop → 16:9) and keep them at least 1920 × 1080.
3. Replace the files above, keeping one size for all of them, 4 to 8 in total.

An optional 15–30 s preview video (1920 × 1080 MP4, under 30 MB) can go first: title → combat → rift → hover-buggy
→ Kick chat vote on stream.

## 6. After approval

- **Live since 13 December 2026.** The dApp Store has no public web listing, only the deep link `solanadappstore://details?id=app.chronicleofchagy` (it opens on phones with the dApp Store). `ANDROID_APP_URL` points to `/app/` on the site, which offers that link and explains it; the game's phone-browser notice links there.
- Every update: raise `chagy.androidVersionCode` in `package.json` by 1 (and `version` for a new name), build, sign
  with the **same keystore**, and submit a New Version from the **same publisher wallet**.
