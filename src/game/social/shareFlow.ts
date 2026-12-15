import { DAILY_SHARE_UTM, encodeShareCode, tagLink, type RunSummary, type ShareMedium } from '../../core/social';
import { modName, scoreText, t } from '../../i18n/strings';
import { renderShareCard, type CardVariant } from '../../render/social/shareCard';

/**
 * Sharing a finished daily run (S1-R11, S1-R13): the link carries a share code, the image is
 * the share card. Web Share with the file when the browser can, otherwise download the image
 * and copy the link (or show it, if the clipboard is refused). No network request is made:
 * the card is drawn locally and the link is only text.
 */

/**
 * The game's own address with the share code and the UTM labels (source, medium, campaign), and
 * no other query (so `?debug` never leaks). The labels are only text in the link: the game does
 * not read them back or send them anywhere.
 */
export function shareLink(summary: RunSummary, medium: ShareMedium = 'copied_link'): string | null {
  const code = encodeShareCode({ d: summary.date, s: summary.score, a: summary.alliesFreed, f: summary.faction });
  if (!code) return null;
  return tagLink(`${location.origin}${location.pathname}?c=${code}`, { ...DAILY_SHARE_UTM, medium });
}

/** What the card prints at the bottom: host and path, without the scheme or the file name. */
export function siteLabel(): string {
  const path = location.pathname.replace(/index\.html$/, '').replace(/\/$/, '');
  return `${location.host}${path}`;
}

export interface ShareOutcome {
  status: string;
  /** Set when the link could not be copied, so the UI can show it. */
  link?: string;
  /** How long the card took (render and encode), ms. */
  ms: number;
  /** How the link left the game: the phone's share sheet, or a saved card and a copied link. Unset when nothing was shared. */
  via?: ShareMedium;
  /** `performance.now()` when the share sheet or the download was triggered. */
  at?: number;
}

function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function copy(text: string): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Card cache for one summary: the landscape card is drawn ahead of time on the end screen, so a
 * tap on Share can open the share sheet at once (browsers only allow it shortly after the tap).
 */
export class CardCache {
  private readonly cards = new Map<CardVariant, { p: Promise<Blob>; ms: Promise<number> }>();
  private pending = 0;

  /** True while a card is being drawn or encoded. */
  get busy(): boolean {
    return this.pending > 0;
  }

  constructor(readonly summary: RunSummary, private readonly frame: () => CanvasImageSource | null) {}

  get(v: CardVariant): { blob: Promise<Blob>; ms: Promise<number> } {
    let c = this.cards.get(v);
    if (!c) {
      const t0 = performance.now();
      this.pending++;
      const p = renderShareCard(v, { summary: this.summary, frame: this.frame(), site: siteLabel() });
      const entry = { p, ms: p.then(() => performance.now() - t0, () => -1) };
      // a failed draw is not kept, so the next tap tries again instead of failing for the whole run
      void p.then(() => this.pending--, () => {
        this.pending--;
        if (this.cards.get(v) === entry) this.cards.delete(v);
      });
      c = entry;
      this.cards.set(v, c);
    }
    return { blob: c.p, ms: c.ms };
  }
}

export async function shareRun(v: CardVariant, cards: CardCache): Promise<ShareOutcome> {
  const s = cards.summary;
  const sheetLink = shareLink(s, 'share_sheet');
  if (!sheetLink) return { status: t('end.shareFailed'), ms: 0 };
  const { blob: blobP, ms: msP } = cards.get(v);
  const blob = await blobP;
  const ms = await msP;
  const name = `chagy-daily-${s.date}${v === 'story' ? '-story' : ''}.png`;
  const text = t('share.text', { score: scoreText(s.score), date: s.date, mod: modName(s.modifierId) });
  const file = typeof File === 'function' ? new File([blob], name, { type: 'image/png' }) : null;
  if (file && typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
    try {
      const at = performance.now();
      const p = navigator.share({ files: [file], title: t('share.title'), text, url: sheetLink });
      await p;
      return { status: t('end.shared'), ms, at, via: 'share_sheet' };
    } catch (e) {
      // the player closed the sheet: nothing to report
      if (e instanceof DOMException && e.name === 'AbortError') return { status: '', ms };
      // anything else (not allowed, too slow): fall back to download and copy
    }
  }
  const link = shareLink(s, 'copied_link') ?? sheetLink;
  const at = performance.now();
  download(blob, name);
  const copied = await copy(link);
  return copied ? { status: t('end.saved'), ms, at, via: 'copied_link' } : { status: t('end.savedNoCopy'), link, ms, at, via: 'copied_link' };
}
