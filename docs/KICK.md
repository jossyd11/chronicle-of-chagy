# Kick Streamer Mode (YAWA ZONE GENESIS)

Streamers connect their Kick channel from the game's title menu (**KICK STREAMERS**). Their chat
can then help or hinder the run, alerts play in the game and on a themed OBS overlay, results are
posted to chat, and every run counts on the global streamers leaderboard.

Web build on our Netlify site only. It is not in the Playgama build, the `/play/` page, the Android
app or GitHub Pages (the button only appears when `/api/kick/status` answers).

Streamer guide for beginners: `public/streamers/` (live at `/streamers/`), linked from the Streamer
Mode window and the title screen. Its screenshots come from `verify-shots/audit/guide_shots.cjs`.

## What streamers get

- **Chat commands:** `!heal` (repair 35 HP), `!swarm` (a robot patrol heads for the streamer),
  `!power` (a power-up orb drops nearby). Cooldowns per effect and per viewer, by intensity:

  | Intensity | heal / swarm / power cooldown | per viewer | vote every |
  | --- | --- | --- | --- |
  | Low | 45 / 60 / 50 s | 120 s | 180 s |
  | Normal | 25 / 35 / 30 s | 60 s | 120 s |
  | High | 12 / 18 / 15 s | 30 s | 75 s |

- **Chat votes:** 45 s into a run, then at the interval above, chat votes `!1 REPAIR SURGE`,
  `!2 ROBOT SWARM` or `!3 SUPPLY DROP` for 30 s. The winner plays (a vote swarm is the big one).
- **Alerts with effects:** follow (shout-out), sub or resub (supply drop), gifted subs (up to 3
  supply drops), Kicks (supply drop; 100+ Kicks also sends an elite swarm). Paid effects queue
  for up to 2 minutes and play 1.5 s apart, mid-run only.
- **Channel point rewards** (the streamer adds or removes them from the panel): *YZG: Send a robot
  swarm* (500), *YZG: Heal the streamer* (300), *YZG: Supply drop* (400). Redemptions stay pending;
  the game accepts them when the effect plays and rejects (refunds) them when it can't.
- **Chat posts:** "Streamer Mode is ON", the vote call and result, and the run result with the
  weekly rank. Fixed texts only (the server builds them). One every 4 s at most. Can be switched off.
- **Global streamers leaderboard:** each streamer's best run of the ISO week (UTC, resets Monday),
  with LIVE / IN GAME tags and the current run's score. On the title screen a ticker shows who is
  in the zone now.
- **OBS overlay** (`overlay.html?key=…`, 1920 × 1080, transparent): big themed alerts, chat vote,
  run stats, command strip with cooldowns, top Kicks supporters of the week, the streamer's global
  rank, and a "play the game" card every 2 minutes. Each part can be hidden from the panel.

Safety: effects only mid-run, never in a Daily Challenge, **STOP ALL CHAT EFFECTS** in the panel
(also reachable from the pause menu), viewer names filtered (`src/core/kick/names.ts`), ordinary
chat never stored.

## Kick Developer Portal (kick.com/settings/developer)

- Redirect URL: `https://yawazoneera.netlify.app/kick/callback`
- Scopes: `user:read`, `channel:read`, `channel:rewards:read`, `channel:rewards:write`,
  `chat:write`, `events:subscribe`, `kicks:read`, and for GO LIVE `streamkey:read` and
  `channel:write` (stream title and category; both asked only when the streamer presses ALLOW GO LIVE)
- Webhooks: on, URL `https://yawazoneera.netlify.app/api/kick/webhook`

## GO LIVE (streaming tool)

