// Legion Wall probe (W1): the ticker is absent while the switch is off, appears (attributed, as plain text) when it is on and
// the API answers, hides itself when the API fails, and the game's console stays clean. The API is mocked in the browser
// (no network, no Magic Eden). Usage: npm run build && NODE_PATH=<playwright dir> [SHOTS_DIR=<dir>] node scripts/solana-probe.cjs
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..', 'dist');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.wasm': 'application/wasm' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  const file = path.join(ROOT, url === '/' ? 'index.html' : url);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
const SHOTS = process.env.SHOTS_DIR;
const checks = [];
const ok = (name, pass, detail) => { checks.push({ name, pass: !!pass, detail }); if (process.env.VERBOSE) console.error(pass ? 'ok  ' : 'FAIL', name, pass ? '' : JSON.stringify(detail)); };
const now = Math.floor(Date.now() / 1000);
const ACT = { ok: true, collection: 'okay_bears', source: 'live', fetchedAt: Date.now(), attribution: { name: 'Magic Eden', url: 'https://magiceden.io/marketplace/okay_bears', text: 'Data from Magic Eden' },
  items: [
    { id: 'a', kind: 'sale', priceSol: 27.5, at: now - 30, who: '5Zdh…2FF', image: null },
    { id: 'b', kind: 'list', priceSol: 4, at: now - 400, who: '689s…mo', image: null },
    { id: 'c', kind: 'delist', priceSol: 30, at: now - 7200, who: null, image: null },
    { id: 'd', kind: 'sale', priceSol: 3.1, at: now - 90000, who: '<img src=x onerror=window.__xss=1>', image: null },
  ] };
