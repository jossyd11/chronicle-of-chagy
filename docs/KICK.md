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
  `chat:write`, `events:subscribe`, `kicks:read`
- Webhooks: on, URL `https://yawazoneera.netlify.app/api/kick/webhook`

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
