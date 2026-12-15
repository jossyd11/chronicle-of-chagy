# Discord server setup pack

Everything to build and run the YAWA ZONE server (permanent invite `https://discord.gg/jprawWBYx4`, currently 1 member, no channels). Strategy and reasons: [`COMMUNITY_CULTURE.md`](COMMUNITY_CULTURE.md). Text in code blocks is ready to paste.

**Server status (checked 15 December 2026):** the server has the Community feature on, verification level Low, and 1 member. Its description has words run together ("to playopen the app" and "Kick effortlessly" with no punctuation between sentences). Fix it in Server Settings → Overview, for example: "YAWA ZONE is a free action game. No account, wallet or login is needed to play: open the app and press ENTER YAWA ZONE. Optional: connect your Kick channel and go live from the game."

Discord's menus change over time. If a name below does not match, look for the closest setting.

## 0. Order of work

1. Server settings and safety (Section 1).
2. Roles (Section 2).
3. Channels and permissions (Section 3).
4. Rules, welcome and pinned posts (Section 4).
5. Moderation bot and AutoMod (Section 5).
6. **Permanent invite** (Section 6), then move the group chat's members in.
7. Dry run: a second account joins, picks a team, and posts in `#daily-challenge`. Fix what confuses it.
8. Only then publish the invite (streamer kit, press page, launch posts).

## 1. Server settings

| Setting | Value | Why |
| --- | --- | --- |
| Name and icon | YAWA ZONE and the game icon (`public/press/media/yawa-zone-icon-512.png`) | Matches the brand |
| Verification level | **Medium** (verified email, account older than 5 minutes) | Stops the cheapest spam and raids. Raise to High if a raid happens |
| Explicit media content filter | Scan media from all members | The game is 13+ |
| Default notification setting | Only @mentions | Keeps a busy server readable |
| Enable Community | On, after the rules and updates channels exist | Unlocks Onboarding, announcement channels and, when your size allows it, Server Insights |
| Two-factor for moderator actions | On (Server Settings, Safety Setup) | A hijacked moderator account cannot ban or delete |
| Invites | The permanent invite `jprawWBYx4` (verified: no expiry). Delete the old `t5dTgAdgd` once nothing points at it | The old one expires 14 January 2027 |

Discord requires members to be 13 or older, which matches the game's rating. Remove anyone who says they are younger.

## 2. Roles

Create these roles, top to bottom. Give permissions only where listed (least privilege).

| Role | Who | Permissions beyond the default |
| --- | --- | --- |
| **Studio** | Jossydee | Administrator. Use a separate everyday account for posting and keep the admin account for settings |
| **Moderator** | mr_prayz and Jossydee's moderator hat | Manage Messages, Timeout Members, Kick Members, Ban Members, Manage Threads, View Audit Log. **No** Administrator, Manage Server or Manage Roles |
| **Keeper** | Trusted volunteers (later) | Manage Messages in `#help` and `#bugs` only |
| **Streamer** | Kick streamers who finished a run | Access to `#streamers` |
| **Recruiter** | 5 invited members who post within 7 days (see `GROWTH_MECHANICS.md`) | Create Invite |
| **First 100 Borrowers** | The first 100 members. Close it at 100 | Cosmetic |
| **Daily Drop** | Members opt in from `#roles` | The only role the daily drop webhook pings |
| **Clipper**, **Artist**, **Echo** | Earned (Section 4 of the culture plan) | Cosmetic |
| **Team Squirrel**, **Team PAKO** | Self-assigned in `#roles` | Access to the team channel |
| **Borrower** | Everyone who joins | Default |

Give the `@everyone` role: no Mention @everyone, no Embed Links or Attach Files in `#announcements` and `#rules`, no Create Invite.

## 3. Channels

Create in this order. Set the topic of each to the text shown.

