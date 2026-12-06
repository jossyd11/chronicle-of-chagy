// Headless perf probe: serves dist/, plays the game, and reports FPS, draw calls and triangles
// per quality tier. Usage: npm run build && node scripts/perf-probe.cjs
// NOTE: headless Chromium renders in software (SwiftShader), so FPS here is a lower bound for
// relative comparisons only. Draw calls and triangle counts are exact and hardware independent.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..', 'dist');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  const file = path.join(ROOT, url === '/' ? 'index.html' : url);
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

const tiers = process.argv.slice(2).length ? process.argv.slice(2) : ['high', 'low'];

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const browser = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const messages = [];
  page.on('pageerror', (e) => messages.push('PAGEERROR: ' + String(e)));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') messages.push(`${m.type().toUpperCase()}: ${m.text().slice(0, 240)}`); });
  await page.goto(`http://127.0.0.1:${port}/index.html?debug`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__chagy && !document.getElementById('btn-start').disabled, null, { timeout: 60000 });
  await page.click('#btn-start');
  await page.waitForTimeout(2500);

  const results = {};
  for (const tier of tiers) {
    await page.evaluate((t) => window.__chagy.game.applyQuality(t), tier);
    // RIFTS=n opens n rifts (the game allows 3) in front of CHAGY before measuring
    const rifts = Math.min(3, +(process.env.RIFTS || 0));
    if (rifts) {
      await page.evaluate((n) => {
        const g = window.__chagy.game;
        g.riftT = 1e9;
        for (const r of g.rifts) { g.gr.scene.remove(r.group); r.dispose(); }
        g.rifts.length = 0;
        for (let i = 0; i < 200 && g.rifts.length < n; i++) g.spawnRift();
        g.rifts.forEach((r, i) => {
          r.x = g.p.x + (i - 1) * 7; r.z = g.p.z - 8;
          r.group.position.set(r.x, 0, r.z); r.group.userData.gOut = undefined;
        });
      }, rifts);
    }
    await page.waitForTimeout(1500);
    if (rifts) results[`${tier}+rifts`] = await page.evaluate(() => window.__chagy.game.rifts.length);
    results[tier] = await page.evaluate(async () => {
      const gr = window.__chagy.game.gr;
      const info = gr.renderer.info;
      info.autoReset = false;
      const frames = [];
      let last = performance.now();
      const t0 = last;
      let calls = 0, tris = 0, n = 0;
      while (performance.now() - t0 < 4000) {
        info.reset();
        await new Promise((r) => requestAnimationFrame(r));
        const now = performance.now();
        frames.push(now - last);
        last = now;
        calls = Math.max(calls, info.render.calls);
        tris = Math.max(tris, info.render.triangles);
        n++;
      }
      info.autoReset = true;
      const avg = frames.reduce((a, b) => a + b, 0) / frames.length;
      return { fps: +(1000 / avg).toFixed(1), calls, triangles: tris, geometries: info.memory.geometries, textures: info.memory.textures, frames: n };
    });
  }
  console.log(JSON.stringify({ results, consoleMessages: messages }, null, 2));
  await browser.close();
  server.close();
})().catch((e) => { console.log('FAILED', e); server.close(); process.exit(1); });
