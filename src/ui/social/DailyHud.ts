import { clockText, modName, t } from '../../i18n/strings';
import { el, setText } from './dom';

/** In-run daily pill under the HUD's top-centre block: the modifier and the time left. */
export class DailyHud {
  private readonly root = el('div', 'daily-hud');
  private readonly label = el('span');
  private readonly time = el('b');

  constructor(host: HTMLElement) {
    this.root.hidden = true;
    this.root.append(this.label, this.time);
    host.append(this.root);
  }

  /** Call every frame: `left` is null outside a daily run. Writes the DOM only when text changes. */
  update(modifierId: string | null, left: number | null): void {
    const on = modifierId !== null && left !== null;
    if (this.root.hidden === on) this.root.hidden = !on;
    if (!on) return;
    setText(this.label, t('hud.daily', { mod: modName(modifierId) }));
    setText(this.time, clockText(left));
    this.root.classList.toggle('low', left <= 30);
  }

  dispose(): void {
    this.root.remove();
  }
}