After ALLOW GO LIVE (Kick's `streamkey:read`), `GET /api/kick/stream-key` reads the channel's
RTMPS URL and key from Kick for that one request (`no-store`, never stored or logged, 3 s rate
limit) and the game hands them to the streamer's own encoder. Before going live the game also
sets the stream title and category the streamer typed (`GET|POST /api/kick/channel`, Kick's
`PATCH /channels`; category search `GET /api/kick/categories?q=`, Kick's Categories V2 with the
V1 text search as fallback). Streamers who allowed GO LIVE before `channel:write` existed see an
ALLOW TITLE & CATEGORY button instead.

- **Desktop, OBS 28+** (`src/ui/stream/`): the game talks to OBS's built-in WebSocket on
  127.0.0.1 (obs-websocket v5, password auth). SET UP OBS FOR ME creates a `YAWA ZONE GENESIS`
  profile (Simple output, H.264 keeping a hardware encoder, CBR at the preset's bitrate, AAC
  160 kbps, 48 kHz stereo), 1920 × 1080 canvas with the preset's output size and fps, the Kick
  RTMPS server and key, and a `YAWA ZONE GENESIS` scene (game window capture found by its title,
  overlay on top). GO LIVE refreshes the key and starts; health comes from GetStreamStatus every 2 s.
- **Android app** (`android/app/src/main/java/app/chronicleofchagy/live/`, HaishinKit.kt 0.21.2,
  BSD-3): MediaProjection screen, playback-capture game sound and the microphone, mixed to 48 kHz
  stereo, AAC 160 kbps, RTMPS. Video: the screen is measured before capture and fitted inside the
  preset (long side to long side, native aspect, e.g. 1920 × 864 on a 20:9 phone), composed at the
  output size on the GPU. `EncoderPlan.kt` checks the phone's AVC encoder: High profile (else
  Main, else Baseline) at the lowest level covering the size and fps (1080p60 = 4.2), 60 fps only
  if the encoder supports it at that size, CBR when offered, no B-frames, real-time priority,
  2 s keyframes. The phone layout of the overlay (`overlay.html?key=…&layout=phone`: big alerts
  and the play card only, no setup messages) is drawn into the video by a `WebViewScreenObject`
  at 8 fps, so viewers see it and the player's screen stays clean (toggle in GO LIVE).
  Foreground service with an END STREAM notification; bitrate steps down when the send queue
  holds over a second of video (not below 40 % of the preset) and back up when it drains; five
  reconnect attempts. GO LIVE asks to hold the phone sideways first. Android 10+.
- **Phone browsers**: a notice first (streaming would mean leaving the game), pointing to the
  desktop web version or the Android app (`ANDROID_APP_URL` in `src/config/brand.ts`, null until
  the store listing is public). Chat play still works.

Presets and Kick's limits (H.264 CBR ≤ 8,000 kbps, ≤ 1080p, ≤ 60 fps, 2 s keyframes) live in
`src/core/stream/kickIngest.ts`; every path clamps to them.

App sign-in: `/api/kick/login?client=app&pkg=<package>` → Kick → `/kick/callback` → a small
page that opens `intent://kick/callback?handoff=…#Intent;scheme=app.chronicleofchagy;package=<package>;end`
(Chrome ignores plain redirects to app schemes; the page also has a button). `pkg` is one of
`app.chronicleofchagy`, `.staging`, `.debug`, so each installed build gets its own sign-in. The
handoff is one-time (2 minutes); `POST /api/kick/app/session` returns a token the app sends as
`Authorization: Bearer`. CORS only for the app's origins.

## Netlify settings

Site configuration → Environment variables (Functions scope):

| Variable | |
| --- | --- |
| `KICK_CLIENT_ID` | from the Kick app |
| `KICK_CLIENT_SECRET` | from the Kick app; also the key that encrypts stored tokens, so changing it signs every streamer out |
| `KICK_REDIRECT_URI` | optional, default `<site>/kick/callback` |
| `NETLIFY_BLOBS_TOKEN` | only if `/api/kick/status` reports storage unavailable (503): a Netlify personal access token, used with the site ID |

Redeploy after changing them. `GET /api/kick/status` answers `{ ok, configured, storage }`.

## How it works

- `netlify/functions/kick.ts`: one function for `/api/kick/*`, `/kick/callback`, `/api/leaderboard`.
  The routes are in `netlify/lib/handlers.ts`.