| Category | Channel | Topic | Who can post |
| --- | --- | --- | --- |
| Welcome | `#start-here` | Read this first: rules, how to pick a team, what the game is | Studio, Moderator |
| Welcome | `#roles` | Pick your team | Reaction or Onboarding only |
| News | `#announcements` | Official news from PARDESCO SYNC | Studio, Moderator |
| News | `#devlog` | What changed and what is next, every Monday | Studio |
| Play | `#daily-challenge` | Today's modifier. Post your card. Scores are unverified | Everyone |
| Play | `#help` | Ask for help with the game | Everyone |
| Play | `#feedback` | What you want next | Everyone |
| Play | `#bugs` | Something broke: say your device, browser and what happened | Everyone |
| Create | `#clip-workshop` (a **Forum** channel) | Post a rough clip and get notes before you share it publicly | Everyone |
| Create | `#ideas` (a **Forum** channel with tags Planned, Shipped, Not now) | Suggest what to build next. React to vote | Everyone |
| Create | `#clips` | Your best moments. Game audio only | Everyone |
| Create | `#fan-art` | Art of CHAGY, the Squirrel, PAKO and MARU. Credit yourself | Everyone |
| Streamers | `#streamers` | Kick streamers: kit, schedule, runs, and the weekly recap | Streamer, Moderator, the recap webhook |
| Teams | `#team-squirrel`, `#team-pako` | Team talk and War Weekend scores | Team roles |
| Off topic | `#lounge` | Anything else, kindly | Everyone |
| Staff | `#mod-chat`, `#mod-log` | Private: moderators only | Moderator |

Set slow mode to 10 seconds in `#help`, `#feedback` and `#lounge`, and 1 hour in `#daily-challenge` (one card per hour stops flooding).

## 4. Pinned text

### Rules (`#start-here`)

```
Welcome to the YAWA ZONE. Time is not a tool. It is a debt.

1. Be kind. No hate, harassment or personal attacks.
2. Keep it clean. No sexual content, no gore, nothing that would not suit a game rated 13+.
3. You must be 13 or older to be here (that is Discord's rule and the game's rating).
4. No spam, no self-promotion and no unsolicited DMs. Ask a moderator before posting an ad.
5. Protect privacy. Never share your own or anyone else's personal information.
6. Daily Challenge scores are UNVERIFIED. Post your card for fun, not as proof.
7. No talk of tokens, prices, returns or investments. This is a game community.
8. Credit art and clips. Use the game's own audio and art, and say whose work you share.
9. Spoilers: use spoiler tags for story you have not seen in the game.
10. Moderators have the final say. If you are unsure, ask.

Need a moderator? Mention @Moderator in #help.
```

### Welcome (`#start-here`, below the rules)

```
YAWA ZONE: Chronicle of CHAGY is a free 3D open-world action game. Play in your browser or on Android: https://yawazoneera.netlify.app/

New here? Say your debt: STABLE, FLICKER, FRACTURE or COLLAPSE.
Pick a team in #roles: Team Squirrel or Team PAKO. You can change it any time.
Every day at 00:00 UTC there is a new Daily Challenge. Post your card in #daily-challenge.
Streaming on Kick? See https://yawazoneera.netlify.app/streamers/kit/
```

### Daily drop template (`#daily-challenge`, from Studio each day at the UTC reset)

```
DAILY DROP · [DATE]
Modifier: [MODIFIER NAME]
Challenge: [ONE LINE]
8 minutes. Kill MARU to win. Post your card below. Scores are unverified.
```

### Moderator ladder (`#mod-chat`, pinned)

| Step | Action |
| --- | --- |
| 1 | Reply in the channel, kindly, and point to the rule |
| 2 | Delete the message and send a private note naming the rule |
| 3 | Timeout for 1 hour, then 24 hours for a repeat |
| 4 | Kick, with a note in `#mod-log` |
| 5 | Ban for hate, threats, sexual content involving minors, doxxing or raids. Report to Discord (Trust and Safety) where it applies |

