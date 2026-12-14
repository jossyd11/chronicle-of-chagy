import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { CardDeck } from '../tools/card-foundry/schema';
import { FORBIDDEN_WORDING } from '../tools/card-foundry/validate';
import { VAULT_CSS, VAULT_JS, vaultData, vaultHtml } from '../tools/card-foundry/vault';
import { VAULT_FONTS } from '../tools/card-foundry/gallery';

const ROOT = path.resolve(__dirname, '..');
const VAULT = path.join(ROOT, 'public', 'vault');
const pilot = JSON.parse(fs.readFileSync(path.join(ROOT, 'cards/series1.json'), 'utf8')) as CardDeck;
// the Vault ships the pilot and wave 1 (cards/master.json)
const deck: CardDeck = { ...pilot, cards: [...pilot.cards, ...JSON.parse(fs.readFileSync(path.join(ROOT, 'cards/master.json'), 'utf8')).cards] };
const data = vaultData(deck);
const html = vaultHtml(data);
const read = (f: string): string => fs.readFileSync(path.join(VAULT, f), 'utf8');

describe('card vault: data', () => {
  it('lists every card of the deck once, in number order', () => {
    expect(data.cards.map((c) => c.id)).toEqual(deck.cards.slice().sort((a, b) => a.number - b.number).map((c) => c.id));
    expect(data.pilotSize).toBe(deck.cards.length);
    expect(data.setSize).toBe(72);
  });

  it('exposes only public fields: nothing internal, no todos, no repo paths', () => {
    const allowed = new Set(['id', 'number', 'setSize', 'mark', 'name', 'subtitle', 'type', 'typeLabel', 'rarity', 'rarityLabel', 'stats', 'flavour', 'alt', 'images']);
    for (const c of data.cards) for (const k of Object.keys(c)) expect(allowed.has(k), `${c.id}.${k}`).toBe(true);
    const json = JSON.stringify(data);
    expect(json).not.toMatch(/todo|studio|procedural|src\/|\.glb|certId|listing/i);
  });

  it('carries the same names, numbers and stats as the deck', () => {
    for (const c of data.cards) {
      const d = deck.cards.find((x) => x.id === c.id)!;
      expect(c.name).toBe(d.name);
      expect(c.number).toBe(d.number);
      expect(c.stats).toEqual(d.stats.map((s) => ({ label: s.label, value: s.value })));
      expect(c.flavour).toBe(d.flavour?.text);
    }
  });
});

