/**
 * Discord tools for the YAWA ZONE server. Run through the npm scripts, which bundle this file first.
 * Everything is a dry run unless `--post` (webhook posts) or `--apply` (command registration) is given:
 * it then prints what it would send and sends nothing.
 *
 *   npm run discord:daily    -- [--date YYYY-MM-DD] [--post]   the daily drop            → #daily-challenge
 *   npm run discord:ritual   -- [--date YYYY-MM-DD] [--post]   the weekday ritual        → #announcements
 *   npm run discord:recap    -- [--post]                       the streamers recap       → #streamers
 *   npm run discord:register -- [--apply]                      the slash commands
 *
 * Environment (never printed, never committed; repository secrets for the workflows):
 *   DISCORD_DAILY_WEBHOOK_URL, DISCORD_RITUAL_WEBHOOK_URL, DISCORD_STREAMERS_WEBHOOK_URL
 *   DISCORD_DAILY_ROLE_ID      optional: the opt-in "Daily Drop" role to ping
 *   DISCORD_RECAP_EXCLUDE      optional: Kick channel names to leave out of the recap, comma separated
 *   DISCORD_APP_ID, DISCORD_BOT_TOKEN   for `register`; DISCORD_GUILD_ID optional (registers for one server, instantly)
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { COMMANDS } from './commands';
import { SITE_URL, dailyDropPayload, parseBoard, parseExclude, parseWebhookUrl, recapPayload, ritualPayload, type DiscordPayload } from './drop';

const args = process.argv.slice(2);
const cmd = args[0] ?? '';
const post = args.includes('--post');
const apply = args.includes('--apply');
const dateArg = (args.find((a) => a.startsWith('--date=')) ?? '').slice(7) || (args.includes('--date') ? (args[args.indexOf('--date') + 1] ?? '') : '');
const date = dateArg || new Date().toISOString().slice(0, 10);

function fail(msg: string, code = 1): never {
  console.error(`discord: ${msg}`);
  process.exit(code);
}

const KNOWN = ['daily-drop', 'ritual', 'leaderboard-recap', 'register'];
if (!KNOWN.includes(cmd)) fail(`usage: cli.mjs ${KNOWN.join('|')} [--date YYYY-MM-DD] [--post|--apply]`, 2);
if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) fail(`not a date: ${date}`, 2);

const root = process.cwd();
const readJson = (p: string): Record<string, unknown> => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8')) as Record<string, unknown>;

/** POST JSON, once more after a rate-limit pause. Never prints the address. */
async function sendJson(url: string, init: { method: string; headers?: Record<string, string>; body: unknown }, what: string): Promise<void> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(url, {
      method: init.method,
      headers: { 'Content-Type': 'application/json', ...init.headers },
      body: JSON.stringify(init.body),
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 429 && attempt === 0) {
      const body = (await res.json().catch(() => ({}))) as { retry_after?: number };
      await new Promise((r) => setTimeout(r, Math.min(Math.max(Number(body.retry_after ?? 1), 0.5), 10) * 1000));
      continue;
    }
    if (!res.ok) fail(`Discord answered ${res.status} for ${what}. Nothing was changed.`);
    return;
  }
  fail(`Discord kept rate limiting ${what}. Nothing was changed.`);
}

async function register(): Promise<void> {
  console.log(JSON.stringify(COMMANDS, null, 2));
  if (!apply) {
    console.log('\ndiscord: dry run, nothing registered. Add --apply to register these commands.');
    return;
  }
  const app = process.env.DISCORD_APP_ID ?? '';
  const token = process.env.DISCORD_BOT_TOKEN ?? '';
  const guild = process.env.DISCORD_GUILD_ID ?? '';
  if (!/^\d{5,25}$/.test(app)) fail('DISCORD_APP_ID is missing or not a Discord id.');
  if (!token) fail('DISCORD_BOT_TOKEN is missing.');
  if (guild && !/^\d{5,25}$/.test(guild)) fail('DISCORD_GUILD_ID is not a Discord id.');
  const url = `https://discord.com/api/v10/applications/${app}${guild ? `/guilds/${guild}` : ''}/commands`;
  // PUT replaces the whole list, so removed commands disappear too
  await sendJson(url, { method: 'PUT', headers: { Authorization: `Bot ${token}` }, body: COMMANDS }, 'the command list');
  console.log(`discord: registered ${COMMANDS.length} commands${guild ? ' for the server' : ' globally'}.`);
}

async function buildPayload(): Promise<DiscordPayload | null> {
  if (cmd === 'ritual') return ritualPayload(date);
  if (cmd === 'leaderboard-recap') {
    const res = await fetch(`${SITE_URL}/api/leaderboard`, { signal: AbortSignal.timeout(10_000), headers: { Accept: 'application/json' } }).catch(() => null);
    if (!res || !res.ok) fail('the streamers leaderboard could not be read. Nothing was posted.');
    const board = parseBoard(await res.json().catch(() => null));
    if (!board) fail('the streamers leaderboard answered with something unexpected. Nothing was posted.');
    return recapPayload(board.week, board.rows, parseExclude(process.env.DISCORD_RECAP_EXCLUDE));
  }
  const version = String(readJson('package.json').version ?? '0.0.0');
  // the Rift Oracle, when switched on in the deployed switch file, draws the day's world
  const oracleOn = readJson('public/solana-switch.json').oracle === true;
  return dailyDropPayload({ date, version, oracleOn, roleId: process.env.DISCORD_DAILY_ROLE_ID });
}

if (cmd === 'register') {
  await register();
  process.exit(0);
}

const payload = await buildPayload();
if (!payload) {
  console.log(cmd === 'ritual' ? `discord: no ritual on ${date}. Nothing to post.` : 'discord: no streamer has a run this week yet. Nothing to post.');
  process.exit(0);
}

console.log(JSON.stringify(payload, null, 2));

if (!post) {
  console.log('\ndiscord: dry run, nothing sent. Add --post to send it.');
  process.exit(0);
}

const envName = cmd === 'daily-drop' ? 'DISCORD_DAILY_WEBHOOK_URL' : cmd === 'ritual' ? 'DISCORD_RITUAL_WEBHOOK_URL' : 'DISCORD_STREAMERS_WEBHOOK_URL';
const raw = process.env[envName];
if (!raw) {
  // the workflow runs on a schedule in forks and before the secrets exist: skip, do not fail
  console.log(`::notice::${envName} is not set; skipping the post.`);
  process.exit(0);
}
const url = parseWebhookUrl(raw);
if (!url) fail(`${envName} is not a Discord webhook address. Check the secret (the value is not shown).`);
await sendJson(url, { method: 'POST', body: payload }, 'the message');
console.log(`discord: posted the ${cmd} for ${date}.`);
