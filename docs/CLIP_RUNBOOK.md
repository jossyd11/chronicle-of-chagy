# Clip capture runbook

How to record the 12 clips in the playbook's capture list (`docs/MARKETING_PLAYBOOK.md`, Section 4) in one session on real hardware. Track progress in [`CLIP_TRACKER.md`](CLIP_TRACKER.md).

Why a runbook: the clips must show the real game at a real frame rate, and the sandbox this repo is worked on in has no GPU. Everything below was written from the game's code and README, but **none of it has been run on a device yet**. If a step does not behave as written, fix the step here.

---

## 1. Before you record

**Kit**

| Need | Notes |
| --- | --- |
| A PC with a GPU, Chrome or Edge | Clips 1 to 10 and 12. Keep one browser window, no other tabs, so the capture is clean |
| An Android phone, landscape | Clip 11, and a second take of any clip for the phone audience |
| OBS Studio (free) or the phone's screen recorder | Record 1920 × 1080 at 60 fps, MP4 (H.264), CQP 18 to 20 |
| Headphones off, system sounds muted | The playbook's rule: only the game's own audio |

**One take, two shapes.** Record once in 16:9 and keep the action in the centre 9:16 column (the middle 608 px of a 1080 px-high frame) so the same take can be cropped to portrait. Avoid putting the key action at the left or right edge.

**Game settings**
- Open `https://yawazoneera.netlify.app/?debug`. `?debug` installs the helper object `window.__chagy` and the FPS readout. Hide the FPS readout before recording (or crop it).
- Set GRAPHICS to **HIGH** on the PC. On the phone leave the default and say so in the tracker.
- Use a profile that has reached tier 1, or call `__chagy.setTier(1)`, so weapon `7` is unlocked.
- Turn the browser zoom to 100%. Play fullscreen (F11).
- Do the capture with the HUD on. Hide it only when a clip says so.

**Using the debug helper.** Open the browser console (F12) and type the lines shown. They set up the moment; the moment itself must be played, not faked. Every call exists in `src/game/Game.ts` (`debugApi()`). The helper is not in the release Android app, so phone clips use only normal play.

| Helper | What it does |
| --- | --- |
| `__chagy.setTime(0.12)` | Fix the time of day: 0 golden hour, 0.12 sunset, 0.22 dusk, 0.5 midnight, 0.78 dawn, 0.9 day |
| `__chagy.weather(rain, dust)` | Force weather (0 to 1 each); `__chagy.weather(0, 0)` returns to normal |
| `__chagy.storm('peak')` | Force a storm state: `'clear'`, `'building'`, `'storm'`, `'peak'`, `'clearing'` |
| `__chagy.setTier(1)` | Set the threat tier; tier 1 unlocks the Horizon Rail (`7`) |
| `__chagy.spawn('drone', dx, dz)` | Spawn an enemy near you. Kinds: `scrapper`, `drone`, `brute`, `trooper`, `sentinel`, `tracker`, `colossus`, `maru` |
| `__chagy.clearEnemies()` | Remove every enemy |
| `__chagy.givePower('echo')` | Grant a power-up: `echo`, `dilation`, `overclock`, `aegis`, `slipstream`, `nova` |
| `__chagy.setDebt(n)` / `__chagy.addDebt(n)` | Set or add Time Debt (0 to 100) |
| `__chagy.spawnRift(x, z, true)` | Open a rift at a point |
| `__chagy.joinSquad('prime')` / `__chagy.spawnPako(dx, dz)` / `__chagy.thawPako()` | Put an ally next to you, or thaw PAKO |
| `__chagy.pullBoss()` | Move MARU next to you (needs MARU alive) |
| `__chagy.enter(0)` | Get into the first vehicle |
| `__chagy.teleport(x, z)` | Move CHAGY |
| `__chagy.fire(x, z, radius, heat)` | Start a grass fire (defaults to 4 m in front of you) |
| `__chagy.daily()` | Start today's Daily Challenge run |

Clips set up with these helpers are still real game footage. Do not claim a staged clip was a normal run in a caption.

**Per take**
1. Start recording, wait 2 seconds, perform the moment, wait 2 seconds, stop.
2. Do three takes per clip. Name files `YZ-<number>-<slug>-<take>.mp4`, for example `YZ-01-echo-strike-02.mp4`.
3. Keep raw files out of the repo (they are large). Put them in shared storage and record the link in the tracker. Commit only the cut-downs that the site publishes.

---

## 2. The 12 clips

For each clip: **setup**, **play**, **what must be visible**, **length**. Lengths come from the playbook.

### 1. Echo Strike (8 s)
- **Setup:** `__chagy.setTier(0)`, `__chagy.spawn('drone', -4, -12)`, then spawn two more `scrapper`s at `4, -14` and `0, -16`. `__chagy.givePower('echo')`.
- **Play:** with the Echo Shadow running, dash (`Space`) through the line of robots. The shadow repeats the dash half a second later and cuts through them again.
- **Visible:** the shadow, both dashes, the robots falling. A PHASE callout is a bonus.
- **Notes:** the power-up lasts 24 seconds. Start recording right after granting it.

### 2. LONG SHOT (8 s)
- **Setup:** `__chagy.setTier(1)` so the Horizon Rail is available. Walk (or `teleport`) to a mountain summit. Place a target 30 m or more away: `__chagy.spawn('drone', 0, -35, 'patrol')`.
- **Play:** press `7`, hold right mouse to scope, release to fire. A kill from 30 m or more, or from 9 m above, slows time with a LONG SHOT callout.
- **Visible:** the scope view, the shot, the callout, the slow-motion frame.
- **Notes:** reduced-motion settings in the browser or OS turn the slow motion off. Turn that setting off.

