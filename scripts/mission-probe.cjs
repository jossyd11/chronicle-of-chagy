// Mission smoke probe: plays each navigation contract end to end in headless Chromium, with a bot that does the minimum a
// player would (kills what spawns, follows the convoy, walks to beacons), and reports whether each one starts, progresses
// and finishes, plus console messages. Usage: npm run build && NODE_PATH=<playwright dir> node scripts/mission-probe.cjs [kinds...]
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
const kinds = process.argv.slice(2).length ? process.argv.slice(2) : ['holdLine', 'trackerHunt', 'patrolBreaker', 'escort'];
// where each contract is offered (savanna for the open ones, campus for the line and the patrol)
const AT = { patrolFail: [0, 96], holdLine: [0, 96], trackerHunt: [50, 10], patrolBreaker: [0, 96], escort: [50, 10], riftDefense: [50, 10], salvage: [50, 10], demolition: [50, 10], bossHunt: [50, 10], rescue: [-20, -5] };
// the effect contracts are offered on medium and high only (TIER=low shows the fallback)
const TIER = process.env.TIER || 'low';
const EFFECT = ['riftDefense', 'salvage', 'demolition', 'bossHunt'];

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const report = [];
  const msgs = new Set();
  for (const kind of kinds) {
    const [vw, vh] = (process.env.VIEW || '640x360').split('x').map(Number);
    const page = await browser.newPage({ viewport: { width: vw, height: vh } });
    page.on('pageerror', (e) => msgs.add(kind + ' PAGEERROR ' + e));
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !m.text().includes('GL Driver') && !m.text().includes('Failed to load resource')) msgs.add(kind + ' ' + m.type() + ' ' + m.text().slice(0, 200)); });
    await page.goto(`http://127.0.0.1:${server.address().port}/index.html?debug`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__chagy && !document.getElementById('btn-start').disabled, null, { timeout: 90000 });
    await page.click('#btn-start');
    await page.waitForTimeout(1200);
    const r = await page.evaluate(async ([kind, at, EFFECT, TIER]) => {
      const c = window.__chagy, g = c.game, fr = () => new Promise((r) => requestAnimationFrame(r));
      g.fpsChecks = 99; g.applyQuality(EFFECT.includes(kind) ? TIER === 'low' ? 'medium' : TIER : 'low');
      for (let i = 0; i < 300 && !c.nav().kind; i++) await fr();
      g.p.hp = 99999;
      c.clearEnemies();
      c.setTier(3);
      c.teleport(at[0], at[1]);
      for (let i = 0; i < 10; i++) await fr();
      if (kind === 'rescue') g.spawnCageAt('savanna-east', 'prime'); // a shut cage at (50, 20); the contract needs one
      const started = c.mission(kind === 'patrolFail' ? 'patrolBreaker' : kind);
      const log = { kind, started, notes: [] };
      for (let i = 0; i < 6; i++) await fr();
      let st = c.missionState();
      log.running = !!(st && st.running);
      if (!log.running) { log.notes.push('did not start: ' + JSON.stringify(st)); return log; }
      const tagged = () => g.enemies.filter((e) => !e.dead && e.tag);
      let frames = 0, last = st;
      const score0 = g.stats.score;
      const limit = kind === 'escort' ? 2600 : 1500;
      while (frames < limit) {
        await fr(); frames++;
        g.p.hp = 99999;
        st = c.missionState();
        if (st) last = st;
        if (!st || st.complete || st.failed) break;
        const d = c.missionDebug();
        if (kind === 'holdLine') {
          if (d && d.state === 'fighting') { for (const e of tagged()) { e.hp = 0; e.dead = true; } }
        } else if (kind === 'escort') {
          if (d) { c.teleport(d.pose.x - Math.sin(d.pose.heading) * 3, d.pose.z - Math.cos(d.pose.heading) * 3); for (const e of tagged()) { e.hp = 0; e.dead = true; } }
        } else if (kind === 'trackerHunt') {
          if (frames === 40 && d) { log.trackerBefore = { x: d.x, z: d.z }; c.teleport(d.x + 12, d.z); }
          if (frames === 120 && d) { log.trackerAfter = { x: d.x, z: d.z, goal: d.goal }; const e = tagged()[0]; if (e) { e.hp = 0; e.dead = true; } }
        } else if (kind === 'rescue') {
          // walk to the cage (guards wake on the way), cut them down, then hold G until the captive is free
          if (d) {
            if (frames === 20) c.teleport(d.cage.x - 30, d.cage.z);
            if (frames > 60) { for (const e of tagged()) { e.hp = 0; e.dead = true; } c.teleport(d.cage.x + 1.5, d.cage.z); }
            if (frames === 100) window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyG', key: 'g', bubbles: true }));
            log.guards = d.guardsWoken; log.timeLeft = d.timeLeft;
          } else if (frames > 100) window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyG', key: 'g', bubbles: true }));
        } else if (kind === 'riftDefense') {
          // the bot stands at the stabilizer and cuts down whatever gets close
          if (d) {
            c.teleport(d.point.x + 2, d.point.z);
            for (const e of tagged()) if (Math.hypot(e.x - d.point.x, e.z - d.point.z) < 9) { e.hp = 0; e.dead = true; }
            log.pulses = d.pulses; log.integrity = d.integrity;
          }
        } else if (kind === 'salvage') {
          if (d && frames % 20 === 0) { const next = d.crates.find((k) => !k.taken); if (next) c.teleport(next.x, next.z); }
          if (d) for (const e of tagged()) { e.hp = 0; e.dead = true; }
        } else if (kind === 'demolition') {
          if (d && frames > 60 && frames % 40 === 0) { const rig = g.enemies.find((e) => !e.dead && e.tag === 'demolition'); if (rig) { rig.hp = 0; rig.dead = true; } }
          if (frames === 30 && d) log.rigsAtStart = d.rigs.length;
        } else if (kind === 'bossHunt') {
          if (d) {
            if (d.windup > 0) log.slamSeen = (log.slamSeen || 0) + 1;
            if (frames === 30) log.bossAtStart = { x: d.x, z: d.z };
            if (frames > 400) { const b = g.enemies.find((e) => !e.dead && e.tag === 'bossHunt'); if (b) { b.hp = 0; b.dead = true; } }
          }
        } else if (kind === 'patrolFail') {
          // the clumsy bot: stands in front of a guard until it is seen, three times
          const guard = g.enemies.find((gd) => !gd.dead && gd.tag === 'guard');
          if (guard) c.teleport(guard.x + Math.sin(guard.facing) * 5, guard.z + Math.cos(guard.facing) * 5);
          if (d) log.alarms = d.alarms;
        } else if (kind === 'patrolBreaker') {
          if (d) {
            for (const gd of g.enemies) if (gd.tag === 'guard' && frames > 60) { /* the bot is a stealthy one: takes the guards out first */ gd.hp = 0; gd.dead = true; }
            const next = d.beacons.find((b) => !b.off);
            if (next && frames > 70) c.teleport(next.x + 1, next.z);
          }
        }
      }
      for (let i = 0; i < 4; i++) await fr(); // let the claim happen
      st = c.missionState();
      log.frames = frames;
      log.last = last && { progress: last.progress, goal: last.goal, complete: last.complete, failed: last.failed, line: last.line };
      log.scoreGain = g.stats.score - score0;
      log.cleanedUp = g.enemies.filter((e) => !e.dead && e.tag).length === 0;
      log.vfx = g.debugApi().vfx.state().counts;
      log.freed = g.freedCount;
      log.outcome = last && last.failed ? 'FAILED (as expected for a clumsy run)' : st === null || st.complete ? (log.scoreGain > 0 ? 'COMPLETED AND PAID' : 'ended, no score') : st.failed ? 'FAILED' : 'TIMED OUT';
      return log;
    }, [kind, AT[kind], EFFECT, TIER]);
    report.push(r);
    await page.close();
  }
  console.log(JSON.stringify({ report, console: [...msgs] }, null, 1));
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
