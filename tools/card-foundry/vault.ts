/**
 * The Card Vault: a static page that shows the series as a digital collection. Pure string
 * building from the card data, so the page and the game's card-data JSON come from the same source
 * and the generator can be tested without a browser. Only public fields leave the deck here:
 * never the studio specs, source paths, todos or any internal note.
 */
import { SITE_URL } from '../../src/config/brand';
import { RARITY, TYPE_LABEL, esc, numberMark, pad3 } from './layout';
import type { CardDef, CardDeck, CardRarity, CardType } from './schema';

export const VAULT_SIZES = [400, 800] as const;
/** The one size the game ships (src/assets/cards): sharp enough for a phone's card view, small enough for every build. */
export const GAME_SIZE = 520;

export interface PublicCard {
  id: string;
  number: number;
  setSize: number;
  mark: string;
  name: string;
  subtitle?: string;
  type: CardType;
  typeLabel: string;
  rarity: CardRarity;
  rarityLabel: string;
  stats: { label: string; value: string }[];
  flavour?: string;
  alt: string;
  images: { w400: string; w800: string };
}

export interface VaultData {
  series: string;
  title: string;
  setSize: number;
  pilotSize: number;
  back: { w400: string; w800: string };
  cards: PublicCard[];
}

export function publicCard(c: CardDef): PublicCard {
  const rarity = RARITY[c.rarity];
  const stats = c.stats.map((s) => ({ label: s.label, value: s.value }));
  return {
    id: c.id,
    number: c.number,
    setSize: c.setSize,
    mark: numberMark(c),
    name: c.name,
    ...(c.subtitle ? { subtitle: c.subtitle } : {}),
    type: c.type,
    typeLabel: TYPE_LABEL[c.type],
    rarity: c.rarity,
    rarityLabel: rarity.label,
    stats,
    ...(c.flavour ? { flavour: c.flavour.text } : {}),
    alt: `${c.name}, ${TYPE_LABEL[c.type].toLowerCase()} card, ${c.rarity}, number ${pad3(c.number)} of ${pad3(c.setSize)}. ${stats.map((s) => `${s.label} ${s.value}`).join(', ')}.`,
    images: { w400: `cards/${c.id}-400.webp`, w800: `cards/${c.id}-800.webp` },
  };
}

export function vaultData(deck: CardDeck): VaultData {
  return {
    series: deck.series,
    title: deck.title,
    setSize: deck.setSize,
    pilotSize: deck.cards.length,
    back: { w400: 'cards/back-400.webp', w800: 'cards/back-800.webp' },
    cards: deck.cards.slice().sort((a, b) => a.number - b.number).map(publicCard),
  };
}

/**
 * Fonts and colours match the game exactly (src/style.css): Orbitron for display type, Rajdhani
 * for body text, and the same custom properties (--void, --teal, --echo, --amber, --ink, --dim).
 * The four weights are self-hosted (fonts/*.woff2, copied by buildGallery from the same
 * @fontsource files src/main.ts imports), so the page loads no font from any network.
 */
