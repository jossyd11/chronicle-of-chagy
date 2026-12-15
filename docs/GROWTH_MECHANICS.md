# Discord growth and loyalty mechanics

How the YAWA ZONE server grows and keeps its members. Part of the plan with [`MARKETING_PLAYBOOK.md`](MARKETING_PLAYBOOK.md) (reach), [`COMMUNITY_CULTURE.md`](COMMUNITY_CULTURE.md) (identity and rituals) and [`DISCORD_SETUP.md`](DISCORD_SETUP.md) (how to build the server).

**Honest limits.** No mechanic below guarantees "massive" growth. Growth comes from reach (clips, streamers, the Daily Challenge) turning into joins, and from members who stay because the server is worth returning to. These mechanics improve the second part and make the first part measurable. The numbers in Section 7 are things to test, not predictions.

---

## 1. The member journey

Design every step so the next one takes under a minute.

| Step | What the member does | What the server does | Built or planned |
| --- | --- | --- | --- |
| 1. Arrive | Clicks an invite from a clip, a streamer's page or the press kit | One invite per source, so you can see which source works | Planned (needs the permanent invite) |
| 2. Say your debt | Answers "What's your debt?" | Onboarding question and a pinned welcome message | Text ready in `DISCORD_SETUP.md` |
| 3. Pick a team | Chooses Team Squirrel or Team PAKO | Team role and team channel | Planned (Onboarding) |
| 4. First card | Plays the Daily Challenge and posts the card | The daily drop gives them something to answer | **Built** (webhook) |
| 5. Come back | Returns the next UTC day | The daily drop, the weekday ritual, a streak role | **Built** (webhooks); roles manual |
| 6. Contribute | Posts a clip, art or a bug | Weekly features, "you asked, we shipped" | Planned |
| 7. Recruit and help | Invites a friend, answers a newcomer | Recruiter and Keeper roles | Planned |

A member who reaches step 4 in their first day is far more likely to stay than one who only reads. Everything in steps 2 and 3 exists to get them there.

---

## 2. Mechanics

### 2.1 Daily drop and weekly rituals (built)
A webhook tool posts the day's modifier in `#daily-challenge` at the UTC reset, and one ritual per weekday in `#announcements`. The modifier comes from the game's own challenge code, so it always matches what players get. Details and setup in Section 5.

| UTC day | Ritual |
| --- | --- |
| Monday | Devlog day |
| Tuesday | Daily drop only |
| Wednesday | Streamer spotlight |
| Thursday | Clip of the Week (moderators pick on Sunday) |
| Friday | Fan Art Friday |
| Saturday | Team War Weekend |
| Sunday | Squad Sunday |

### 2.2 Team War Weekend scoring
Daily scores are unverified, so do **not** rank teams by score: it invites forged cards and arguments. Rank by **participation**: one point per member who posts a card that weekend, counted per team by the moderators on Sunday night. The winning team's colour leads the next devlog and its members get a weekend role colour. Nothing else is at stake, so there is nothing to cheat for.

### 2.3 Streaks (Echo role)
Recognise showing up, not skill. **Echo**: a card posted on 3 different days in a week. **Long Echo**: Echo for 4 weeks in a row. Moderators grant these by hand from the card thread until a bot exists (Section 6). Keep the rule public.

### 2.4 First 100 Borrowers
A permanent role for the first 100 members. It costs nothing, cannot be created later, and members show it off. Tell the truth about the number and close it at 100.

### 2.5 "You asked, we shipped"
The strongest loyalty loop: a member suggests something, it is built, and the devlog names the member (with their consent). Run it with a forum channel `#ideas` where each idea is a post, members vote with a reaction, and a moderator tags it *Planned*, *Shipped* or *Not now* with a reason. Never leave an idea unanswered for more than a week.

### 2.6 Clip workshop
A forum channel `#clip-workshop`: members post a rough clip and get notes before posting it publicly. It raises the quality of the clips that carry the game to new audiences, and it makes clippers feel like a crew.

### 2.7 Scheduled events
Use Discord's Events feature for Team War Weekend, streamer nights and the monthly State of the Zone. Members can mark "Interested" and get a reminder, which does more for attendance than a message does.

### 2.8 Recruiters
Recognition for bringing friends, with a rule that stops gaming it. Give the **Recruiter** role the right to create invites. A recruiter earns the title when **5 people** they invited post in the server within 7 days of joining (moderators check the invite panel and the member list). No money, no prizes of value, and no counting of members who joined and left.

### 2.9 Streamer nights
A streamer plays the Daily Challenge while members join their Kick chat and use `!heal`, `!swarm` and `!power`. Announce it as a Scheduled Event with the streamer's channel. After the stream, post the clip in `#clips` and the run on the streamers leaderboard.

### 2.10 Lore drip
One line a week from the story bible's Hook Bank, as a pinned "whisper" in `#lounge`. Follow the lore rules: CHAGY is a mad scientist, the Echo Shadow is a time echo and not an injury, and no unlocked story decisions are revealed.

---

## 3. Making invites measurable

- One permanent invite per source: X, Reddit, TikTok, YouTube, each streamer, the streamer kit, the press page, and the game's own About page. Name them in a table in `#mod-chat` (source, code, date).
- Review **Server Settings → Invites** weekly. The "uses" count per invite is the channel-level join number. This needs no tracking in the game.
- Share the invite where it will be seen: the pinned comment of a clip, a streamer's panel, the bio link.
- Add the invite to the public pages (streamer kit, press kit, About) as a plain link once the permanent code is confirmed. That is a small static HTML change, with no data collected.

