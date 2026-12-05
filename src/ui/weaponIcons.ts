import { WEAPONS, WEAPON_ORDER, type WeaponId } from '../core/weapons';

/**
 * Original vector icons for the seven weapons, drawn here as SVG strings (no image files, so
 * nothing to load and nothing to license). Every icon is 120 x 44, faces right, and is coloured
 * through CSS: `currentColor` is the weapon's colour and `--wc-hi` its bright highlight.
 * Static markup only; none of it contains user input.
 */
const HI = 'stroke="var(--wc-hi,#fff)" stroke-opacity=".85" stroke-width="1"';
const GLOW = 'fill="var(--wc-hi,#fff)"';

const ICONS: Record<WeaponId, string> = {
  // Chrono Pistol: slide, barrel, raked grip, trigger guard, glowing muzzle
  pistol: `
    <rect x="20" y="9" width="70" height="13" rx="2.5" fill="currentColor" fill-opacity=".22" ${HI}/>
    <rect x="88" y="12" width="17" height="7" rx="1.5" fill="currentColor" fill-opacity=".5" ${HI}/>
    <path d="M34 22h22l-6 17H31z" fill="currentColor" fill-opacity=".3" ${HI}/>
    <path d="M58 22v7q0 4 4 4h5" fill="none" stroke="currentColor" stroke-width="2"/>
    <path d="M28 15.5h50" stroke="currentColor" stroke-width="2" stroke-dasharray="6 4"/>
    <circle cx="108" cy="15.5" r="3" ${GLOW}/>`,
  // Scatter Coil: twin coiled barrels, stock, wide muzzle flare
  scatter: `
    <rect x="22" y="8" width="74" height="9" rx="2" fill="currentColor" fill-opacity=".25" ${HI}/>
    <rect x="22" y="19" width="74" height="9" rx="2" fill="currentColor" fill-opacity=".25" ${HI}/>
    <path d="M32 6v24M42 6v24M52 6v24M62 6v24M72 6v24" stroke="currentColor" stroke-width="2"/>
    <path d="M22 11 6 17v14l16-3z" fill="currentColor" fill-opacity=".3" ${HI}/>
    <path d="M96 12.5l16-7M96 12.5l18 0M96 23.5l18 0M96 23.5l16 7" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    <circle cx="97" cy="18" r="3" ${GLOW}/>`,
  // Temporal Lance: long spear, ringed shaft, barbed head, time-trail
  lance: `
    <path d="M4 22h86" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>
    <path d="M4 22h86" stroke="var(--wc-hi,#fff)" stroke-opacity=".8" stroke-width="1"/>
    <path d="M90 14l26 8-26 8 5-8z" fill="currentColor" fill-opacity=".55" ${HI}/>
    <circle cx="30" cy="22" r="6" fill="none" stroke="currentColor" stroke-width="2"/>
    <circle cx="58" cy="22" r="5" fill="none" stroke="currentColor" stroke-width="2"/>
    <path d="M14 14l8 4M14 30l8-4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    <circle cx="116" cy="22" r="2.2" ${GLOW}/>`,
  // Visor Laser: eye-covering visor band with a slit and a long beam
  laser: `
    <path d="M10 10h46q8 0 10 6v8q-2 6-10 6H10q-4-5-4-10t4-10z" fill="currentColor" fill-opacity=".25" ${HI}/>
    <rect x="16" y="19" width="42" height="6" rx="3" ${GLOW}/>
    <path d="M66 22h46" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-opacity=".35"/>
    <path d="M66 22h46" stroke="var(--wc-hi,#fff)" stroke-width="2" stroke-linecap="round"/>
    <path d="M24 10V4M40 10V4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    <circle cx="112" cy="22" r="3" ${GLOW}/>`,
  // Fracture Hammer: haft, block head, shockwave arcs
  hammer: `
    <path d="M10 36 70 18" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>
    <path d="M10 36 70 18" stroke="var(--wc-hi,#fff)" stroke-opacity=".7" stroke-width="1"/>
    <path d="M62 6h30l6 6v16l-6 6H62l-6-6V12z" fill="currentColor" fill-opacity=".4" ${HI}/>
    <path d="M70 12h16v16H70z" fill="none" stroke="currentColor" stroke-width="2"/>
    <path d="M102 8q10 14 0 28M108 4q15 18 0 36" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    <circle cx="78" cy="20" r="2.5" ${GLOW}/>`,
  // Rift Seeker: finned missile with a curving homing trail
  seeker: `
    <path d="M14 36q24-2 44-12" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="3 4" stroke-linecap="round"/>
    <path d="M40 22q0-9 8-9h46l18 9-18 9H48q-8 0-8-9z" fill="currentColor" fill-opacity=".28" ${HI}/>
    <path d="M52 13 44 4h14l8 9M52 31l-8 9h14l8-9" fill="currentColor" fill-opacity=".45" ${HI}/>
    <path d="M60 22h36" stroke="currentColor" stroke-width="2"/>
    <circle cx="108" cy="22" r="3" ${GLOW}/>
    <circle cx="34" cy="22" r="3" fill="currentColor" fill-opacity=".5"/>
    <circle cx="26" cy="22" r="2" fill="currentColor" fill-opacity=".3"/>`,
  // Horizon Rail: long fluted barrel, scope on a rail, bipod, skeleton stock
  sniper: `
    <path d="M4 20h16l6-4h20v12H26l-6 8H8z" fill="currentColor" fill-opacity=".28" ${HI}/>
    <rect x="44" y="17" width="68" height="6" rx="1.5" fill="currentColor" fill-opacity=".45" ${HI}/>
    <rect x="40" y="6" width="30" height="7" rx="3.5" fill="currentColor" fill-opacity=".3" ${HI}/>
    <path d="M48 13v4M62 13v4" stroke="currentColor" stroke-width="2"/>
    <path d="M86 23l-6 14M90 23l6 14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    <path d="M52 20h56" stroke="var(--wc-hi,#fff)" stroke-opacity=".7" stroke-width="1" stroke-dasharray="5 3"/>
    <circle cx="70" cy="9.5" r="2" ${GLOW}/>
    <circle cx="114" cy="20" r="2.4" ${GLOW}/>`,
};

