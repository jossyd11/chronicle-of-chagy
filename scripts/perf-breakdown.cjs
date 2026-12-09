// Draw-call breakdown for the busy scene: calls per renderer.render() pass, and visible objects by name.
// Usage: NODE_PATH=<playwright dir> node scripts/perf-breakdown.cjs <tier> [x z time]
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..', 'dist');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  const file = path.join(ROOT, url === '/' ? 'index.html' : url);
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
const [tier = 'medium', x = '0', z = '-60', t = '0.05'] = process.argv.slice(2);
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html?debug`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__chagy && !document.getElementById('btn-start').disabled, null, { timeout: 60000 });
  await page.click('#btn-start');
  await page.waitForTimeout(2500);
  const res = await page.evaluate(async ([tier, x, z, t]) => {
    const c = window.__chagy, g = c.game, fr = () => new Promise((r) => requestAnimationFrame(r));
    g.fpsChecks = 99; g.applyQuality(tier); g.p.hp = 99999;
    for (const k of ['scrapper', 'drone', 'brute', 'trooper', 'sentinel', 'tracker', 'scrapper', 'drone']) c.spawn(k, (Math.random() - 0.5) * 16, -6 - Math.random() * 10);
    for (const v of ['prime', 'rookie', 'hacker', 'brawler']) c.joinSquad(v, 3, 2);
    for (let i = 0; i < 3; i++) c.spawnRift(g.p.x + (i - 1) * 7, g.p.z - 8, true);
    c.storm('peak'); c.fire();
    for (let i = 0; i < 20; i++) await fr();
    for (const [sx, sz] of [[0,0],[60,0],[-60,0],[0,60]]) { c.setTime(0.05); c.teleport(sx, sz); for (let i = 0; i < 6; i++) await fr(); }
    c.setTime(+t); c.teleport(+x, +z);
    for (let i = 0; i < 12; i++) await fr();
    const r = g.gr.renderer, info = r.info, scene = g.gr.scene || g.scene;
    const orig = r.render.bind(r);
    let cur = [];
    r.render = (s, cam) => { const b = info.render.calls; orig(s, cam); cur.push({ calls: info.render.calls - b, scene: s === scene ? 'main' : s.type }); };
    info.autoReset = false;
    let worst = { total: 0, passes: [] }; const frames = [];
    for (let i = 0; i < 60; i++) {
      info.reset(); cur = []; await fr();
      const total = info.render.calls; frames.push(total);
      if (total > worst.total) worst = { total, passes: cur };
    }
    r.render = orig; info.autoReset = true;
    const passes = worst.passes;
    // group visible drawables
    const groups = {};
    const sc = scene;
    const walk = (o, top) => {
      if (!o.visible) return;
      const name = top || o.name || o.type;
      if (o.isMesh || o.isPoints || o.isLine || o.isSprite) {
        const key = (top || '') + '|' + (o.isInstancedMesh ? 'inst' : o.type) + '|' + (o.material && (o.material.name || o.material.type));
        const gk = groups[key] ||= { n: 0, castShadow: 0, tris: 0 };
        gk.n++; if (o.castShadow) gk.castShadow++;
        const gm = o.geometry; if (gm) gk.tris += (gm.index ? gm.index.count : (gm.attributes.position?.count || 0)) / 3 * (o.isInstancedMesh ? o.count : 1);
      }
      for (const ch of o.children) walk(ch, top || (o.parent === sc ? (o.name || o.type) : null));
    };
    walk(sc, null);
    const top = Object.entries(groups).sort((a, b) => b[1].n - a[1].n).slice(0, 40).map(([k, v]) => `${v.n}\tshadowCasters=${v.castShadow}\ttris=${Math.round(v.tris)}\t${k}`);
    return { frames: frames.join(','), passes, top, lights: sc.children.filter((o) => o.isLight).map((o) => o.type + (o.castShadow ? ':shadow' : '')) };
  }, [tier, x, z, t]);
  console.log('frames', JSON.stringify(res.frames));
  console.log(JSON.stringify(res.passes), '\nlights', res.lights.join(','), '\n' + res.top.join('\n'));
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