const STATS = { ok: true, stats: { floorSol: 3.75, avg24hSol: 5.87, volume7dSol: 331.2, listed: 505 } };

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const browser = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const msgs = new Set();
  const run = async (name, { sw, act, stats }) => {
    const ctx = await browser.newContext({ viewport: { width: 844, height: 390 } });
    const page = await ctx.newPage();
    const external = [];
    const apiCalls = [];
    page.on('pageerror', (e) => msgs.add(name + ' PAGEERROR ' + e));
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !m.text().includes('GL Driver') && !m.text().includes('Failed to load resource')) msgs.add(name + ' ' + m.type() + ' ' + m.text().slice(0, 200)); });
    page.on('request', (r) => { const u = r.url(); if (!u.startsWith(`http://127.0.0.1:${port}`)) external.push(u); if (u.includes('/api/solana')) apiCalls.push(u); });
    if (sw !== undefined) await page.route('**/solana-switch.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(sw) }));
    await page.route('**/api/solana/activities*', (r) => (act === 'fail' ? r.fulfill({ status: 502, body: '{"ok":false}' }) : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(act) })));
    await page.route('**/api/solana/stats*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(stats ?? STATS) }));
    await page.goto(`http://127.0.0.1:${port}/index.html?debug`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__chagy && !document.getElementById('btn-start').disabled, null, { timeout: 90000 });
    await page.waitForTimeout(1500);
    return { page, ctx, external, apiCalls };
  };

  // 1. the shipped switch: off
  {
    const { page, ctx, apiCalls } = await run('shipped', {});
    ok('shipped switch is off: no ticker element', (await page.locator('.legion-wall').count()) === 0);
    ok('shipped switch is off: no API call is made', apiCalls.length === 0, apiCalls);
    await ctx.close();
  }
  // 2. master on, ticker off
  {
    const { page, ctx, apiCalls } = await run('ticker-off', { sw: { v: 1, enabled: true, ticker: false, holdings: true }, act: ACT });
    ok('ticker off in the switch: nothing shown, no call', (await page.locator('.legion-wall').count()) === 0 && apiCalls.length === 0);
    await ctx.close();
  }
  // 3. on
  {
    const { page, ctx, external, apiCalls } = await run('on', { sw: { v: 1, enabled: true, ticker: true, holdings: false }, act: ACT });
    await page.waitForSelector('.legion-wall:not([hidden])', { timeout: 15000 });
    ok('on: the ticker shows rows (sold, listed, delisted)', (await page.locator('.legion-wall li').count()) === 4 && /SOLD/.test(await page.locator('.legion-wall li').first().textContent()));
    const text = await page.locator('.legion-wall').textContent();
    ok('on: price, who and age are shown', /27\.5 SOL/.test(text) && /5Zdh…2FF/.test(text) && /just now/.test(text) && /2 h ago/.test(text), text);
    ok('on: the floor price line is shown', /FLOOR 3\.75 SOL · 505 LISTED/.test(text), text);
    const a = page.locator('.legion-wall .lw-foot a');
    ok('on: Magic Eden is credited and linked', (await a.textContent()).includes('Data from Magic Eden') && (await a.getAttribute('href')) === 'https://magiceden.io/marketplace/okay_bears' && (await a.getAttribute('rel')) === 'noopener noreferrer');
    ok('on: hostile text is shown as text, not run', (await page.evaluate(() => window.__xss)) === undefined && (await page.locator('.legion-wall img').count()) === 0);
    ok('on: nothing outside the site was requested (no third-party images)', external.length === 0, external);
    ok('on: it asked the site API, not Magic Eden', apiCalls.length >= 1 && apiCalls.every((u) => u.includes('/api/solana/')));
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, 'legion-wall.png') }); }
    // the game still starts
    await page.click('#btn-start');
    await page.waitForTimeout(1000);
    ok('on: the game starts as usual', (await page.evaluate(() => window.__chagy.game.phase)) === 'playing');
    await ctx.close();
  }
  // 3b. layout: at the sizes people play on, the wall never covers the menu or the daily panel (it may hide instead)
  {
    const { page, ctx } = await run('layout', { sw: { v: 1, enabled: true, ticker: true, holdings: false }, act: ACT });
    await page.waitForSelector('.legion-wall:not([hidden])', { timeout: 15000 });
    for (const [w, h] of [[844, 390], [640, 360], [568, 320], [932, 430], [1280, 720], [1920, 1080], [360, 640]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(400);
      const r = await page.evaluate(() => {
        const box = (sel) => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return b.width && b.height ? { l: b.left, t: b.top, r: b.right, b: b.bottom } : null; };
        const wall = box('.legion-wall');
        const hit = (o) => !!(wall && o && wall.l < o.r && wall.r > o.l && wall.t < o.b && wall.b > o.t);
        const kids = [...document.querySelectorAll('#title .menu button, #title .menu a, #title .menu .eco-row')].map((e, i) => ['.menu leaf:' + i, (() => { const b = e.getBoundingClientRect(); return b.width && b.height ? { l: b.left, t: b.top, r: b.right, b: b.bottom } : null; })()]);
        const targets = [['.daily-panel', box('.daily-panel')], ['#btn-start', box('#btn-start')], ['h1', box('.title-wrap h1')], ...kids];
        return { shown: !!wall, hits: targets.filter(([, b]) => hit(b)).map(([s]) => s), inView: !wall || (wall.l >= 0 && wall.t >= 0 && wall.r <= innerWidth && wall.b <= innerHeight) };
      });
      if ((w === 844 && h === 390) || (w === 932 && h === 430) || (w === 1280 && h === 720)) ok(`layout ${w}x${h}: the wall has room and is shown`, r.shown, r);
      ok(`layout ${w}x${h}: ${r.shown ? 'shown' : 'hidden for lack of room'}, covers nothing, inside the window`, r.hits.length === 0 && r.inView, r);
      if (SHOTS && w === 844) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `legion-wall-${w}x${h}.png`) }); }
    }
    await ctx.close();
  }
  // 4. a tampered attribution link is not followed
  {
    const bad = { ...ACT, attribution: { name: 'Magic Eden', url: 'https://evil.example/phish', text: 'Data from Magic Eden' } };
    const { page, ctx } = await run('bad-link', { sw: { v: 1, enabled: true, ticker: true, holdings: false }, act: bad });
    await page.waitForSelector('.legion-wall:not([hidden])', { timeout: 15000 });
    ok('a link that is not Magic Eden is replaced with the Magic Eden home page', (await page.locator('.legion-wall .lw-foot a').getAttribute('href')) === 'https://magiceden.io');
    await ctx.close();
  }
  // 5. the API fails: nothing is shown
  {
    const { page, ctx } = await run('api-down', { sw: { v: 1, enabled: true, ticker: true, holdings: false }, act: 'fail' });
    await page.waitForTimeout(2500);
    ok('API down: the ticker stays hidden and the title screen is unharmed', (await page.locator('.legion-wall:not([hidden])').count()) === 0 && (await page.locator('#btn-start').isEnabled()));
    await ctx.close();
  }
  // 6. an unreadable switch means off
  {
    const { page, ctx, apiCalls } = await run('switch-broken', { sw: 'not json at all', act: ACT });
    ok('a switch that is not a switch means off', (await page.locator('.legion-wall').count()) === 0 && apiCalls.length === 0);
    await ctx.close();
  }

  const failed = checks.filter((c) => !c.pass);
  console.log(JSON.stringify({ passed: checks.length - failed.length, failed: failed.length, checks: failed.length ? checks : undefined, console: [...msgs] }, null, 1));
  await browser.close(); server.close();
  process.exit(failed.length || msgs.size ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
