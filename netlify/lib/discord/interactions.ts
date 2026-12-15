import { createPublicKey, verify } from 'node:crypto';
import { hash32, utcDayKey } from '../../../src/core/social';
import { COMMANDS } from '../../../tools/discord/commands';
import { DISCORD_INVITE, SITE_URL, dailyDropPayload, gameLink, leaderboardEmbed, boardLines, parseBoard } from '../../../tools/discord/drop';

/**
 * The YAWA ZONE Discord app's slash commands, answered over HTTP (Discord's "interactions
 * endpoint"): no bot process, no gateway, no stored data. Every request must carry a valid
 * Ed25519 signature from Discord or it is refused. The commands read only public facts: the game's
 * own daily challenge and the public streamers leaderboard.
 *
 * Settings (Netlify → Site configuration → Environment variables):
 *   DISCORD_PUBLIC_KEY      the application's public key (Discord Developer Portal → General Information)
 *   DISCORD_RECAP_EXCLUDE   optional: Kick channel names to leave out of the streamers list
 */

export interface BotDeps {
  /** The application's public key, 64 hex characters. */
  publicKey: string | undefined;
  now: () => number;
  /** The game's package.json version (the daily seed uses its major part). */
  version: string;
  /** GET a public JSON address with a short timeout. Null when it fails. */
  fetchJson: (url: string) => Promise<unknown | null>;
  /** Lower-case Kick channel names to leave out. */
  exclude: ReadonlySet<string>;
}

/** Discord signs `timestamp + body`; a request older or newer than this is refused (replay guard). */
const MAX_SKEW_MS = 5 * 60_000;
const MAX_BODY = 16 * 1024;
const SPKI_ED25519 = Buffer.from('302a300506032b6570032100', 'hex');

const JSON_HEADERS = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const reply = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });

/** True when `signatureHex` is Discord's signature of `timestamp + body` under `publicKeyHex`. Never throws. */
export function verifySignature(publicKeyHex: string, signatureHex: string, timestamp: string, body: string): boolean {
  try {
    if (!/^[0-9a-fA-F]{64}$/.test(publicKeyHex) || !/^[0-9a-fA-F]{128}$/.test(signatureHex)) return false;
    const key = createPublicKey({ key: Buffer.concat([SPKI_ED25519, Buffer.from(publicKeyHex, 'hex')]), format: 'der', type: 'spki' });
    return verify(null, Buffer.from(timestamp + body), key, Buffer.from(signatureHex, 'hex'));
  } catch {
    return false;
  }
}

// ---------- /debt ----------

const STAGES = [
  { name: 'STABLE', from: 0, line: 'Clean world. Suspiciously clean.' },
  { name: 'FLICKER', from: 25, line: 'The HUD glitches and the whispers begin. +8% damage.' },
  { name: 'FRACTURE', from: 50, line: 'A second ghost echo appears. +20% damage, +12% damage taken.' },
  { name: 'COLLAPSE', from: 75, line: '+40% damage, +30% damage taken. Mind the Temporal Backlash at 100.' },
] as const;

/** A member's fun debt for the day: the same all day for the same person, and nothing is stored. */
export function funDebt(userId: string, date: string): { value: number; stage: (typeof STAGES)[number] } {
  const value = hash32(`${userId}:${date}:debt`) % 101;
  let stage: (typeof STAGES)[number] = STAGES[0];
  for (const s of STAGES) if (value >= s.from) stage = s;
  return { value, stage };
}

// ---------- the commands ----------

type Embed = NonNullable<ReturnType<typeof dailyDropPayload>['embeds']>[number];

function message(embed: Embed): unknown {
  return { type: 4, data: { embeds: [embed], allowed_mentions: { parse: [] } } };
}

function note(text: string): unknown {
  return { type: 4, data: { content: text, flags: 64, allowed_mentions: { parse: [] } } };
}

async function oracleOn(d: BotDeps): Promise<boolean> {
  // when the switch cannot be read, say less rather than name a modifier that could be wrong
  const sw = (await d.fetchJson(`${SITE_URL}/solana-switch.json`)) as { oracle?: unknown } | null;
  return !sw || typeof sw !== 'object' || sw.oracle !== false;
}