Log every step 3 to 5 in `#mod-log`: who, what, which rule, when. Two moderators agree before any ban that is not an obvious raid or spam. Content that suggests a person under 13 or a child in danger is reported to Discord and removed at once, not discussed.

## 5. AutoMod and bot

- **Discord AutoMod** (built in): block spam, mention spam (limit 5 mentions per message), and a keyword list for slurs and the words "airdrop", "presale", "mint now", "guaranteed returns". Send blocked messages to `#mod-log`.
- **Link rule:** only Moderator, Studio and Streamer may post links in `#announcements`; links from new members are held for review for their first day (verification level covers part of this).
- A reaction-role or Onboarding setup for the team roles.
- Keep the bot permissions minimal. Do not give any bot Administrator.

## 6. Permanent invite

1. Right-click `#start-here`, choose **Invite People**, click the gear.
2. **Expire after: Never.** **Max number of uses: No limit.** Temporary membership: off.
3. Create it, copy the link and send it to the project owner. It replaces both links in `COMMUNITY_CULTURE.md`, the playbook placeholder `[DISCORD LINK]`, and anywhere the old links were posted.
4. For per-channel join counts, create one invite for each source (X, Reddit, TikTok, streamer kit, press page). Discord shows the uses per invite.
5. Delete the old invite (`t5dTgAdgd`, expires 14 January 2027) once nothing points at it.

## 7. Launch announcement (post when Section 0 step 7 passes)

Adapted from the playbook's community announcement:

```
YAWA ZONE is open.
Free, 3D, open world, in your browser and on Android: https://yawazoneera.netlify.app/
#daily-challenge: today's challenge, post your card
#clips: your best Echo Strike
#streamers: the Kick kit
#feedback and #bugs: tell us what to fix
First event: Team War Weekend, Squirrel vs PAKO.
```

## 8. Onboarding and events

- **Onboarding** (Server Settings → Onboarding): ask three questions. *Where do you play?* (Browser, Android, Solana dApp Store), *What do you want to do here?* (Play the Daily, Stream on Kick, Share clips, Make art, Help test), *Pick your team* (Team Squirrel, Team PAKO). Map each answer to channels and roles.
- **Scheduled Events**: create Team War Weekend as a recurring Saturday event, and one for each streamer night with the channel link.
- **Pin** the rules, the welcome text and the invite table (`#mod-chat`).

## 9. Webhooks (daily drop and rituals)

The repository posts to the server through three webhooks: `#daily-challenge` for the daily drop, `#announcements` for the weekday ritual and `#streamers` for the weekly recap. Setup, secrets and testing are in [`GROWTH_MECHANICS.md`](GROWTH_MECHANICS.md#5-the-webhook-tool) and, for the recap and the slash commands, [Section 6](GROWTH_MECHANICS.md#6-the-discord-app-slash-commands-and-the-streamers-recap). Keep the webhook URLs private: only the repository secrets hold them. Create the opt-in **Daily Drop** role first if you want the drop to ping it.

## 10. Checklist

- [ ] Server settings (Section 1) done, two-factor on
- [ ] Roles created, moderators assigned, no one has more access than needed
- [ ] Channels and topics created, slow modes set
- [ ] Rules, welcome and daily drop template pinned
- [ ] AutoMod rules on, `#mod-log` receiving
- [ ] Permanent invite created and sent to the owner
- [ ] Group chat members moved into the server before 16 December
- [ ] Onboarding questions and Scheduled Events set
- [ ] Three webhooks created, secrets added in GitHub, dry run and one real post checked each
- [ ] Discord app created, endpoint URL saved, commands registered and installed, `/daily` tried
- [ ] Command permissions limited to `#lounge`, `#daily-challenge` and `#streamers`
- [ ] Dry run with a second account passed
- [ ] Old invite deleted after links were replaced
- [ ] Invite added to the streamer kit and press page (a small code change, done after the permanent invite exists)
