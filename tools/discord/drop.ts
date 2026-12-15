/**
 * Discord webhook messages for the YAWA ZONE server (docs/DISCORD_SETUP.md, docs/GROWTH_MECHANICS.md).
 * Pure: builds the JSON a webhook accepts and checks webhook addresses. No network, no files, no
 * player data: every word comes from the game's own strings and the fixed texts below.
 */
import { generateDailyChallenge, tagLink } from '../../src/core/social';
import { modDesc, modName } from '../../src/i18n/strings';

export const SITE_URL = 'https://yawazoneera.netlify.app';

/** The permanent invite to the YAWA ZONE server (no expiry; checked 15 December 2026). */
export const DISCORD_INVITE = 'https://discord.gg/jprawWBYx4';

/** Brand teal, as a Discord embed colour (0x19e3c9). */
const COLOR = 0x19e3c9;

export interface DiscordPayload {
  username: string;
  content?: string;
  embeds?: Array<{
    title: string;
    description: string;
    url?: string;
    color: number;
    fields?: Array<{ name: string; value: string; inline?: boolean }>;
    footer?: { text: string };
  }>;
  /** Never let a message mention everyone, or anyone but the one opt-in role passed in. */
  allowed_mentions: { parse: []; roles?: string[] };
}

/** A webhook address Discord actually issues: https, a Discord host, `/api/webhooks/<id>/<token>`. Otherwise null. */
export function parseWebhookUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  try {
    const u = new URL(raw.trim());
    const hostOk = u.hostname === 'discord.com' || u.hostname === 'discordapp.com';
    if (u.protocol !== 'https:' || !hostOk || u.username || u.password || u.port) return null;
    if (!/^\/api(\/v\d+)?\/webhooks\/\d{5,25}\/[A-Za-z0-9_-]{20,120}$/.test(u.pathname)) return null;
    return `${u.origin}${u.pathname}`;
  } catch {
    return null;
  }
}

/** A Discord role id: digits only. */
function roleOk(id: string | undefined): id is string {
  return typeof id === 'string' && /^\d{5,25}$/.test(id);
}

function mentions(roleId: string | undefined): DiscordPayload['allowed_mentions'] {
  return roleOk(roleId) ? { parse: [], roles: [roleId] } : { parse: [] };
}

/** The game's address with UTM labels so the visit can be told apart in the host's own logs. */
export function gameLink(medium: string, campaign = 'daily_challenge'): string {
  return tagLink(`${SITE_URL}/`, { source: 'discord', medium, campaign });
}

export interface DailyDropInput {
  /** `YYYY-MM-DD` (UTC). */
  date: string;
  /** The game version (package.json): the daily seed uses its major part. */
  version: string;
  /** True when the Rift Oracle draws the day's world: the modifier then cannot be known here. */
  oracleOn: boolean;
  /** Optional opt-in "Daily Drop" role to ping. */
  roleId?: string;
}

/** The daily drop: today's modifier from the game's own challenge code, and a link to play. */
export function dailyDropPayload(i: DailyDropInput): DiscordPayload {
  const ping = roleOk(i.roleId) ? `<@&${i.roleId}> ` : '';
  const link = gameLink('daily_drop');
  if (i.oracleOn) {
    return {
      username: 'YAWA ZONE',
      content: `${ping}DAILY DROP · ${i.date}`.trim(),
      embeds: [{
        title: `Daily Challenge · ${i.date}`,
        description: "A new Daily Challenge is live. Open the game to see today's modifier. 8 minutes. Kill MARU to win. Post your card below. Scores are unverified.",
        url: link,
        color: COLOR,
        footer: { text: 'Free to play · 13+ · no purchases' },
      }],
      allowed_mentions: mentions(i.roleId),
    };
  }
  const c = generateDailyChallenge(i.date, i.version);
  return {
    username: 'YAWA ZONE',
    content: `${ping}DAILY DROP · ${i.date}`.trim(),
    embeds: [{
      title: `Today: ${modName(c.modifierId)}`,
      description: `${modDesc(c.modifierId)}\n\n8 minutes. Kill MARU to win. Post your card below. Scores are unverified.`,
      url: link,
      color: COLOR,
      fields: [
        { name: 'Play', value: `[Open the game](${link})`, inline: true },
        { name: 'Teams', value: 'Team Squirrel or Team PAKO', inline: true },
      ],
      footer: { text: 'Free to play · 13+ · no purchases' },
    }],
    allowed_mentions: mentions(i.roleId),
  };
}

export interface Ritual {
  id: string;
  title: string;
  text: string;
}

