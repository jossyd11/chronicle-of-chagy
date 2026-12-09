// Lighting Lab runner: serves dist/, opens ?lab in headless Chromium, shoots every configuration,
// measures, and compares with the golden images in docs/media/lab/golden.
//   npm run build && NODE_PATH=<playwright dir> node scripts/lab-check.cjs [--update] [--only=horizon,sky,shadow,layer,rig] [--out=file.json]
// --update (re)writes the golden images; a human reviews the diff before committing them.
// Software GL (SwiftShader): good for composition, not for frame rate. Goldens are only comparable
// with goldens made by the same Chromium build, so regenerate them if the runner changes.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..', 'dist');
const GOLD = path.resolve(__dirname, '..', 'docs', 'media', 'lab', 'golden');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml' };

/** Pass thresholds. Display-space luma is 0..1. */
const LIMITS = { horizonStep: +(process.env.HORIZON_MAX || 0.07), bandRun: 1.6, golden: 0.035, goldenRandomWeather: 0.12, goldenTerrain: 0.06, layerLeak: 0.003 };
const goldenLimit = (weather, view) => (weather === 'rain' || weather === 'storm' ? LIMITS.goldenRandomWeather : view === 'terrain' ? LIMITS.goldenTerrain : LIMITS.golden); // rain streaks and lightning are random
const TIMES = [[0, 'golden'], [0.12, 'sunset'], [0.22, 'dusk'], [0.5, 'midnight'], [0.78, 'dawn'], [0.9, 'day']];
const WEATHERS = ['clear', 'rain', 'dust', 'storm'];