- Sign-in: OAuth 2.1 with PKCE and a one-time state. The browser holds only a random session id
  (HttpOnly, Secure, SameSite=Lax cookie), stored server-side as its hash. Kick tokens are
  encrypted with AES-GCM and refreshed automatically.
- Events: Kick POSTs webhooks; the signature (RSA-SHA256 over `id.timestamp.body`, Kick's public
  key fetched and cached, refetched once on failure) and the timestamp (±10 min) are checked.
  Command chat and channel events are queued in Netlify Blobs for 2 minutes; the game polls
  `/api/kick/events` every 1.5 s during a run.
- The game sends its state to `/api/kick/state` every 2 s in a run (8 s otherwise). That feeds the
  overlay and the "in game" presence; the Kick live status is checked every 2 minutes.
- Scores are reported by the streamer's own game. The server checks plausibility (run length,
  ranges, one report per 15 s), not proof.

Storage keys (store `kick-streamer-mode`): `st/<uid>` streamer, `sess/<hash>` sessions,
`oauth/<state>`, `ev/<uid>/<ms>-<id>` events, `pr/<uid>` presence, `ov/<uid>` overlay state,
`ok/<hash>` overlay keys, `wk/<week>/<uid>` weekly bests, `sup/<uid>` supporters cache.

## Trying it without Kick

- `/?kicksim`: a pretend channel (busy chat, follows, subs, Kicks, redemptions, made-up streamers
  on the leaderboard). Press KICK STREAMERS → CONNECT. Add `&kickpoll=5` for 5-second votes.
- `/overlay.html?sim` in another tab of the same browser follows the `?kicksim` game.
- `/overlay.html?demo`: the overlay with a made-up busy run.
- Tests: `tests/kick.core.test.ts` (rules) and `tests/kick.server.test.ts` (every route against a
  fake Kick, including signatures, PKCE, token refresh and the leaderboard).
- Browser probe: `verify-shots/audit/kick_sim.cjs`.

## Limits and follow-ups

- Kick limits unverified apps to 1,000 channels for chat-message events; request verification as
  usage grows.
- Netlify Blobs plus polling suits early numbers of streamers. For many concurrent streamers,
  move the event queue and overlay feed to a real-time service.
- Not built yet: Kick ad breaks (`ads:write`), Drops, viewer companion page.


## Stream title (GO LIVE)

- The title is always editable in GO LIVE. If the channel still has Kick's placeholder ("my first
  live stream") or no title, the field starts with the last title the streamer used, or
  `🎮 YAWA ZONE GENESIS · chat controls my run · !heal !swarm !power` (`SUGGESTED_TITLE` in
  `src/ui/stream/GoLive.ts`). The placeholder never goes out unless the streamer types it.
- It is sent to Kick when GO LIVE is pressed, and at any time with SAVE ON KICK NOW / UPDATE ON KICK
  (also while live). The window says whether Kick accepted it.
- It needs Kick's `channel:write` permission. If GO LIVE asked for it and Kick did not grant it
  (`writeDenied`: the Kick app in the developer portal does not have `channel:write` ticked), the
  window stops asking again and links the streamer to dashboard.kick.com to set the title there.
  **Owner:** tick `channel:write` in the Kick developer portal; streamers then press ALLOW TITLE CHANGES once.

## The studio channel (PARDESCO SYNC)

`KICK_STUDIO` in `src/config/brand.ts` (kick.com/pardescosync). It appears as:
- a **JOIN THE CREW** card in the Streamer Mode window, with a FOLLOW button;
- a line under the title in GO LIVE;
- a credit on the overlay's play card;
- the end of the game's hello message in chat (only when POST TO CHAT is on).

Following is an invitation, never required for anything.

Streamers who follow get a **CREW** badge on the global leaderboard. Kick's API has no "does X
follow Y" call, so the server learns follows from the studio channel's own follow events.
**Owner:** connect the pardescosync account once in Streamer Mode (like any streamer). From then
on, each new follow of the studio arrives as an event and is stored as `fol/<userId>`. Follows from
before that are not known until the person follows again. `GET /api/kick/me` returns
`followsStudio`, and leaderboard rows carry `crew`.
