// Writes public/relics/<set>-<slug>.{svg,json} (the Knot: <slug>): the art and metadata each minted Memory points to.
// Run with `node scripts/gen-relics.mjs` after changing the table in src/core/market/memories.ts.
// tests/memories.test.ts checks every name, rarity and file stem here against that table.
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';

const SITE = 'https://chronicle-of-chagy.netlify.app/relics';
const OUT = 'public/relics';
// One present-tense line per Memory, keyed by file stem. DRAFT until the owner approves; also read by src/market/strings.ts.
const LINES = JSON.parse(readFileSync('src/market/memoryLines.json', 'utf8'));

const RARITIES = [
  ['Common', '#9fb6bd', 1],
  ['Rare', '#4da3ff', 2],
  ['Epic', '#c46bff', 3],
  ['Legendary', '#ffc94d', 4],
];

// Set accents: CHAGY is cyan, the Squirrel gold with violet, PAKO emerald with gold. MARU red is only for MARU.
const SETS = {
  lab: { name: 'The Lab', a: '#6ff7ff', b: '#ffb347' },
  singularity: { name: 'The Singularity', a: '#ffb347', b: '#b18cff' },
  garage: { name: 'The Garage', a: '#6dff9c', b: '#ffc94d' },
  '': { name: '', a: '#ffc94d', b: '#05070d' },
};
const MARU = '#ff3b5c';