### 3. Hoverbike melee (8 s)
- **Setup:** `__chagy.spawn('scrapper', 6, -20)` and two more along a line. `__chagy.enter(0)` for the first vehicle (use a hoverbike if the first is a buggy; the clip is about the saddle swing).
- **Play:** ride at full speed toward the robots, aim at one, press `F` to swing from the saddle.
- **Visible:** CHAGY in the saddle, the swing, the hit. The swing hits harder the faster you go, so show the speed.

### 4. Grass fire (10 s)
- **Setup:** `__chagy.setTime(0.12)` for a low sun. Stand at the edge of tall grass, wind and slope visible.
- **Play:** trigger the fire with the visor laser (weapon `4`) or an explosion, or call `__chagy.fire()`. Pull the camera back and let the fire run downwind. Heat haze is visible in HIGH graphics.
- **Visible:** the flame front, embers, the burn scar. The existing `docs/media/grass-fire/heat-haze.webm` shows the effect; replace it with a full-quality take.

### 5. Waterfall dive (8 s)
- **Setup:** `__chagy.setTime(0.9)` (day). Go to the Mesa, the plateau with the waterfall on its north face.
- **Play:** `C` to jump, hold `C` to levitate near the lip, then walk off the ledge, glide (hold `C`), and dive into the plunge pool. Landing is a splash.
- **Visible:** the falls, the arc of the spray, the dive, the ripples. The camera widens on a high dive.

### 6. Unbinding a Rift Cage (10 s)
- **Setup:** `__chagy.spawnRift(x, z, true)` near you, or walk to a natural cage. Clear nearby enemies.
- **Play:** stand next to the cage, hold `G` until it unbinds. The Squirrel steps out and fights.
- **Visible:** the cage, the hold prompt, the unbinding, the Squirrel taking its first shot. The first freed squirrel is the "he has opinions" beat.

### 7. PAKO thaws (10 s)
- **Setup:** `__chagy.spawnPako(3, -4)` in his stasis bubble (or find him in the Yawa Zone).
- **Play:** hold `G` beside the bubble to thaw him (or `__chagy.thawPako()` as a fallback). Let his line play.
- **Visible:** the bubble, the thaw, his shield coming up, his line (the subtitle shows). Keep the audio.

### 8. Time Debt from STABLE to COLLAPSE (12 s)
- **Setup:** `__chagy.setDebt(0)` and spawn a few enemies.
- **Play:** fire weapons and dash repeatedly. Debt stages are STABLE 0 to 24, FLICKER 25 to 49, FRACTURE 50 to 74, COLLAPSE 75 to 100. At 100 you suffer a Temporal Backlash (a stun, 20 damage, debt falls back to 45).
- **Visible:** the HUD glitching as it climbs, the stage names, the backlash. Use `__chagy.addDebt(10)` between stages if you need a steadier climb, and say so in the tracker.

### 9. Chat sends a robot swarm (12 s)
- **Setup (test recording):** open `https://yawazoneera.netlify.app/?kicksim`, press KICK STREAMERS, then CONNECT. This is the built-in pretend channel with simulated chat. Add `&kickpoll=5` for 5-second votes. Open `/overlay.html?sim` in a second window if you want the overlay in frame.
- **Play:** wait for a vote or a `!swarm`, then fight the swarm.
- **Visible:** the vote screen with `!1 !2 !3`, the swarm arriving, the alert.
- **Notes:** a `?kicksim` clip is a **test recording**, not a real stream. Say "simulated chat" in the caption or on-screen text. Replace it with a real stream clip when a streamer has one.

### 10. Daily Challenge card and a friend opening the link (10 s)
- **Setup:** play a short Daily (`__chagy.daily(undefined, 20)` shortens the clock for the take) or a normal run, to reach the end screen.
- **Play:** tap SHARE (desktop saves the card and copies the link; phone opens the share sheet). On a second device or window, open the link: a banner shows the friend's faction and score, and PLAY starts the same day.
- **Visible:** the card with the modifier name and the UNVERIFIED mark, the link, the banner, the PLAY button.

### 11. Phone touch controls in landscape (10 s)
- **Setup:** a real Android phone, landscape, release or staging app. No debug helper.
- **Play:** move with the left thumb, aim and fire with the right, tap DASH and a weapon button at the same time.
- **Visible:** the floating stick, the buttons, two fingers acting together. Use a screen recorder with "show touches" on if available.

### 12. MARU opening (10 s)
- **Setup:** play to wave 5 (the boss wave), or spawn him with `__chagy.spawn('maru', 0, -20)`. `__chagy.pullBoss()` moves an existing MARU next to you.
- **Play:** the first seconds of the boss fight.
- **Visible:** MARU's entrance and the first attack. Keep the audio.

---

## 3. After capture

**Cut-downs from the bank** (from the playbook): three 15-second trailers, one 45-second trailer (landscape), one 30-second portrait ad-ready video with captions, six looping GIFs.

**Every clip**
- Burn in captions (most people watch muted).
- Show the real game from the first frame.
- End on the title card and the link for 2 seconds: `yawazoneera.netlify.app`.
- Use only the game's own audio, with no third-party music.
- Label staged or simulated material (clip 9 and any debug-set-up moment) when it matters to the claim being made.
- Export 9:16 (1080 × 1920) and 16:9 (1920 × 1080). Keep file sizes under 30 MB so they upload everywhere.

**Publishing**
- Put the cut-downs the site should serve into `public/streamers/kit/clips/` (streamer kit) and note them in `docs/ASSETS.md`. Everything else lives in your storage.
- Update [`CLIP_TRACKER.md`](CLIP_TRACKER.md) as each clip moves from planned to captured to cut to published.
