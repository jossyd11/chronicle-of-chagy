import { WEAPONS, WEAPON_ORDER, isUnlocked, type WeaponId } from '../core/weapons';
import { STAGE_NAMES, type DebtStage } from '../core/timeDebt';
import { DEBT_HINTS } from '../game/lore';

export interface HudState {
  hp: number;
  maxHp: number;
  dash01: number;
  wave: number;
  hostiles: number;
  score: number;
  mult: number;
  best: number;
  debt: number;
  stage: DebtStage;
  weapon: WeaponId | null;
  ammo01: number;
  wavesCleared: number;
  boss: { name: string; hp01: number } | null;
}

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
};

/** Thin DOM layer. Writes only when a value changes so it stays cheap at 60 fps. */
export class Hud {
  private readonly root = $('hud');
  private readonly hpFill = $('hp-fill');
  private readonly hpText = $('hp-text');
  private readonly hpBar = this.hpFill.parentElement as HTMLElement;
  private readonly dashFill = $('dash-fill');
  private readonly waveLabel = $('wave-label');
  private readonly enemyCount = $('enemy-count');
  private readonly boss = $('boss');
  private readonly bossName = $('boss-name');
  private readonly bossFill = $('boss-fill');
  private readonly score = $('score');
  private readonly mult = $('mult');
  private readonly hiscore = $('hiscore');
  private readonly debtFill = $('debt-fill');
  private readonly debtText = $('debt-text');
  private readonly debtStage = $('debt-stage');
  private readonly debtPanel = $('debt-panel');
  private readonly debtHint = $('debt-hint');
  private readonly banner = $('banner');
  private readonly bannerTitle = $('banner-title');
  private readonly bannerSub = $('banner-sub');
  private readonly toastEl = $('toast');
  private readonly whisperEl = $('whisper');
  private readonly hurt = $('fx-hurt');
  private readonly backlash = $('fx-backlash');
  private readonly slots = new Map<WeaponId, HTMLElement>();
  private cache = new Map<string, string>();
  private bannerTimer = 0;
  private toastTimer = 0;
  private whisperTimer = 0;
  private lastWeapon: WeaponId | null | undefined;

  constructor() {
    for (const id of WEAPON_ORDER) {
      const el = document.querySelector<HTMLElement>(`.slot[data-w="${id}"]`);
      if (el) this.slots.set(id, el);
    }
  }

  show(v: boolean): void {
    this.root.hidden = !v;
  }

  private set(key: string, el: HTMLElement, text: string): void {
    if (this.cache.get(key) !== text) {
      this.cache.set(key, text);
      el.textContent = text;
    }
  }

  update(s: HudState): void {
    const hpPct = Math.max(0, s.hp / s.maxHp);
    this.hpFill.style.transform = `scaleX(${hpPct})`;
    this.hpBar.classList.toggle('low', hpPct < 0.3);
    this.set('hp', this.hpText, String(Math.ceil(s.hp)));
    this.dashFill.style.transform = `scaleX(${s.dash01})`;
    this.set('wave', this.waveLabel, `WAVE ${s.wave} / 5`);
    this.set('en', this.enemyCount, `${s.hostiles} HOSTILE${s.hostiles === 1 ? '' : 'S'}`);
    this.boss.hidden = !s.boss;
    if (s.boss) {
      this.set('bossName', this.bossName, s.boss.name);
      this.bossFill.style.transform = `scaleX(${Math.max(0, s.boss.hp01)})`;
    }
    this.set('score', this.score, s.score.toLocaleString());
    this.set('mult', this.mult, `DEBT BONUS x${s.mult.toFixed(2)}`);
    this.set('best', this.hiscore, `BEST ${s.best.toLocaleString()}`);

    this.debtFill.style.transform = `scaleX(${s.debt / 100})`;
    this.set('debt', this.debtText, String(Math.floor(s.debt)));
    this.set('stage', this.debtStage, STAGE_NAMES[s.stage]);
    this.debtPanel.dataset.stage = String(s.stage);
    this.set('hint', this.debtHint, DEBT_HINTS[s.stage]);
    this.root.classList.toggle('jitter-1', s.stage === 1);
    this.root.classList.toggle('jitter-2', s.stage === 2);
    this.root.classList.toggle('jitter-3', s.stage === 3);

    for (const [id, el] of this.slots) {
      const def = WEAPONS[id];
      const unlocked = isUnlocked(id, s.wavesCleared);
      el.classList.toggle('locked', !unlocked);
      el.classList.toggle('active', s.weapon === id);
      const em = el.querySelector('em');
      if (em) em.textContent = unlocked ? `+${def.debtCost} DEBT` : 'LOCKED';
      const u = el.querySelector<HTMLElement>('.ammo u');
      if (u) u.style.width = s.weapon === id ? `${Math.round(s.ammo01 * 100)}%` : '0%';
    }
    if (s.weapon !== this.lastWeapon) {
      this.lastWeapon = s.weapon;
      if (s.weapon) {
        const el = this.slots.get(s.weapon);
        el?.classList.remove('flash');
        void el?.offsetWidth;
        el?.classList.add('flash');
      }
    }
  }

  showBanner(title: string, sub: string, boss = false, ms = 2600): void {
    this.bannerTitle.textContent = title;
    this.bannerSub.textContent = sub;
    this.banner.classList.toggle('boss', boss);
    this.banner.classList.add('show');
    window.clearTimeout(this.bannerTimer);
    this.bannerTimer = window.setTimeout(() => this.banner.classList.remove('show'), ms);
  }

  toast(text: string, ms = 2200): void {
    this.toastEl.textContent = text;
    this.toastEl.classList.add('show');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('show'), ms);
  }

  whisper(text: string, stage: number): void {
    let out = text;
    if (stage >= 3) {
      out = [...text].map((c) => (c !== ' ' && Math.random() < 0.08 ? String.fromCharCode(33 + Math.floor(Math.random() * 60)) : c)).join('');
    }
    this.whisperEl.textContent = out;
    this.whisperEl.style.left = `${8 + Math.random() * 40}vw`;
    this.whisperEl.style.top = `${14 + Math.random() * 62}vh`;
    this.whisperEl.style.transform = `rotate(${(Math.random() - 0.5) * 6}deg)`;
    this.whisperEl.classList.add('show');
    window.clearTimeout(this.whisperTimer);
    this.whisperTimer = window.setTimeout(() => this.whisperEl.classList.remove('show'), 2600);
  }

  setHurt(v: number): void {
    this.hurt.style.opacity = String(Math.min(1, v));
  }

  setBacklash(v: number): void {
    this.backlash.style.opacity = String(Math.min(0.9, v * 0.9));
  }

  clearTransient(): void {
    this.banner.classList.remove('show');
    this.toastEl.classList.remove('show');
    this.whisperEl.classList.remove('show');
    this.setHurt(0);
    this.setBacklash(0);
    this.cache.clear();
    this.lastWeapon = undefined;
  }
}
