/**
 * Card Foundry CLI. Run through the npm scripts (`npm run cards:capture`, `cards:build`,
 * `cards:proof`, `cards:contact`), which bundle this file first. Reads cards/series1.json,
 * writes heavy output under cards/out (git-ignored) and the contact sheet under docs/media/cards.
 */
import fs from 'node:fs';
import path from 'node:path';
import { buildFaces } from './build';
import { FULL_H, FULL_W } from './geometry';
import { captureArt } from './capture';
import { buildGallery } from './gallery';
import { PROFILES, pacingTable, simulate } from './pacing';
import { runProof } from './proof';
import { OUT, ROOT, launchBrowser, mkdirs, serve } from './runtime';
import type { CardDeck } from './schema';
import { validateShape } from './schema';

const log = (s: string): void => console.log(s);
const args = process.argv.slice(2);
const cmd = args[0];
const only = (args.find((a) => a.startsWith('--only=')) ?? '').slice(7).split(',').filter(Boolean);

function loadDeck(all = false): CardDeck {
  const deck = JSON.parse(fs.readFileSync(path.join(ROOT, 'cards', 'series1.json'), 'utf8')) as CardDeck;
  const errs = validateShape(deck);
  if (errs.length) { console.error(`cards/series1.json is invalid:\n${errs.map((e) => ' - ' + e).join('\n')}`); process.exit(1); }
  if (all && only.length) { console.error("--only does not apply to this command: it writes the whole Vault and the game's card files, and a partial deck would delete the rest."); process.exit(2); }
  return only.length ? { ...deck, cards: deck.cards.filter((c) => only.includes(c.id)) } : deck;
}

async function contactSheet(deck: CardDeck): Promise<void> {
  const cols = 6, w = 300, h = Math.round((w * FULL_H) / FULL_W), gap = 16;
  const rows = Math.ceil(deck.cards.length / cols);
  const html = `<!doctype html><body style="margin:0;background:#10131c;font:600 14px sans-serif;color:#9fb0c6"><div style="display:grid;grid-template-columns:repeat(${cols},${w}px);gap:${gap}px;padding:${gap}px">${
    deck.cards.map((c) => `<figure style="margin:0"><img src="png/${c.id}-front.png" style="width:${w}px;height:${h}px;display:block"><figcaption style="padding-top:4px">${String(c.number).padStart(3, '0')} ${c.name.replace(/&/g, '&amp;')}</figcaption></figure>`).join('')}</div></body>`;
  fs.writeFileSync(path.join(OUT, 'contact.html'), html);
  const server = await serve(OUT);
  const browser = await launchBrowser();
  try {
    const width = cols * w + (cols + 1) * gap, height = rows * (h + 30 + gap) + gap;
    const page = await browser.newPage({ viewport: { width, height } });
    await page.goto(`${server.url}contact.html`);
    await page.evaluate(async () => { await Promise.all(Array.from(document.images).map((i) => i.decode())); });
    const dir = path.join(ROOT, 'docs', 'media', 'cards');
    mkdirs(dir);
    fs.writeFileSync(path.join(dir, 'contact-sheet-series1.jpg'), await page.screenshot({ type: 'jpeg', quality: 86 }));
    log(`contact sheet: docs/media/cards/contact-sheet-series1.jpg (${deck.cards.length} cards)`);
  } finally {
    await browser.close();
    server.close();
  }
}

async function main(): Promise<void> {
  const deck = loadDeck(cmd === 'gallery' || cmd === 'contact');
  if (cmd === 'validate') { log(`ok: ${deck.cards.length} cards have a valid shape (names, stats and ids are checked against the game by tests/cardFoundry.test.ts)`); return; }
  if (cmd === 'capture') { await captureArt(deck.cards, log); return; }
  if (cmd === 'build') { await buildFaces(deck, log); return; }
  if (cmd === 'pacing') {
    const results = PROFILES.map((p) => simulate(p));
    log(pacingTable(results));
    for (const r of results) log(`${r.profile}: ${r.firstDay} cards on day 1, set complete on day ${r.completeDay ?? 'never'}`);
    return;
  }
  if (cmd === 'gallery') { await buildGallery(deck, log); return; }
  if (cmd === 'contact') { await contactSheet(deck); return; }
  if (cmd === 'proof') {
    if (!args.includes('--data-checked') && !args.includes('--skip-data')) {
      console.error('proof needs the names, stats and ids checked against the game first. Run `npm run cards:proof` (it does that), or pass --skip-data to skip it on purpose.');
      process.exit(2);
    }
    const findings = runProof({ deck, root: ROOT, out: OUT });
    for (const f of findings) console.log(`${f.severity.toUpperCase().padEnd(5)} ${f.check.padEnd(12)} ${f.id}: ${f.message}`);
    const errors = findings.filter((f) => f.severity === 'error').length;
    log(`proof: ${errors} errors, ${findings.length - errors} warnings, ${deck.cards.length} cards`);
    if (errors) process.exit(1);
    return;
  }
  console.error('usage: cli.mjs validate|capture|build|proof|contact|gallery|pacing [--only=id,id]');
  process.exit(2);
}

main().catch((e) => { console.error(e); process.exit(1); });
