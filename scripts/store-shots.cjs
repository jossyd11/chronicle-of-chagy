// Solana dApp Store listing images from the real game: 1920 × 1080 landscape screenshots, the
// 1200 × 600 banner and the 512 × 512 icon (no transparency), into docs/dapp-store/.
// Usage: npm run build && NODE_PATH=<dir with playwright> node scripts/store-shots.cjs
// Headless Chromium renders WebGL in software (SwiftShader): slow, but the stills are exact.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..', 'dist');
const OUT = path.resolve(__dirname, '..', 'docs', 'dapp-store');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.ktx2': 'image/ktx2' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  const file = path.join(ROOT, url === '/' ? 'index.html' : url);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

const W = 1920;
const H = 1080;
const only = process.argv.slice(2);

/** Each shot: what to do after the run starts (or on the title screen), then a still. */
const SHOTS = [
  { name: '1-title', title: true },
  { name: '2-combat', setup: async (p) => p.evaluate(() => { const c = window.__chagy; c.setTime(0.32); c.setTier(3); for (let i = 0; i < 4; i++) c.spawn('drone', (i - 1.5) * 4, -9 - i); }), wait: 2600 },
  { name: '3-rifts', setup: async (p) => p.evaluate(async () => { const c = window.__chagy, g = c.game; c.setTime(0.78); c.clearRifts(); for (let i = 0; i < 3; i++) c.spawnRift(g.p.x + (i - 1) * 7, g.p.z - 9, true); const fr = () => new Promise((r) => requestAnimationFrame(r)); for (let i = 0; i < 400 && g.rifts.some((r) => r.strength < 1); i++) await fr(); }), wait: 1500 },
  { name: '5-ride', setup: async (p) => p.evaluate(() => { const c = window.__chagy; c.setTime(0.4); c.enter(0); }), wait: 3000 },
  { name: '6-streamer', kick: true, setup: async (p) => p.evaluate(() => { const c = window.__chagy; c.setTime(0.3); c.setTier(2); for (let i = 0; i < 3; i++) c.spawn('drone', (i - 1) * 5, -11); }), wait: 9000 },
];

