// Busy-scene draw-call probe: spawns enemies, a squad, rifts, a storm and a gunship, then samples
// several places in the world at several times of day on every tier and reports the WORST case.
// Usage: npm run build && NODE_PATH=<dir with playwright> node scripts/perf-stress.cjs [high medium low]
// Draw calls and triangles are exact; FPS under software GL is not a performance claim.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..', 'dist');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  const file = path.join(ROOT, url === '/' ? 'index.html' : url);
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

const tiers = process.argv.slice(2).length ? process.argv.slice(2) : ['high', 'medium', 'low'];
const SPOTS = [[0, 0], [60, 0], [-60, 0], [0, 60], [0, -60]];
const TIMES = [0.05, 0.5, 0.75];
const query = process.env.PROBE_QUERY || '?debug';

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const browser = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const messages = new Set();
  let page;
  const open = async () => {
    if (page) await page.close();
    page = await browser.newPage({ viewport: { width: 640, height: 360 } });
    page.on('pageerror', (e) => messages.add('PAGEERROR: ' + String(e)));
    page.on('response', (r) => { if (r.status() >= 400 && !r.url().includes('/api/')) messages.add(`HTTP ${r.status()}: ${r.url()}`); });
    page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('GL Driver Message')) messages.add(`${m.type().toUpperCase()}: ${m.text().slice(0, 200)}`); });
    await page.goto(`http://127.0.0.1:${port}/index.html${query}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__chagy && !document.getElementById('btn-start').disabled, null, { timeout: 60000 });
    await page.click('#btn-start');
    await page.waitForTimeout(2500);


  };
  const out = {};
  for (const tier of tiers) {
    await open(); // a fresh page per tier: spawned enemies and rifts must not pile up from one tier to the next
    await page.evaluate((t) => { const g = window.__chagy.game; g.fpsChecks = 99; g.applyQuality(t); }, tier);
    if (process.env.SEED) await page.evaluate((s) => { window.__seed = s; }, Number(process.env.SEED));
    await page.evaluate(async () => {
      const c = window.__chagy, g = c.game;
      const fr = () => new Promise((r) => requestAnimationFrame(r));
      g.p.hp = 99999;
      // SEED makes the busy scene the same every run (so two builds can be compared); without it the placement is random
      let sd = Number(window.__seed) || 0;
      const rnd = sd ? () => { sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0; return sd / 4294967296; } : Math.random;
      for (const k of ['scrapper', 'drone', 'brute', 'trooper', 'sentinel', 'tracker', 'scrapper', 'drone']) c.spawn(k, (rnd() - 0.5) * 16, -6 - rnd() * 10);
      for (const v of ['prime', 'rookie', 'hacker', 'brawler']) c.joinSquad(v, 3, 2);
      for (let i = 0; i < 3; i++) c.spawnRift(g.p.x + (i - 1) * 7, g.p.z - 8, true);
      c.storm('peak');
      c.fire();
      for (let i = 0; i < 20; i++) await fr();
    });
    const worst = { calls: 0, spike: 0, triangles: 0, at: null };
    for (const t of TIMES) {
      for (const [x, z] of SPOTS) {
        const r = await page.evaluate(async ([t, x, z]) => {
          const c = window.__chagy, g = c.game;
          const fr = () => new Promise((r) => requestAnimationFrame(r));
          g.p.hp = 99999;
          c.setTime(t); c.teleport(x, z);
          // settle: a time jump rebuilds the sky environment (PMREM), whose passes show up as one-off spikes
          for (let i = 0; i < 6; i++) await fr();
          const info = g.gr.renderer.info;
          info.autoReset = false;
          const cs = [], ts = [];
          for (let i = 0; i < 8; i++) { info.reset(); await fr(); cs.push(info.render.calls); ts.push(info.render.triangles); }
          info.autoReset = true;
          const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
          return { calls: med(cs), spike: Math.max(...cs), tris: med(ts) };
        }, [t, x, z]);
        if (process.env.VERBOSE) console.error(tier, t, x, z, r.calls, r.spike, r.tris);
        if (r.calls > worst.calls) { worst.calls = r.calls; worst.at = { time: t, x, z }; }
        worst.triangles = Math.max(worst.triangles, r.tris);
        worst.spike = Math.max(worst.spike, r.spike);
      }
    }
    out[tier] = worst;
  }
  console.log(JSON.stringify({ worstCase: out, consoleMessages: [...messages] }, null, 2));
  await browser.close();
  server.close();
})().catch((e) => { console.error(e); process.exit(1); });
