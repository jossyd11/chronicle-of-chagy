import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { DAILY_MODIFIERS, generateDailyChallenge } from '../src/core/social';
import { modDesc, modName } from '../src/i18n/strings';
import { RITUALS, dailyDropPayload, gameLink, parseWebhookUrl, ritualFor, ritualPayload } from '../tools/discord/drop';

const GOOD = 'https://discord.com/api/webhooks/123456789012345678/abcDEF_ghi-JKL0123456789abcDEF_ghi-JKL0123456789abcDEF';

describe('webhook address check', () => {
  it('accepts the address Discord issues and drops any query', () => {
    expect(parseWebhookUrl(GOOD)).toBe(GOOD);
    expect(parseWebhookUrl(`${GOOD}?wait=true&thread_id=1`)).toBe(GOOD);
    expect(parseWebhookUrl(`  ${GOOD}  `)).toBe(GOOD);
    expect(parseWebhookUrl(GOOD.replace('/api/', '/api/v10/'))).toBe(GOOD.replace('/api/', '/api/v10/'));
  });

  it('refuses anything else, so a mistyped or hijacked secret cannot send data elsewhere', () => {
    for (const bad of [
      'http://discord.com/api/webhooks/123456789012345678/abcDEF_ghi-JKL0123456789',
      'https://evil.example/api/webhooks/123456789012345678/abcDEF_ghi-JKL0123456789',
      'https://discord.com.evil.example/api/webhooks/123456789012345678/abcDEF_ghi-JKL0123456789',
      'https://user:pw@discord.com/api/webhooks/123456789012345678/abcDEF_ghi-JKL0123456789',
      'https://discord.com:8443/api/webhooks/123456789012345678/abcDEF_ghi-JKL0123456789',
      'https://discord.com/api/webhooks/abc/abcDEF_ghi-JKL0123456789',
      'https://discord.com/api/webhooks/123456789012345678/short',
      'https://discord.gg/t5dTgAdgd',
      '', 'not a url', null, undefined, 42,
    ]) expect(parseWebhookUrl(bad), String(bad)).toBeNull();
    fc.assert(fc.property(fc.anything(), (x) => { const r = parseWebhookUrl(x); return r === null || r.startsWith('https://discord'); }));
  });
});

describe('daily drop', () => {
  it("names the modifier the game's own challenge code picks for that day", () => {
    for (const date of ['2026-12-15', '2026-12-16', '2027-01-01', '2027-02-28']) {
      const id = generateDailyChallenge(date, '1.0.1').modifierId;
      const p = dailyDropPayload({ date, version: '1.0.1', oracleOn: false });
      expect(p.embeds![0]!.title).toBe(`Today: ${modName(id)}`);
      expect(p.embeds![0]!.description).toContain(modDesc(id));
    }
  });

  it('uses the major version only, as the game does', () => {
    const a = dailyDropPayload({ date: '2026-12-15', version: '1.0.1', oracleOn: false });
    const b = dailyDropPayload({ date: '2026-12-15', version: '1.9.4', oracleOn: false });
    expect(a).toEqual(b);
  });

  it('every modifier in the table has a name and a description', () => {
    for (const m of DAILY_MODIFIERS) {
      // an id missing from the strings table shows as the upper-cased id, so this catches a modifier without a name
      expect(modName(m.id)).not.toBe(m.id.toUpperCase());
      expect(modDesc(m.id).length).toBeGreaterThan(5);
    }
  });

  it('does not name a modifier when the Rift Oracle draws the day', () => {
    const p = dailyDropPayload({ date: '2026-12-15', version: '1.0.1', oracleOn: true });
    const text = JSON.stringify(p);
    for (const m of DAILY_MODIFIERS) expect(text).not.toContain(modName(m.id));
    expect(text).toContain("today's modifier");
  });

  it('never mentions everyone, and mentions only the one opt-in role when given a valid id', () => {
    expect(dailyDropPayload({ date: '2026-12-15', version: '1.0.1', oracleOn: false }).allowed_mentions).toEqual({ parse: [] });
    const withRole = dailyDropPayload({ date: '2026-12-15', version: '1.0.1', oracleOn: false, roleId: '123456789012345678' });
    expect(withRole.allowed_mentions).toEqual({ parse: [], roles: ['123456789012345678'] });
    expect(withRole.content).toContain('<@&123456789012345678>');
    for (const bad of ['@everyone', '12 34', '<@&1>', 'abc', '']) {
      const p = dailyDropPayload({ date: '2026-12-15', version: '1.0.1', oracleOn: false, roleId: bad });
      expect(p.allowed_mentions).toEqual({ parse: [] });
      expect(JSON.stringify(p)).not.toContain('@everyone');
    }
  });

  it('links to the game with UTM labels, and stays within Discord limits', () => {
    expect(gameLink('daily_drop')).toBe('https://yawazoneera.netlify.app/?utm_source=discord&utm_medium=daily_drop&utm_campaign=daily_challenge');
    for (let d = 0; d < 400; d++) {
      const date = new Date(Date.UTC(2026, 11, 15 + d)).toISOString().slice(0, 10);
      const e = dailyDropPayload({ date, version: '1.0.1', oracleOn: false }).embeds![0]!;
      expect(e.title.length).toBeLessThanOrEqual(256);
      expect(e.description.length).toBeLessThanOrEqual(4096);
      expect(e.url).toMatch(/^https:\/\/yawazoneera\.netlify\.app\//);
    }
  });
});

describe('weekly rituals', () => {
  it('map every weekday except Tuesday to one ritual, by UTC day', () => {
    expect(ritualFor('2026-12-14')!.id).toBe('devlog'); // Monday
    expect(ritualFor('2026-12-15')).toBeNull(); // Tuesday
    expect(ritualFor('2026-12-16')!.id).toBe('streamer-spotlight');
    expect(ritualFor('2026-12-17')!.id).toBe('clip-of-the-week');
    expect(ritualFor('2026-12-18')!.id).toBe('fan-art-friday');
    expect(ritualFor('2026-12-19')!.id).toBe('team-war');
    expect(ritualFor('2026-12-20')!.id).toBe('squad-sunday');
    expect(Object.keys(RITUALS)).toHaveLength(6);
    expect(ritualFor('not a date')).toBeNull();
    expect(ritualPayload('2026-12-15')).toBeNull();
  });

  it('only say true things: free, unverified scores, no money talk, no contest wording', () => {
    for (const r of Object.values(RITUALS)) {
      expect(r.text.length).toBeLessThan(400);
      expect(r.text + r.title).not.toMatch(/token|airdrop|price|invest|return|prize|giveaway|hackathon|contest/i);
    }
    expect(RITUALS[6]!.text).toContain('unverified');
    const p = ritualPayload('2026-12-19')!;
    expect(p.allowed_mentions).toEqual({ parse: [] });
    expect(p.embeds![0]!.url).toContain('utm_campaign=community_ritual');
  });
});
