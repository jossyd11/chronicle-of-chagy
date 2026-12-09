/**
 * Secret scan of the built admin UI (data/app-build). Fails if anything that looks like an API
 * key, a token, or the value of any secret-looking variable in .env ends up in the client bundle.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DATA, STUDIO_ROOT } from '../server/paths.ts';

const dir = path.join(DATA, 'app-build');
if (!fs.existsSync(dir)) {
  console.error('No UI build. Run "npm run build" first.');
  process.exit(2);
}
const patterns: [string, RegExp][] = [
  ['openai-style key', /\bsk-[A-Za-z0-9_-]{20,}/],
  ['anthropic key', /\bsk-ant-[A-Za-z0-9_-]{20,}/],
  ['github token', /\bgh[pousr]_[A-Za-z0-9]{30,}/],
  ['aws key', /\bAKIA[0-9A-Z]{16}\b/],
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['bearer token literal', /Bearer\s+[A-Za-z0-9._-]{24,}/],
  ['env var name', /\b(?:LLM_API_KEY|STUDIO_ADMIN_TOKEN)\b/],
];
const envValues: string[] = [];
const envFile = path.join(STUDIO_ROOT, '.env');
if (fs.existsSync(envFile)) {
  for (const l of fs.readFileSync(envFile, 'utf8').split('\n')) {
    const m = /^\s*([A-Z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD)[A-Z0-9_]*)\s*=\s*(.+?)\s*$/.exec(l);
    if (m && m[2].length >= 8) envValues.push(m[2].replace(/^["']|["']$/g, ''));
  }
}
const hits: string[] = [];
let files = 0;
const walk = (d: string): void => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { walk(p); continue; }
    files++;
    const t = fs.readFileSync(p, 'utf8');
    for (const [name, re] of patterns) if (re.test(t)) hits.push(`${path.relative(dir, p)}: ${name}`);
    for (const v of envValues) if (t.includes(v)) hits.push(`${path.relative(dir, p)}: value of a secret from .env`);
  }
};
walk(dir);
if (hits.length) {
  console.error(`Secrets in the client bundle:\n  ${hits.join('\n  ')}`);
  process.exit(1);
}
console.log(`check-secrets: ${files} client files scanned, no secrets (${envValues.length} .env secret value(s) checked).`);
