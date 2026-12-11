import { BACK_EXIT_WINDOW_MS, backAction, detectPlatform, type GamePhase, type PlatformInfo } from '../core/platform/platform';
import { IOS_BUILD } from '../config/buildMode';

/**
 * Phone and app-shell behaviour around the game, kept out of Game.ts (which only exposes a few
 * hooks):
 * - Android back button: closes an open overlay, pauses a run, never quits a run, and leaves the
 *   app only on a second press after a visible "press back again" prompt (native shell). In a
 *   browser opened with `?src=dappstore` the same rules run on history navigation; the plain web
 *   build keeps the browser's own back behaviour.
 * - Backgrounding: pauses the run and suspends audio; audio comes back on the next gesture.
 * - WebGL context loss: pauses, shows a notice, rebuilds the render pipeline on restore, and
 *   offers a reload if the context does not come back.
 * - The platform flag (`web` or `dappstore`) on `<html data-platform>` and `window.__chagyPlatform`.
 */
export interface ShellHooks {
  phase(): GamePhase;
  pause(): void;
  suspendAudio(): void;
  resumeAudio(): void;
  /** Re-creates render targets and recompiles materials after a context restore. */
  restoreGraphics(): void;
}

/** If a lost WebGL context has not come back by then, offer a reload (ms). */
const CONTEXT_RESTORE_WAIT_MS = 6000;

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
}

export function readPlatform(): PlatformInfo {
  const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  let native = false;
  try {
    native = !!cap?.isNativePlatform?.();
  } catch {
    native = false;
  }
  return detectPlatform({ search: location.search, native });
}

export class PlatformShell {
  readonly info: PlatformInfo;
  private exitArmedAt: number | null = null;
  private note: HTMLElement | null = null;
  private noteTimer = 0;
  private exitApp: (() => void) | null = null;

  constructor(private readonly hooks: ShellHooks, private readonly canvas: HTMLCanvasElement) {
    this.info = readPlatform();
    document.documentElement.dataset.platform = this.info.platform;
    (window as unknown as { __chagyPlatform: PlatformInfo }).__chagyPlatform = this.info;
    this.bindBackground();
    this.bindContextLoss();
    // the plain web build keeps the browser's own back behaviour
    if (this.info.native) void this.bindNativeBack();
    else if (this.info.platform === 'dappstore') this.bindHistoryBack();
    // iPhone and iPad: no status bar and no home indicator (the Android activity does this natively)
    if (IOS_BUILD && this.info.native) void this.hideIosBars();
  }

  private async hideIosBars(): Promise<void> {
    try {
      const { SystemBars } = await import('@capacitor/core');
      await SystemBars.hide();
    } catch (err) {
      console.info('[shell] system bars could not be hidden', err);
    }
  }

  /** One press of back, from either the native button or browser history. */
  back(): void {
    const now = performance.now();
    const action = backAction({ phase: this.hooks.phase(), overlayOpen: !!this.openOverlay(), exitArmedAt: this.exitArmedAt, now, canExit: !!this.exitApp });
    if (action !== 'confirm-exit' && action !== 'exit') this.exitArmedAt = null;
    switch (action) {
      case 'close-overlay': {
        const o = this.openOverlay();
        if (o) {
          o.hidden = true;
          o.dispatchEvent(new CustomEvent('chagy:overlay-closed', { bubbles: true }));
        }
        break;
      }
      case 'pause':
        this.hooks.pause();
        break;
      case 'stay':
        this.notify('PAUSED · TAP RESUME TO CONTINUE');
        break;
      case 'confirm-exit':
        this.exitArmedAt = now;
        this.notify(this.exitApp ? 'PRESS BACK AGAIN TO EXIT' : 'PRESS BACK AGAIN TO LEAVE THE GAME', BACK_EXIT_WINDOW_MS);
        break;
      case 'exit':
        this.exitApp?.();
        break;
    }
  }

  private openOverlay(): HTMLElement | null {
    const all = document.querySelectorAll<HTMLElement>('[data-overlay]');
    for (let i = all.length - 1; i >= 0; i--) if (!all[i].hidden) return all[i];
    return null;
  }

