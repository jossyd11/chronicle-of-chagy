import { WEAPONS, WEAPON_ORDER, isUnlocked, type WeaponId } from '../core/weapons';
import type { Input } from '../game/input';
import { weaponCssColor, weaponHighlight, weaponIconSvg } from './weaponIcons';

const STICK_RADIUS = 58;
/** CAM button: pixels of sideways travel before a tap becomes a camera turn. */
const CAM_DRAG_SLOP = 10;
/** CAM button drag is a small target, so it turns a little faster than a mouse drag. */
const CAM_DRAG_GAIN = 1.6;

export interface TouchState {
  weapon: WeaponId | null;
  ammo01: number;
  wavesCleared: number;
  /** Show the drive/exit button, and what it says. */
  act: string | null;
  /** Show the Unbind Rift Cage button (its own key now, independent of drive/exit). */
  unbind: boolean;
  driving: boolean;
  dash01: number;
  /** 0..1 boost-hop readiness (1 = ready). */
  hop01: number;
  /** 0..1 levitation meter, and whether CHAGY is off the ground. */
  lev01: number;
  airborne: boolean;
  /** While charging: 0..1 charge level. Otherwise: 0..1 cooldown readiness (1 = ready). */
  visor01: number;
  visorCharging: boolean;
}

type Kind = 'move' | 'aim';

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
};

/**
 * Floating twin-stick controls.
 *  - Left half: move stick, appears under the thumb.
 *  - Right half: aim stick. Dragging aims and fires (auto-fire while held).
 *  - Buttons: four weapons, dash, pause. Each uses its own pointer, so you can move, aim,
 *    and tap a button at the same time.
 */
export class TouchControls {
  private readonly root = $('touch');
  private readonly pointers: Record<Kind, number> = { move: -1, aim: -1 };
  private readonly bases: Record<Kind, HTMLElement> = { move: $('stick-move'), aim: $('stick-aim') };
  private readonly knobs: Record<Kind, HTMLElement> = {
    move: this.bases.move.firstElementChild as HTMLElement,
    aim: this.bases.aim.firstElementChild as HTMLElement,
  };
  private readonly weaponBtns = new Map<WeaponId, HTMLElement>();
  private readonly dashBtn = $('t-dash');
  private readonly dashFill = this.dashBtn.querySelector<HTMLElement>('u');
  private readonly jumpBtn = $('t-jump');
  private readonly jumpFill = this.jumpBtn.querySelector<HTMLElement>('u');
  private readonly hopBtn = $('t-hop');
  private readonly hopFill = this.hopBtn.querySelector<HTMLElement>('u');
  private readonly visorBtn = $('t-visor');
  private readonly visorFill = this.visorBtn.querySelector<HTMLElement>('u');
  private readonly actBtn = $('t-act');
  private readonly unbindBtn = $('t-unbind');
  private readonly radioBtn = $('t-radio');
  private visible = false;

  constructor(private readonly input: Input) {
    this.bindZone($('zone-move'), 'move');
    this.bindZone($('zone-aim'), 'aim');

    for (const id of WEAPON_ORDER) {
      const btn = document.querySelector<HTMLElement>(`.tw[data-w="${id}"]`);
      if (!btn) continue;
      this.weaponBtns.set(id, btn);
      const em = btn.querySelector('em');
      if (em) em.textContent = `+${WEAPONS[id].debtCost}`;
      // the weapon's own icon and colour replace the plain text name
      const label = btn.querySelector('span');
      if (label) label.innerHTML = weaponIconSvg(id);
      btn.style.setProperty('--wc', weaponCssColor(id));
      btn.style.setProperty('--wc-hi', weaponHighlight(id));
      this.bindButton(btn, `Digit${WEAPONS[id].key}`);
    }
    this.bindButton(this.dashBtn, 'Space');
    this.bindButton($('t-pause'), 'KeyP'); // P pauses on every build (Esc is the browser's on Playgama)
    this.bindButton(this.actBtn, 'KeyE');
    this.bindButton(this.unbindBtn, 'KeyG');
    this.bindButton($('t-scrub'), 'KeyR');
    this.bindButton(this.radioBtn, 'KeyQ');
    this.bindButton($('t-melee'), 'KeyF');
    // tap to jump, hold to levitate (the same key the parry used to take)
    this.bindButton(this.jumpBtn, 'KeyC');
    this.bindButton($('t-punch'), 'KeyX');
    this.bindCamButton($('t-cam')); // tap: swap the camera shoulder; drag sideways: turn the camera
    this.bindButton(this.hopBtn, 'KeyZ');
    // visor is hold-to-charge: bindButton already maps pointerdown/up to virtualPress/Release,
    // which sets and clears the held state, so isHeld('KeyV') works for touch as well as keyboard
    this.bindButton(this.visorBtn, 'KeyV');

    // The page must never scroll, zoom or select while playing.
    const stop = (e: Event): void => {
      if (this.visible) e.preventDefault();
    };
    document.addEventListener('touchmove', stop, { passive: false });
    document.addEventListener('gesturestart', stop as EventListener);
    document.addEventListener('dblclick', stop);
  }

  show(v: boolean): void {
    this.visible = v;
    this.root.hidden = !v;
    if (!v) this.releaseAll();
  }

