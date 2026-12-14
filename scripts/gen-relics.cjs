// Relic art and Metaplex metadata into public/relics/ (1024 × 1024 PNG cards and JSON).
// Usage: node scripts/gen-relics.cjs (needs playwright on NODE_PATH).
// Reads the catalog from src/core/economy/relics.ts by a small parse, so the files never drift.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const SITE = 'https://yawazoneera.netlify.app';
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'economy', 'relics.ts'), 'utf8');
const relics = [...src.matchAll(/\{ id: '([^']+)', name: '([^']+)', how: '([^']+)', lore: '([^']+)',[^}]*hue: '([^']+)' \}/g)].map((m) => ({ id: m[1], name: m[2], how: m[3], lore: m[4], hue: m[5] }));
if (!relics.length) throw new Error('no relics parsed');
const OUT = path.join(__dirname, '..', 'public', 'relics');
fs.mkdirSync(path.join(OUT, 'art'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'meta'), { recursive: true });

const card = (r, collection = false) => `<!doctype html><html><head><style>
  html,body{margin:0;width:1024px;height:1024px;background:#05070d;overflow:hidden;font-family:system-ui,sans-serif}
  .bg{position:absolute;inset:0;background:radial-gradient(circle at 50% 42%, ${r.hue}33 0%, #05070d 62%), repeating-linear-gradient(0deg, rgba(111,247,255,.04) 0 2px, transparent 2px 6px)}
  .frame{position:absolute;inset:36px;border:2px solid ${r.hue}88;clip-path:polygon(0 0,calc(100% - 60px) 0,100% 60px,100% 100%,60px 100%,0 calc(100% - 60px))}
  .hex{position:absolute;left:50%;top:40%;width:420px;height:420px;transform:translate(-50%,-50%);background:conic-gradient(from 30deg, ${r.hue}, #19e3c9, ${r.hue}, #6ff7ff, ${r.hue});clip-path:polygon(50% 0,93% 25%,93% 75%,50% 100%,7% 75%,7% 25%);filter:drop-shadow(0 0 60px ${r.hue})}
  .core{position:absolute;left:50%;top:40%;width:330px;height:330px;transform:translate(-50%,-50%);background:#070b12;clip-path:polygon(50% 0,93% 25%,93% 75%,50% 100%,7% 75%,7% 25%);display:grid;place-items:center}
  .glyph{font-size:150px;font-weight:900;color:${r.hue};text-shadow:0 0 40px ${r.hue}}
  .k{position:absolute;top:740px;width:100%;text-align:center;font-size:24px;letter-spacing:.5em;color:#6ff7ff}
  .n{position:absolute;top:782px;width:100%;text-align:center;font-size:${r.name.length > 14 ? 58 : 72}px;font-weight:900;letter-spacing:.08em;color:#fff;text-shadow:0 0 30px ${r.hue}}
  .h{position:absolute;top:892px;width:100%;text-align:center;font-size:26px;color:#9fb8be}
</style></head><body><div class="bg"></div><div class="frame"></div><div class="hex"></div><div class="core"><div class="glyph">${collection ? 'YZ' : r.name.split(' ').map((w) => w[0]).join('').slice(0, 3)}</div></div>
<div class="k">${collection ? 'YAWA ZONE' : 'YAWA ZONE RELIC'}</div><div class="n">${r.name}</div><div class="h">${r.how}</div></body></html>`;

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1024, height: 1024 } });
  for (const r of relics) {
    await p.setContent(card(r));
    await p.screenshot({ path: path.join(OUT, 'art', `${r.id}.png`) });
    const meta = {
      name: r.name, symbol: 'YZRELIC', description: `${r.lore} ${r.how}`,
      image: `${SITE}/relics/art/${r.id}.png`, external_url: `${SITE}/relics/`,
      attributes: [{ trait_type: 'Game', value: 'YAWA ZONE' }, { trait_type: 'How', value: r.how }],
      properties: { category: 'image', files: [{ uri: `${SITE}/relics/art/${r.id}.png`, type: 'image/png' }] },
    };
    fs.writeFileSync(path.join(OUT, 'meta', `${r.id}.json`), JSON.stringify(meta, null, 2) + '\n');
  }
  await p.setContent(card({ id: 'collection', name: 'RELICS', how: 'Achievements from YAWA ZONE, minted free to the player', hue: '#19e3c9' }, true));
  await p.screenshot({ path: path.join(OUT, 'art', 'collection.png') });
  fs.writeFileSync(path.join(OUT, 'meta', 'collection.json'), JSON.stringify({ name: 'YAWA ZONE RELICS', symbol: 'YZRELIC', description: 'Achievements from YAWA ZONE: Chronicle of CHAGY, earned in the game and minted free to the player.', image: `${SITE}/relics/art/collection.png`, external_url: `${SITE}/relics/` }, null, 2) + '\n');
  // the public page the metadata's external_url points to
  const cards = relics.map((r) => `    <figure><img src="art/${r.id}.png" alt="${r.name}" width="320" height="320" loading="lazy" /><figcaption><b>${r.name}</b><span>${r.how}</span></figcaption></figure>`).join('\n');
  fs.writeFileSync(path.join(OUT, 'index.html'), `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>Relics · YAWA ZONE</title>
  <meta name="description" content="YAWA ZONE Relics: achievements from the game as collectibles on Solana, minted free to the player." />
  <link rel="icon" href="../icon.svg" type="image/svg+xml" />
  <link rel="stylesheet" href="../legal.css" />
  <style>.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:14px;margin:18px 0}figure{margin:0}figure img{width:100%;height:auto;display:block}figcaption{display:grid;gap:2px;margin-top:6px}figcaption span{font-size:14px;opacity:.75}</style>
</head>
<body>
<main>
  <h1>YAWA ZONE RELICS</h1>
  <p class="updated">Achievements from the game, as collectibles on Solana</p>
  <p>Earn a Relic in the game, link a Solana wallet in <strong>BOOK → YOUR PLAYER</strong>, and mint it.
  It is <strong>free</strong>: the game pays the network fee and your wallet only signs a message to link,
  never a transaction. One of each per player. The game's server checks your progress, so a Relic always
  means it was earned.</p>
  <div class="grid">
${cards}
  </div>
  <p>Relics are Metaplex Core assets in the <em>YAWA ZONE RELICS</em> collection. They are collectibles
  only: they change nothing in play.</p>
  <nav><a class="back" href="../">← Play YAWA ZONE</a><a href="../app/">Get the app</a><a href="../privacy.html">Privacy Policy</a></nav>
</main>
</body>
</html>
`);
  await b.close();
  console.log(`${relics.length} relics + collection written to public/relics/`);
})();
