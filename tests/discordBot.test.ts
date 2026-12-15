import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { generateKeyPairSync, sign } from 'node:crypto';
import { generateDailyChallenge } from '../src/core/social';
import { modName } from '../src/i18n/strings';
import { COMMANDS } from '../tools/discord/commands';
import { SITE_URL, boardLines, escapeMd, parseBoard, parseExclude, recapPayload, type BoardLine } from '../tools/discord/drop';
import { ANSWERED, funDebt, handleInteraction, verifySignature, type BotDeps } from '../netlify/lib/discord/interactions';

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const PUB_HEX = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex');
const NOW = Date.UTC(2026, 11, 15, 12, 0, 0);

const BOARD = { week: '2026-W51', rows: [
  { rank: 1, userId: 1, name: 'Zed', slug: 'zed', avatar: 'x', best: 120_500, tier: 4, region: 'r', runs: 3, active: false, live: false, current: null },
  { rank: 2, userId: 2, name: '@everyone *Bold* [x](https://evil.example)', slug: 'bold', avatar: '', best: 90_000, tier: 3, region: '', runs: 1, active: false, live: false, current: null },
  { rank: 3, userId: 3, name: 'Quiet', slug: 'quiet', avatar: '', best: 50_000, tier: 2, region: '', runs: 1, active: false, live: false, current: null },
  { rank: 4, userId: 4, name: 'Idle', slug: 'idle', avatar: '', best: 0, tier: 0, region: '', runs: 0, active: true, live: true, current: null },
] };

function deps(over: Partial<BotDeps> = {}, answers: Record<string, unknown> = {}): BotDeps {
  return {
    publicKey: PUB_HEX,
    now: () => NOW,
    version: '1.0.1',
    exclude: new Set(),
    fetchJson: async (url) => (url in answers ? answers[url] : url.endsWith('/solana-switch.json') ? { oracle: false } : url.endsWith('/api/leaderboard') ? BOARD : null),
    ...over,
  };
}

function signed(body: unknown, opts: { ts?: number; key?: typeof privateKey; method?: string; tamper?: boolean } = {}): Request {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  const ts = String(opts.ts ?? Math.floor(NOW / 1000));
  const sig = sign(null, Buffer.from(ts + text), opts.key ?? privateKey).toString('hex');
  return new Request('https://x.test/api/discord/interactions', {
    method: opts.method ?? 'POST',
    headers: { 'x-signature-ed25519': sig, 'x-signature-timestamp': ts },
    ...((opts.method ?? 'POST') === 'POST' ? { body: opts.tamper ? text + ' ' : text } : {}),
  });
}

const cmd = (name: string, userId = '111111111111111111') => ({ type: 2, data: { name }, member: { user: { id: userId } } });
const json = async (r: Response): Promise<any> => r.json(); // eslint-disable-line @typescript-eslint/no-explicit-any

describe('request signature', () => {
  it('accepts a request Discord signed and answers its PING', async () => {
    const r = await handleInteraction(signed({ type: 1 }), deps());
    expect(r.status).toBe(200);
    expect(await json(r)).toEqual({ type: 1 });
  });

  it('refuses a bad signature, a different key, a changed body and a missing header', async () => {
    const other = generateKeyPairSync('ed25519').privateKey;
    expect((await handleInteraction(signed({ type: 1 }, { key: other }), deps())).status).toBe(401);
    expect((await handleInteraction(signed({ type: 1 }, { tamper: true }), deps())).status).toBe(401);
    const bare = new Request('https://x.test/', { method: 'POST', body: '{"type":1}' });
    expect((await handleInteraction(bare, deps())).status).toBe(401);
  });

  it('refuses a request signed for a time far from now (replay)', async () => {
    expect((await handleInteraction(signed({ type: 1 }, { ts: Math.floor(NOW / 1000) - 600 }), deps())).status).toBe(401);
    expect((await handleInteraction(signed({ type: 1 }, { ts: Math.floor(NOW / 1000) + 600 }), deps())).status).toBe(401);
    expect((await handleInteraction(signed({ type: 1 }, { ts: Math.floor(NOW / 1000) - 60 }), deps())).status).toBe(200);
  });

  it('only takes POST, needs a configured key, and caps the body', async () => {
    expect((await handleInteraction(signed({}, { method: 'GET' }), deps())).status).toBe(405);
    expect((await handleInteraction(signed({ type: 1 }), deps({ publicKey: undefined }))).status).toBe(503);
    expect((await handleInteraction(signed('x'.repeat(20_000)), deps())).status).toBe(413);
  });

  it('never throws on malformed keys or signatures', () => {
    expect(verifySignature('nothex', 'a'.repeat(128), '1', 'x')).toBe(false);
    expect(verifySignature(PUB_HEX, 'short', '1', 'x')).toBe(false);
    fc.assert(fc.property(fc.string(), fc.string(), fc.string(), fc.string(), (a, b, c, e) => verifySignature(a, b, c, e) === false));
  });

  it('answers 400 to a signed body that is not JSON or not a command', async () => {
    expect((await handleInteraction(signed('not json'), deps())).status).toBe(400);
    expect((await handleInteraction(signed({ type: 3 }), deps())).status).toBe(400);
  });
});

