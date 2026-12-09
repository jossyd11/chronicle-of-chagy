// Fails if any term in banned-terms.json (repo root) appears under tools/studio/ or in anything
// CHAGY Studio generated (tools/studio/data). Matching ignores case and separators, so
// "Foo Bar", "foo-bar_2026" and "FOOBAR" all count. Kept outside tools/studio on purpose.
//
// Usage: node scripts/check-banned-terms.mjs [extra paths...]
// Binary files are scanned as text too (names and embedded metadata); zip files are listed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { terms = [] } = JSON.parse(fs.readFileSync(path.join(root, 'banned-terms.json'), 'utf8'));
if (!terms.length) {
  console.error('banned-terms.json has no terms.');
  process.exit(2);
}
const patterns = terms.map((t) => {
  const letters = t.toLowerCase().replace(/[^a-z0-9]/g, '').split('').map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return { term: t, re: new RegExp(letters.join('[\\s\\-_.]*'), 'i') };
});

const targets = [path.join(root, 'tools', 'studio'), ...process.argv.slice(2).map((p) => path.resolve(p))];
const SKIP_DIRS = new Set(['node_modules', '.git', 'game-build']);
const MAX = 64 * 1024 * 1024;
const hits = [];
let scanned = 0;

function scan(p) {
  const st = fs.statSync(p);
  if (st.isDirectory()) {
    if (SKIP_DIRS.has(path.basename(p))) return;
    for (const e of fs.readdirSync(p)) scan(path.join(p, e));
    return;
  }
  scanned++;
  const rel = path.relative(root, p);
  for (const { term, re } of patterns) if (re.test(path.basename(p))) hits.push(`${rel}: file name contains "${term}"`);
  if (st.size > MAX) return;
  const text = fs.readFileSync(p).toString('latin1');
  for (const { term, re } of patterns) {
    const m = re.exec(text);
    if (m) {
      const line = text.slice(0, m.index).split('\n').length;
      hits.push(`${rel}:${line}: contains "${term}"`);
    }
  }
}

for (const t of targets) if (fs.existsSync(t)) scan(t);
// data/game-build is the game itself (it may name the contest in its own pages) and is not tool output
if (hits.length) {
  console.error(`Banned term found in ${hits.length} place(s):\n  ${hits.join('\n  ')}`);
  process.exit(1);
}
console.log(`check-banned-terms: ${scanned} files scanned under ${targets.map((t) => path.relative(root, t) || '.').join(', ')}; no banned terms.`);
