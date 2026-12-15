# Anonymous usage counts

Opt-in analytics for the **web version on https://yawazoneera.netlify.app** (marketing playbook task 5). It measures the funnel and the loops in `docs/MARKETING_PLAYBOOK.md` Section 6 without tracking anyone who did not say yes.

## The rules it follows

| Rule | How |
| --- | --- |
| Off until the player says yes | A first-visit notice (SHARE COUNTS / NO THANKS). Doing nothing means off. A USAGE COUNTS button on the title and pause screens turns it on or off at any time |
| Respect the browser | Do Not Track or Global Privacy Control keeps it off and hides the notice |
| Web only | Never in the Android app, the Playgama build (`/play/`, portals), the Card Foundry studio or a dApp Store web view (`isPlainWeb`), and only on the official site's address, so a mirror or preview does not offer counts it cannot receive |
| Collect the least | Five events with yes/no or enumerated fields. No score, name, email, wallet, Kick data, device details, text, or timestamps finer than a day |
| First party | Our own Netlify function and Blobs store. No third-party script, no cookie, no data leaves our site |
| Easy to stop | Turning it off removes the id from the device and deletes the server record at once |
| Does not slow or break the game | Fire and forget: a short timeout, no queue, no retry, errors ignored |
| Kill switch | `public/analytics-switch.json` (`"enabled": false`) hides the notice and the buttons and sends nothing, with no code change |

## What is sent

| Event | Fields | Why |
| --- | --- | --- |
| `session` | `ref`: `direct`, `dappstore`, or `source\|medium\|campaign` from the link's UTM labels | Visits per channel (the Discord drop, a clip, a streamer page) |
| `link_open` | `ref`, `today` | A friend opened a shared Daily link (the spread loop) |
| `run_start` | `daily`, `first` (first this visit), `fast` (within 60 s of opening the page) | Activation: did the visitor start playing |
| `run_end` | `daily`, `win`, `len` (under 1, 3 or 8 minutes, or over 8) | Completion and difficulty |
| `share` | `kind` (card or story), `via` (share sheet or copied link) | Shares per 100 runs |

Each request also carries a random 32-character install id, made only after the player says yes and kept in `localStorage` (`chagy.analytics.id`; the answer is `chagy.analytics`).

## What the server keeps (Netlify Blobs store `analytics`)

| Key | Holds | Kept |
| --- | --- | --- |
| `d/<day>` | Counters for the day (event name and fields, to a count), distinct origins (at most 50), active installs, new installs | Indefinitely. No id |
| `coh/<first day>` | How many installs first appeared that day and how many were active 1, 2, … 90 days later | Indefinitely. No id |
| `i/<id>` | The install's first day, last day, and its event count for today (for the 200-a-day limit) | Deleted 90 days after the last visit (a daily scheduled function), or at once on turning counts off |

No IP address, user agent or referrer is stored. A day holds at most 200 distinct counters, and one install at most 200 events a day, so a flood of odd requests cannot grow the data without limit. Posts from another site are refused.

**Limits to remember**
- The numbers describe only players who chose to share counts. Total traffic is higher. Use them for rates (activation, return, shares per 100 runs) and for comparing channels, not for audience size.
- Netlify Blobs has no atomic counter, so counts use compare-and-set with retries. At a very high request rate some updates could be lost or answered "busy". This is fine for the current scale. If traffic grows a lot, move the counters to a database.
- Retention is measured from the first day an install was seen. Clearing site data creates a new install.

## Switching it on (one-time)

1. In Netlify → Site configuration → Environment variables, add **`ANALYTICS_REPORT_KEY`**: a long random secret (at least 32 characters). It opens the report. Without it the report endpoint answers 404.
2. Redeploy. Open the site in a private window: the notice should appear. Press SHARE COUNTS, play a run, then run the report.
3. If anything is wrong, set `"enabled": false` in `public/analytics-switch.json` and deploy. The notice disappears.

## Reading the report

```
ANALYTICS_REPORT_KEY=<the same secret> npm run analytics:report            # last 30 days
ANALYTICS_REPORT_KEY=<the same secret> npm run analytics:report -- --days=7
```

It prints active installs per day, new installs, visits, friend links opened, runs started and ended, win rate, the share of visits that started a run within 60 seconds, shares per 100 runs, day 1 and day 7 return, and visits by origin. Day 1 and day 7 return show "not enough data yet" until a cohort is old enough. The raw data is at `GET /api/a/report` (header `Authorization: Bearer <key>`; a key in the address is never accepted).

**Reading origins.** Visits by origin use the UTM labels already in the links the project makes: shared Daily links (`player_share|share_sheet|daily_challenge`), the Discord drop (`discord|daily_drop|daily_challenge`) and the weekly rituals (`discord|ritual_…|community_ritual`). For clips and streamer pages, add `?utm_source=…&utm_medium=…&utm_campaign=…` to the link, as the playbook says ("one UTM per post and per platform").

## Where it runs and does not

| Build | Counts |
| --- | --- |
| Web, official site | Yes, if the player says yes |
| Web, GitHub Pages, preview or branch deploys, localhost | No (not the official address) |
| Android app (dApp Store and APK) | No. The store listing and its data-safety answers are unchanged by this feature |
| Playgama portals and `/play/` | No |

If you later want counts in the Android app, that is a new decision: it needs its own consent in the app, the store listing and data-safety answers updated, and a new release.

## Code

| Part | File |
| --- | --- |
| Event definitions, validation, consent and host rules (pure, shared) | `src/core/analytics/events.ts` |
| Summary maths | `src/core/analytics/report.ts` |
| Notice, buttons and sending | `src/ui/analytics/AnalyticsController.ts` |
| Server | `netlify/functions/analytics.ts`, `netlify/lib/analytics/analytics.ts` |
| Daily clean-up | `netlify/functions/analytics-prune.ts` |
| Report command | `tools/analytics/report.ts` |
| Tests | `tests/analytics.test.ts` |