export const VAULT_CSS = `
@font-face{font-family:'Orbitron';font-weight:700;font-style:normal;font-display:swap;src:url(fonts/orbitron-700.woff2) format('woff2')}
@font-face{font-family:'Orbitron';font-weight:900;font-style:normal;font-display:swap;src:url(fonts/orbitron-900.woff2) format('woff2')}
@font-face{font-family:'Rajdhani';font-weight:500;font-style:normal;font-display:swap;src:url(fonts/rajdhani-500.woff2) format('woff2')}
@font-face{font-family:'Rajdhani';font-weight:600;font-style:normal;font-display:swap;src:url(fonts/rajdhani-600.woff2) format('woff2')}
:root{color-scheme:dark;--void:#05070d;--panel:#0b141b;--ink:#d8f6f2;--body:#b6cfd2;--dim:#6b8a93;--teal:#19e3c9;--echo:#6ff7ff;--amber:#ffb347;--font-display:'Orbitron','Segoe UI',system-ui,sans-serif;--font-body:'Rajdhani','Segoe UI',system-ui,sans-serif}
*{box-sizing:border-box}html{scroll-behavior:smooth}
html,body{margin:0;background:var(--void);color:var(--ink);font:500 17px/1.5 var(--font-body);-webkit-text-size-adjust:100%}
body{background:radial-gradient(ellipse 80% 40% at 50% -10%,#14304a 0%,transparent 70%),var(--void)}
/* the game's own CRT scanlines (#crt in src/style.css), faint and fixed so it never scrolls with the page */
body::before{content:'';position:fixed;inset:0;pointer-events:none;z-index:1;background:repeating-linear-gradient(0deg,rgba(0,0,0,0) 0 2px,rgba(0,0,0,.05) 2px 3px);mix-blend-mode:multiply}
main{position:relative;z-index:2;max-width:1180px;margin:0 auto;padding:max(24px,env(safe-area-inset-top)) max(18px,env(safe-area-inset-right)) 56px max(18px,env(safe-area-inset-left))}
a{color:var(--echo)}
.hero{padding:26px 28px;margin-bottom:22px;background:linear-gradient(150deg,rgba(111,247,255,.12),rgba(10,22,28,.92) 62%);border:1px solid rgba(111,247,255,.35);clip-path:polygon(0 0,calc(100% - 22px) 0,100% 22px,100% 100%,22px 100%,0 calc(100% - 22px))}
.kicker{margin:0;font:700 13px/1.4 var(--font-display);letter-spacing:.28em;color:var(--teal)}
h1{margin:10px 0 6px;font:900 clamp(28px,5vw,44px)/1.18 var(--font-display);letter-spacing:.08em;color:#fff;text-shadow:0 0 24px rgba(111,247,255,.5)}
h1 em{font-style:normal;color:var(--echo)}
.lead{margin:0;color:var(--ink);max-width:62ch}
.count{display:flex;gap:14px;align-items:baseline;margin:16px 0 0;color:var(--dim);font-size:14px;letter-spacing:.12em}
.count b{font:900 34px/1 var(--font-display);letter-spacing:.04em;color:var(--amber);text-shadow:0 0 16px rgba(255,179,71,.5)}
.cta{display:inline-block;margin:16px 10px 0 0;padding:10px 20px;color:var(--void);background:var(--teal);font:700 15px/1.4 var(--font-display);letter-spacing:.12em;text-decoration:none;clip-path:polygon(8px 0,100% 0,100% calc(100% - 8px),calc(100% - 8px) 100%,0 100%,0 8px)}
.cta:hover,.cta:focus-visible{background:var(--echo)}
.bar{display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center;margin:0 0 18px;padding:12px 14px;background:var(--panel);border:1px solid rgba(111,247,255,.15);clip-path:polygon(0 0,calc(100% - 12px) 0,100% 12px,100% 100%,12px 100%,0 calc(100% - 12px))}
.bar fieldset{display:flex;flex-wrap:wrap;gap:6px;border:0;margin:0;padding:0}
.bar legend{float:left;margin-right:8px;font:700 12px/34px var(--font-display);letter-spacing:.2em;color:var(--dim)}
.chip{padding:5px 12px;font:600 13px/1.4 var(--font-body);letter-spacing:.1em;color:var(--body);background:transparent;border:1px solid rgba(111,247,255,.28);cursor:pointer;text-transform:uppercase}
.chip[aria-pressed=true]{color:var(--void);background:var(--echo);border-color:var(--echo)}
.chip:focus-visible,.card:focus-visible,.btn:focus-visible,input:focus-visible{outline:3px solid var(--amber);outline-offset:2px}
#q{flex:1 1 180px;min-width:150px;padding:7px 12px;color:var(--ink);background:#06101a;border:1px solid rgba(111,247,255,.28);font:500 15px/1.4 var(--font-body)}
.shown{margin:0 0 12px;color:var(--dim);font-size:14px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:22px 18px;margin:0;padding:0;list-style:none}
.grid li[hidden]{display:none}
.card{display:block;width:100%;padding:0;color:inherit;background:none;border:0;cursor:pointer;perspective:900px;text-align:left}
.tilt{position:relative;aspect-ratio:5/7;border-radius:5.6%;transform:rotateX(var(--rx,0deg)) rotateY(var(--ry,0deg));transition:transform .18s ease-out,box-shadow .2s;box-shadow:0 8px 26px rgba(0,0,0,.55),0 0 0 1px rgba(255,255,255,.04)}
.card:hover .tilt,.card:focus-visible .tilt{box-shadow:0 14px 36px rgba(0,0,0,.6),0 0 30px var(--rc)}
.tilt img{display:block;width:100%;height:100%;border-radius:5.6%}
.tilt::after{content:'';position:absolute;inset:0;border-radius:5.6%;pointer-events:none;background:radial-gradient(circle at var(--gx,50%) var(--gy,0%),rgba(255,255,255,.28),transparent 55%);opacity:0;transition:opacity .2s}
.card:hover .tilt::after{opacity:1}
.cap{display:flex;justify-content:space-between;gap:8px;margin-top:8px;font:600 14px/1.4 var(--font-body);color:var(--body)}
.cap b{color:var(--ink);font-weight:700}.cap i{font-style:normal;color:var(--rc);letter-spacing:.1em;font-size:12px;text-transform:uppercase;white-space:nowrap}
dialog{width:min(980px,calc(100vw - 24px));max-height:calc(100vh - 24px);padding:0;color:var(--ink);background:#08111a;border:1px solid rgba(111,247,255,.35);overflow:auto}
dialog::backdrop{background:rgba(2,4,8,.82)}
.view{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.05fr);gap:26px;padding:24px}
@media(max-width:720px){.view{grid-template-columns:1fr}}
.face{position:relative;aspect-ratio:5/7;perspective:1200px}
.flip{position:absolute;inset:0;transform-style:preserve-3d;transition:transform .55s}
.flip.back{transform:rotateY(180deg)}
.flip img{position:absolute;inset:0;width:100%;height:100%;border-radius:5.6%;backface-visibility:hidden}
.flip img+img{transform:rotateY(180deg)}
.info h2{margin:0;font:900 28px/1.2 var(--font-display);letter-spacing:.05em;color:#fff}
.sub{margin:2px 0 0;color:var(--dim)}
.pill{display:inline-block;margin:10px 8px 0 0;padding:2px 12px;font:700 13px/1.4 var(--font-display);letter-spacing:.14em;text-transform:uppercase;color:var(--void);background:var(--rc)}
.pill.t{color:var(--ink);background:transparent;border:1px solid rgba(111,247,255,.35)}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px;margin:18px 0;padding:0;list-style:none}
.stats li{padding:8px 10px;background:var(--panel);border:1px solid rgba(111,247,255,.18)}
.stats span{display:block;font-size:12px;letter-spacing:.16em;color:var(--dim);text-transform:uppercase}.stats b{font:700 24px/1.3 var(--font-display);color:var(--rc)}
.quote{margin:14px 0;padding-left:14px;border-left:3px solid var(--rc);font-style:italic;color:var(--ink)}
.row{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px}
.btn{padding:8px 16px;font:700 14px/1.4 var(--font-display);letter-spacing:.1em;color:var(--ink);background:transparent;border:1px solid rgba(111,247,255,.4);cursor:pointer;text-transform:uppercase}
.btn:hover{background:rgba(111,247,255,.12)}.btn[disabled]{opacity:.55;cursor:default}
.note{margin:22px 0 0;padding:12px 16px;font-size:14px;color:var(--dim);border-left:3px solid rgba(111,247,255,.3)}
footer{margin-top:44px;padding-top:16px;font-size:14px;color:var(--dim);border-top:1px solid rgba(111,247,255,.15)}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{transition:none!important;scroll-behavior:auto!important}.tilt{transform:none!important}}
`;

