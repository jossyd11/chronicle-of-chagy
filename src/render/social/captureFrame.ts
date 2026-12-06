/**
 * Grabs one rendered frame for the share card (S1-R10) without `preserveDrawingBuffer`: a
 * capture is requested, and `afterRender` copies the WebGL canvas into a 2D canvas right after
 * the next `render()`, in the same task, while the drawing buffer still holds the frame. This
 * costs one GPU read-back per finished daily run and nothing on any other frame.
 */
export class FrameGrabber {
  private wanted = false;
  private frameCanvas: HTMLCanvasElement | null = null;
  private onFrame: ((c: HTMLCanvasElement) => void) | null = null;

  constructor(private readonly maxWidth = 1200) {}

  /** The last captured frame, or null if none was taken or it failed. */
  get frame(): HTMLCanvasElement | null {
    return this.frameCanvas;
  }

  /** Ask for the next rendered frame; `done` is called once it is captured. */
  request(done?: (c: HTMLCanvasElement) => void): void {
    this.wanted = true;
    this.onFrame = done ?? null;
  }

  /** Drops a pending request (the end screen was left before the frame came). */
  cancel(): void {
    this.wanted = false;
    this.onFrame = null;
  }

  /** Call right after every `render()`. Does nothing unless a capture was requested. */
  afterRender(src: HTMLCanvasElement): void {
    if (!this.wanted) return;
    this.wanted = false;
    try {
      const scale = Math.min(1, this.maxWidth / Math.max(1, src.width));
      const w = Math.max(1, Math.round(src.width * scale));
      const h = Math.max(1, Math.round(src.height * scale));
      const c = this.frameCanvas ?? document.createElement('canvas');
      c.width = w;
      c.height = h;
      const g = c.getContext('2d');
      if (!g) return;
      g.drawImage(src, 0, 0, w, h);
      this.frameCanvas = c;
      const cb = this.onFrame;
      this.onFrame = null;
      cb?.(c);
    } catch {
      // a lost context or a tainted canvas: the card falls back to a plain background
      this.frameCanvas = null;
    }
  }

  dispose(): void {
    if (this.frameCanvas) { this.frameCanvas.width = 0; this.frameCanvas.height = 0; }
    this.frameCanvas = null;
    this.onFrame = null;
  }
}
