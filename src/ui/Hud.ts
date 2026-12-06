import type { WeaponId } from '../core/weapons';
import { WeaponList } from './WeaponList';
import { STAGE_NAMES, type DebtStage } from '../core/timeDebt';
import { DEBT_HINTS } from '../game/lore';

export interface HudState {
  hp: number;
  maxHp: number;
  dash01: number;
  /** Levitation meter, 0..1, and whether CHAGY is hovering right now. */
  lev01: number;
  levitating: boolean;
  region: string;
  clock: string;
  tier: number;
  hostiles: number;
  objective: string;
  mission: string | null;
  prompt: string | null;
  driving: { speed: number; boost01: number } | null;
  radio: string | null;
  score: number;
  mult: number;
  best: number;
  debt: number;
  stage: DebtStage;
  weapon: WeaponId | null;
  ammo01: number;
  wavesCleared: number;
  boss: { name: string; hp01: number } | null;
  powers: PowerChip[];
  flow: { count: number; frac: number; mult: number } | null;
  /** Active squad followers for the companion strip, or null to hide it entirely. */
  squad: SquadChip[] | null;
  /** Total squirrels freed so far this run. */
  freed: number;
}

export interface SquadChip {
  id: string;
  label: string;
  hp01: number;
  state: string;
  color: string;
  /** Whole seconds until a downed ally is back up (shown on its chip). */
  rebootLeft?: number;
  /** A short extra line, e.g. PAKO's release charge. */
  note?: string;
}

export interface PowerChip {
  id: string;
  name: string;
  letter: string;
  color: string;
  frac: number;
  /** Extra text such as remaining shield. */
  note?: string;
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
  private readonly levFill = $('lev-fill');
  private readonly levBar = $('lev-fill').parentElement as HTMLElement;
  private readonly waveLabel = $('wave-label');
  private readonly enemyCount = $('enemy-count');
  private readonly clockLabel = $('clock-label');
  private readonly objective = $('objective');
  private readonly mission = $('mission');
  private readonly prompt = $('prompt');
  private readonly speedo = $('speedo');
  private readonly speedoN = $('speedo-n');
  private readonly speedoBar = $('speedo-bar');
  private readonly radio = $('radio');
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
  private readonly dialogueEl = $('dialogue');
  private readonly dialogueWho = $('dialogue-who');
  private readonly dialogueLine = $('dialogue-line');
  private readonly hurt = $('fx-hurt');
  private readonly backlash = $('fx-backlash');
  private readonly weaponList = new WeaponList($('weapons'));
  private readonly powerbar = $('powerbar');
  private readonly flowEl = $('flow');
  private readonly flowN = $('flow-n');
  private readonly flowM = $('flow-m');
  private readonly flowBar = $('flow-bar');
  private readonly chips = new Map<string, { el: HTMLElement; bar: HTMLElement; note: HTMLElement }>();
  private readonly squadStrip = $('squad');
  private readonly squadChips = new Map<string, { el: HTMLElement; bar: HTMLElement }>();
  private lastFlow = 0;
  private cache = new Map<string, string>();
  private bannerTimer = 0;
  private toastTimer = 0;
  private whisperTimer = 0;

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
    this.levFill.style.transform = `scaleX(${s.lev01})`;
    this.levBar.classList.toggle('hover', s.levitating);
    this.set('wave', this.waveLabel, s.region);
    this.set('en', this.enemyCount, `TIER ${s.tier} · ${s.hostiles} HOSTILE${s.hostiles === 1 ? '' : 'S'} NEAR`);
    this.set('clock', this.clockLabel, s.clock);
    this.set('obj', this.objective, s.objective);
    this.mission.hidden = !s.mission;
    if (s.mission) this.set('mission', this.mission, s.mission);
    this.prompt.hidden = !s.prompt;
    if (s.prompt) this.set('prompt', this.prompt, s.prompt);
    this.speedo.hidden = !s.driving;
    if (s.driving) {
      this.set('speed', this.speedoN, String(Math.round(s.driving.speed * 3.6)));
      this.speedoBar.style.transform = `scaleX(${Math.min(1, s.driving.speed / 26)})`;
    }
    this.radio.hidden = !s.radio;
    if (s.radio) this.set('radio', this.radio, s.radio);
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

