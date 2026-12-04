import { WEAPONS, WEAPON_ORDER, isUnlocked, type WeaponId } from '../core/weapons';
import { TIER_KILLS } from '../core/threat';
import { WEAPON_ROLES, computeWeaponStats, weaponCssColor, weaponHighlight, weaponIconSvg } from './weaponIcons';

/** Weapons with at most this many rounds show one pip per round; the rest get a segmented bar. */
const PIP_LIMIT = 14;
/** Ammo fraction at or below which a weapon's counter warns. */
const LOW_AMMO = 0.25;

interface Card {
  el: HTMLElement;
  pips: HTMLElement[];
  bar: HTMLElement | null;
  count: HTMLElement;
  debt: HTMLElement;
  lock: HTMLElement;
}

const bar = (label: string, v: number): string =>
  `<div class="wstat"><span>${label}</span><i><u style="width:${Math.round(v * 100)}%"></u></i></div>`;

/**
 * The weapon list on the HUD: one card per weapon with its icon, key, name, role, Time Debt cost
 * and ammo. The weapon in hand expands to show Damage, Fire Rate and Reach (read from the real
 * weapon definitions), and a locked weapon says which tier unlocks it. Writes to the DOM only when
 * a value changes, so it is cheap every frame.
 */
export class WeaponList {
  private readonly cards = new Map<WeaponId, Card>();
  private readonly last = new Map<string, string>();
  private lastWeapon: WeaponId | null | undefined;

  constructor(root: HTMLElement) {
    const stats = computeWeaponStats();
    root.textContent = '';
    for (const id of WEAPON_ORDER) {
      const w = WEAPONS[id];
      const s = stats[id];
      const el = document.createElement('div');
      el.className = 'slot';
      el.dataset.w = id;
      el.style.setProperty('--wc', weaponCssColor(id));
      el.style.setProperty('--wc-hi', weaponHighlight(id));
      el.setAttribute('role', 'listitem');
      el.setAttribute('aria-label', `${w.name}, key ${w.key}`);
      const pips = w.maxAmmo <= PIP_LIMIT ? Array.from({ length: w.maxAmmo }, () => '<s></s>').join('') : '';
      el.innerHTML = `
        <b>${w.key}</b>
        <div class="wicon-box">${weaponIconSvg(id)}</div>
        <div class="wmeta">
          <span class="wname">${w.name}</span>
          <span class="wsub"><span class="wrole">${WEAPON_ROLES[id]}</span><em class="wdebt" title="Time Debt added when you materialize this weapon">+${w.debtCost} DEBT</em></span>
        </div>
        <div class="wlock" hidden></div>
        <div class="wdetail">
          ${bar('DMG', s.damage)}${bar('RATE', s.rate)}${bar('REACH', s.reach)}
          <div class="wammo ${pips ? 'pips' : 'segs'}">${pips || '<i><u></u></i>'}<span class="wcount"></span></div>
        </div>`;
      root.append(el);
      this.cards.set(id, {
        el,
        pips: [...el.querySelectorAll<HTMLElement>('.wammo s')],
        bar: el.querySelector<HTMLElement>('.wammo i u'),
        count: el.querySelector<HTMLElement>('.wcount')!,
        debt: el.querySelector<HTMLElement>('.wdebt')!,
        lock: el.querySelector<HTMLElement>('.wlock')!,
      });
    }
  }

  /** Forgets cached values so the next update rewrites everything (used when a run restarts). */
  reset(): void {
    this.last.clear();
    this.lastWeapon = undefined;
  }

  private set(key: string, value: string, write: () => void): void {
    if (this.last.get(key) === value) return;
    this.last.set(key, value);
    write();
  }

  update(weapon: WeaponId | null, ammo01: number, wavesCleared: number): void {
    for (const [id, c] of this.cards) {
      const def = WEAPONS[id];
      const unlocked = isUnlocked(id, wavesCleared);
      const active = weapon === id;
      this.set(`${id}:state`, `${unlocked}:${active}`, () => {
        c.el.classList.toggle('locked', !unlocked);
        c.el.classList.toggle('active', active);
        c.lock.hidden = unlocked;
        if (!unlocked) c.lock.textContent = `LOCKED · TIER ${def.unlockAfterWave} · ${TIER_KILLS[def.unlockAfterWave] ?? '?'} KILLS`;
      });
      if (!active) {
        this.set(`${id}:ammo`, 'off', () => { c.el.classList.remove('low'); });
        continue;
      }
      const rounds = Math.max(0, Math.round(ammo01 * def.maxAmmo));
      this.set(`${id}:ammo`, `${rounds}`, () => {
        c.count.textContent = `${rounds}/${def.maxAmmo}`;
        c.pips.forEach((p, i) => p.classList.toggle('on', i < rounds));
        if (c.bar) c.bar.style.width = `${Math.round(ammo01 * 100)}%`;
        c.el.classList.toggle('low', ammo01 <= LOW_AMMO);
      });
    }
    if (weapon !== this.lastWeapon) {
      this.lastWeapon = weapon;
      if (weapon) {
        const el = this.cards.get(weapon)?.el;
        el?.classList.remove('flash');
        void el?.offsetWidth; // restart the animation
        el?.classList.add('flash');
      }
    }
  }
}
