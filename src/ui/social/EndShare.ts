import type { RunSummary } from '../../core/social';
import { clockText, modName, scoreText, t, type StringKey } from '../../i18n/strings';
import { button, el, setText } from './dom';

export type ShareKind = 'card' | 'story';

export interface EndShareDeps {
  /** Make and share the image; resolves to a status line, and a link to show when the clipboard was refused. */
  share: (kind: ShareKind) => Promise<{ status: string; link?: string }>;
  /** Share links leave the game: hidden where the host does not allow outside links (Playgama 1.2.6). */
  canShare?: () => boolean;
  playToday: () => void;
}

/**
 * End-screen block (S1-R1, S1-R11): the daily Run Summary with Share and Story buttons, or, after
 * a normal run, a button into today's Daily. Inserted into `#end .panel` under the end text.
 */
export class EndShare {
  private readonly root = el('div', 'end-share');
  private busy = false;
  /** The AGAIN button's own label, restored after a daily run. */
  private readonly againText: string;

  constructor(private readonly panel: HTMLElement, private readonly again: HTMLButtonElement, private readonly deps: EndShareDeps) {
    this.againText = again.textContent ?? '';
    this.root.hidden = true;
    // right under the end text, so the score and Share come before the long stats list
    const text = panel.querySelector('#end-text');
    if (text) text.after(this.root);
    else panel.insertBefore(this.root, again);
  }

  /** Shows the summary of a daily run (or the way into today's Daily after a normal run). */
  show(summary: RunSummary | null, newBest: boolean): void {
    // a share from the last end screen that never settled must not lock this one
    this.busy = false;
    this.panel.classList.toggle('daily', !!summary);
    this.root.hidden = false;
    this.root.replaceChildren();
    if (!summary) {
      this.again.textContent = this.againText;
      this.root.append(button('ghost', t('end.newDaily'), () => this.deps.playToday()));
      return;
    }
    this.again.textContent = t('end.again');
    const chip = (key: StringKey, value: string): HTMLElement => {
      const c = el('span', 'es-chip', t(key));
      c.append(el('b', '', value));
      return c;
    };
    const chips = el('div', 'es-chips');
    chips.append(
      chip('stat.allies', String(summary.alliesFreed)),
      chip('stat.defeated', String(summary.enemiesDefeated)),
      chip('stat.contracts', String(summary.contractsCompleted)),
      chip('stat.time', clockText(summary.durationSec)),
    );
    const status = el('div', 'es-status');
    const actions = el('div', 'es-actions');
    const go = (kind: ShareKind): void => void this.run(kind, status, actions);
    const share = button('primary', t('end.share'), () => go('card'));
    actions.append(share, button('ghost', t('end.story'), () => go('story')));
    this.root.append(
      el('div', 'es-label', `${t('end.dailyScore')} · ${t(`faction.${summary.faction}` as StringKey)} · ${modName(summary.modifierId)}`),
      el('div', 'es-score', scoreText(summary.score)),
    );
    if (newBest) this.root.append(el('div', 'es-best', t('end.newBest')));
    if (this.deps.canShare && !this.deps.canShare()) {
      this.root.append(chips, el('div', 'es-note', t('daily.unverified')));
      return;
    }
    this.root.append(chips, actions, status, el('div', 'es-note', t('daily.unverified')));
    // keyboard players land on Share
    requestAnimationFrame(() => { if (!this.root.hidden) share.focus({ preventScroll: true }); });
  }

  hide(): void {
    this.root.hidden = true;
    this.panel.classList.remove('daily');
    this.again.textContent = this.againText;
  }

  private async run(kind: ShareKind, status: HTMLElement, actions: HTMLElement): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const buttons = [...actions.querySelectorAll('button')];
    for (const b of buttons) b.disabled = true;
    setText(status, t('end.sharing'));
    this.root.querySelector('.es-link')?.remove();
    try {
      const r = await this.deps.share(kind);
      setText(status, r.status);
      if (r.link) {
        const input = el('input', 'es-link');
        input.readOnly = true;
        input.value = r.link;
        input.addEventListener('focus', () => input.select());
        status.after(input);
      }
    } catch {
      setText(status, t('end.shareFailed'));
    } finally {
      // a short hold after each share, so a burst of taps is one download, not several
      setTimeout(() => {
        this.busy = false;
        for (const b of buttons) b.disabled = false;
      }, 1200);
    }
  }

  dispose(): void {
    this.root.remove();
  }
}
