import { bestFor, daysPlayedThisWeek, msToNextUtcDay, type DailyChallenge, type FactionId, type SocialProgress } from '../../core/social';
import { countdownText, modDesc, modName, scoreText, t } from '../../i18n/strings';
import { button, el, setText } from './dom';

export interface DailyPanelDeps {
  now: () => number;
  today: () => string;
  challenge: () => DailyChallenge;
  progress: () => SocialProgress;
  pickFaction: (f: FactionId) => void;
  play: (c: DailyChallenge) => void;
}

/**
 * Title-screen Daily Challenge panel (S1-R5, S1-R7, S1-R16): today's modifier, a countdown to
 * the next UTC day, the best score today, days played this week, the team pick and Play.
 * It lives inside `#title`, so it is hidden whenever the title is. The countdown ticks once a
 * second while visible, and the panel rebuilds itself when the UTC day changes.
 */
export class DailyPanel {
  readonly root = el('section', 'daily-panel');
  private readonly kicker = el('div', 'dp-kicker');
  private readonly mod = el('div', 'dp-mod');
  private readonly desc = el('div', 'dp-desc');
  private readonly next = el('div', 'dp-line dp-next');
  private readonly best = el('div', 'dp-line dp-best');
  /** RIFT ORACLE: shown only when today's world was drawn on Solana. */
  private readonly oracle = el('div', 'dp-line dp-oracle');
  private readonly team = el('div', 'dp-team');
  private readonly hint = el('div', 'dp-hint');
  private readonly teamButtons: Record<FactionId, HTMLButtonElement>;
  private day = '';
  private timer = 0;

  constructor(host: HTMLElement, private readonly deps: DailyPanelDeps) {
    this.root.setAttribute('aria-label', t('daily.kicker'));
    this.teamButtons = {
      squirrel: button('ghost', t('faction.squirrel'), () => this.pick('squirrel')),
      pako: button('ghost', t('faction.pako'), () => this.pick('pako')),
    };
    this.team.append(this.teamButtons.squirrel, this.teamButtons.pako);
    const play = button('dp-play', t('daily.play'), () => this.onPlay());
    const actions = el('div', 'dp-actions');
    actions.append(this.team, play);
    this.root.append(this.kicker, this.mod, this.desc, el('div', 'dp-note', t('daily.rules')), this.oracle, this.next, this.best, el('div', 'dp-line dp-teamlabel', t('daily.team')), this.hint, actions, el('div', 'dp-note', t('daily.unverified')));
    host.append(this.root);
    this.refresh();
    this.timer = window.setInterval(() => this.tick(), 1000);
  }

  /** Re-reads the challenge and progress (call when the title shows again). */
  refresh(): void {
    const c = this.deps.challenge();
    const p = this.deps.progress();
    this.day = c.date;
    setText(this.kicker, `${t('daily.kicker')} · ${c.date}`);
    setText(this.mod, modName(c.modifierId));
    setText(this.desc, modDesc(c.modifierId));
    this.oracle.replaceChildren();
    this.oracle.hidden = !c.oracle;
    if (c.oracle) {
      const a = el('a', 'dp-verify', t('daily.oracleVerify'));
      a.href = c.oracle.explorer;
      a.target = '_blank';
      a.rel = 'noopener';
      this.oracle.append(el('span', '', t('daily.oracle')), a);
    }
    const b = bestFor(p, c.date);
    this.best.replaceChildren(el('span', '', b > 0 ? t('daily.best', { score: scoreText(b) }) : t('daily.bestNone')), el('b', '', t('daily.week', { n: daysPlayedThisWeek(p, c.date) })));
    for (const f of ['squirrel', 'pako'] as const) this.teamButtons[f].setAttribute('aria-pressed', String(p.faction === f));
    this.team.classList.remove('need');
    setText(this.hint, '');
    this.tick();
  }

  private tick(): void {
    if (this.root.offsetParent === null) return; // hidden: nothing to update
    if (this.deps.today() !== this.day) { this.refresh(); return; } // a new UTC day (S1-R6)
    setText(this.next, t('daily.next', { time: countdownText(msToNextUtcDay(this.deps.now())) }));
  }

  private pick(f: FactionId): void {
    this.deps.pickFaction(f);
    this.refresh();
  }

  private onPlay(): void {
    if (!this.deps.progress().faction) {
      // S1-R16: pick a team once before the first daily
      this.team.classList.add('need');
      setText(this.hint, t('daily.pickTeam'));
      this.teamButtons.squirrel.focus();
      return;
    }
    this.deps.play(this.deps.challenge());
  }

  dispose(): void {
    window.clearInterval(this.timer);
    this.root.remove();
  }
}
