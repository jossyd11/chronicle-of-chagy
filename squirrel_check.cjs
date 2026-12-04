const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1200, height: 700 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGEERROR: ' + String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text().slice(0, 500)); });

  await page.goto('http://127.0.0.1:8731/index.html?debug', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  await page.click('#btn-start').catch(() => {});
  await page.waitForTimeout(3500);
  await page.evaluate(() => { window.__chagy.setTime(0.001); });
  await page.evaluate(() => window.__chagy.teleport(0, -40)); // open ground, away from crowd NPCs
  await page.evaluate(() => window.__chagy.closeup(true));
  await page.waitForTimeout(300);

  // spawn one of each variant in a row, all FOLLOW/idle first
  const variants = ['prime', 'rookie', 'hacker', 'brawler', 'overclocked'];
  const idxs = [];
  for (let i = 0; i < variants.length; i++) {
    const idx = await page.evaluate(
      ({ v, dx }) => window.__chagy.spawnSquirrel(v, dx, -3, 'FOLLOW', false),
      { v: variants[i], dx: -4 + i * 2.2 },
    );
    idxs.push(idx);
  }
  await page.waitForTimeout(1200);
  await page.screenshot({ path: 'squirrel-lineup-idle.png' });

  // switch them all to moving (run clip)
  for (const idx of idxs) {
    await page.evaluate(({ i }) => window.__chagy.setSquirrelState(i, 'FOLLOW', true), { i: idx });
  }
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'squirrel-lineup-running.png' });

  // one attacking, one hacking, one rebooting
  await page.evaluate(({ i }) => window.__chagy.setSquirrelState(i, 'ATTACK', false), { i: idxs[0] });
  await page.evaluate(({ i }) => window.__chagy.setSquirrelState(i, 'HACK', false), { i: idxs[1] });
  await page.evaluate(({ i }) => window.__chagy.setSquirrelState(i, 'REBOOT', false), { i: idxs[2] });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: 'squirrel-lineup-states.png' });

  console.log(JSON.stringify({ errors }, null, 2));
  await browser.close();
})();
