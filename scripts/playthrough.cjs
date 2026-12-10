// Scripted playthrough: a fresh player's first sessions, through the real buttons where there are any, with the
// invariants a human tester would otherwise have to notice. It is a bot, not a person: it cannot judge feel.
//   Session 1 (medium): run 1 = pause and resume, a Salvage Run contract, END RUN, the reward; run 2 = AGAIN, the world
//                       is clean, the same contract pays again; the shop sells the first item; reload keeps it.
//   Session 2 (medium): the Daily Challenge: it keeps its three original contracts, pays once a day, never twice.
//   Session 3 (?safe, high): effect contracts fall back, the optional systems stay off.
//   Session 4 (low): the same fallback without ?safe.
// Usage: npm run build && NODE_PATH=<playwright dir> [SHOTS_DIR=<dir>] [VIEW=480x270] node scripts/playthrough.cjs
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
const [VW, VH] = (process.env.VIEW || '480x270').split('x').map(Number);
const checks = [];
const note = [];
const ok = (name, pass, detail) => { checks.push({ name, pass: !!pass, detail }); if (process.env.VERBOSE) console.error(pass ? 'ok  ' : 'FAIL', name, pass ? '' : JSON.stringify(detail)); };

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const browser = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const msgs = new Set();
  const requests = [];
  const open = async (ctx, query, tier) => {
    const page = await ctx.newPage();
    page.on('pageerror', (e) => msgs.add('PAGEERROR ' + e));
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !m.text().includes('GL Driver') && !m.text().includes('Failed to load resource')) msgs.add(m.type() + ' ' + m.text().slice(0, 200)); });
    page.on('request', (r) => requests.push(r.url()));
    await page.goto(`http://127.0.0.1:${port}/index.html?debug${query}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__chagy && !document.getElementById('btn-start').disabled, null, { timeout: 90000 });
    await page.evaluate((t) => { const g = window.__chagy.game; g.fpsChecks = 99; g.applyQuality(t); }, tier);
    return page;
  };
  const frames = (page, n) => page.evaluate(async (n) => { for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(r)); }, n);
  const shot = async (page, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); } };
  // END RUN through the pause menu, unless the run already ended by itself (a daily's clock)
  const endRun = async (page) => {
    if (await page.locator('#end').isHidden()) {
      await page.evaluate(() => window.__chagy.game.pause());
      await frames(page, 4);
      await page.click('#btn-endrun');
    }
    await page.waitForSelector('#end:not([hidden])', { timeout: 60000 });
  };
  const SESS = (process.env.SESSIONS || '1,2,3').split(',');
  const eco = (page) => page.evaluate(() => window.__chagy.economy());

  // a bot that plays one contract to the end the way mission-probe does (kills what spawns, walks to crates)
  const playSalvage = (page) => page.evaluate(async () => {
    const c = window.__chagy, g = c.game, fr = () => new Promise((r) => requestAnimationFrame(r));
    g.p.hp = 99999; c.clearEnemies(); c.setTier(3); c.teleport(50, 10);
    for (let i = 0; i < 10; i++) await fr();
    const started = c.mission('salvage');
    for (let i = 0; i < 6; i++) await fr();
    let st = c.missionState(), frames = 0;
    while (frames < 900 && st && !st.complete && !st.failed) {
      await fr(); frames++; g.p.hp = 99999; st = c.missionState();
      const d = c.missionDebug();
      if (d && frames % 20 === 0) { const n = d.crates.find((k) => !k.taken); if (n) c.teleport(n.x, n.z); }
      for (const e of g.enemies) if (!e.dead && e.tag) { e.hp = 0; e.dead = true; }
    }
    for (let i = 0; i < 6; i++) await fr();
    return { started, frames, left: g.enemies.filter((e) => !e.dead && e.tag).length, state: c.missionState() };
  });

  // ---------- session 1: a fresh player, medium tier
  if (SESS.includes('1')) {
    const ctx = await browser.newContext({ viewport: { width: VW, height: VH } });
    let page = await open(ctx, '', 'medium');
    ok('title: the shards row shows at rank 1', await page.locator('.eco-rank').textContent().then((t) => t.startsWith('RANK 1')).catch(() => false));
    await page.click('#btn-start');
    await page.waitForTimeout(1200);
    ok('run 1 starts in the playing phase', (await page.evaluate(() => window.__chagy.game.phase)) === 'playing');

    // pause and resume through the real buttons: the world must stand still
    await frames(page, 20);
    const t0 = await page.evaluate(() => window.__chagy.game.time);
    await page.evaluate(() => window.__chagy.game.pause());
    await frames(page, 5);
    ok('pause: the pause screen shows', await page.locator('#pause').isVisible());
    const tp = await page.evaluate(() => window.__chagy.game.time);
    await frames(page, 30);
    const tp2 = await page.evaluate(() => window.__chagy.game.time);
    ok('pause: game time does not advance while paused', tp2 === tp, { tp, tp2 });
    await shot(page, 'play-1-pause');
    await page.click('#btn-resume');
    await frames(page, 20);
    const t1 = await page.evaluate(() => window.__chagy.game.time);
    ok('resume: the phase is playing and time moves again', (await page.evaluate(() => window.__chagy.game.phase)) === 'playing' && t1 > tp && t0 <= tp, { t0, tp, t1 });

    // a contract, played out
    const r1 = await playSalvage(page);
    ok('run 1: Salvage Run started as itself on medium', r1.started && r1.started.kind === 'salvage' && !r1.started.degraded, r1.started);
    await shot(page, 'play-2-contract-done');
    const mid = await page.evaluate(() => ({ score: window.__chagy.game.stats.score }));
    ok('run 1: the contract paid score', mid.score >= 700, mid);
    ok('run 1: it left no tagged enemies behind', r1.left === 0, r1);

    // end the run through the pause menu, like a player would
    await endRun(page);
    await frames(page, 30);
    const e1 = await eco(page);
    note.push({ run: 1, shards: e1.last.shards, xp: e1.last.xp, total: e1.shards });
    ok('run 1: the reward block shows and the first run pays at least 90 shards', await page.locator('.eco-total').isVisible() && e1.last.shards >= 90, { shards: e1.last.shards });
    await shot(page, 'play-3-end');

    // run 2 through AGAIN
    await page.click('#btn-again');
    await page.waitForTimeout(1500);
    const w = await page.evaluate(() => { const c = window.__chagy, g = c.game; return { phase: g.phase, mission: c.missionState(), tagged: g.enemies.filter((e) => !e.dead && e.tag).length, vfx: c.vfx.state() }; });
    ok('run 2: AGAIN starts a clean world (no old contract, no tagged enemies, no stray effect lights)', w.phase === 'playing' && w.tagged === 0 && w.vfx.lights === 0 && (!w.mission || w.mission.kind !== 'salvage'), w);
    const r2 = await playSalvage(page);
    ok('run 2: the same contract works again', r2.started && r2.started.kind === 'salvage' && r2.left === 0, r2);
    await endRun(page);
    await frames(page, 30);
    const e2 = await eco(page);
    note.push({ run: 2, shards: e2.last.shards, xp: e2.last.xp, total: e2.shards });
    ok('run 2: it pays something, and less than the guaranteed first-run floor does not matter', e2.last.shards > 0 && e2.shards > e1.shards, { e1: e1.shards, e2: e2.shards });

    // the shop sells the first item to a new player
    await page.locator('.eco-actions .eco-btn').click();
    await frames(page, 40);
    const cash = (await eco(page)).shards;
    await page.locator('.eco-card', { hasText: 'AURORA' }).locator('.eco-buy').click();
    await frames(page, 10);
    const bought = await eco(page);
    ok('shop: Aurora is bought for 80 and worn', bought.shards === cash - 80 && bought.equipped.echo === 'echo.aurora', { cash, now: bought.shards });
    await page.locator('.eco-back').first().click();
    await frames(page, 20);
    await page.close();

    // reload keeps it (same context = same storage)
    page = await open(ctx, '', 'medium');
    const re = await eco(page);
    ok('reload: shards, items and the worn skin are saved', re.shards === bought.shards && re.owned.includes('echo.aurora'), { saved: re.shards, was: bought.shards });
    await page.close();
    await ctx.close();
  }

  // ---------- session 2: the Daily Challenge
  if (SESS.includes('2')) {
    const ctx = await browser.newContext({ viewport: { width: VW, height: VH } });
    const page = await open(ctx, '', 'medium');
    await page.click('#btn-start');
    await page.waitForTimeout(800);
    await endRun(page);
    await frames(page, 20);
    const before = await eco(page);
    await page.click('#btn-again');
    await page.waitForTimeout(800);
    const d = await page.evaluate(() => { const c = window.__chagy; const dc = c.daily(undefined, 20); return { dc: !!dc, state: c.dailyState() }; });
    ok('daily: the challenge starts and has a clock', d.dc && d.state.timeLeft > 0 && d.state.timeLeft <= 20, d.state.timeLeft);
    const order = await page.evaluate(async () => {
      const c = window.__chagy, g = c.game, fr = () => new Promise((r) => requestAnimationFrame(r));
      g.p.hp = 99999; c.clearEnemies(); c.teleport(50, 10);
      const seen = new Set();
      // let the contract director roll on its own for a while, as it would in the daily
      for (let i = 0; i < 700; i++) { await fr(); g.p.hp = 99999; const s = c.missionState(); if (s) { seen.add(s.kind); if (s.kind) { const m = g.missions.current; if (m) { m.complete = true; } } } }
      return [...seen];
    });
    ok('daily: only the three original contracts roll (so its scoring cannot move)', order.every((k) => ['hunt', 'defend', 'survive'].includes(k)), order);
    await endRun(page);
    await frames(page, 30);
    const after = await eco(page);
    const dailyPay = after.last.shards;
    note.push({ run: 'daily', shards: dailyPay, total: after.shards, before: before.shards });
    ok('daily: the run paid (including the once-a-day 45)', dailyPay >= 45, { dailyPay });
    // a second daily the same day pays no second bonus
    await page.click('#btn-again');
    await page.waitForTimeout(800);
    await page.evaluate(() => window.__chagy.daily(undefined, 20));
    await frames(page, 5);
    await endRun(page);
    await frames(page, 30);
    const again = await eco(page);
    note.push({ run: 'daily again', shards: again.last.shards, total: again.shards });
    ok('daily: the second daily the same day pays less than the first (no second bonus)', again.last.shards < dailyPay, { first: dailyPay, second: again.last.shards });
    await page.close();
    await ctx.close();
  }

  // ---------- sessions 3 and 4: where effects are not offered
  if (SESS.includes('3')) for (const [label, query, tier] of [['?safe on high', '&safe', 'high'], ['low tier', '', 'low']]) {
    const ctx = await browser.newContext({ viewport: { width: VW, height: VH } });
    requests.length = 0;
    const page = await open(ctx, query, tier);
    await page.click('#btn-start');
    await page.waitForTimeout(1500);
    const got = await page.evaluate(async () => {
      const c = window.__chagy, g = c.game, fr = () => new Promise((r) => requestAnimationFrame(r));
      for (let i = 0; i < 60; i++) await fr();
      c.setTier(3); c.teleport(50, 10);
      const out = {};
      for (const k of ['riftDefense', 'salvage', 'demolition', 'bossHunt']) { c.clearEnemies(); out[k] = c.mission(k); await fr(); }
      return { out, vfx: c.vfx.state() };
    });
    const all = Object.entries(got.out).map(([k, v]) => ({ k, kind: v && v.kind, degraded: v && v.degraded }));
    ok(`${label}: the four effect contracts roll as simpler ones`, all.every((x) => x.degraded && ['defend', 'hunt'].includes(x.kind)), all);
    ok(`${label}: the effects backend is off and nothing of it was downloaded`, !got.vfx.backend && !requests.some((u) => /effekseer/i.test(u)), got.vfx);
    await page.close();
    await ctx.close();
  }

  const failed = checks.filter((c) => !c.pass);
  console.log(JSON.stringify({ passed: checks.length - failed.length, failed: failed.length, economy: note, checks: failed.length ? checks : undefined, console: [...msgs] }, null, 1));
  await browser.close(); server.close();
  process.exit(failed.length || msgs.size ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