    this.updatePowers(s.powers);
    this.updateFlow(s.flow);
    this.updateSquad(s.squad);

    this.weaponList.update(s.weapon, s.ammo01, s.wavesCleared);
  }

  private updatePowers(list: PowerChip[]): void {
    const seen = new Set<string>();
    for (const p of list) {
      seen.add(p.id);
      let c = this.chips.get(p.id);
      if (!c) {
        const el = document.createElement('div');
        el.className = 'pchip';
        el.style.setProperty('--c', p.color);
        el.innerHTML = `<b>${p.letter}</b><span>${p.name}</span><em></em><i><u></u></i>`;
        this.powerbar.appendChild(el);
        c = { el, bar: el.querySelector('u') as HTMLElement, note: el.querySelector('em') as HTMLElement };
        this.chips.set(p.id, c);
      }
      c.bar.style.transform = `scaleX(${p.frac})`;
      c.el.classList.toggle('warn', p.frac < 0.25);
      const note = p.note ?? '';
      if (c.note.textContent !== note) c.note.textContent = note;
    }
    for (const [id, c] of this.chips) {
      if (!seen.has(id)) {
        c.el.remove();
        this.chips.delete(id);
      }
    }
  }

  /** Bottom-left companion strip: one chip per active squirrel follower, portrait colour plus
   *  a health bar and a small state label (FOLLOW/ATTACK/HACK/REBOOT). */
  private updateSquad(list: SquadChip[] | null): void {
    const squad = list ?? [];
    this.squadStrip.hidden = squad.length === 0;
    const seen = new Set<string>();
    for (const s of squad) {
      seen.add(s.id);
      let c = this.squadChips.get(s.id);
      if (!c) {
        const el = document.createElement('div');
        el.className = 'schip';
        el.style.setProperty('--c', s.color);
        el.innerHTML = `<b></b><i><u></u></i>`;
        this.squadStrip.appendChild(el);
        c = { el, bar: el.querySelector('u') as HTMLElement };
        this.squadChips.set(s.id, c);
      }
      c.bar.style.transform = `scaleX(${Math.max(0, s.hp01)})`;
      c.el.classList.toggle('reboot', s.state === 'REBOOT');
      const label = c.el.querySelector('b') as HTMLElement;
      const text = s.state === 'REBOOT' && s.rebootLeft ? `${s.label} · DOWN ${s.rebootLeft}s` : `${s.label} · ${s.note ?? s.state}`;
      if (label.textContent !== text) label.textContent = text;
    }
    for (const [id, c] of this.squadChips) {
      if (!seen.has(id)) {
        c.el.remove();
        this.squadChips.delete(id);
      }
    }
  }

  private updateFlow(f: HudState['flow']): void {
    this.flowEl.hidden = !f || f.count < 2;
    if (!f || f.count < 2) { this.lastFlow = 0; return; }
    this.flowBar.style.transform = `scaleX(${f.frac})`;
    if (f.count !== this.lastFlow) {
      this.lastFlow = f.count;
      this.flowN.textContent = `FLOW x${f.count}`;
      this.flowM.textContent = `SCORE x${f.mult.toFixed(2)}`;
      this.flowEl.classList.remove('pop');
      void this.flowEl.offsetWidth;
      this.flowEl.classList.add('pop');
      this.flowEl.dataset.tier = String(Math.min(3, Math.floor(f.count / 6)));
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

  /** Shows a spoken line (speaker name above it) as a subtitle, or hides it with null. The
   *  caller owns the timing, so subtitles follow game time and pause with the game. */
  setDialogue(line: { speaker: string; text: string } | null): void {
    if (!line) { this.dialogueEl.classList.remove('show'); return; }
    if (this.dialogueLine.textContent !== line.text) {
      this.dialogueWho.textContent = line.speaker;
      this.dialogueLine.textContent = line.text;
    }
    this.dialogueEl.classList.add('show');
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
    this.weaponList.reset();
    for (const c of this.chips.values()) c.el.remove();
    this.chips.clear();
    for (const c of this.squadChips.values()) c.el.remove();
    this.squadChips.clear();
    this.squadStrip.hidden = true;
    this.flowEl.hidden = true;
    this.lastFlow = 0;
  }
}
