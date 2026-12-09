#!/usr/bin/env node
// Verifies an Android APK before it is handed to anyone:
// every app.chronicleofchagy.* class the manifest names (application, activities, services,
// receivers, providers) must exist in the APK's code. A missing one makes Android kill the app
// the moment it starts, with no error on screen. Also prints package, launcher and ABIs.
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
  const badging = execFileSync(aapt2, ['dump', 'badging', apk], { encoding: 'utf8' });
  const pkg = /package: name='([^']+)'/.exec(badging)?.[1];
  const launcher = /launchable-activity: name='([^']+)'/.exec(badging)?.[1];
  const abis = /native-code: (.+)/.exec(badging)?.[1] ?? '(none)';
  console.log(`${apk}\n  package ${pkg}\n  launcher ${launcher}\n  ABIs ${abis}\n  manifest classes ${names.size}, missing ${missing.length}`);
  for (const m of missing) console.log(`  MISSING ${m}`);
  if (missing.length || !launcher) failed = true;
}
process.exit(failed ? 1 : 0);