const args = process.argv.slice(2);
const update = args.includes('--update');
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const safeMode = args.includes('--safe');
const outFile = (args.find((a) => a.startsWith('--out=')) || '').slice(6);
const want = (s) => !only.length ? true : only.includes(s) || ((s === 'shadowFar' || s === 'shadowFade') && only.includes('shadow'));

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
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  const consoleMsgs = new Set();
  page.on('pageerror', (e) => consoleMsgs.add('PAGEERROR: ' + e));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !m.text().includes('GL Driver') && !m.text().includes('Failed to load resource')) consoleMsgs.add(m.type() + ': ' + m.text().slice(0, 200)); });
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html?lab${safeMode ? '&safe' : ''}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__lab && !document.getElementById('btn-start').disabled, null, { timeout: 90000 });
  await page.click('#btn-start');
  await page.waitForTimeout(2500);
  fs.mkdirSync(GOLD, { recursive: true });

  if (safeMode) {
    // `?safe` must switch every optional system off, on every tier, and the frame must still render
    const bad = [];
    for (const tier of ['high', 'medium', 'low']) {
      await page.evaluate((tier) => window.__lab.capture({ time: 0.9, weather: 'clear', tier, view: 'rig' }), tier);
      const st = await page.evaluate(() => window.__lab.safeState());
      if (st.detail !== 0 || st.environment || st.cascades || st.cloud !== 0) bad.push(`${tier}: ${JSON.stringify(st)}`);
      console.log('safe', tier, JSON.stringify(st));
    }
    console.log(JSON.stringify({ fails: bad, console: [...consoleMsgs] }));
    await browser.close(); server.close();
    process.exit(bad.length || consoleMsgs.size ? 1 : 0);
  }
  const results = [];
  const shoot = async (view, tier, ti, weather, extra = {}) => {
    const [time, tname] = TIMES[ti];
    const name = `${view}-${tier}-${tname}-${weather}${extra.grainOff ? '-nograin' : ''}`;
    let r = await page.evaluate(async ([cfg, dither, grainOff]) => { window.__lab.setDither(dither); window.__lab.setGrainOff(grainOff); const o = await window.__lab.capture(cfg); return o; }, [{ time, weather, tier, view }, extra.dither !== false, !!extra.grainOff]);
    if (process.env.SHOTS_DIR) { fs.mkdirSync(process.env.SHOTS_DIR, { recursive: true }); fs.writeFileSync(path.join(process.env.SHOTS_DIR, name + (extra.dither === false ? '-nodither' : '') + '.jpg'), Buffer.from(r.jpeg.split(',')[1], 'base64')); }
    const file = path.join(GOLD, name + '.jpg');
    let golden = null;
    if (extra.golden !== false) {
      if (update) fs.writeFileSync(file, Buffer.from(r.jpeg.split(',')[1], 'base64'));
      else if (fs.existsSync(file)) {
        const g = 'data:image/jpeg;base64,' + fs.readFileSync(file).toString('base64');
        golden = await page.evaluate((g) => window.__lab.compareWith(g), g);
        // the world keeps moving (wind, clouds of dust, a late lightning flash): one retry before calling it a change
        if (golden > goldenLimit(weather, view)) {
          r = await page.evaluate(async ([cfg, dither, grainOff]) => { window.__lab.setDither(dither); window.__lab.setGrainOff(grainOff); return window.__lab.capture(cfg); }, [{ time, weather, tier, view }, extra.dither !== false, !!extra.grainOff]);
          golden = Math.min(golden, await page.evaluate((g) => window.__lab.compareWith(g), g));
        }
      } else golden = null;
    }
    const row = { name, view, tier, time: tname, weather, calls: r.calls, metrics: r.metrics, golden, dither: extra.dither !== false };
    results.push(row);
    process.stderr.write(`${name}${extra.dither === false ? ' (no dither)' : ''} ${JSON.stringify(r.metrics)}${golden !== null ? ' golden=' + golden.toFixed(4) : ''}\n`);
    return row;
  };

  if (want('horizon')) {
    for (let ti = 0; ti < 6; ti++) for (const w of WEATHERS) await shoot('horizon', 'medium', ti, w);
    for (const tier of ['high', 'low']) for (let ti = 0; ti < 6; ti++) await shoot('horizon', tier, ti, 'clear');
  }
  if (want('sky')) {
    for (let ti = 0; ti < 6; ti++) {
      await shoot('sky', 'medium', ti, 'clear', { dither: false, grainOff: true, golden: false }); // diagnostic: what 8-bit steps look like
      await shoot('sky', 'medium', ti, 'clear', { grainOff: true, golden: false }); // the finishing pass alone
      await shoot('sky', 'medium', ti, 'clear'); // the whole pipeline as shipped
    }
  }
  if (want('shadow')) for (const tier of ['high', 'medium', 'low']) for (let ti = 0; ti < 6; ti++) await shoot('shadow', tier, ti, 'clear', { golden: false });
  if (want('shadowFar')) for (let ti = 0; ti < 6; ti++) await shoot('shadowFar', 'high', ti, 'clear', { golden: false });
  if (want('shadowFade')) for (const ti of [0, 5]) await shoot('shadowFade', 'medium', ti, 'clear', { golden: false });
  if (want('cloud')) for (const tier of ['high', 'medium', 'low']) for (const ti of [0, 5, 3]) await shoot('cloud', tier, ti, 'clear', { golden: false });
  if (want('terrain')) for (const tier of ['high', 'medium', 'low']) for (const ti of [0, 5]) await shoot('terrain', tier, ti, 'clear', { golden: tier === 'medium' });
  if (want('canopy')) for (const ti of [0, 5]) await shoot('canopy', 'high', ti, 'clear', { golden: false });
  if (want('layer')) for (const tier of ['high', 'medium', 'low']) for (const ti of [0, 3]) await shoot('layer', tier, ti, 'clear', { golden: false });
  if (want('rig')) for (let ti = 0; ti < 6; ti++) for (const w of WEATHERS) await shoot('rig', 'medium', ti, w);
  const audit = await page.evaluate(() => window.__lab.audit());

  // verdicts
  const fails = [];
  for (const r of results) {
    const m = r.metrics;
    if (r.view === 'horizon' && m.horizonStep > LIMITS.horizonStep) fails.push(`${r.name}: horizon step ${m.horizonStep.toFixed(3)} > ${LIMITS.horizonStep}`);
    if (r.view === 'sky' && r.dither && m.bandRun > LIMITS.bandRun) fails.push(`${r.name}: band run ${m.bandRun.toFixed(1)} > ${LIMITS.bandRun}`);
    if ((r.view === 'shadow' || r.view === 'shadowFar') && m.shadow && !m.shadow.skipped && !m.shadow.ok) fails.push(`${r.name}: shadow inside ${m.shadow.ratioAlong.toFixed(2)} (want < 0.96), lit-spot deviation ${m.shadow.ratioOpposite.toFixed(2)} (want < 0.06)`);
    if (r.view === 'terrain' && m.terrain && !m.terrain.ok) fails.push(`${r.name}: terrain detail colour ratio ${m.terrain.ratio.toFixed(3)} (want 0.92 to 1.08), contrast ${m.terrain.contrast.toFixed(3)} (want > 1.03)`);
    if (r.view === 'canopy' && m.canopy && !m.canopy.ok) fails.push(`${r.name}: canopy shadow ratio ${m.canopy.ratio.toFixed(3)} (want < 0.97)`);
    if (r.view === 'cloud' && m.cloud && !m.cloud.ok) fails.push(`${r.name}: cloud shadow ratio ${m.cloud.ratio.toFixed(3)} (day wants 0.6 to 0.985, night wants none)`);
    if (r.view === 'shadow' && m.blob && !m.blob.ok) fails.push(`${r.name}: decal ratio ${m.blob.ratio.toFixed(2)} (${m.blob.expected ? 'want < 0.9' : 'want no decals'})`);
    if (r.view === 'shadowFade' && m.fade && !m.fade.ok) fails.push(`${r.name}: shadow fade ratios ${m.fade.ratios.map((x) => x.toFixed(2)).join(' ')} at ${m.fade.distances.join(' ')} m`);
    if (r.view === 'layer' && !(m.layerLeak <= LIMITS.layerLeak)) fails.push(`${r.name}: layer leak ${m.layerLeak}`);
    if (r.golden !== null && r.golden > goldenLimit(r.weather, r.view)) fails.push(`${r.name}: golden diff ${r.golden.toFixed(4)} > ${goldenLimit(r.weather, r.view)}`);
  }
  for (const t of TIMES.map((x) => x[1])) { const off = results.find((r) => r.view === 'sky' && r.time === t && !r.dither); const on = results.find((r) => r.view === 'sky' && r.time === t && r.dither && r.name.endsWith('-nograin')); if (off && on && !(on.metrics.bandRun * 1.5 <= off.metrics.bandRun)) fails.push(`sky ${t}: dither did not shorten the bands (${off.metrics.bandRun.toFixed(2)} -> ${on.metrics.bandRun.toFixed(2)})`); }
  if (audit.offTable.length) fails.push(`renderOrder values outside docs/LAYERS.md: ${[...new Set(audit.offTable)].join(', ')}`);
  if (audit.additiveWritesDepth.length) fails.push(`additive materials writing depth: ${[...new Set(audit.additiveWritesDepth)].join(', ')}`);
  const report = { limits: LIMITS, updated: update, fails, audit, console: [...consoleMsgs], results };
  if (outFile) fs.writeFileSync(outFile, JSON.stringify(report, null, 1));
  console.log(JSON.stringify({ fails, audit: { total: audit.total, additiveWritesDepth: [...new Set(audit.additiveWritesDepth)], transparentWritesDepth: [...new Set(audit.transparentWritesDepth)], renderOrders: audit.renderOrders, layers: audit.layers, offTable: audit.offTable }, console: [...consoleMsgs], shots: results.length }, null, 1));
  await browser.close(); server.close();
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
