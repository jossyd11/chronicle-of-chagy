// What each shadow cascade draws on the high tier, in the busy scene of perf-stress: draw calls and triangles per cascade, and the
// far cascade's share by object size. Usage: npm run build && NODE_PATH=<playwright dir> node scripts/shadow-breakdown.cjs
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
const SPOTS = process.env.SPOTS ? JSON.parse(process.env.SPOTS) : [[0, 0], [60, 0], [0, 60]];
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html?debug${process.env.EXTRA || ''}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__chagy && !document.getElementById('btn-start').disabled, null, { timeout: 60000 });
  await page.click('#btn-start');
  await page.waitForTimeout(2500);
  const res = await page.evaluate(async (SPOTS) => {
    const c = window.__chagy, g = c.game, fr = () => new Promise((r) => requestAnimationFrame(r));
    g.fpsChecks = 99; g.applyQuality('high'); g.p.hp = 99999;
    for (const k of ['scrapper', 'drone', 'brute', 'trooper', 'sentinel', 'tracker', 'scrapper', 'drone']) c.spawn(k, (Math.random() - 0.5) * 16, -6 - Math.random() * 10);
    for (const v of ['prime', 'rookie', 'hacker', 'brawler']) c.joinSquad(v, 3, 2);
    for (let i = 0; i < 3; i++) c.spawnRift(g.p.x + (i - 1) * 7, g.p.z - 8, true);
    c.storm('peak'); c.fire();
    for (let i = 0; i < 20; i++) await fr();
    const sh = g.stage.csm.shadow;
    const f0 = sh.getFrustum(0), f1 = sh.getFrustum(1);
    const Mesh = g.gr.scene.children.find((o) => o.isMesh).constructor;
    let M = Mesh; while (M && !Object.prototype.hasOwnProperty.call(M.prototype, 'intersectsFrustum')) M = Object.getPrototypeOf(M);
    const orig = M.prototype.intersectsFrustum;
    let rec = null;
    M.prototype.intersectsFrustum = function (f) {
      const r = orig.call(this, f);
      if (r && rec && this.castShadow && (f === f0 || f === f1)) {
        const geo = this.geometry; const n = this.isInstancedMesh ? this.count : 1;
        const tris = ((geo.index ? geo.index.count : geo.attributes.position.count) / 3) * n;
        const bs = this.isInstancedMesh ? (this.boundingSphere || null) : (geo.boundingSphere || (geo.computeBoundingSphere(), geo.boundingSphere));
        const radius = bs ? bs.radius * this.matrixWorld.getMaxScaleOnAxis() : -1;
        if (!geo.boundingSphere) geo.computeBoundingSphere();
        const one = geo.boundingSphere.radius * this.matrixWorld.getMaxScaleOnAxis();
        const mats = Array.isArray(this.material) ? this.material.length : 1;
        const chain = []; for (let o = this.parent; o && chain.length < 4; o = o.parent) chain.push(o.name || o.type);
        const wp = this.matrixWorld.elements;
        rec.push({ one, count: n, chain: chain.join('<'), pos: [Math.round(wp[12]), Math.round(wp[13]), Math.round(wp[14])], mat: (Array.isArray(this.material) ? this.material[0] : this.material).type, c: f === f0 ? 0 : 1, name: this.name || this.parent?.name || this.geometry.type, inst: this.isInstancedMesh, skinned: !!this.isSkinnedMesh, tris, radius, calls: mats });
      }
      return r;
    };
    const out = [];
    for (const [x, z] of SPOTS) {
      c.setTime(0.05); c.teleport(x, z);
      for (let i = 0; i < 8; i++) await fr();
      rec = [];
      await fr();
      const r = rec; rec = null;
      const sum = (c, pred = () => true) => { const a = r.filter((e) => e.c === c && pred(e)); return { calls: a.reduce((s, e) => s + e.calls, 0), tris: Math.round(a.reduce((s, e) => s + e.tris, 0)) }; };
      const byName = {};
      for (const e of r.filter((e) => e.c === 1)) { const k = `${e.name}${e.inst ? ' (instanced)' : ''}${e.skinned ? ' (skinned)' : ''} ${e.inst ? e.tris : ''}`; const b = byName[k] || (byName[k] = { calls: 0, tris: 0, radius: +e.radius.toFixed(1), one: +e.one.toFixed(1), count: e.count }); b.calls += e.calls; b.tris += Math.round(e.tris); }
      const top = Object.entries(byName).sort((a, b) => b[1].tris - a[1].tris).slice(0, 40);
      const bucket = (lo, hi) => sum(1, (e) => e.radius >= lo && e.radius < hi);
      const odd = r.filter((e) => e.c === 1 && !e.inst && !e.skinned && e.name === 'BufferGeometry').slice(0, 20).map((e) => ({ chain: e.chain, pos: e.pos, mat: e.mat, tris: e.tris, radius: +e.radius.toFixed(1) }));
      out.push({ odd, at: [x, z], near: sum(0), far: sum(1), farBySize: { 'unknown': bucket(-2, 0), 'r<1.5': bucket(0, 1.5), '1.5-4': bucket(1.5, 4), '4-12': bucket(4, 12), '>=12': bucket(12, 1e9) }, topFar: top });
    }
    M.prototype.intersectsFrustum = orig;
    return out;
  }, SPOTS);
  console.log(JSON.stringify(res, null, 1));
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
