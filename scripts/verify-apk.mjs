#!/usr/bin/env node
// Verifies an Android APK before it is handed to anyone:
// every app.chronicleofchagy.* class the manifest names (application, activities, services,
// receivers, providers) must exist in the APK's code. A missing one makes Android kill the app
// the moment it starts, with no error on screen. Every Room database implementation must keep its
// no-argument constructor (Room creates it by reflection; R8 full mode can drop it, which killed the
// app at start-up). Also prints package, launcher and ABIs.
// Usage: node scripts/verify-apk.mjs <file.apk> [more.apk ...]   (needs ANDROID_HOME, unzip)
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const sdk = process.env.ANDROID_HOME;
if (!sdk) throw new Error('set ANDROID_HOME');
const tools = readdirSync(join(sdk, 'build-tools')).sort();
const aapt2 = join(sdk, 'build-tools', tools[tools.length - 1], 'aapt2');
let failed = false;
for (const apk of process.argv.slice(2)) {
  const xml = execFileSync(aapt2, ['dump', 'xmltree', apk, '--file', 'AndroidManifest.xml'], { encoding: 'utf8' });
  const names = new Set();
  let element = '';
  for (const line of xml.split('\n')) {
    const e = /E: (\w[\w-]*)/.exec(line);
    if (e) element = e[1];
    const n = /android:name\(0x01010003\)="([^"]+)"/.exec(line);
    if (n && ['application', 'activity', 'service', 'receiver', 'provider'].includes(element) && n[1].startsWith('app.chronicleofchagy')) names.add(n[1]);
  }
  const dir = mkdtempSync(join(tmpdir(), 'apk-'));
  execFileSync('unzip', ['-q', '-o', apk, 'classes*.dex', '-d', dir]);
  const dex = readdirSync(dir).filter((f) => f.endsWith('.dex')).map((f) => readFileSync(join(dir, f)).toString('latin1')).join('\n');
  rmSync(dir, { recursive: true, force: true });
  const missing = [...names].filter((n) => !dex.includes(`L${n.replace(/\./g, '/')};`));
  // Room: concrete RoomDatabase subclasses need <init>()
  const dexdump = join(sdk, 'build-tools', tools[tools.length - 1], 'dexdump');
  const dir2 = mkdtempSync(join(tmpdir(), 'apkd-'));
  execFileSync('unzip', ['-q', '-o', apk, 'classes*.dex', '-d', dir2]);
  const classes = new Map();
  for (const f of readdirSync(dir2).filter((x) => x.endsWith('.dex'))) {
    const dump = execFileSync(dexdump, ['-l', 'plain', join(dir2, f)], { encoding: 'latin1', maxBuffer: 1 << 30 });
    for (const block of dump.split(/\nClass #\d+/)) {
      const d = /Class descriptor\s*:\s*'([^']+)'/.exec(block)?.[1];
      if (!d) continue;
      const sup = /Superclass\s*:\s*'([^']+)'/.exec(block)?.[1] ?? '';
      const abstract = /Access flags\s*:\s*0x[0-9a-f]+ \([^)]*ABSTRACT/.exec(block) !== null;
      classes.set(d, { sup, abstract, init: /name\s*:\s*'<init>'/.test(block) });
    }
  }
  rmSync(dir2, { recursive: true, force: true });
  // Room names its generated class <Database>_Impl and keeps that name; R8 may rename RoomDatabase
  // itself, so match on the name (and the parent chain when names survive)
  const isRoom = (d, depth = 0) => depth < 20 && !!d && (d === 'Landroidx/room/RoomDatabase;' || isRoom(classes.get(d)?.sup, depth + 1));
  const roomNoInit = [...classes]
    .filter(([d, c]) => !c.abstract && !c.init && (/Database_Impl;$/.test(d) || (d !== 'Landroidx/room/RoomDatabase;' && isRoom(c.sup))))
    .map(([d]) => d);
  const badging = execFileSync(aapt2, ['dump', 'badging', apk], { encoding: 'utf8' });
  const pkg = /package: name='([^']+)'/.exec(badging)?.[1];
  const launcher = /launchable-activity: name='([^']+)'/.exec(badging)?.[1];
  const abis = /native-code: (.+)/.exec(badging)?.[1] ?? '(none)';
  console.log(`${apk}\n  package ${pkg}\n  launcher ${launcher}\n  ABIs ${abis}\n  manifest classes ${names.size}, missing ${missing.length}\n  Room databases without a constructor: ${roomNoInit.length}`);
  for (const m of missing) console.log(`  MISSING ${m}`);
  for (const m of roomNoInit) console.log(`  NO CONSTRUCTOR ${m}`);
  if (missing.length || roomNoInit.length || !launcher) failed = true;
}
process.exit(failed ? 1 : 0);