describe('commands', () => {
  it('the bot answers every registered command, and registered names and descriptions fit Discord limits', () => {
    expect(ANSWERED).toEqual(COMMANDS.map((c) => c.name));
    for (const c of COMMANDS) {
      expect(c.name).toMatch(/^[a-z0-9_-]{1,32}$/);
      expect(c.description.length).toBeGreaterThan(0);
      expect(c.description.length).toBeLessThanOrEqual(100);
    }
    expect(new Set(COMMANDS.map((c) => c.name)).size).toBe(COMMANDS.length);
  });

  it('every answer is allowed to mention no one', async () => {
    for (const c of COMMANDS) {
      const body = await json(await handleInteraction(signed(cmd(c.name)), deps()));
      expect(body.type).toBe(4);
      expect(body.data.allowed_mentions).toEqual({ parse: [] });
    }
  });

  it("/daily names the modifier the game's own challenge code picks, and says less when the oracle is on or the switch is unreadable", async () => {
    const want = modName(generateDailyChallenge('2026-12-15', '1.0.1').modifierId);
    const ok = await json(await handleInteraction(signed(cmd('daily')), deps()));
    expect(ok.data.embeds[0].title).toBe(`Today: ${want}`);
    for (const answers of [{ [`${SITE_URL}/solana-switch.json`]: { oracle: true } }, { [`${SITE_URL}/solana-switch.json`]: null }]) {
      const text = JSON.stringify(await json(await handleInteraction(signed(cmd('daily')), deps({}, answers))));
      expect(text).not.toContain(want);
      expect(text).toContain("today's modifier");
    }
  });

  it('/streamers shows the top ranked streamers, safely escaped, with no avatars or ids', async () => {
    const body = await json(await handleInteraction(signed(cmd('streamers')), deps()));
    const e = body.data.embeds[0];
    expect(e.title).toBe('TOP STREAMERS · 2026-W51');
    expect(e.description).toContain('[Zed](https://kick.com/zed)');
    expect(e.description).toContain('120,500');
    expect(e.description).not.toContain('Idle'); // no run this week
    expect(e.description).not.toContain('[x](https://evil.example)'); // link markup in a name is escaped
    expect(e.description).toContain('\\@everyone');
    expect(JSON.stringify(e)).not.toMatch(/avatar|userId/);
  });

  it('/streamers leaves out opted-out channels, and handles an empty or unreachable board', async () => {
    const out = await json(await handleInteraction(signed(cmd('streamers')), deps({ exclude: parseExclude('Zed, quiet') })));
    expect(out.data.embeds[0].description).not.toContain('Zed');
    expect(out.data.embeds[0].description).not.toContain('Quiet');
    const empty = await json(await handleInteraction(signed(cmd('streamers')), deps({}, { [`${SITE_URL}/api/leaderboard`]: { week: '2026-W51', rows: [] } })));
    expect(empty.data.content).toContain('No streamer has finished a run');
    const down = await json(await handleInteraction(signed(cmd('streamers')), deps({}, { [`${SITE_URL}/api/leaderboard`]: null })));
    expect(down.data.content).toContain('not reachable');
    expect(down.data.flags).toBe(64);
  });

  it('/debt is the same all day for the same member, can differ between members and days, and stays in range', async () => {
    const a = funDebt('111111111111111111', '2026-12-15');
    expect(funDebt('111111111111111111', '2026-12-15')).toEqual(a);
    fc.assert(fc.property(fc.stringMatching(/^\d{17,19}$/), fc.integer({ min: 0, max: 800 }), (id, d) => {
      const date = new Date(Date.UTC(2026, 0, 1 + d)).toISOString().slice(0, 10);
      const r = funDebt(id, date);
      expect(r.value).toBeGreaterThanOrEqual(0);
      expect(r.value).toBeLessThanOrEqual(100);
      const want = r.value >= 75 ? 'COLLAPSE' : r.value >= 50 ? 'FRACTURE' : r.value >= 25 ? 'FLICKER' : 'STABLE';
      expect(r.stage.name).toBe(want);
    }));
    const values = new Set(Array.from({ length: 40 }, (_, i) => funDebt(`${100000 + i}`, '2026-12-15').value));
    expect(values.size).toBeGreaterThan(10);
    const body = await json(await handleInteraction(signed(cmd('debt')), deps()));
    expect(body.data.embeds[0].title).toBe(`Your debt today: ${a.value} · ${a.stage.name}`);
    expect(body.data.embeds[0].description).toContain('Just for fun');
    expect(JSON.stringify(body)).not.toContain('111111111111111111'); // the id is never echoed
  });

  it('an unknown command gets a private "not available"', async () => {
    const body = await json(await handleInteraction(signed(cmd('nope')), deps()));
    expect(body.data.flags).toBe(64);
  });

  it('an upstream failure gives a calm private message, not an error', async () => {
    const boom = deps({ fetchJson: async () => { throw new Error('boom'); } });
    const body = await json(await handleInteraction(signed(cmd('streamers')), boom));
    expect(body.data.flags).toBe(64);
    expect(body.data.content).toContain('Something went wrong');
  });
});

