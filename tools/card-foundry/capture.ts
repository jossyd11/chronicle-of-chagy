/** C2: render every card's art in the capture studio. Output: cards/out/art/<id>.png (3000 x 4200, transparent). */
import fs from 'node:fs';
import path from 'node:path';
import { ART_PX } from './geometry';
import { regionPalette } from './palette';
import type { CardDef } from './schema';
import { OUT, STUDIO_DIR, launchBrowser, mkdirs, serve } from './runtime';
import type { StudioSpec } from '../../src/cardstudio/spec';

const hexNum = (h: string): number => parseInt(h.replace('#', ''), 16);

export function specFor(c: CardDef): StudioSpec {
  const bounce = hexNum(regionPalette(c.background ?? 'biochemical-campus').ground);
  return {
    id: c.id,
    subject: c.studio.subject,
    ref: c.studio.ref,
    weapon: c.studio.weapon,
    action: c.studio.action,
    pose: c.studio.camera,
    width: ART_PX.w,
    height: ART_PX.h,
    rim: hexNum(c.studio.rim),
    bounce,
  };
}

export async function captureArt(cards: CardDef[], log: (s: string) => void): Promise<void> {
  if (!fs.existsSync(path.join(STUDIO_DIR, 'index.html'))) throw new Error('Studio build missing. Run: npm run cards:studio');
  const dir = path.join(OUT, 'art');
  mkdirs(dir);
  const server = await serve(STUDIO_DIR);
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 900 } });
    const problems: string[] = [];
    page.on('pageerror', (e) => problems.push(String(e)));
    await page.goto(server.url);
    await page.waitForFunction(() => (window as unknown as { __cardstudio?: unknown }).__cardstudio, undefined, { timeout: 60000 });
    for (const c of cards) {
      const spec = specFor(c);
      const t0 = Date.now();
      const res = await page.evaluate(async (s) => {
        const r = await (window as unknown as { __cardstudio: { capture(s: unknown): Promise<{ dataUrl: string; box: unknown }> } }).__cardstudio.capture(s);
        return { dataUrl: r.dataUrl, box: r.box };
      }, spec);
      const buf = Buffer.from(res.dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64');
      fs.writeFileSync(path.join(dir, `${c.id}.png`), buf);
      log(`art ${c.id}  ${(buf.length / 1e6).toFixed(1)} MB  ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    }
    if (problems.length) throw new Error(`studio page errors:\n${problems.join('\n')}`);
  } finally {
    await browser.close();
    server.close();
  }
}