async function shoot(browser, port, s) {
  // a phone: touch controls on screen, as players of the app see the game
  const page = await browser.newPage({ viewport: { width: W / 2, height: H / 2 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  page.setDefaultTimeout(240000);
  page.on('pageerror', (e) => console.warn(`[${s.name}] ${e}`));
  await page.addInitScript(() => {
    // a returning player's settings: high graphics, past the first-run hints
    try { localStorage.setItem('chagy.quality', 'high'); } catch { /* storage off */ }
  });
  await page.goto(`http://127.0.0.1:${port}/index.html?debug${s.kick ? '&kicksim&kickpoll=3' : ''}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__chagy && !document.getElementById('btn-start').disabled, null, { timeout: 120000 });
  await page.evaluate(() => window.__chagy.game.applyQuality('high'));
  if (!s.title) {
    if (s.kick) {
      // connect the simulated Kick channel in the Streamer Mode window, then close it and play
      const ok = await page.evaluate(async () => {
        for (let i = 0; i < 100; i++) {
          const b = document.querySelector('#kick-panel .kick-connect');
          if (b) { b.click(); return true; }
          await new Promise((r) => setTimeout(r, 300));
        }
        return false;
      });
      if (!ok) console.warn('Kick sim connect button not found');
      await page.waitForTimeout(1500);
    }
    await page.evaluate(() => document.getElementById('btn-start').click());
    await page.waitForTimeout(2500);
    if (s.kick) await page.evaluate(() => { const b = document.querySelector('#kick-panel .kick-close, #kick-panel [data-close]'); if (b) b.click(); else document.getElementById('kick-panel')?.remove(); });
    await page.evaluate(() => document.querySelectorAll('.hint, .tutorial, .toast').forEach((e) => e.remove()));
    await s.setup(page);
  } else {
    await page.waitForTimeout(4000);
  }
  await page.waitForTimeout(s.wait ?? 0);
  // the ?debug FPS readout is for testing, not for the store
  await page.evaluate(() => document.querySelectorAll('.fps-meter, #fps-meter, [data-perf]').forEach((e) => e.remove()));
  const file = path.join(OUT, 'screenshots', `${s.name}.jpg`);
  await page.screenshot({ path: file, type: 'jpeg', quality: 90 });
  console.log(`${file} ${(fs.statSync(file).size / 1e6).toFixed(2)} MB`);
  await page.close();
}

async function banner(browser) {
  const shot = fs.readFileSync(path.join(OUT, 'screenshots', '3-rifts.jpg')).toString('base64');
  const icon = fs.readFileSync(path.join(ROOT, 'icon-512.png')).toString('base64');
  const page = await browser.newPage({ viewport: { width: 1200, height: 600 } });
  await page.setContent(`<!doctype html><html><head><link rel="stylesheet" href="data:text/css,"><style>
    html,body{margin:0;width:1200px;height:600px;overflow:hidden;background:#05070d}
    .bg{position:absolute;inset:0;background:url(data:image/jpeg;base64,${shot}) center/cover;filter:saturate(1.15)}
    .sh{position:absolute;inset:0;background:linear-gradient(90deg,rgba(5,7,13,.94) 0%,rgba(5,7,13,.7) 42%,rgba(5,7,13,0) 75%)}
    .t{position:absolute;left:70px;top:50%;transform:translateY(-50%);font-family:system-ui,sans-serif;color:#d8f6f2}
    img{width:120px;height:120px;border-radius:26px;box-shadow:0 0 40px rgba(25,227,201,.45)}
    h1{margin:22px 0 0;font-size:68px;font-weight:900;letter-spacing:.12em;text-shadow:0 0 28px rgba(25,227,201,.8),3px 0 rgba(255,59,92,.6),-3px 0 rgba(111,247,255,.6)}
    h2{margin:4px 0 0;font-size:26px;font-weight:800;letter-spacing:.5em;color:#19e3c9}
    p{margin:18px 0 0;font-size:24px;font-weight:600;color:#ffb347;letter-spacing:.04em}
  </style></head><body><div class="bg"></div><div class="sh"></div><div class="t"><img src="data:image/png;base64,${icon}"><h1>YAWA ZONE</h1><h2>GENESIS</h2><p>Chronicle of CHAGY · free action, live on Kick</p></div></body></html>`);
  await page.waitForTimeout(500);
  const file = path.join(OUT, 'banner-1200x600.jpg');
  await page.screenshot({ path: file, type: 'jpeg', quality: 92 });
  console.log(file);
  await page.close();
}

/** The store icon must be opaque: flatten the game icon onto its own dark background. */
async function icon(browser) {
  const src = fs.readFileSync(path.join(ROOT, 'icon-512.png')).toString('base64');
  const page = await browser.newPage({ viewport: { width: 512, height: 512 } });
  await page.setContent('<canvas id="c" width="512" height="512"></canvas>');
  const out = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.getElementById('c');
    const x = c.getContext('2d');
    x.fillStyle = '#05070d';
    x.fillRect(0, 0, 512, 512);
    x.drawImage(img, 0, 0, 512, 512);
    const d = x.getImageData(0, 0, 512, 512).data;
    let transparent = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] < 255) transparent++;
    return { png: c.toDataURL('image/png').split(',')[1], transparent };
  }, src);
  if (out.transparent) throw new Error('icon still has transparent pixels');
  const file = path.join(OUT, 'icon-512.png');
  fs.writeFileSync(file, Buffer.from(out.png, 'base64'));
  console.log(file);
  await page.close();
}

(async () => {
  fs.mkdirSync(path.join(OUT, 'screenshots'), { recursive: true });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const browser = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    for (const s of SHOTS) if (!only.length || only.includes(s.name)) await shoot(browser, port, s);
    if (!only.length || only.includes('banner')) await banner(browser);
    if (!only.length || only.includes('icon')) await icon(browser);
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