export const VAULT_JS = `
(function () {
  var data = JSON.parse(document.getElementById('card-data').textContent);
  var by = Object.create(null); data.cards.forEach(function (c) { by[c.id] = c; });
  var items = Array.prototype.slice.call(document.querySelectorAll('.grid li'));
  var dlg = document.getElementById('viewer');
  var state = { rarity: 'all', type: 'all', q: '' };
  var cur = null;
  var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function apply() {
    var n = 0;
    items.forEach(function (li) {
      var c = by[li.dataset.id];
      var ok = (state.rarity === 'all' || c.rarity === state.rarity) && (state.type === 'all' || c.type === state.type) &&
        (!state.q || c.name.toLowerCase().indexOf(state.q) >= 0);
      li.hidden = !ok; if (ok) n++;
    });
    document.getElementById('shown').textContent = 'Showing ' + n + ' of ' + items.length + ' cards';
  }
  Array.prototype.forEach.call(document.querySelectorAll('.chip'), function (b) {
    b.addEventListener('click', function () {
      state[b.dataset.group] = b.dataset.value;
      Array.prototype.forEach.call(document.querySelectorAll('.chip[data-group="' + b.dataset.group + '"]'), function (o) { o.setAttribute('aria-pressed', String(o === b)); });
      apply();
    });
  });
  document.getElementById('q').addEventListener('input', function (e) { state.q = e.target.value.trim().toLowerCase(); apply(); });

  items.forEach(function (li) {
    var btn = li.querySelector('.card'), tilt = li.querySelector('.tilt');
    btn.addEventListener('click', function () { show(li.dataset.id, true); });
    if (still) return;
    btn.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch') return;
      var r = tilt.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      tilt.style.setProperty('--ry', ((x - 0.5) * 14).toFixed(1) + 'deg'); tilt.style.setProperty('--rx', ((0.5 - y) * 14).toFixed(1) + 'deg');
      tilt.style.setProperty('--gx', (x * 100).toFixed(0) + '%'); tilt.style.setProperty('--gy', (y * 100).toFixed(0) + '%');
    });
    btn.addEventListener('pointerleave', function () { tilt.style.setProperty('--rx', '0deg'); tilt.style.setProperty('--ry', '0deg'); });
  });

  function visibleIds() { return items.filter(function (li) { return !li.hidden; }).map(function (li) { return li.dataset.id; }); }
  function el(id) { return document.getElementById(id); }
  function show(id, open) {
    var c = by[id]; if (!c) return; cur = id;
    var rc = getComputedStyle(document.querySelector('[data-id="' + id + '"]')).getPropertyValue('--rc');
    dlg.style.setProperty('--rc', rc);
    el('v-front').src = c.images.w800; el('v-front').alt = c.alt;
    el('v-back').src = data.back.w800; el('v-back').alt = 'Back of every card: the YAWA ZONE rift emblem.';
    el('flip').classList.remove('back'); el('flipbtn').textContent = 'Show back';
    el('v-name').textContent = c.name; el('v-sub').textContent = c.subtitle || '';
    el('v-rarity').textContent = c.rarityLabel; el('v-type').textContent = c.typeLabel; el('v-mark').textContent = c.mark;
    el('v-stats').innerHTML = ''; c.stats.forEach(function (s) {
      var li = document.createElement('li'), a = document.createElement('span'), b = document.createElement('b');
      a.textContent = s.label; b.textContent = s.value; li.appendChild(a); li.appendChild(b); el('v-stats').appendChild(li);
    });
    el('v-quote').textContent = c.flavour ? '\\u201C' + c.flavour + '\\u201D' : ''; el('v-quote').hidden = !c.flavour;
    if (open && !dlg.open) { dlg.showModal(); el('flipbtn').focus({ preventScroll: true }); dlg.scrollTop = 0; }
    history.replaceState(null, '', '#' + id);
  }
  function step(d) {
    var ids = visibleIds(), i = ids.indexOf(cur);
    if (!ids.length) return;
    // the open card may be hidden by a filter: start from the first or last visible one
    show(i < 0 ? ids[d > 0 ? 0 : ids.length - 1] : ids[(i + d + ids.length) % ids.length], false);
  }
  el('prev').addEventListener('click', function () { step(-1); });
  el('next').addEventListener('click', function () { step(1); });
  el('close').addEventListener('click', function () { dlg.close(); });
  el('flipbtn').addEventListener('click', function () { var f = el('flip'); f.classList.toggle('back'); el('flipbtn').textContent = f.classList.contains('back') ? 'Show front' : 'Show back'; });
  el('copy').addEventListener('click', function () {
    var url = location.href.split('#')[0] + '#' + cur, b = el('copy');
    var done = function (t) { b.textContent = t; setTimeout(function () { b.textContent = 'Copy link'; }, 1800); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(function () { done('Link copied'); }, function () { done('Copy from the address bar'); });
    else done('Copy from the address bar');
  });
  dlg.addEventListener('close', function () { history.replaceState(null, '', location.pathname + location.search); });
  dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('keydown', function (e) { if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'ArrowRight') step(1); });
  // deep links, and the browser's back and forward buttons
  function fromHash() {
    var id = decodeURIComponent(location.hash.slice(1));
    if (id && by[id]) show(id, true); else if (dlg.open) dlg.close();
  }
  window.addEventListener('hashchange', fromHash);
  if (location.hash.length > 1) fromHash();
})();
`;

