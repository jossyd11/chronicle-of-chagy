// Renders docs/investors/deck/index.html to YAWA-ZONE-investor-deck.pdf (1920×1080 pages) and one PNG
// preview per slide in previews/. Needs Playwright with Chromium:
//   node docs/investors/deck/build-pdf.mjs [path-to-playwright-package.json]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const req = createRequire(process.argv[2] ?? join(here, '../../../package.json'));
const { chromium } = req('playwright');

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto(pathToFileURL(join(here, 'index.html')).href, { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
await page.pdf({ path: join(here, 'YAWA-ZONE-investor-deck.pdf'), width: '1920px', height: '1080px', printBackground: true, preferCSSPageSize: true });
mkdirSync(join(here, 'previews'), { recursive: true });
const slides = await page.locator('section.slide').all();
for (let i = 0; i < slides.length; i++) await slides[i].screenshot({ path: join(here, 'previews', `slide-${String(i + 1).padStart(2, '0')}.png`) });
console.log(`pdf + ${slides.length} previews`);
await browser.close();
