/**
 * Posts the daily drop and the weekly ritual to the Discord server through webhooks.
 * Run through the npm scripts (`npm run discord:daily`, `npm run discord:ritual`), which bundle
 * this file first. It is a dry run unless `--post` is given: it prints the message and sends nothing.
 *
 *   npm run discord:daily  -- [--date YYYY-MM-DD] [--post]
 *   npm run discord:ritual -- [--date YYYY-MM-DD] [--post]
 *
 * Environment (never printed, never committed; set them as repository secrets for the workflow):
 *   DISCORD_DAILY_WEBHOOK_URL    the webhook of #daily-challenge
 *   DISCORD_RITUAL_WEBHOOK_URL   the webhook of #announcements (or wherever rituals go)
 *   DISCORD_DAILY_ROLE_ID        optional: the opt-in "Daily Drop" role to ping
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { dailyDropPayload, parseWebhookUrl, ritualPayload, type DiscordPayload } from './drop';

const args = process.argv.slice(2);
const cmd = args[0];
const post = args.includes('--post');
const dateArg = (args.find((a) => a.startsWith('--date=')) ?? '').slice(7) || (args.includes('--date') ? args[args.indexOf('--date') + 1] : '');
const today = new Date().toISOString().slice(0, 10);
const date = dateArg || today;

function fail(msg: string, code = 1): never {
  console.error(`discord: ${msg}`);
  process.exit(code);
}

if (cmd !== 'daily-drop' && cmd !== 'ritual') fail('usage: cli.mjs daily-drop|ritual [--date YYYY-MM-DD] [--post]', 2);
if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) fail(`not a date: ${date}`, 2);

const root = process.cwd();
const readJson = (p: string): Record<string, unknown> => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8')) as Record<string, unknown>;

function build(): DiscordPayload | null {
  if (cmd === 'ritual') return ritualPayload(date);
  const version = String(readJson('package.json').version ?? '0.0.0');
  // the Rift Oracle, when switched on in the deployed switch file, draws the day's world
  const oracleOn = readJson('public/solana-switch.json').oracle === true;
  return dailyDropPayload({ date, version, oracleOn, roleId: process.env.DISCORD_DAILY_ROLE_ID });
}

async function send(url: string, payload: DiscordPayload): Promise<void> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 429 && attempt === 0) {
      const body = (await res.json().catch(() => ({}))) as { retry_after?: number };
      const wait = Math.min(Math.max(Number(body.retry_after ?? 1), 0.5), 10);
      await new Promise((r) => setTimeout(r, wait * 1000));
      continue;
    }
    if (!res.ok) fail(`Discord answered ${res.status}. The message was not posted.`);
    return;
  }
  fail('Discord kept rate limiting the request. The message was not posted.');
}

const payload = build();
if (!payload) {
  console.log(`discord: no ritual on ${date}. Nothing to post.`);
  process.exit(0);
}

console.log(JSON.stringify(payload, null, 2));

if (!post) {
  console.log('\ndiscord: dry run, nothing sent. Add --post to send it.');
  process.exit(0);
}

const envName = cmd === 'daily-drop' ? 'DISCORD_DAILY_WEBHOOK_URL' : 'DISCORD_RITUAL_WEBHOOK_URL';
const raw = process.env[envName];
if (!raw) {
  // the workflow runs on a schedule in forks and before the secrets exist: skip, do not fail
  console.log(`::notice::${envName} is not set; skipping the post.`);
  process.exit(0);
}
const url = parseWebhookUrl(raw);
if (!url) fail(`${envName} is not a Discord webhook address. Check the secret (the value is not shown).`);
await send(url, payload);
console.log(`discord: posted the ${cmd} for ${date}.`);
