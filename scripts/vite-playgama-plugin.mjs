// The Playgama archive (Vite mode `playgama`, docs/PLAYGAMA.md):
// - ships playgama/playgama-bridge-config.json next to index.html (the Bridge reads it there);
// - index.html: the controls help says P (not Esc) pauses, and the social-card tags that point at
//   our own site are dropped (the archive carries nothing that points outside);
// - drops files the portal build must not carry (the Android ads switch);
// - zips the folder to chronicle-of-chagy-playgama.zip, index.html at the root, ready to upload.
// The Bridge script itself is added first in <head> by @playgama/bridge/vite (local copy).
import { crc32, deflateRawSync } from 'node:zlib';
import { existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const CONFIG = 'playgama-bridge-config.json';
// ads.txt and the /play/ ad host page are for our own domain only; the portals have their own
const DROP = ['ads-switch.json', 'ads.txt', 'app-ads.txt', 'play', 'streamers', 'press', 'analytics-switch.json', 'vault', 'app', 'relics', 'product.html'];

function walk(dir, root = dir, out = []) {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, root, out);
    else out.push(relative(root, p).split('\\').join('/'));
  }
  return out;
}

/** A plain ZIP (deflate) of `files` under `root`; Latin names only, as Playgama requires. */
function zip(root, files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const name of files) {
    if (!/^[A-Za-z0-9._\-/]+$/.test(name)) throw new Error(`[playgama] file name not allowed in the archive: ${name}`);
    const data = readFileSync(join(root, name));
    const packed = deflateRawSync(data, { level: 9 });
    const useDeflate = packed.length < data.length;
    const body = useDeflate ? packed : data;
    const crc = crc32(data) >>> 0;
    const fname = Buffer.from(name, 'utf8');
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(20, 4);
    head.writeUInt16LE(0x0800, 6); // UTF-8 names
    head.writeUInt16LE(useDeflate ? 8 : 0, 8);
    head.writeUInt32LE(0x21000000, 10); // 1996-08-01 00:00, a fixed date for reproducible archives
    head.writeUInt32LE(crc, 14);
    head.writeUInt32LE(body.length, 18);
    head.writeUInt32LE(data.length, 22);
    head.writeUInt16LE(fname.length, 26);
    locals.push(head, fname, body);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE(20, 4);
    cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(0x0800, 8);
    cen.writeUInt16LE(useDeflate ? 8 : 0, 10);
    cen.writeUInt32LE(0x21000000, 12);
    cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(body.length, 20);
    cen.writeUInt32LE(data.length, 24);
    cen.writeUInt16LE(fname.length, 28);
    cen.writeUInt32LE(offset, 42);
    centrals.push(cen, fname);
    offset += head.length + fname.length + body.length;
  }
  const central = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, central, end]);
}

export function playgamaPackagePlugin() {
  let root = process.cwd();
  let outDir = 'dist-playgama';
  return {
    name: 'chagy-playgama-package',
    apply: 'build',
    configResolved(cfg) {
      root = cfg.root;
      outDir = resolve(cfg.root, cfg.build.outDir);
    },
    transformIndexHtml(html) {
      return html
        .replace(/<kbd>ESC<\/kbd> pause/g, '<kbd>P</kbd> pause')
        .replace(/\s*<meta (?:property|name)="(?:og|twitter):[^"]*" content="https?:\/\/[^"]*"\s*\/?>/g, '');
    },
    generateBundle() {
      const src = resolve(root, 'playgama', CONFIG);
      if (!existsSync(src)) throw new Error(`[playgama] ${src} is missing`);
      JSON.parse(readFileSync(src, 'utf8')); // must be valid JSON, or the platform's build check fails
      this.emitFile({ type: 'asset', fileName: CONFIG, source: readFileSync(src) });
    },
    closeBundle() {
      for (const f of DROP) rmSync(join(outDir, f), { force: true, recursive: true });
      const files = walk(outDir);
      if (!files.includes('index.html') || !files.includes(CONFIG) || !files.includes('playgama-bridge.js')) throw new Error('[playgama] the archive needs index.html, playgama-bridge.js and the config at its root');
      const out = resolve(root, 'chronicle-of-chagy-playgama.zip');
      const z = zip(outDir, files);
      writeFileSync(out, z);
      const bytes = files.reduce((n, f) => n + statSync(join(outDir, f)).size, 0);
      console.log(`[playgama] ${relative(root, out)}: ${files.length} files, ${(bytes / 1048576).toFixed(1)} MB unpacked, ${(z.length / 1048576).toFixed(1)} MB zipped`);
    },
  };
}
