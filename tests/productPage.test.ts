import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * public/product.html: the one page that presents the whole product (what's in the game, where
 * it's listed, and how to get the app on a Solana Mobile Seeker or any other Android phone), built
 * the same way as the other legal/marketing pages (public/about.html etc.): a static page, served
 * outside the Vite build, self-hosted fonts, and dropped from the Android and Playgama builds since
 * it is not part of the in-game UI and its outbound links (app/, vault/, relics/) do not exist there.
 */
const ROOT = path.resolve(__dirname, '..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const html = read('public/product.html');

describe('product page', () => {
  it('opens with the same embedded/nolinks script as every other legal page (public/about.html)', () => {
    const about = read('public/about.html');
    const script = about.match(/<script>[\s\S]*?<\/script>/)![0];
    expect(html).toContain(script);
  });

  it('links to the real pages it claims to: the app page, the Card Vault, Relics, and the legal pages', () => {
    for (const href of ['app/', 'vault/', 'relics/', 'about.html', 'privacy.html', 'terms.html', './']) {
      expect(html, href).toContain(`href="${href}"`);
    }
  });

  it('every local link target actually exists on disk', () => {
    const hrefs = [...html.matchAll(/href="([^"#][^"]*)"/g)].map((m) => m[1]).filter((h) => !h.startsWith('http'));
    for (const href of hrefs) {
      const clean = href.split('?')[0].split('#')[0];
      // index.html (the game itself) lives at the repo root; every other page is a static file under public/
      const p = clean === './'
        ? path.join(ROOT, 'index.html')
        : path.join(ROOT, 'public', clean.endsWith('/') ? `${clean}index.html` : clean);
      expect(fs.existsSync(p), `${href} -> ${p}`).toBe(true);
    }
  });

  it('is cross-linked from about.html, app/, relics/ and the Card Vault footer', () => {
    expect(read('public/about.html')).toMatch(/href="product\.html"/);
    expect(read('public/app/index.html')).toMatch(/href="\.\.\/product\.html"/);
    expect(read('public/relics/index.html')).toMatch(/href="\.\.\/product\.html"/);
    expect(read('tools/card-foundry/vault.ts')).toMatch(/href="\.\.\/product\.html"/);
  });

  it('is left out of the Android and Playgama builds, like the pages it links to', () => {
    expect(read('vite.config.ts')).toMatch(/drop: mode in ANDROID_MODES \? \[[^\]]*'product\.html'/);
    expect(read('scripts/vite-playgama-plugin.mjs')).toMatch(/const DROP = \[[^\]]*'product\.html'/);
  });

  it('self-hosts the game\'s own fonts (public/fonts), the same files as the game and the Card Vault', () => {
    expect(read('public/legal.css')).toMatch(/url\(fonts\/orbitron-900\.woff2\) format\('woff2'\)/);
    expect(read('public/legal.css')).not.toMatch(/url\(\s*['"]?https?:/); // no external font request
    for (const f of ['orbitron-700.woff2', 'orbitron-900.woff2', 'rajdhani-500.woff2', 'rajdhani-600.woff2']) {
      const buf = fs.readFileSync(path.join(ROOT, 'public/fonts', f));
      expect(buf.subarray(0, 4).toString('latin1'), `${f} is a real woff2`).toBe('wOF2');
      expect(buf.length, f).toBeLessThan(20 * 1024);
    }
  });

  it('makes no claim about value, returns or physical cards being for sale', () => {
    expect(html).not.toMatch(/\b(invest|profit|guaranteed return|for sale)\b/i);
    expect(html).toMatch(/not on sale yet/);
  });
});
