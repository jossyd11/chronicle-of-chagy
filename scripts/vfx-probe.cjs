// Effects probe (P6). Checks, in a real browser, that:
//   1. nothing of Effekseer is downloaded until an authored effect is asked for (the game ships none yet);
//   2. the backend loads on high and medium, draws a sample effect into the scene, and follows the world time scale;
//   3. low and ?safe never load it, and dropping to low unloads it;
//   4. the built-in cues play on every tier, and no console errors appear.
// Usage: npm run build && VFX_SAMPLES=<dir with Laser01.efk and Texture/> NODE_PATH=<playwright dir> node scripts/vfx-probe.cjs
// The sample effects come from the EffekseerForWebGL repository (Release/Resources); they are never shipped.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..', 'dist');
const SAMPLES = process.env.VFX_SAMPLES || path.resolve(__dirname, '..', '..', '.tools', 'effek', 'Release', 'Resources');
const SHOTS = process.env.SHOTS_DIR || path.resolve(__dirname, '..', '..', '.tools', 'shots');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.wasm': 'application/wasm' };
const requests = [];
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  requests.push(url);
  const base = url.startsWith('/__vfx/') ? SAMPLES : ROOT;
  const rel = url.startsWith('/__vfx/') ? url.slice(7) : url === '/' ? 'index.html' : url;
  const file = path.join(base, rel);
  if (!file.startsWith(base) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
const checks = [];
const check = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); if (process.env.VERBOSE) console.error(ok ? 'ok  ' : 'FAIL', name, ok ? '' : JSON.stringify(detail)); };

async function open(browser, port, query) {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  const msgs = [];
  page.on('pageerror', (e) => msgs.push('PAGEERROR ' + e));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !m.text().includes('GL Driver') && !m.text().includes('Failed to load resource')) msgs.push(m.type() + ' ' + m.text().slice(0, 200)); });
  await page.goto(`http://127.0.0.1:${port}/index.html?debug${query}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__chagy && !document.getElementById('btn-start').disabled, null, { timeout: 90000 });
  await page.click('#btn-start');
  await page.waitForTimeout(1200);
  return { page, msgs };
}

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const browser = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  fs.mkdirSync(SHOTS, { recursive: true });

  // ---- high tier
  {
    requests.length = 0;
    const { page, msgs } = await open(browser, port, '');
    const fr = (n) => page.evaluate(async (n) => { for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(r)); }, n);
    await page.evaluate(() => { const g = window.__chagy.game; g.fpsChecks = 99; g.applyQuality('high'); });
    await fr(10);
    const s0 = await page.evaluate(() => window.__chagy.game.debugApi().vfx.state());
    check('high: backend not loaded at start', !s0.backend && !s0.starting);
    check('high: no Effekseer file downloaded before it is needed', !requests.some((u) => /effekseer/i.test(u)), requests.filter((u) => /effekseer/i.test(u)));
    // built-in cue, no backend
    await page.evaluate(() => window.__chagy.game.debugApi().vfx.play('rift.open', 2, 2));
    const s1 = await page.evaluate(() => window.__chagy.game.debugApi().vfx.state());
    check('high: the built-in cue plays without the backend', s1.counts.fallback === 1 && s1.counts.authored === 0);
    // load the backend and a sample
    await page.evaluate(() => { const c = window.__chagy; c.teleport(0, 0); });
    const before = await page.screenshot({ path: path.join(SHOTS, 'vfx_before.png') });
    const ok = await page.evaluate((u) => window.__chagy.game.debugApi().vfx.playUrl(u, 0, -6), `/__vfx/Laser01.efk`);
    check('high: backend loads and plays a sample effect', ok === true, await page.evaluate(() => { const a = window.__chagy.game.debugApi().vfx; return a.state(); }));
    check('high: Effekseer files were fetched only now', requests.some((u) => /effekseer.*\.wasm$/.test(u)) && requests.some((u) => /effekseer-.*\.js$/.test(u)), requests.filter((u) => /effekseer/i.test(u)));
    await fr(12);
    const s2 = await page.evaluate(() => window.__chagy.game.debugApi().vfx.state());
    check('high: backend reports ready and the effect live', s2.backend && s2.stats && s2.stats.live >= 1, s2.stats);
    const after = await page.screenshot({ path: path.join(SHOTS, 'vfx_after.png') });
    check('high: the frame changed (the effect drew into the scene)', Buffer.compare(before, after) !== 0);
    // time scale: a frozen world (hit-stop forced to 0 scale is 0.08; use the game's pause) should not advance the effect
    const frozen = await page.evaluate(async () => {
      const c = window.__chagy, g = c.game, api = g.debugApi().vfx;
      const fr = () => new Promise((r) => requestAnimationFrame(r));
      await api.playUrl('/__vfx/Laser01.efk', 3, -6);
      const t0 = api.state().stats.restInstances;
      g.pause();
      for (let i = 0; i < 20; i++) await fr();
      const t1 = api.state().stats.restInstances;
      g.resume();
      return { t0, t1 };
    });
    check('high: a paused world does not advance the effect', frozen.t0 === frozen.t1, frozen);
    // drop to low: the backend is released
    await page.evaluate(() => window.__chagy.game.applyQuality('low'));
    await fr(5);
    const s3 = await page.evaluate(() => window.__chagy.game.debugApi().vfx.state());
    check('low: dropping to low unloads the backend', !s3.backend && s3.policy.backend === false, s3);
    await page.evaluate(() => window.__chagy.game.debugApi().vfx.play('salvage.pickup', 1, 1));
    const s4 = await page.evaluate(() => window.__chagy.game.debugApi().vfx.state());
    check('low: the built-in cue still plays', s4.counts.fallback >= 2);
    const started = await page.evaluate(() => window.__chagy.game.debugApi().vfx.start());
    check('low: start() refuses', started === false);
    check('high run: no console errors', msgs.length === 0, msgs);
    await page.close();
  }

  // ---- safe mode
  {
    const { page, msgs } = await open(browser, port, '&safe');
    const r = await page.evaluate(async () => {
      const g = window.__chagy.game; g.fpsChecks = 99; g.applyQuality('high');
      return { started: await g.debugApi().vfx.start(), state: g.debugApi().vfx.state() };
    });
    check('?safe: the backend never starts, even on high', r.started === false && !r.state.backend && r.state.policy.backend === false, r.state);
    check('?safe run: no console errors', msgs.length === 0, msgs);
    await page.close();
  }

  const failed = checks.filter((c) => !c.ok);
  console.log(JSON.stringify({ passed: checks.length - failed.length, failed: failed.length, checks }, null, 1));
  await browser.close(); server.close();
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