/** UTC weekday (0 Sunday to 6 Saturday) to the community ritual of that day. Tuesday has none. */
export const RITUALS: Readonly<Record<number, Ritual>> = {
  1: { id: 'devlog', title: 'DEVLOG DAY', text: 'The weekly devlog goes up in #devlog today: what changed and what is next. Tell us what to fix or add in #feedback.' },
  3: { id: 'streamer-spotlight', title: 'STREAMER SPOTLIGHT', text: `Streaming YAWA ZONE on Kick? Post your channel in #streamers and tell us when you go live. Setup kit: ${SITE_URL}/streamers/kit/` },
  4: { id: 'clip-of-the-week', title: 'CLIP OF THE WEEK', text: 'Post your best Echo Strike, LONG SHOT, hoverbike swing or grass fire in #clips. Use the game audio and say whose clip it is. Moderators pick one on Sunday.' },
  5: { id: 'fan-art-friday', title: 'FAN ART FRIDAY', text: 'Post your art of CHAGY, the Squirrel, PAKO or MARU in #fan-art. Credit yourself. One piece gets featured.' },
  6: { id: 'team-war', title: 'TEAM WAR WEEKEND', text: 'Team Squirrel vs Team PAKO. Post your Daily Challenge cards in #daily-challenge and pick your team in #roles. Totals are counted by the community and are unverified.' },
  0: { id: 'squad-sunday', title: 'SQUAD SUNDAY', text: 'Which squad member carried your last run: a Squirrel (Rookie, Hacker, Brawler, Overclocked or Prime) or PAKO? Tell us the moment.' },
};

export function ritualFor(date: string): Ritual | null {
  const d = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  return RITUALS[d.getUTCDay()] ?? null;
}

export function ritualPayload(date: string, roleId?: string): DiscordPayload | null {
  const r = ritualFor(date);
  if (!r) return null;
  const link = gameLink(`ritual_${r.id.replace(/-/g, '_')}`, 'community_ritual');
  return {
    username: 'YAWA ZONE',
    embeds: [{
      title: r.title,
      description: r.text,
      url: link,
      color: COLOR,
      footer: { text: 'What is your debt? STABLE, FLICKER, FRACTURE or COLLAPSE.' },
    }],
    allowed_mentions: mentions(roleId),
  };
}

// ---------- streamers leaderboard ----------

/** One row of the public streamers leaderboard, reduced to what a Discord post shows. */
export interface BoardLine {
  name: string;
  slug: string;
  best: number;
  tier: number;
}

/** Reads the `/api/leaderboard` answer defensively. Anything unexpected gives null; bad rows are dropped. */
export function parseBoard(json: unknown): { week: string; rows: BoardLine[] } | null {
  if (!json || typeof json !== 'object') return null;
  const o = json as Record<string, unknown>;
  if (typeof o.week !== 'string' || !/^\d{4}-W\d{2}$/.test(o.week) || !Array.isArray(o.rows)) return null;
  const rows: BoardLine[] = [];
  for (const r of o.rows as unknown[]) {
    if (!r || typeof r !== 'object') continue;
    const x = r as Record<string, unknown>;
    if (typeof x.name !== 'string' || typeof x.slug !== 'string' || typeof x.best !== 'number' || typeof x.tier !== 'number') continue;
    if (!Number.isFinite(x.best) || !Number.isFinite(x.tier)) continue;
    rows.push({ name: x.name, slug: x.slug, best: x.best, tier: x.tier });
  }
  return { week: o.week, rows };
}

/** Escapes Discord markdown and removes line breaks, so a streamer's name cannot format or break a post. */
export function escapeMd(s: string): string {
  // cut to length first: cutting after escaping could leave a lone backslash that escapes the closing bracket of a link
  return s
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, 32)
    .replace(/[\\*_~`|>[\]()#@:<]/g, (c) => `\\${c}`);
}

const SLUG = /^[A-Za-z0-9_-]{1,40}$/;

/** The ranked rows to show: a run this week, not on the opt-out list, best first, at most `limit`. */
export function boardLines(rows: readonly BoardLine[], exclude: ReadonlySet<string>, limit = 10): BoardLine[] {
  return rows
    .filter((r) => r.best > 0 && r.name.trim() !== '' && !exclude.has(r.slug.toLowerCase()))
    .slice(0, limit);
}

/** A comma-separated list of Kick channel names to leave out (people who asked), as a lower-case set. */
export function parseExclude(raw: string | undefined): ReadonlySet<string> {
  return new Set((raw ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean));
}

const nf = (n: number): string => Math.round(n).toLocaleString('en-US');

function lineText(r: BoardLine, i: number): string {
  const name = escapeMd(r.name) || 'Streamer';
  const who = SLUG.test(r.slug) ? `[${name}](https://kick.com/${r.slug})` : name;
  return `**${i + 1}.** ${who} · ${nf(r.best)} · tier ${Math.max(0, Math.round(r.tier))}`;
}

/** The leaderboard as one embed, or null when nobody has a run this week. */
export function leaderboardEmbed(week: string, lines: readonly BoardLine[], title: string): NonNullable<DiscordPayload['embeds']>[number] | null {
  if (!lines.length) return null;
  return {
    title,
    description: lines.map(lineText).join('\n'),
    url: `${SITE_URL}/streamers/`,
    color: COLOR,
    fields: [{ name: 'Stream it', value: `[Streamer kit](${SITE_URL}/streamers/kit/)`, inline: true }],
    footer: { text: `${week} · public streamers leaderboard · scores are reported by each streamer's game and are unverified` },
  };
}

/** The weekly recap for `#streamers`, or null when there is nothing to show. */
export function recapPayload(week: string, rows: readonly BoardLine[], exclude: ReadonlySet<string>): DiscordPayload | null {
  const embed = leaderboardEmbed(week, boardLines(rows, exclude), `STREAMERS RECAP · ${week}`);
  if (!embed) return null;
  return { username: 'YAWA ZONE', embeds: [embed], allowed_mentions: { parse: [] } };
}