const polar = (r, deg) => [200 + r * Math.sin((deg * Math.PI) / 180), 200 - r * Math.cos((deg * Math.PI) / 180)];
const pt = ([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`;
const stroke = (c, w = 10) => `fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;

const flame = (x, y, s, c) => `<path d="M${x} ${y}c${-18 * s} ${-22 * s} ${-6 * s} ${-40 * s} ${2 * s} ${-62 * s} ${6 * s} ${22 * s} ${26 * s} ${30 * s} ${16 * s} ${62 * s}-${6 * s} ${12 * s}-${22 * s} ${14 * s}-${20 * s} 0z" fill="${c}"/>`;

const trefoil = () => {
  const pts = Array.from({ length: 121 }, (_, i) => {
    const t = (i / 120) * Math.PI * 2;
    return [200 + 32 * (Math.sin(t) + 2 * Math.sin(2 * t)), 200 + 32 * (Math.cos(t) - 2 * Math.cos(2 * t))];
  });
  return `M${pts.map(pt).join('L')}z`;
};

// [set, slug, name, rarity index, glyph(a, b)]; the line comes from LINES
const MEMORIES = [
  ['lab', 'the-reassembled-glass', 'The Reassembled Glass', 0,
    (a, b) => `<circle cx="200" cy="200" r="72" ${stroke(a, 10)}/><path d="M150 150L250 250M232 134L168 266M130 205H270" ${stroke(b, 6)}/><circle cx="200" cy="200" r="6" fill="${b}"/>`],
  ['lab', 'eleven-seconds', 'Eleven Seconds', 0,
    (a, b) => {
      const ticks = Array.from({ length: 12 }, (_, i) => `<path d="M${pt(polar(78, i * 30))}L${pt(polar(i === 11 ? 58 : 66, i * 30))}" ${stroke(i === 11 ? b : a, i === 11 ? 9 : 5)}/>`).join('');
      return `<circle cx="200" cy="200" r="90" ${stroke(a, 6)} opacity=".5"/>${ticks}<path d="M200 200L${pt(polar(54, 330))}" ${stroke(b, 8)}/><circle cx="200" cy="200" r="8" fill="${b}"/>`;
    }],
  ['lab', 'the-hairline-crack', 'The Hairline Crack', 0,
    (a, b) => `<rect x="146" y="106" width="108" height="188" rx="6" fill="${a}" fill-opacity=".1" ${stroke(a, 8).replace('fill="none" ', '')}/><path d="M200 106l-14 38 22 26-26 34 20 30-10 60" ${stroke(b, 4)}/>`],
  ['lab', 'the-prototype-lens', 'The Prototype Lens', 1,
    (a, b) => `<path d="M126 160v-34h34M240 126h34v34M274 240v34h-34M160 274h-34v-34" ${stroke(b, 7)}/><circle cx="200" cy="200" r="56" ${stroke(a, 10)}/><circle cx="200" cy="200" r="26" fill="${a}"/><circle cx="190" cy="190" r="8" fill="#fff" opacity=".8"/>`],
  ['lab', 'lab-ablaze', 'Lab Ablaze', 1,
    (a, b) => `<path d="M178 150v52l-46 78h136l-46-78v-52M170 150h60" ${stroke(a, 9)}/>${flame(168, 148, 1, b)}${flame(208, 138, 1.25, b)}${flame(238, 150, 0.8, b)}`],
  ['lab', 'maru-arrives', 'MARU Arrives', 2,
    (a) => `<path d="M132 292V160a68 68 0 0 1 136 0v132z" ${stroke(a, 8)}/><path d="M200 130l24 14v28l-24 14-24-14v-28zM160 292v-64l40-24 40 24v64z" fill="#02030a" stroke="#02030a" stroke-width="6"/><path d="M186 156h28" ${stroke(MARU, 7)}/>`],
  ['singularity', 'bad-spa', 'Bad Spa', 0,
    (a, b) => `<path d="M118 206h164c0 52-32 76-82 76s-82-24-82-76z" ${stroke(a, 10)}/><path d="M168 176c-14-14 14-24 0-40M204 176c-14-14 14-24 0-40M240 176c-14-14 14-24 0-40" ${stroke(b, 6)}/><circle cx="170" cy="236" r="9" fill="${b}"/><circle cx="206" cy="250" r="6" fill="${b}"/>`],
  ['singularity', 'day-one', 'Day One', 0,
    (a, b) => `<path d="M186 122h30v160h-30z" fill="${a}"/><path d="M186 122l-44 32v28l44-28z" fill="${a}"/><circle cx="262" cy="136" r="22" fill="${b}"/><path d="M262 94v-14M296 108l10-10M306 136h14" ${stroke(b, 6)}/>`],
  ['singularity', 'the-neural-port', 'The Neural Port', 0,
    (a, b) => {
      const hex = Array.from({ length: 6 }, (_, i) => pt(polar(84, i * 60))).join('L');
      const pins = Array.from({ length: 6 }, (_, i) => { const [x, y] = polar(44, i * 60 + 30); return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="7" fill="${b}"/>`; }).join('');
      return `<circle cx="200" cy="200" r="104" ${stroke(b, 4)} opacity=".5"/><path d="M${hex}z" ${stroke(a, 10)}/><circle cx="200" cy="200" r="22" fill="${a}"/>${pins}<path d="M200 284v34" ${stroke(b, 8)}/>`;
    }],
  ['singularity', 'the-reinforced-frame', 'The Reinforced Frame', 1,
    (a, b) => `<rect x="128" y="128" width="144" height="144" ${stroke(a, 14)}/><path d="M128 128L272 272M272 128L128 272" ${stroke(a, 6)} opacity=".55"/><circle cx="128" cy="128" r="10" fill="${b}"/><circle cx="272" cy="128" r="10" fill="${b}"/><circle cx="128" cy="272" r="10" fill="${b}"/><circle cx="272" cy="272" r="10" fill="${b}"/>`],
  ['singularity', 'the-open-cage', 'The Open Cage', 1,
    (a, b) => `<path d="M130 286V190a62 62 0 0 1 124 0" ${stroke(a, 8)}/><path d="M154 286V150M178 286V132M202 286V130" ${stroke(a, 6)}/><path d="M130 286h180" ${stroke(a, 8)}/><path d="M254 190v96l52-24v-96z" fill="${b}" fill-opacity=".25" ${stroke(b, 6).replace('fill="none" ', '')}/>`],
  ['singularity', 'prime', 'Prime', 2,
    (a, b) => {
      const copies = [0, 90, 180, 270].map((d) => { const [x, y] = polar(92, d + 45); return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="18" fill="${b}" fill-opacity=".7"/>`; }).join('');
      return `<circle cx="200" cy="200" r="92" fill="none" stroke="${b}" stroke-width="4" stroke-dasharray="10 12"/>${copies}<circle cx="200" cy="200" r="38" fill="${a}"/><circle cx="200" cy="200" r="54" ${stroke(a, 5)}/>`;
    }],
  ['garage', 'christmas-eve', 'Christmas Eve', 0,
    (a, b) => `<path d="M200 118l-46 62h26l-40 56h120l-40-56h26z" fill="${a}"/><path d="M188 236h24v34h-24z" fill="${b}"/><path d="M200 94l6 14 15 2-11 10 3 15-13-7-13 7 3-15-11-10 15-2z" fill="${b}"/><circle cx="176" cy="200" r="7" fill="${b}"/><circle cx="226" cy="224" r="7" fill="${b}"/>`],
  ['garage', 'the-switch', 'The Switch', 0,
    (a, b) => `<rect x="150" y="116" width="100" height="168" rx="16" ${stroke(a, 9)}/><path d="M200 246L232 160" ${stroke(b, 14)}/><circle cx="234" cy="154" r="16" fill="${b}"/><path d="M170 140h20M170 260h20" ${stroke(a, 6)}/>`],
  ['garage', 'what-was-in-the-garage', 'What Was In The Garage', 0,
    (a, b) => `<rect x="120" y="120" width="160" height="164" ${stroke(a, 8)}/><path d="M120 160h160M120 200h160M120 240h160" ${stroke(a, 5)} opacity=".6"/><path d="M130 284l-20 24h180l-20-24z" fill="${b}" fill-opacity=".35"/><path d="M122 284h156" ${stroke(b, 10)}/>`],
  ['garage', 'stasis-shield', 'Stasis Shield', 1,
    (a, b) => `<path d="M200 108l78 30v62c0 46-34 74-78 90-44-16-78-44-78-90v-62z" ${stroke(a, 10)}/><circle cx="200" cy="196" r="46" fill="${b}" fill-opacity=".18" ${stroke(b, 5).replace('fill="none" ', '')}/><path d="M172 176a34 34 0 0 1 24-18" ${stroke('#fff', 5)} opacity=".8"/>`],
  ['garage', 'mid-detonation', 'Mid-Detonation', 1,
    (a, b) => {
      const rays = Array.from({ length: 12 }, (_, i) => `<path d="M${pt(polar(44, i * 30))}L${pt(polar(i % 2 ? 78 : 98, i * 30))}" ${stroke(b, 9)}/>`).join('');
      return `${rays}<circle cx="200" cy="200" r="30" fill="${b}"/><circle cx="200" cy="200" r="116" fill="none" stroke="${a}" stroke-width="6" stroke-dasharray="4 10"/>`;
    }],
  ['garage', 'the-thaw', 'The Thaw', 2,
    (a, b) => `<path d="M200 112V252M139 147L261 217M139 217L261 147" ${stroke(a, 9)}/><path d="M200 140l-16-14M200 140l16-14M200 224l-16 14M200 224l16 14" ${stroke(a, 6)}/><path d="M170 292c-12-16 0-26 0-26s12 10 0 26zM230 300c-10-14 0-22 0-22s10 8 0 22z" fill="${b}"/>`],
  ['', 'the-knot', 'The Knot', 3,
    (a) => `<path d="${trefoil()}" fill="none" stroke="#05070d" stroke-width="30" stroke-linejoin="round"/><path d="${trefoil()}" fill="none" stroke="${a}" stroke-width="14" stroke-linejoin="round"/>`],
];

const stem = (set, slug) => (set ? `${set}-${slug}` : slug);

mkdirSync(OUT, { recursive: true });
// Memories replace the old relic kinds: drop every generated file before writing the new ones.
for (const f of readdirSync(OUT)) if (/\.(svg|json)$/.test(f)) rmSync(`${OUT}/${f}`);

for (const [set, slug, name, rarity, glyph] of MEMORIES) {
  const [rarityName, edge, pips] = RARITIES[rarity];
  const { a, b, name: setName } = SETS[set];
  const dots = Array.from({ length: pips }, (_, i) => `<path d="M${200 + (i - (pips - 1) / 2) * 30} 338l10 12-10 12-10-12z" fill="${edge}"/>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400"><rect width="400" height="400" fill="#05070d"/><path d="M40 20h300l40 40v300l-20 20H60l-40-40V40z" fill="#0b1a24" stroke="${edge}" stroke-width="${3 + pips * 2}"/><circle cx="200" cy="200" r="130" fill="${a}" opacity=".08"/>${glyph(a, b)}${dots}<text x="200" y="68" text-anchor="middle" font-family="sans-serif" font-size="22" font-weight="700" letter-spacing="4" fill="${edge}">${rarityName.toUpperCase()}</text></svg>\n`;
  const file = stem(set, slug);
  const line = LINES[file];
  if (!line) throw new Error(`No line for ${file} in src/market/memoryLines.json`);
  writeFileSync(`${OUT}/${file}.svg`, svg);
  const attributes = [{ trait_type: 'Rarity', value: rarityName }];
  if (setName) attributes.unshift({ trait_type: 'Set', value: setName });
  const meta = {
    name,
    description: line,
    image: `${SITE}/${file}.svg`,
    external_url: 'https://chronicle-of-chagy.netlify.app/market.html',
    attributes,
  };
  writeFileSync(`${OUT}/${file}.json`, `${JSON.stringify(meta, null, 2)}\n`);
}
console.log(`wrote ${MEMORIES.length} Memories to ${OUT}`);
