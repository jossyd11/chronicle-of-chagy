// Writes public/relics/<kind>-<rarity>.{svg,json}: the art and metadata the minted relics point to.
// Run with `node scripts/gen-relics.mjs` after changing the tables in src/core/market/rules.ts.
import { mkdirSync, writeFileSync } from 'node:fs';

const SITE = 'https://chronicle-of-chagy.netlify.app/relics';
const KINDS = [
  ['echo', 'Echo Lens', '#6ff7ff', (c) => `<circle cx="182" cy="200" r="62" fill="none" stroke="${c}" stroke-width="12"/><circle cx="222" cy="200" r="62" fill="none" stroke="${c}" stroke-width="12" opacity=".45"/>`],
  ['dilation', 'Dilation Core', '#b18cff', (c) => `<path d="M140 120h120l-120 160h120z" fill="none" stroke="${c}" stroke-width="12" stroke-linejoin="round"/><circle cx="200" cy="200" r="14" fill="${c}"/>`],
  ['overclock', 'Overclock Coil', '#ffb347', (c) => `<path d="M225 105l-80 108h52l-22 82 82-112h-54z" fill="${c}"/>`],
  ['aegis', 'Aegis Plate', '#4da3ff', (c) => `<path d="M200 108l82 32v62c0 48-38 78-82 94-44-16-82-46-82-94v-62z" fill="none" stroke="${c}" stroke-width="12"/><path d="M200 150v100" stroke="${c}" stroke-width="12"/>`],
  ['slipstream', 'Slipstream Fin', '#6dff9c', (c) => `<path d="M120 270c30-110 90-150 170-160-34 48-40 104-28 160z" fill="${c}"/><path d="M96 190h56M84 228h50M100 152h66" stroke="${c}" stroke-width="10"/>`],
  ['nova', 'Nova Shard', '#ff6a4d', (c) => `<path d="M200 96l24 76 78-24-54 60 54 56-78-18-24 72-24-72-78 18 54-56-54-60 78 24z" fill="${c}"/>`],
];
const RARITIES = [
  ['common', 'Common', '#9fb6bd', 1],
  ['rare', 'Rare', '#4da3ff', 2],
  ['epic', 'Epic', '#c46bff', 3],
  ['legendary', 'Legendary', '#ffc94d', 4],
];

mkdirSync('public/relics', { recursive: true });
for (const [kind, kindName, color, glyph] of KINDS) {
  for (const [rarity, rarityName, edge, pips] of RARITIES) {
    const dots = Array.from({ length: pips }, (_, i) => `<path d="M${200 + (i - (pips - 1) / 2) * 30} 326l10 12-10 12-10-12z" fill="${edge}"/>`).join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400"><rect width="400" height="400" fill="#05070d"/><path d="M40 20h300l40 40v300l-20 20H60l-40-40V40z" fill="#0b1a24" stroke="${edge}" stroke-width="${3 + pips * 2}"/><circle cx="200" cy="200" r="130" fill="${color}" opacity=".08"/>${glyph(color)}${dots}<text x="200" y="68" text-anchor="middle" font-family="sans-serif" font-size="22" font-weight="700" letter-spacing="4" fill="${edge}">${rarityName.toUpperCase()}</text></svg>\n`;
    const slug = `${kind}-${rarity}`;
    writeFileSync(`public/relics/${slug}.svg`, svg);
    const meta = {
      name: `${rarityName} ${kindName}`,
      description: 'A relic from the CHAGY Time Market. Rolled with MagicBlock VRF. Chronicle of CHAGY, YAWA ZONE.',
      image: `${SITE}/${slug}.svg`,
      external_url: 'https://chronicle-of-chagy.netlify.app/market.html',
      attributes: [{ trait_type: 'Kind', value: kindName }, { trait_type: 'Rarity', value: rarityName }],
    };
    writeFileSync(`public/relics/${slug}.json`, `${JSON.stringify(meta, null, 2)}\n`);
  }
}
