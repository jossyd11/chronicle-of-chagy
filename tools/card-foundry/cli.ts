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
import { validateTemplate } from './impose';
import { PRINT_DIR, buildPackage, verifyPackage } from './package';
import { PROFILES, pacingTable, simulate } from './pacing';
import { buildSlabs } from './slab';
import { slabCounts, validateRegistry, type Registry } from './registry';
import { runProof } from './proof';
import { OUT, ROOT, launchBrowser, mkdirs, serve } from './runtime';
import type { CardDeck } from './schema';
import { validateShape } from './schema';

const log = (s: string): void => console.log(s);
const args = process.argv.slice(2);
const cmd = args[0];
const only = (args.find((a) => a.startsWith('--only=')) ?? '').slice(7).split(',').filter(Boolean);
const flag = (name: string): string => (args.find((a) => a.startsWith(`--${name}=`)) ?? '').slice(name.length + 3);

function loadDeck(all = false): CardDeck {
  let deck = JSON.parse(fs.readFileSync(path.join(ROOT, 'cards', 'series1.json'), 'utf8')) as CardDeck;
  const errs = validateShape(deck);
  if (errs.length) { console.error(`cards/series1.json is invalid:\n${errs.map((e) => ' - ' + e).join('\n')}`); process.exit(1); }
  if (all && only.length) { console.error("--only does not apply to this command: it writes the whole Vault and the game's card files, and a partial deck would delete the rest."); process.exit(2); }
  // C8 waves. Wave 1 (cards/master.json) is in the game and the Vault; wave 2 (cards/wave2.json) is Foundry-only until approved.
  // `gallery` always builds pilot + wave 1. `--master` adds every wave to capture, build, proof, contact and slabs.
  // `package` stays pilot-only: the print run is the pilot.
  const wantAll = args.includes('--master');
  if (wantAll && ['gallery', 'package'].includes(cmd ?? '')) { console.error(`--master does not apply to ${cmd}: it ships ${cmd === 'gallery' ? 'the pilot and wave 1' : 'the 18-card pilot'} only.`); process.exit(2); }
  const files = cmd === 'gallery' ? ['master.json'] : wantAll ? ['master.json', 'wave2.json', 'wave3.json'] : [];
  for (const f of files) {
    const wave = JSON.parse(fs.readFileSync(path.join(ROOT, 'cards', f), 'utf8')) as { cards: CardDeck['cards'] };
    deck = { ...deck, cards: [...deck.cards, ...wave.cards] };
  }
  if (files.length) {
    const errs2 = validateShape(deck);
    if (errs2.length) { console.error(`the card waves are invalid:\n${errs2.map((e) => ' - ' + e).join('\n')}`); process.exit(1); }
  }
  return only.length ? { ...deck, cards: deck.cards.filter((c) => only.includes(c.id)) } : deck;
}

const wantAllFlag = args.includes('--master');

async function contactSheet(deck: CardDeck): Promise<void> {
  const cols = 6, w = 300, h = Math.round((w * FULL_H) / FULL_W), gap = 16;
  const rows = Math.ceil(deck.cards.length / cols);
  const html = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#10131c;font:600 14px sans-serif;color:#9fb0c6"><div style="display:grid;grid-template-columns:repeat(${cols},${w}px);gap:${gap}px;padding:${gap}px">${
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
    const file = wantAllFlag ? 'contact-sheet-master.jpg' : 'contact-sheet-series1.jpg';
    fs.writeFileSync(path.join(dir, file), await page.screenshot({ type: 'jpeg', quality: 86 }));
    log(`contact sheet: docs/media/cards/${file} (${deck.cards.length} cards)`);
  } finally {
    await browser.close();
    server.close();
  }
}

async function main(): Promise<void> {
  const deck = loadDeck(cmd === 'gallery' || cmd === 'contact' || cmd === 'package');
  if (cmd === 'validate') { log(`ok: ${deck.cards.length} cards have a valid shape (names, stats and ids are checked against the game by tests/cardFoundry.test.ts)`); return; }
  if (cmd === 'capture') { await captureArt(deck.cards, log); return; }
  if (cmd === 'build') { await buildFaces(deck, log); return; }
  if (cmd === 'package') {
    // a print package must have had its names, stats and ids checked against the game: no way around it
    if (!args.includes('--data-checked')) {
      console.error('package needs the names, stats and ids checked against the game first. Run `npm run cards:package` (it does that).');
      process.exit(2);
    }
    const templateFile = flag('template') || 'tools/card-foundry/printer.generic.json';
    const { template, errors } = validateTemplate(JSON.parse(fs.readFileSync(path.join(ROOT, templateFile), 'utf8')));
    if (!template) { console.error(`${templateFile} is not usable:\n${errors.map((e) => ' - ' + e).join('\n')}`); process.exit(1); }
    const copies = Number(flag('copies') || 1);
    if (!Number.isInteger(copies) || copies < 1 || copies > 20) { console.error('--copies must be a whole number from 1 to 20'); process.exit(2); }
    const made = await buildPackage({ deck, template, templateFile, copies, dataErrors: [] }, log);
    const findings = verifyPackage(PRINT_DIR, { cards: deck.cards.length, copies, template });
    for (const f of [...made.findings.filter((x) => x.severity === 'warn'), ...findings]) console.log(`${f.severity.toUpperCase().padEnd(5)} ${f.check.padEnd(12)} ${f.id}: ${f.message}`);
    const bad = findings.filter((f) => f.severity === 'error').length;
    log(`package: ${made.sheets} sheets, ${deck.cards.length * copies} cards per face, ${bad} errors. Folder: cards/out/print`);
    if (bad) process.exit(1);
    return;
  }
  if (cmd === 'registry') {
    const file = path.join(ROOT, 'cards', 'registry.json');
    const reg = JSON.parse(fs.readFileSync(file, 'utf8')) as Registry;
    const errs = validateRegistry(reg, deck);
    if (errs.length) { console.error(`cards/registry.json is invalid:\n${errs.map((e) => ' - ' + e).join('\n')}`); process.exit(1); }
    const counts = slabCounts(reg, deck);
    log(`registry ok: ${reg.slabs.length} slab(s) for ${[...counts.values()].filter((n) => n > 0).length} of ${deck.cards.length} cards`);
    for (const [id, n] of counts) if (n > 0) log(`  ${id}: ${n}`);
    return;
  }
  if (cmd === 'pacing') {
    const results = PROFILES.map((p) => simulate(p));
    log(pacingTable(results));
    for (const r of results) log(`${r.profile}: ${r.firstDay} cards on day 1, pilot set complete on day ${r.pilotDay ?? 'never'}, whole set on day ${r.completeDay ?? 'never'}`);
    return;
  }
  if (cmd === 'slabs') { await buildSlabs(deck.cards, log); return; }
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
  console.error('usage: cli.mjs validate|capture|build|proof|contact|gallery|pacing|package|registry|slabs [--only=id,id]');
  process.exit(2);
}

main().catch((e) => { console.error(e); process.exit(1); });