async function daily(d: BotDeps): Promise<unknown> {
  const p = dailyDropPayload({ date: utcDayKey(d.now()), version: d.version, oracleOn: await oracleOn(d) });
  return message(p.embeds![0]!);
}

async function streamers(d: BotDeps): Promise<unknown> {
  const board = parseBoard(await d.fetchJson(`${SITE_URL}/api/leaderboard`));
  if (!board) return note('The streamers leaderboard is not reachable right now. Try again in a minute.');
  const embed = leaderboardEmbed(board.week, boardLines(board.rows, d.exclude, 5), `TOP STREAMERS · ${board.week}`);
  if (!embed) return note(`No streamer has finished a run this week yet. Setup kit: ${SITE_URL}/streamers/kit/`);
  return message(embed);
}

function debt(d: BotDeps, userId: string): unknown {
  const { value, stage } = funDebt(userId, utcDayKey(d.now()));
  return message({
    title: `Your debt today: ${value} · ${stage.name}`,
    description: `${stage.line}\n\nJust for fun. This is not your in-game Time Debt, and nothing is saved.`,
    url: gameLink('slash_debt', 'community_bot'),
    color: 0x19e3c9,
    footer: { text: 'Same all day, new at 00:00 UTC' },
  });
}

function play(): unknown {
  const link = gameLink('slash_play', 'community_bot');
  return message({
    title: 'YAWA ZONE: Chronicle of CHAGY',
    description: [
      `[Play in your browser](${link}) (free, no purchases, 13+)`,
      `[Streamer kit for Kick](${SITE_URL}/streamers/kit/)`,
      `[Press kit](${SITE_URL}/press/)`,
      `[Invite a friend to this server](${DISCORD_INVITE})`,
    ].join('\n'),
    color: 0x19e3c9,
    footer: { text: 'Time is not a tool. It is a debt.' },
  });
}

interface Interaction {
  type?: unknown;
  data?: { name?: unknown };
  member?: { user?: { id?: unknown } };
  user?: { id?: unknown };
}

/** Handles one request from Discord. */
export async function handleInteraction(req: Request, d: BotDeps): Promise<Response> {
  if (req.method !== 'POST') return reply(405, { error: 'POST only' });
  if (!d.publicKey) return reply(503, { error: 'not configured' });
  const sig = req.headers.get('x-signature-ed25519') ?? '';
  const ts = req.headers.get('x-signature-timestamp') ?? '';
  if (!/^\d{9,12}$/.test(ts) || Math.abs(d.now() - Number(ts) * 1000) > MAX_SKEW_MS) return reply(401, { error: 'invalid request' });
  const len = Number(req.headers.get('content-length') ?? '0');
  if (len > MAX_BODY) return reply(413, { error: 'too large' });
  const body = await req.text();
  if (body.length > MAX_BODY) return reply(413, { error: 'too large' });
  if (!verifySignature(d.publicKey, sig, ts, body)) return reply(401, { error: 'invalid request signature' });

  let x: Interaction;
  try {
    x = JSON.parse(body) as Interaction;
  } catch {
    return reply(400, { error: 'bad body' });
  }
  if (x.type === 1) return reply(200, { type: 1 });
  if (x.type !== 2) return reply(400, { error: 'unsupported' });

  const name = typeof x.data?.name === 'string' ? x.data.name : '';
  const rawId = x.member?.user?.id ?? x.user?.id;
  const userId = typeof rawId === 'string' && /^\d{5,25}$/.test(rawId) ? rawId : 'anonymous';
  try {
    switch (name) {
      case 'daily': return reply(200, await daily(d));
      case 'streamers': return reply(200, await streamers(d));
      case 'debt': return reply(200, debt(d, userId));
      case 'play': return reply(200, play());
      default: return reply(200, note('That command is not available.'));
    }
  } catch (err) {
    console.error('[discord] command failed', name, err instanceof Error ? err.message : 'error');
    return reply(200, note('Something went wrong. Try again in a minute.'));
  }
}

/** Names the bot answers, for the test that checks it against the registered list. */
export const ANSWERED = COMMANDS.map((c) => c.name);