export function vaultHtml(v: VaultData): string {
  const rarities = (Object.keys(RARITY) as CardRarity[]).filter((r) => v.cards.some((c) => c.rarity === r));
  const types = (Object.keys(TYPE_LABEL) as CardType[]).filter((t) => v.cards.some((c) => c.type === t));
  const chip = (group: string, value: string, label: string, on = false): string => `<button type="button" class="chip" data-group="${group}" data-value="${value}" aria-pressed="${on}">${esc(label)}</button>`;
  const cards = v.cards.map((c) => `<li data-id="${esc(c.id)}" style="--rc:${RARITY[c.rarity].glow}"><button type="button" class="card" aria-label="${esc(`${c.name}, ${c.rarityLabel.toLowerCase()} ${c.typeLabel.toLowerCase()}, open card`)}"><span class="tilt"><img src="${esc(c.images.w400)}" srcset="${esc(c.images.w400)} 400w, ${esc(c.images.w800)} 800w" sizes="(max-width:520px) 46vw, 220px" width="400" height="560" loading="lazy" decoding="async" alt="${esc(c.alt)}"></span><span class="cap"><b>${esc(c.name)}</b><i>${pad3(c.number)}</i></span></button></li>`).join('\n');
  const title = `Card Vault · ${v.series}`;
  const desc = `The ${v.pilotSize} cards so far of ${v.series}: ${v.title}. Every card is rendered from the game's own models and carries the game's real stats.`;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(desc)}">
  <meta property="og:type" content="website"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
  <meta property="og:image" content="${SITE_URL}/vault/og.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="icon" href="../icon.svg" type="image/svg+xml">
  <script>var p = location.pathname; if (p.charAt(p.length - 1) !== '/' && p.slice(-5) !== '.html') location.replace(p + '/' + location.search + location.hash);</script>
  <link rel="preload" href="fonts/orbitron-900.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="fonts/rajdhani-500.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="vault.css">
