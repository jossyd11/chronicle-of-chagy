// Economy end-to-end probe: a fresh player plays one short run, sees the reward, buys the first item in the shop (with the
// studio preview), claims mocked rewarded-ad bonuses, reloads and finds everything saved. Writes screenshots to SHOTS_DIR.
// Usage: npm run build && NODE_PATH=<playwright dir> SHOTS_DIR=<dir> node scripts/economy-probe.cjs
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..', 'dist');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  const file = path.join(ROOT, url === '/' ? 'index.html' : url);
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
const SHOTS = process.env.SHOTS_DIR;
const checks = [];
const ok = (name, pass, detail) => { checks.push({ name, pass: !!pass, detail }); };

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 } });
  const msgs = new Set();
  const open = async (query) => {
    const page = await ctx.newPage();
    page.on('pageerror', (e) => msgs.add('PAGEERROR ' + e));
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !m.text().includes('GL Driver') && !m.text().includes('Failed to load resource')) msgs.add(m.type() + ' ' + m.text().slice(0, 200)); });
    await page.goto(`http://127.0.0.1:${server.address().port}/index.html${query}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__chagy && !document.getElementById('btn-start').disabled, null, { timeout: 90000 });
    await page.evaluate(() => { const g = window.__chagy.game; g.fpsChecks = 99; g.applyQuality('medium'); });
    return page;
  };
  const shot = async (page, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); } };
  const frames = (page, n) => page.evaluate(async (n) => { for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(r)); }, n);

  let page = await open('?debug');
  ok('title shows the shards row at rank 1', await page.locator('.eco-row').isVisible() && (await page.locator('.eco-rank').textContent()).startsWith('RANK 1'), await page.locator('.eco-rank').textContent());
  await shot(page, 'eco-1-title');

  // one short run, ended at once
  await page.click('#btn-start');
  await page.waitForTimeout(800);
  await page.evaluate(() => window.__chagy.kill());
  await page.waitForSelector('#end:not([hidden])', { timeout: 60000 });
  await frames(page, 30);
  const e1 = await page.evaluate(() => window.__chagy.economy());
  ok('the first run pays at least the first purchase', e1.shards >= 90, JSON.stringify({ shards: e1.shards, xp: e1.xp }));
  ok('the end screen shows the reward block', await page.locator('.eco-end').isVisible() && /^\+\d+/.test(await page.locator('.eco-total').textContent()), await page.locator('.eco-total').textContent());
  ok('no ad button without an ad provider (web build)', (await page.locator('.eco-ad').count()) === 0);
  await shot(page, 'eco-2-end');

  // rewarded ad bonuses, with a mock provider that always completes
  await page.evaluate(() => window.__chagy.mockAds(true));
  await frames(page, 5);
  ok('with ads available the end screen offers DOUBLE and the daily CHEST', (await page.locator('.eco-ad').count()) === 2, String(await page.locator('.eco-ad').count()));
  await shot(page, 'eco-3-end-ads');
  const before = (await page.evaluate(() => window.__chagy.economy())).shards;
  await page.locator('.eco-ad').first().click();
  await frames(page, 20);
  const afterDouble = (await page.evaluate(() => window.__chagy.economy())).shards;
  ok('DOUBLE adds the run again, once', afterDouble - before === e1.last.offers.double && e1.last.offers.double > 0, `${before} -> ${afterDouble}`);
  await frames(page, 5);
  const chestBtn = page.locator('.eco-ad');
  ok('after DOUBLE only the chest is left', (await chestBtn.count()) === 1, String(await chestBtn.count()));
  await chestBtn.first().click();
  await frames(page, 20);
  const afterChest = (await page.evaluate(() => window.__chagy.economy())).shards;
  ok('the daily CHEST pays 40', afterChest - afterDouble === 40, `${afterDouble} -> ${afterChest}`);
  ok('no second chest or double is offered', (await page.locator('.eco-ad').count()) === 0);
  await page.evaluate(() => window.__chagy.mockAds(false));

  // shop from the end screen: studio on, preview, buy
  await page.locator('.eco-actions .eco-btn').click();
  await frames(page, 40);
  const st = await page.evaluate(() => window.__chagy.studio());
  ok('the shop opens the studio', st.on, JSON.stringify(st));
  ok('the end screen steps aside', await page.locator('#end').isHidden());
  await page.locator('.eco-card', { hasText: 'AURORA' }).click();
  await frames(page, 15);
  const pv = await page.evaluate(() => window.__chagy.look());
  ok('previewing Aurora tints the echo before buying', pv.echoRatio[0] <= 1.0 && pv.echoRatio[2] < 0.7, JSON.stringify(pv.echoRatio));
  await shot(page, 'eco-4-shop-preview');
  const cash = (await page.evaluate(() => window.__chagy.economy())).shards;
  await page.locator('.eco-card', { hasText: 'AURORA' }).locator('.eco-buy').click();
  await frames(page, 10);
  const bought = await page.evaluate(() => window.__chagy.economy());
  ok('buying Aurora spends exactly 80 and wears it', bought.shards === cash - 80 && bought.equipped.echo === 'echo.aurora', JSON.stringify({ shards: bought.shards, echo: bought.equipped.echo }));
  await page.locator('.eco-tab[data-slot="visor"]').click();
  await frames(page, 5);
  await page.locator('.eco-card', { hasText: 'EMERALD' }).click();
  await frames(page, 15);
  const vp = await page.evaluate(() => window.__chagy.look());
  ok('previewing a visor changes the beam colour', vp.visor[0] < 0.4 && vp.visor[1] > 0.9 && vp.visor[2] < 0.7, JSON.stringify(vp.visor));
  await shot(page, 'eco-5-shop-visor');
  await page.locator('.eco-back').first().click();
  await frames(page, 20);
  const back = await page.evaluate(() => window.__chagy.look());
  ok('closing the shop drops the preview and keeps what is worn', Math.abs(back.visor[1] - 0.95) < 0.01 && (await page.locator('#end').isVisible()), JSON.stringify(back.visor));
  const studioOff = await page.evaluate(() => window.__chagy.studio());
  ok('and hands the scene back to the end screen', !studioOff.on && studioOff.phase === 'ended', JSON.stringify(studioOff));

  // the book
  await page.evaluate(() => window.__chagy.game.economy.studio(false));
  await page.close();

  // saved across a reload
  page = await open('?debug');
  const re = await page.evaluate(() => window.__chagy.economy());
  ok('shards, items and what is worn are saved', re.shards === bought.shards && re.equipped.echo === 'echo.aurora' && re.owned.includes('echo.aurora'), JSON.stringify({ shards: re.shards, echo: re.equipped.echo }));
  const lk = await page.evaluate(() => window.__chagy.look());
  ok('the saved skin is on at start-up', lk.echoRatio[2] < 0.7, JSON.stringify(lk.echoRatio));
  await page.locator('.eco-row .eco-btn', { hasText: 'BOOK' }).click();
  await frames(page, 10);
  ok('the collection book lists every cosmetic', (await page.locator('#book-panel .eco-cell').count()) === 22 && (await page.locator('.eco-cell.own').count()) >= 4, `${await page.locator('.eco-cell').count()} cells, ${await page.locator('.eco-cell.own').count()} owned`);
  await shot(page, 'eco-6-book');
  await page.locator('.eco-back').last().click();
  await page.close();

  // flag off: nothing of it exists
  page = await ctx.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html?debug&economy=0`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__chagy && !document.getElementById('btn-start').disabled, null, { timeout: 90000 });
  ok('with ?economy=0 the page is as it was before', (await page.locator('.eco-row').count()) === 0);
  await page.close();

  const failed = checks.filter((c) => !c.pass);
  console.log(JSON.stringify({ checks, failed: failed.length, console: [...msgs] }, null, 1));
  await browser.close(); server.close();
  process.exit(failed.length || msgs.size ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
