import type { DeepLink, FactionId, SocialProgress } from '../../core/social';
import { scoreText, t } from '../../i18n/strings';
import { button, el } from './dom';

/** The banner sentence for a link (S1-R14). Plain text: the caller puts it in with `textContent`. */
export function linkBannerText(link: DeepLink): string {
  const c = link.code;
  const vars = { team: t(c.f === 'pako' ? 'link.team.pako' : 'link.team.squirrel'), score: scoreText(c.s), date: c.d };
  return link.linkIsToday ? t('link.bannerToday', vars) : t('link.banner', vars);
}

export interface DeepLinkBannerDeps {
  progress: () => SocialProgress;
  pickFaction: (f: FactionId) => void;
  /** Start the daily for this day. */
  play: (date: string) => void;
}

/**
 * Incoming-link banner (S1-R14, S1-R15): "A Team Squirrel player scored 18,420…", marked
 * UNVERIFIED, with Play and Close. It sits in the Daily panel's place on the title screen while
 * open (the panel comes back on Close or Play). A first-time visitor picks a team in the banner,
 * and the pick starts the run. All text goes in through `textContent`.
 */
export class DeepLinkBanner {
  readonly root = el('section', 'link-banner');
  private readonly actions = el('div', 'lb-actions');
  private readonly hint = el('div', 'lb-hint');

  constructor(private readonly host: HTMLElement, private readonly link: DeepLink, private readonly deps: DeepLinkBannerDeps) {
    this.root.setAttribute('role', 'region');
    this.root.setAttribute('aria-label', t('link.aria'));
    const head = el('div', 'lb-head');
    head.append(el('span', 'lb-tag', t('link.unverified')), el('span', 'lb-date', link.code.d));
    const close = button('ghost lb-close', '×', () => this.close());
    close.setAttribute('aria-label', t('link.close'));
    head.append(close);
    this.showPlay();
    this.root.append(head, el('p', 'lb-text', linkBannerText(link)), this.hint, this.actions);
    host.classList.add('has-link');
    host.append(this.root);
  }

  private showPlay(): void {
    this.hint.textContent = '';
    this.actions.replaceChildren(button('primary lb-play', t('link.play'), () => this.onPlay()));
  }

  private onPlay(): void {
    if (this.deps.progress().faction) {
      this.start();
      return;
    }
    // S1-R16: a team is picked once before the first daily; here the pick starts the run
    this.hint.textContent = t('link.pickTeam');
    const pick = (f: FactionId) => () => { this.deps.pickFaction(f); this.start(); };
    const sq = button('ghost lb-team', t('faction.squirrel'), pick('squirrel'));
    this.actions.replaceChildren(sq, button('ghost lb-team', t('faction.pako'), pick('pako')));
    sq.focus();
  }

  private start(): void {
    const date = this.link.playDate;
    this.close();
    this.deps.play(date);
  }

  get open(): boolean {
    return this.root.isConnected;
  }

  close(): void {
    this.root.remove();
    this.host.classList.remove('has-link');
  }
}