</head>
<body>
<main>
  <header class="hero">
    <p class="kicker">YAWA ZONE · CHRONICLES</p>
    <h1>Card <em>Vault</em></h1>
    <p class="lead">${esc(v.series.replace(/^YAWA ZONE: Chronicles, /, ''))}: ${esc(v.title)}. Every card is rendered by the game's own engine from its real models, and every name, number and stat is read from the game.</p>
    <p class="count"><b>${v.pilotSize}</b> OF ${v.setSize} CARDS</p>
    <p><a class="cta" href="../">PLAY THE GAME</a></p>
  </header>
  <div class="bar" role="search">
    <fieldset><legend>RARITY</legend>${chip('rarity', 'all', 'All', true)}${rarities.map((r) => chip('rarity', r, RARITY[r].label)).join('')}</fieldset>
    <fieldset><legend>TYPE</legend>${chip('type', 'all', 'All', true)}${types.map((t) => chip('type', t, TYPE_LABEL[t])).join('')}</fieldset>
    <input id="q" type="search" placeholder="Search by name" aria-label="Search cards by name" autocomplete="off">
  </div>
  <p id="shown" class="shown" aria-live="polite">Showing ${v.cards.length} of ${v.cards.length} cards</p>
  <ul class="grid">
${cards}
  </ul>
  <p class="note">These are the digital cards so far. The master set is planned at ${v.setSize} cards. Physical cards are not on sale yet and nothing here is listed anywhere. Cards are collectibles for fun: owning one, physical or digital, never changes how the game plays.</p>
  <footer>YAWA ZONE: Chronicles. Art rendered from the game's own models. <a href="../product.html">Product</a> · <a href="../about.html">About</a> · <a href="../privacy.html">Privacy Policy</a> · <a href="../terms.html">Terms</a></footer>