describe('card vault: page', () => {
  it('has one grid item per card with alt text and responsive images', () => {
    expect(html.match(/<li data-id="/g)).toHaveLength(deck.cards.length);
    for (const c of data.cards) {
      expect(html).toContain(`data-id="${c.id}"`);
      expect(html).toContain(`srcset="${c.images.w400} 400w, ${c.images.w800} 800w"`);
    }
    expect(html.match(/ alt="[^"]{20,}"/g)!.length).toBeGreaterThanOrEqual(deck.cards.length);
  });

  it('is accessible: dialog, labelled controls, live count, reduced motion', () => {
    expect(html).toMatch(/<dialog id="viewer" aria-labelledby="v-name">/);
    expect(html).toMatch(/aria-live="polite"/);
    expect(html).toMatch(/aria-label="Search cards by name"/);
    expect(VAULT_CSS).toMatch(/prefers-reduced-motion:reduce/);
    expect(VAULT_JS).toMatch(/prefers-reduced-motion: reduce/);
  });

  it('makes no network calls and loads nothing from other sites', () => {
    expect(VAULT_JS).not.toMatch(/fetch\(|XMLHttpRequest|WebSocket|sendBeacon|document\.cookie|localStorage/);
    const urls = [...html.matchAll(/(?:src|href|content)="(https?:\/\/[^"]+)"/g)].map((m) => m[1]);
    // only the social image address is absolute, and it is on the game's own site
    for (const u of urls) expect(u).toMatch(/^https:\/\/yawazoneera\.netlify\.app\/vault\/og\.jpg$/);
    expect(VAULT_CSS).not.toMatch(/url\(\s*['"]?https?:/);
  });

  it('uses no contest wording and makes no investment or return claims', () => {
    const text = html + VAULT_JS + VAULT_CSS;
    expect(FORBIDDEN_WORDING.test(text)).toBe(false);
    expect(html).toMatch(/never changes how the game plays/);
  });

  it('survives odd links: no prototype keys, back and forward work, a missing slash is repaired', () => {
    expect(VAULT_JS).toMatch(/var by = Object\.create\(null\)/);
    expect(VAULT_JS).not.toMatch(/var by = \{\}/);
    expect(VAULT_JS).toMatch(/addEventListener\('hashchange'/);
    expect(VAULT_JS).toMatch(/clipboard\.writeText\(url\)\.then\(function \(\) \{ done\('Link copied'\); \}, function/); // a refused copy is handled
    expect(html).toMatch(/location\.replace\(p \+ '\/' \+ location\.search/);
  });

  it('ships scripts that parse: a stray backslash in a template literal once turned a regex into a comment', () => {
    // compile only (new Function does not run it)
    expect(() => new Function(VAULT_JS)).not.toThrow();
    const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    expect(inline.length).toBeGreaterThan(0);
    for (const code of inline) expect(() => new Function(code), code.slice(0, 60)).not.toThrow();
    expect(read('vault.js')).toBe(VAULT_JS.trimStart());
  });

  it('keeps the card data in the page safe to embed', () => {
    const embedded = html.match(/<script type="application\/json" id="card-data">([\s\S]*?)<\/script>/)![1];
    expect(embedded).not.toContain('<');
    expect(JSON.parse(embedded).cards).toHaveLength(deck.cards.length);
  });
});

describe('card vault: shipped files', () => {
  it('are in sync with the deck: rebuild with npm run cards:gallery if this fails', () => {
    expect(JSON.parse(read('cards.json'))).toEqual(JSON.parse(JSON.stringify(data)));
    expect(read('index.html')).toBe(html);
    expect(read('vault.css')).toBe(VAULT_CSS.trimStart());
    expect(read('vault.js')).toBe(VAULT_JS.trimStart());
  });

  it('has every image the page points at, within a small size budget', () => {
    const files = [...data.cards.flatMap((c) => [c.images.w400, c.images.w800]), data.back.w400, data.back.w800];
    let total = 0;
    for (const f of files) {
      const stat = fs.statSync(path.join(VAULT, f));
      total += stat.size;
      expect(stat.size, f).toBeLessThan(f.includes('-800') ? 160 * 1024 : 70 * 1024);
      const head = fs.readFileSync(path.join(VAULT, f)).subarray(0, 12).toString('latin1');
      expect(head.startsWith('RIFF') && head.endsWith('WEBP'), `${f} is WebP`).toBe(true);
    }
    expect(total).toBeLessThan(3 * 1024 * 1024);
    const og = fs.readFileSync(path.join(VAULT, 'og.jpg'));
    expect(og.readUInt16BE(0)).toBe(0xffd8);
    expect(og.length).toBeLessThan(250 * 1024);
  });

  it('matches the game\'s own look: the same self-hosted fonts and colour tokens, no external font request', () => {
    // the exact families and weights src/main.ts imports for the game itself
    const mainTs = fs.readFileSync(path.join(ROOT, 'src/main.ts'), 'utf8');
    for (const [pkg, , out] of VAULT_FONTS) {
      const weight = out.match(/-(\d+)\.woff2$/)![1];
      expect(mainTs, `${pkg} ${weight}`).toMatch(new RegExp(`@fontsource/${pkg}/latin-${weight}\\.css`));
      expect(VAULT_CSS, out).toMatch(new RegExp(`url\\(fonts/${out}\\) format\\('woff2'\\)`));
      const file = fs.readFileSync(path.join(VAULT, 'fonts', out));
      expect(file.subarray(0, 4).toString('latin1'), `${out} is a real woff2`).toBe('wOF2');
      expect(file.length, out).toBeLessThan(20 * 1024);
    }
    // the game's own custom properties (src/style.css), not a different palette
    for (const tok of ['--void:#05070d', '--teal:#19e3c9', '--echo:#6ff7ff', '--amber:#ffb347']) expect(VAULT_CSS).toContain(tok);
    expect(VAULT_CSS).toMatch(/font-family:'Orbitron'/);
    expect(VAULT_CSS).toMatch(/font-family:'Rajdhani'/);
  });

  it('is left out of the Android and Playgama builds', () => {
    expect(fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8')).toMatch(/drop: mode in ANDROID_MODES \? \[[^\]]*'vault'/);
    expect(fs.readFileSync(path.join(ROOT, 'scripts/vite-playgama-plugin.mjs'), 'utf8')).toMatch(/const DROP = \[[^\]]*'vault'/);
  });

  it('is not imported by the game: only an outbound link to the public URL is allowed, never a relative path into its code', () => {
    // src/config/brand.ts names the one canonical https URL (CARD_VAULT_URL); src/ui/economy/CardsTab.ts
    // is the one place that links out to it ("VIEW IN THE CARD VAULT", gated on HOST.externalLinks).
    // Nothing else may reference 'vault/' at all: that would mean loading its code or data directly,
    // which the Android and Playgama builds must never do (see the test above).
    const brandFile = path.join(ROOT, 'src/config/brand.ts');
    const cardsTabFile = path.join(ROOT, 'src/ui/economy/CardsTab.ts');
    expect(fs.readFileSync(brandFile, 'utf8')).toMatch(/\/vault\//); // the one canonical https URL, CARD_VAULT_URL
    expect(fs.readFileSync(cardsTabFile, 'utf8')).toMatch(/\bCARD_VAULT_URL\b/); // links out to it; never a relative path
    const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
    for (const f of walk(path.join(ROOT, 'src')).filter((p) => p.endsWith('.ts') && p !== brandFile)) expect(fs.readFileSync(f, 'utf8'), f).not.toMatch(/vault\//);
  });
});
