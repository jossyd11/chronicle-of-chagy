import { HOST } from '../game/hostPlatform';

/**
 * The About, Terms and Privacy pages (public/*.html), opened in an overlay over the game rather
 * than by navigating away, so a paused run is never lost. The links are real links, so they
 * still work if this module is not running. The overlay is a `[data-overlay]`, so the Android
 * back button closes it (game/platformShell.ts); CLOSE and Escape do too.
 */
export class DocPages {
  private readonly overlay = document.getElementById('doc-overlay') as HTMLElement | null;
  private readonly frame = document.getElementById('doc-frame') as HTMLIFrameElement | null;
  private opener: HTMLElement | null = null;

  constructor() {
    if (!this.overlay || !this.frame) return;
    for (const a of document.querySelectorAll<HTMLAnchorElement>('a[data-doc]')) {
      a.addEventListener('click', (e) => {
        e.preventDefault();
        this.open(a.getAttribute('href') ?? 'about.html', a);
      });
    }
    document.getElementById('doc-close')?.addEventListener('click', () => this.close());
    // capture: Escape closes the page before the game sees it (Escape also resumes a paused run)
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Escape' || this.overlay!.hidden || !HOST.pauseKeys.includes('Escape')) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        this.close();
      },
      true,
    );
    // closed by the back button: give focus back as if CLOSE was pressed
    this.overlay.addEventListener('chagy:overlay-closed', () => this.restoreFocus());
  }

  open(href: string, opener: HTMLElement | null = null): void {
    this.opener = opener;
    // where the host forbids leaving the game, the pages show their outside links as plain text
    this.frame!.src = HOST.externalLinks ? href : `${href}${href.includes('?') ? '&' : '?'}nolinks`;
    this.frame!.title = opener?.textContent?.trim() || 'Document';
    this.overlay!.hidden = false;
    document.getElementById('doc-close')?.focus();
  }

  close(): void {
    if (this.overlay!.hidden) return;
    this.overlay!.hidden = true;
    this.restoreFocus();
  }

  private restoreFocus(): void {
    this.opener?.focus();
    this.opener = null;
  }
}