  private async bindNativeBack(): Promise<void> {
    try {
      const { App } = await import('@capacitor/app');
      this.exitApp = () => void App.exitApp();
      // with a listener registered, Capacitor no longer navigates back or closes the app itself
      await App.addListener('backButton', () => this.back());
    } catch (err) {
      console.warn('[shell] native back button unavailable', err);
    }
  }

  /**
   * Browsers: keep one guard entry on top of the history. Back pops it; we handle the press and
   * push it again, so back pauses rather than leaving. The second press inside the exit window
   * is let through, so a browser user can still leave the page.
   */
  private bindHistoryBack(): void {
    const push = (): void => history.pushState({ chagyGuard: true }, '');
    if (!(history.state as { chagyGuard?: boolean } | null)?.chagyGuard) push();
    window.addEventListener('popstate', () => {
      const leaving = this.exitArmedAt !== null && performance.now() - this.exitArmedAt <= BACK_EXIT_WINDOW_MS && (this.hooks.phase() === 'title' || this.hooks.phase() === 'ended') && !this.openOverlay();
      if (leaving) {
        history.back();
        return;
      }
      this.back();
      push();
    });
  }

  private bindBackground(): void {
    const toBackground = (): void => {
      if (this.hooks.phase() === 'playing') this.hooks.pause();
      this.hooks.suspendAudio();
    };
    // audio may only resume from a gesture, so arm one on return
    const toForeground = (): void => {
      const once = (): void => {
        this.hooks.resumeAudio();
        window.removeEventListener('pointerdown', once, true);
        window.removeEventListener('keydown', once, true);
      };
      window.addEventListener('pointerdown', once, true);
      window.addEventListener('keydown', once, true);
    };
    document.addEventListener('visibilitychange', () => (document.hidden ? toBackground() : toForeground()));
    // the Capacitor shell also fires these on the document when the activity pauses and resumes
    document.addEventListener('pause', toBackground);
    document.addEventListener('resume', toForeground);
    window.addEventListener('pagehide', toBackground);
  }

  private bindContextLoss(): void {
    let waitTimer = 0;
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault(); // tells the browser we will restore, so it may give the context back
      if (this.hooks.phase() === 'playing') this.hooks.pause();
      this.showGfxNotice('RESTORING GRAPHICS…', false);
      window.clearTimeout(waitTimer);
      waitTimer = window.setTimeout(() => this.showGfxNotice('GRAPHICS WERE RESET BY THE DEVICE', true), CONTEXT_RESTORE_WAIT_MS);
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      window.clearTimeout(waitTimer);
      try {
        this.hooks.restoreGraphics();
        this.hideGfxNotice();
      } catch (err) {
        console.error('[shell] graphics restore failed', err);
        this.showGfxNotice('GRAPHICS WERE RESET BY THE DEVICE', true);
      }
    });
  }

  private showGfxNotice(text: string, offerReload: boolean): void {
    let el = document.getElementById('gfx-lost');
    if (!el) {
      el = document.createElement('div');
      el.id = 'gfx-lost';
      el.setAttribute('role', 'alert');
      el.innerHTML = '<p></p><button type="button" class="primary" hidden>RELOAD</button>';
      el.querySelector('button')!.addEventListener('click', () => location.reload());
      document.body.appendChild(el);
    }
    el.querySelector('p')!.textContent = text;
    el.querySelector('button')!.hidden = !offerReload;
    el.hidden = false;
  }

  private hideGfxNotice(): void {
    const el = document.getElementById('gfx-lost');
    if (el) el.hidden = true;
  }

  /** A short line at the top of the screen, above every menu (the HUD toast hides with the HUD). */
  private notify(text: string, ms = 1800): void {
    if (!this.note) {
      this.note = document.createElement('div');
      this.note.id = 'shell-note';
      this.note.setAttribute('role', 'status');
      document.body.appendChild(this.note);
    }
    this.note.textContent = text;
    this.note.classList.add('show');
    window.clearTimeout(this.noteTimer);
    this.noteTimer = window.setTimeout(() => this.note?.classList.remove('show'), ms);
  }
}