describe('streamers recap', () => {
  const lines = (n: number): BoardLine[] => Array.from({ length: n }, (_, i) => ({ name: `S${i}`, slug: `s${i}`, best: 1000 - i, tier: 2 }));

  it('reads the public board defensively', () => {
    expect(parseBoard(BOARD)!.rows).toHaveLength(4);
    expect(parseBoard(null)).toBeNull();
    expect(parseBoard({ week: 'soon', rows: [] })).toBeNull();
    expect(parseBoard({ week: '2026-W51', rows: [null, 5, { name: 1 }, { name: 'a', slug: 'a', best: Infinity, tier: 1 }, { name: 'ok', slug: 'ok', best: 5, tier: 1 }] })!.rows).toEqual([{ name: 'ok', slug: 'ok', best: 5, tier: 1 }]);
    fc.assert(fc.property(fc.anything(), (x) => { parseBoard(x); return true; }));
  });

  it('lists at most ten ranked streamers, never an opted-out or run-less one', () => {
    expect(boardLines(lines(30), new Set())).toHaveLength(10);
    expect(boardLines([...lines(3), { name: 'N', slug: 'n', best: 0, tier: 0 }], new Set())).toHaveLength(3);
    expect(boardLines(lines(3), parseExclude(' S1 ,,s2'))).toEqual([lines(3)[0]]);
  });

  it('builds a recap with links to Kick channels only, and no mentions', () => {
    const p = recapPayload('2026-W51', parseBoard(BOARD)!.rows, new Set())!;
    expect(p.allowed_mentions).toEqual({ parse: [] });
    const d = p.embeds![0]!.description;
    expect(d).toContain('**1.** [Zed](https://kick.com/zed) · 120,500 · tier 4');
    for (const m of d.matchAll(/\]\((https?:[^)]*)\)/g)) expect(m[1]).toMatch(/^https:\/\/kick\.com\/[A-Za-z0-9_-]+$/);
    expect(p.embeds![0]!.footer!.text).toContain('unverified');
  });

  it('does not link a channel name that is not a safe slug', () => {
    const p = recapPayload('2026-W51', [{ name: 'Odd', slug: 'bad slug)(x', best: 5, tier: 1 }], new Set())!;
    expect(p.embeds![0]!.description).toContain('**1.** Odd ·');
    expect(p.embeds![0]!.description).not.toContain('kick.com');
  });

  it('says nothing when nobody has a run', () => {
    expect(recapPayload('2026-W51', [], new Set())).toBeNull();
    expect(recapPayload('2026-W51', lines(2), parseExclude('s0,s1'))).toBeNull();
  });

  it('escapes any name so it cannot format, link, mention or break a line', () => {
    fc.assert(fc.property(fc.string(), (s) => {
      const e = escapeMd(s);
      expect(e).not.toMatch(/[\r\n\t]/);
      expect(e.length).toBeLessThanOrEqual(64);
      // never ends in a lone backslash, which would escape whatever follows it
      expect(/(?:^|[^\\])(?:\\\\)*\\$/.test(e)).toBe(false);
      // every markdown character that survives is preceded by a backslash
      for (const m of e.matchAll(/[*_~`|>[\]()#@:<]/g)) expect(e[m.index! - 1]).toBe('\\');
    }));
  });
});