---

## 4. Safe and sustainable growth

- **No paid or fake growth.** No bought members, no invite-for-money, no engagement trading, no mass DMs or mass tagging.
- **Opt-in pings only.** The daily drop pings only an optional "Daily Drop" role that members choose. `@everyone` and `@here` are never used by the tool.
- **Moderate before you promote.** Do not run the launch push until the server has rules, AutoMod and two moderators (done in `DISCORD_SETUP.md`).
- **13+ only.** Remove anyone who says they are younger. Do not market in children's spaces.
- **Honest claims.** Free, no purchases, scores unverified. No token, price or return talk.
- **Disclose partnerships** in the post where they appear.
- **Fewer rituals, kept.** Pause or remove a ritual in public instead of letting it lapse.

---

## 5. The webhook tool

Code: `tools/discord/` (messages and address check in `drop.ts`, runner in `cli.ts`). Schedule: `.github/workflows/discord-posts.yml`. Tests: `tests/discordDrop.test.ts`.

**What it does**
- `npm run discord:daily` builds the day's drop from the game's own daily-challenge code and the game's strings.
- `npm run discord:ritual` builds the weekday ritual (nothing on Tuesday).
- Both **print the message and send nothing** unless `--post` is added. Add `-- --date=YYYY-MM-DD` to preview another day.
- If the Rift Oracle switch (`public/solana-switch.json`, `oracle`) is on, the daily drop does not name a modifier, because the oracle draws that day's world. It says to open the game.

**What it sends.** Only the game's public facts: the date, the modifier name and description, a link to the game with UTM labels, and fixed text. No player data, no names, no scores. The game itself still sends nothing and has no analytics, so the privacy page does not change. The UTM labels in the posted link show up only in the game site's own host logs.

**Safety built in**
- It posts only to an address of the form `https://discord.com/api/webhooks/<id>/<token>`. Any other address is refused, and the secret is never printed.
- Messages cannot mention everyone. The only mention allowed is one numeric role id you set.
- It skips with a notice, not an error, when a secret is missing.

**Setup (about 10 minutes)**
1. In Discord: `#daily-challenge` → Edit Channel → Integrations → Webhooks → New Webhook → Copy Webhook URL. Do the same for `#announcements`. Treat each URL like a password: anyone who has it can post as the webhook.
2. Optional: create a role "Daily Drop" (members opt in from `#roles`), enable Developer Mode, right-click the role, Copy Role ID.
3. In GitHub: repository Settings → Secrets and variables → Actions → New repository secret:
   - `DISCORD_DAILY_WEBHOOK_URL`
   - `DISCORD_RITUAL_WEBHOOK_URL`
   - `DISCORD_DAILY_ROLE_ID` (optional)
4. Merge to `main` (scheduled workflows run from the default branch only). Then **Actions → Discord daily drop and rituals → Run workflow** with *post* off to see the dry run in the log, and once with *post* on to test.
5. It then posts every day at about 00:05 UTC. GitHub can delay scheduled runs by several minutes, and pauses schedules in a repository with no activity for 60 days.

**If a webhook URL leaks:** delete the webhook in Discord (Integrations → Webhooks → Delete) and create a new one, then replace the secret.

---

## 6. Phase 2 (not built; needs your decision)

| Idea | What it adds | What it needs first |
| --- | --- | --- |
| **Discord bot with slash commands** (`/daily`, `/streamers`, `/debt`) | Interactive, and streak roles granted automatically | A Discord application, a hosted endpoint (a Netlify function would fit), and your approval of the permissions |
| **Weekly streamers leaderboard recap** posted to `#streamers` | Recognition for streamers without any manual work | The leaderboard shows public Kick names and pictures. Posting them to a third party should have the streamers' consent and a line in the privacy page. **Ask first** |
| **Kick "went live" posts** | Pulls viewers to streams | Confirm Kick offers a supported notification route before building anything |
| **Join link in the game** (About, or the title screen) | A steady flow from players to the server | Playgama and the dApp Store have rules about external links. Web and Android may differ. Decide before changing the game |
| **Analytics** (task 5) | Share rate, return rate | A consent notice and a privacy page and store listing update before anything is switched on |

---

## 7. Measuring it (hypotheses, not forecasts)

| Measure | Where to read it | What to test |
| --- | --- | --- |
| Joins per invite per week | Server Settings → Invites | Which sources are worth another post |
| Members who post in 24 hours | Manual count of the welcome and card threads | Whether steps 2 and 3 of the journey work |
| Weekly returners | Server Insights if available, else a manual count | Whether the daily drop brings people back |
| Cards per day | Count in `#daily-challenge` | Growth in participation, and the peak on Team War Weekend |
| Ideas shipped | `#ideas` tags | Whether "you asked, we shipped" is happening |
| Streamer nights held and attendance | Scheduled Events "Interested" and chat | Whether the streamer loop feeds the server |

To estimate what you need, use the chain **reach × click rate × join rate**. For example, if you assumed 1 in 50 viewers click and 1 in 4 of those join, 5,000 views would bring about 25 members. Those rates are placeholders. Measure your own with the invite counts above, then plan from them.
