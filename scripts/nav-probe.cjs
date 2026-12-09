// Navigation probe: puts a hunting scrapper on the far side of a building from CHAGY and measures how close it gets
// in 12 seconds with navigation off and on. Usage: npm run build && NODE_PATH=<playwright dir> node scripts/nav-probe.cjs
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
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
  const msgs = new Set();
  page.on('pageerror', (e) => msgs.add('PAGEERROR ' + e));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !m.text().includes('GL Driver') && !m.text().includes('Failed to load resource')) msgs.add(m.type() + ' ' + m.text().slice(0, 200)); });
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html?debug${process.env.SAFE ? '&safe' : ''}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__chagy && !document.getElementById('btn-start').disabled, null, { timeout: 90000 });
  await page.click('#btn-start');
  await page.waitForTimeout(1500);
  const tier = process.env.TIER || 'medium';
  const out = [];
  // wait for the grid (and the mesh on high and medium)
  await page.evaluate(async (tier) => {
    const c = window.__chagy, g = c.game;
    g.fpsChecks = 99; g.applyQuality(tier);
    for (let i = 0; i < 400; i++) { await new Promise((r) => requestAnimationFrame(r)); if (c.nav().kind === (tier === 'low' ? 'grid' : 'navmesh')) break; }
  }, tier);
  const nav = await page.evaluate(() => window.__chagy.nav());
  for (const on of [false, true]) {
    const r = await page.evaluate(async (on) => {
      const c = window.__chagy, g = c.game, fr = () => new Promise((r) => requestAnimationFrame(r));
      c.navEnable(on);
      c.clearEnemies();
      // the widest building, so there is real detour to make
      const b = c.buildings().sort((a, z) => (z.hw + z.hd) - (a.hw + a.hd))[0];
      const px = b.x + b.hw + 5, pz = b.z;
      g.p.hp = 99999;
      c.teleport(px, pz);
      for (let i = 0; i < 5; i++) await fr();
      const sx = b.x - b.hw - 5;
      c.spawn('scrapper', sx - px, 0 - 0, 'hunt');
      const e0 = g.enemies[g.enemies.length - 1]; e0.x = sx; e0.z = b.z; e0.mode = 'hunt';
      const start = Math.hypot(e0.x - px, e0.z - pz);
      let best = start;
      for (let f = 0; f < 420 && !e0.dead; f++) { await fr(); g.p.x = px; g.p.z = pz; best = Math.min(best, Math.hypot(e0.x - px, e0.z - pz)); if (best < 3.5) break; }
      const frames = best < 3.5 ? 1 : 0;
      return { building: [b.x, b.z, b.hw, b.hd].map((v) => +v.toFixed(1)), start: +start.toFixed(1), closest: +best.toFixed(1), arrived: best < 3.5 && frames === 1 };
    }, on);
    out.push({ navigation: on ? 'on' : 'off', ...r });
  }
  console.log(JSON.stringify({ tier, navigator: nav, runs: out, console: [...msgs] }, null, 1));
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