</main>
<dialog id="viewer" aria-labelledby="v-name">
  <div class="view">
    <div class="face"><div id="flip" class="flip"><img id="v-front" alt=""><img id="v-back" alt=""></div></div>
    <div class="info">
      <h2 id="v-name"></h2><p id="v-sub" class="sub"></p>
      <span id="v-rarity" class="pill"></span><span id="v-type" class="pill t"></span><span id="v-mark" class="pill t"></span>
      <ul id="v-stats" class="stats"></ul>
      <p id="v-quote" class="quote"></p>
      <div class="row">
        <button id="flipbtn" type="button" class="btn">Show back</button>
        <button id="prev" type="button" class="btn">Prev</button>
        <button id="next" type="button" class="btn">Next</button>
        <button id="copy" type="button" class="btn">Copy link</button>
        <button type="button" class="btn" disabled>Not listed yet</button>
        <button id="close" type="button" class="btn">Close</button>
      </div>
    </div>
  </div>
</dialog>
<script type="application/json" id="card-data">${JSON.stringify(v).replace(/</g, '\\u003c')}</script>
<script src="vault.js"></script>
</body>
</html>
`;
}

/** `src/ui/economy/cardsData.ts`: what the Collection Book shows for each card, from the same data as the Vault. */
export function gameDataTs(v: VaultData): string {
  const views = Object.fromEntries(v.cards.map((c) => [c.id, {
    name: c.name, ...(c.subtitle ? { subtitle: c.subtitle } : {}), typeLabel: c.typeLabel, rarityLabel: c.rarityLabel, mark: c.mark,
    stats: c.stats, ...(c.flavour ? { flavour: c.flavour } : {}), alt: c.alt, glow: RARITY[c.rarity].glow,
  }]));
  return `// Generated by tools/card-foundry (npm run cards:gallery) from cards/series1.json. Do not edit.
// Presentation only: names, stats and lines as the Collection Book shows them. Unlock rules live in core/economy/cards.ts.
export interface CardView {
  name: string;
  subtitle?: string;
  typeLabel: string;
  rarityLabel: string;
  mark: string;
  stats: { label: string; value: string }[];
  flavour?: string;
  alt: string;
  /** Rarity glow, \`#rrggbb\`. */
  glow: string;
}

export const CARD_VIEWS: Readonly<Record<string, CardView>> = ${JSON.stringify(views, null, 2)};
`.replace(/\\`/g, '`');
}