  private releaseAll(): void {
    for (const k of ['move', 'aim'] as const) {
      this.pointers[k] = -1;
      this.bases[k].classList.remove('on');
      this.input.setStick(k, 0, 0, false);
    }
  }

  /** Tap swaps the shoulder (KeyB); dragging sideways turns the camera all the way round. */
  private bindCamButton(el: HTMLElement): void {
    let id = -1;
    let lastX = 0;
    let travel = 0;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (id !== -1) return;
      id = e.pointerId;
      lastX = e.clientX;
      travel = 0;
      el.setPointerCapture?.(e.pointerId);
      el.classList.add('down');
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      const before = travel;
      travel += Math.abs(dx);
      // a small wobble is still a tap; past that it is a turn (counted from the slop point on,
      // so the turn does not lag the finger by the slop)
      if (travel > CAM_DRAG_SLOP) this.input.addOrbit(Math.sign(dx) * (travel - Math.max(before, CAM_DRAG_SLOP)) * CAM_DRAG_GAIN);
    });
    const up = (e: PointerEvent): void => {
      if (e.pointerId !== id) return;
      id = -1;
      el.classList.remove('down');
      if (travel <= CAM_DRAG_SLOP && e.type === 'pointerup') {
        this.input.virtualPress('KeyB');
        navigator.vibrate?.(8);
        requestAnimationFrame(() => this.input.virtualRelease('KeyB'));
      }
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    // capture can be lost without an up or cancel (the controls hidden mid-drag): never stay locked
    el.addEventListener('lostpointercapture', (e) => {
      if (e.pointerId !== id) return;
      id = -1;
      el.classList.remove('down');
    });
  }

  private bindButton(el: HTMLElement, code: string): void {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      el.classList.add('down');
      this.input.virtualPress(code);
      navigator.vibrate?.(8);
    });
    const up = (): void => {
      el.classList.remove('down');
      this.input.virtualRelease(code);
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', up);
  }

  private bindZone(zone: HTMLElement, kind: Kind): void {
    let ox = 0;
    let oy = 0;
    zone.addEventListener('pointerdown', (e) => {
      if (this.pointers[kind] !== -1) return;
      e.preventDefault();
      this.pointers[kind] = e.pointerId;
      try {
        zone.setPointerCapture(e.pointerId);
      } catch {
        /* pointer already gone; events still reach the zone */
      }
      ox = e.clientX;
      oy = e.clientY;
      const base = this.bases[kind];
      base.style.left = `${ox}px`;
      base.style.top = `${oy}px`;
      base.classList.add('on');
      this.knobs[kind].style.transform = 'translate(-50%, -50%)';
      this.input.setStick(kind, 0, 0, true);
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.pointers[kind]) return;
      e.preventDefault();
      let dx = e.clientX - ox;
      let dy = e.clientY - oy;
      const len = Math.hypot(dx, dy);
      if (len > STICK_RADIUS) {
        // let the base follow the thumb so a long drag never leaves the stick stuck at its edge
        const pull = len - STICK_RADIUS;
        ox += (dx / len) * pull;
        oy += (dy / len) * pull;
        this.bases[kind].style.left = `${ox}px`;
        this.bases[kind].style.top = `${oy}px`;
        dx = e.clientX - ox;
        dy = e.clientY - oy;
      }
      this.knobs[kind].style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      this.input.setStick(kind, dx / STICK_RADIUS, dy / STICK_RADIUS, true);
    });
    const end = (e: PointerEvent): void => {
      if (e.pointerId !== this.pointers[kind]) return;
      this.pointers[kind] = -1;
      this.bases[kind].classList.remove('on');
      this.input.setStick(kind, 0, 0, false);
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
    zone.addEventListener('lostpointercapture', end);
  }

  update(s: TouchState): void {
    if (!this.visible) return;
    for (const [id, el] of this.weaponBtns) {
      const unlocked = isUnlocked(id, s.wavesCleared);
      el.classList.toggle('locked', !unlocked);
      el.classList.toggle('active', s.weapon === id);
      const bar = el.querySelector<HTMLElement>('u');
      if (bar) bar.style.transform = `scaleX(${s.weapon === id ? s.ammo01 : 0})`;
    }
    this.actBtn.hidden = !s.act;
    if (s.act) this.actBtn.firstElementChild!.textContent = s.act;
    this.unbindBtn.hidden = !s.unbind;
    this.radioBtn.hidden = !s.driving;
    this.dashBtn.classList.toggle('ready', s.dash01 >= 1);
    if (this.dashFill) this.dashFill.style.transform = `scaleY(${s.dash01})`;
    this.jumpBtn.classList.toggle('ready', !s.airborne && s.lev01 >= 1);
    this.jumpBtn.classList.toggle('hover', s.airborne);
    if (this.jumpFill) this.jumpFill.style.transform = `scaleY(${s.lev01})`;
    this.hopBtn.classList.toggle('ready', s.hop01 >= 1);
    if (this.hopFill) this.hopFill.style.transform = `scaleY(${s.hop01})`;
    this.visorBtn.classList.toggle('ready', !s.visorCharging && s.visor01 >= 1);
    this.visorBtn.classList.toggle('charging', s.visorCharging);
    if (this.visorFill) this.visorFill.style.transform = `scaleY(${s.visor01})`;
  }
}
