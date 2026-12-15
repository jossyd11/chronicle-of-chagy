import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { DAILY_SHARE_UTM, cleanUtmValue, encodeShareCode, readDeepLink, tagLink, withoutShareParam, withoutUtm } from '../src/core/social';
import { COMMAND_HELP, parseCommand } from '../src/core/kick/commands';
import { PRESS_URL, SITE_URL, STREAMER_KIT_URL } from '../src/config/brand';
import { shouldPrecache } from '../src/core/offline/cachePlan';

const TODAY = '2026-12-05';

describe('UTM labels', () => {
  it('adds source, medium and campaign and keeps the share code first', () => {
    const c = encodeShareCode({ d: TODAY, s: 18420, a: 4, f: 'pako' })!;
    const link = tagLink(`https://example.test/game/?c=${c}`, { ...DAILY_SHARE_UTM, medium: 'share_sheet' });
    const u = new URL(link);
    expect(u.searchParams.get('c')).toBe(c);
    expect(u.searchParams.get('utm_source')).toBe('player_share');
    expect(u.searchParams.get('utm_medium')).toBe('share_sheet');
    expect(u.searchParams.get('utm_campaign')).toBe('daily_challenge');
    expect(u.searchParams.has('utm_content')).toBe(false);
    expect(link.startsWith(`https://example.test/game/?c=${c}&`)).toBe(true);
  });

  it('a tagged link still opens as a deep link, and a reload drops the code and the labels', () => {
    const c = encodeShareCode({ d: TODAY, s: 5, a: 0, f: 'squirrel' })!;
    const search = new URL(tagLink(`https://x.test/?c=${c}&social=1`, { source: 'a', medium: 'b', campaign: 'c', content: 'd' })).search;
    expect(readDeepLink(search, TODAY)!.code).toMatchObject({ d: TODAY, s: 5, f: 'squirrel' });
    expect(withoutShareParam(search)).toBe('?social=1');
    expect(withoutUtm(search)).toBe(`?c=${c}&social=1`);
  });

  it('replaces labels already in the link', () => {
    const u = new URL(tagLink('https://x.test/?utm_source=old&debug', { source: 'new', medium: 'm', campaign: 'c' }));
    expect(u.searchParams.getAll('utm_source')).toEqual(['new']);
    expect(u.searchParams.has('debug')).toBe(true);
  });

  it('cleans values to a safe alphabet and length, and never throws', () => {
    expect(cleanUtmValue('Share Sheet!')).toBe('share_sheet');
    expect(cleanUtmValue('<script>x</script>')).toBe('script_x_script');
    expect(cleanUtmValue(42)).toBe('');
    expect(tagLink('not a url', { source: 'a', medium: 'b', campaign: 'c' })).toBe('not a url');
    fc.assert(fc.property(fc.string(), (s) => /^[a-z0-9_-]{0,40}$/.test(cleanUtmValue(s))));
  });

  it('leaves a link without a medium label out rather than printing an empty one', () => {
    expect(tagLink('https://x.test/', { source: 'a', medium: '', campaign: 'c' })).toBe('https://x.test/?utm_source=a&utm_campaign=c');
  });
});

const root = join(__dirname, '..');
const read = (p: string): string => readFileSync(join(root, 'public', p), 'utf8');
const PAGES = ['press/index.html', 'streamers/kit/index.html'];

describe('press kit and streamer kit pages', () => {
  it('use no contest or hackathon wording', () => {
    for (const p of PAGES) expect(read(p), p).not.toMatch(/hackathon|contest|competition|grant|bounty|judge/i);
  });

  it('link only to files that exist', () => {
    for (const p of PAGES) {
      const html = read(p);
      for (const m of html.matchAll(/(?:href|src)="([^"#?]+)(?:[#?][^"]*)?"/g)) {
        const ref = m[1]!;
        if (/^(https?:|mailto:|solanadappstore:)/.test(ref)) continue;
        const target = normalize(join(dirname(join(root, 'public', p)), ref));
        // the game itself (the site root) is built by Vite from the repo's index.html
        if (normalize(target) === normalize(join(root, 'public') + '/')) continue;
        const file = /[\\/]$/.test(ref) ? join(target, 'index.html') : target;
        // a Vite page entry (overlay.html) sits in the repo root and is served from the site root
        const rootEntry = join(root, file.slice(join(root, 'public').length + 1));
        expect(existsSync(file) || existsSync(rootEntry), `${p} -> ${ref}`).toBe(true);
      }
    }
  });

  it('give the streamer commands the game actually parses', () => {
    const html = read('streamers/kit/index.html');
    for (const w of ['heal', 'repair', 'swarm', 'robots', 'power', 'drop', 'supply']) {
      expect(html).toContain(`!${w}`);
      expect(parseCommand(`!${w}`)?.kind, w).toBe('effect');
    }
    for (const w of ['!1', '!2', '!3']) expect(html).toContain(w);
    for (const w of COMMAND_HELP.match(/![a-z]+/g) ?? []) expect(html).toContain(w);
  });

  it('state the real basics: free, no purchases, 13+, the dApp Store, the publisher', () => {
    const html = read('press/index.html');
    for (const s of ['Free to play, no purchases', '13', 'Solana dApp Store', 'app.chronicleofchagy', 'PARDESCO SYNC PLAYABLE PRODUCTS', 'not verified']) expect(html, s).toContain(s);
  });

  it('link to the permanent Discord invite, and the privacy page describes the recap, the bot and the opt-out', () => {
    const invite = 'https://discord.gg/jprawWBYx4';
    for (const p of ['press/index.html', 'streamers/kit/index.html', 'about.html']) expect(read(p), p).toContain(invite);
    for (const p of [...PAGES, 'about.html']) expect(read(p), p).not.toContain('discord.gg/t5dTgAdgd');
    const privacy = read('privacy.html');
    for (const s of ['Our Discord community server', '/streamers', '/debt', 'Discord user ID', 'left out']) expect(privacy, s).toContain(s);
    expect(read('streamers/kit/index.html')).toContain('weekly recap');
  });

  it('have public addresses under the site, and stay out of the offline cache', () => {
    expect(PRESS_URL).toBe(`${SITE_URL}/press/`);
    expect(STREAMER_KIT_URL).toBe(`${SITE_URL}/streamers/kit/`);
    for (const p of ['press/index.html', 'press/media/yawa-zone-icon-512.png', 'streamers/kit/index.html']) expect(shouldPrecache(p), p).toBe(false);
    expect(shouldPrecache('streamers/index.html')).toBe(true);
  });
});
