// Phase 0 evidence (not part of the tool). Usage: npm run build (repo root), then
// npm i playwright pngjs && npx playwright install chromium && node determinism-probe.cjs
// then node pixel-diff.cjs run0.png run1.png. Env: FRAMES (default 60), DIST, OUT.
// Phase 0 probe: can the game be driven with virtual time and reproduce identical pixels?
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { chromium } = require('playwright');
const ROOT = process.env.DIST || path.resolve(__dirname, '../../../../dist');
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const f = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': T[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
const INIT = `(() => {
  const nativeRaf = window.requestAnimationFrame.bind(window);
  const nativePerf = performance.now.bind(performance), nativeDate = Date.now.bind(Date);
  const st = window.__vt = { manual: true, t: 0, base: 0, queue: [], seed: 1, calls: 0, pend: false };
  let id = 0;
  const flush = (ts) => { st.pend = false; if (st.manual) return; const q = st.queue; st.queue = []; for (const [, cb] of q) cb(ts); };
  window.requestAnimationFrame = (cb) => { const i = ++id; st.queue.push([i, cb]); if (!st.manual && !st.pend) { st.pend = true; nativeRaf(flush); } return i; };
  window.cancelAnimationFrame = (i) => { st.queue = st.queue.filter(q => q[0] !== i); };
  const nST = window.setTimeout.bind(window), nCT = window.clearTimeout.bind(window);
  st.timers = []; let tid = 1e6;
  window.setTimeout = (fn, ms = 0, ...a) => { const i = ++tid; st.timers.push({ i, at: st.t + Math.max(0, +ms || 0), fn, a, every: 0 }); return i; };
  window.setInterval = (fn, ms = 0, ...a) => { const i = ++tid; const e = Math.max(1, +ms || 0); st.timers.push({ i, at: st.t + e, fn, a, every: e }); return i; };
  window.clearTimeout = window.clearInterval = (i) => { st.timers = st.timers.filter(x => x.i !== i); };
  const runTimers = () => { for (let guard = 0; guard < 1000; guard++) { st.timers.sort((x, y) => x.at - y.at || x.i - y.i); const t = st.timers[0]; if (!t || t.at > st.t) return; if (t.every) t.at += t.every; else st.timers.shift(); try { typeof t.fn === 'function' ? t.fn(...t.a) : 0; } catch (e) { console.error(e); } } };
  performance.now = () => st.manual ? st.t : nativePerf();
  Date.now = () => st.manual ? st.base + st.t : nativeDate();
  const mul = () => { st.seed = (st.seed + 0x6d2b79f5) >>> 0; let t = st.seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  Math.random = () => { st.calls++; return mul(); };
  st.base = Date.UTC(2026, 11, 10); window.__freeze = (seed) => { st.seed = seed; st.calls = 0; };
  window.__step = (n, dt) => { for (let k = 0; k < n; k++) { st.t += dt; runTimers(); const q = st.queue; st.queue = []; for (const [, cb] of q) cb(st.t); } return st.calls; };
})();`;
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const browser = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--disable-features=GpuWatchdog'] });
  const hashes = [], info = [];
  const FRAMES = +(process.env.FRAMES || 60);
  for (let run = 0; run < 2; run++) {
    const ctx = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const errs = [];
    page.on('crash', () => console.log('PAGE CRASH')); page.on('console', m => { if (m.type()==='error') console.log('console.error', m.text().slice(0,200)); }); page.on('pageerror', e => errs.push(String(e)));
    await page.addInitScript(INIT);
    await page.goto(`http://127.0.0.1:${port}/index.html?debug&nosw`, { waitUntil: 'domcontentloaded' });
    for (let i = 0; i < 2000; i++) { const ok = await page.evaluate(() => { window.__step(1, 1000/60); return !!(window.__chagy && !document.getElementById('btn-start').disabled); }); if (ok) break; await page.waitForTimeout(20); }
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => document.getElementById('btn-start').click());
    for (let i = 0; i < 120; i++) { await page.evaluate(() => window.__step(1, 1000/60)); await page.waitForTimeout(15); }
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => { const c = window.__chagy; c.stormSeed(7); c.setTime(0.35); c.game.rng.reseed(1234); });
    await page.evaluate((s) => window.__freeze(s), 42);
    const t0 = Date.now();
    let calls = 0; for (let f = 0; f < FRAMES - 1; f++) { calls = await page.evaluate(() => window.__step(1, 1000 / 60)); }
    const url = await page.evaluate(() => { window.__step(1, 1000 / 60); return document.querySelector('canvas').toDataURL('image/png'); });
    const ms = Date.now() - t0;
    const png = Buffer.from(url.split(',')[1], 'base64');
    fs.writeFileSync(path.join(process.env.OUT || '.', `run${run}.png`), png);
    hashes.push(crypto.createHash('sha256').update(png).digest('hex').slice(0, 16));
    info.push({ run, mathRandomCallsDuringStep: calls, msForFrames: ms, msPerFrame: +(ms / FRAMES).toFixed(0), errs });
    await ctx.close();
  }
  console.log(JSON.stringify({ hashes, identical: hashes[0] === hashes[1], info }, null, 2));
  await browser.close(); server.close();
})();