/** Complete `<svg>` markup for a weapon's icon. */
export function weaponIconSvg(id: WeaponId): string {
  return `<svg class="wicon" viewBox="0 0 120 44" role="img" aria-hidden="true" focusable="false">${ICONS[id]}</svg>`;
}

/** Short role tag shown under the name, so the list tells you what each weapon is FOR. */
export const WEAPON_ROLES: Record<WeaponId, string> = {
  pistol: 'ALL-ROUND',
  scatter: 'CROWD CLEAR',
  lance: 'PIERCES LINES',
  laser: 'CONTINUOUS BEAM',
  hammer: 'CLOSE SHOCKWAVE',
  seeker: 'HOMING',
  sniper: 'LONG RANGE · SCOPE',
};

export interface WeaponStats {
  /** Each is 0..1, relative to the best weapon in the set, so the bars compare like with like. */
  damage: number;
  rate: number;
  reach: number;
}

function raw(id: WeaponId): { damage: number; rate: number; reach: number } {
  const w = WEAPONS[id];
  // damage per trigger pull (a scatter volley is seven pellets)
  const damage = w.damage * w.pellets;
  const rate = 1 / w.fireInterval;
  // hitscan weapons have a range; projectiles reach as far as speed x lifetime
  const reach = w.hitscan ? w.range : w.speed * w.life;
  return { damage, rate, reach };
}

/**
 * Damage, fire rate and reach for every weapon, normalised against the best of each. Computed
 * from the real weapon definitions, so the bars stay true if the balance numbers change.
 */
export function computeWeaponStats(): Record<WeaponId, WeaponStats> {
  const r = Object.fromEntries(WEAPON_ORDER.map((id) => [id, raw(id)])) as Record<WeaponId, ReturnType<typeof raw>>;
  const max = {
    damage: Math.max(...WEAPON_ORDER.map((id) => r[id].damage)),
    rate: Math.max(...WEAPON_ORDER.map((id) => r[id].rate)),
    reach: Math.max(...WEAPON_ORDER.map((id) => r[id].reach)),
  };
  const n = (v: number, m: number): number => (m > 0 ? Math.min(1, Math.max(0.06, v / m)) : 0.06);
  return Object.fromEntries(
    WEAPON_ORDER.map((id) => [id, { damage: n(r[id].damage, max.damage), rate: n(r[id].rate, max.rate), reach: n(r[id].reach, max.reach) }]),
  ) as Record<WeaponId, WeaponStats>;
}

/** CSS colour string for a weapon, from its numeric colour. */
export function weaponCssColor(id: WeaponId): string {
  return `#${WEAPONS[id].color.toString(16).padStart(6, '0')}`;
}

/** A lighter tint of the weapon colour for highlights and glow. */
export function weaponHighlight(id: WeaponId): string {
  const c = WEAPONS[id].color;
  const mix = (v: number): number => Math.round(v + (255 - v) * 0.55);
  const r = mix((c >> 16) & 255);
  const g = mix((c >> 8) & 255);
  const b = mix(c & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}
