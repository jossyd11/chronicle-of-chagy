// Fails when anything that looks like a secret is in a client bundle (SOL-R5, master plan rule 5).
// Usage: npm run build && npm run check:secrets [dir ...]   (default: dist, which holds the web and Playgama builds)
// It scans text files only (js, html, json, css, svg, txt, webmanifest, map). Matches are printed masked, never in full.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RULES = [
  { id: 'bearer-token', re: /Bearer\s+[A-Za-z0-9._~+/-]{20,}/ },
  { id: 'private-key-block', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { id: 'secret-assignment', re: /\b(?:api[_-]?key|apikey|secret|private[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret|mint[_-]?authority)\b["']?\s*[:=]\s*["'][A-Za-z0-9_\-+/=.]{16,}["']/i },
  // the names of server-only settings: seeing one in a client file means server code leaked into it
  { id: 'server-setting-name', re: /\b(?:ME_API_KEY|SOLANA_RPC_URL|RELIC_COLLECTION_MINT|MINT_AUTHORITY|KICK_CLIENT_SECRET|NETLIFY_BLOBS_TOKEN)\b/ },
  { id: 'rpc-url-with-key', re: /https:\/\/[^\s"'`]*[?&](?:api[_-]?key|apikey|key|token)=[A-Za-z0-9_-]{8,}/i },
  // a base58 secret key (64 bytes) is 87 or 88 characters
  { id: 'base58-secret-key', re: /\b[1-9A-HJ-NP-Za-km-z]{87,88}\b/ },
  // production AdMob ids stay out of the web and Playgama bundles; Google's public test id (3940256099942544) is fine
  { id: 'admob-production-id', re: /ca-app-pub-(?!3940256099942544)\d{16}[~/]\d{10}/ },
];

const TEXT = new Set(['.js', '.mjs', '.cjs', '.html', '.json', '.css', '.svg', '.txt', '.webmanifest', '.map']);

export function mask(s) {
  return s.length <= 12 ? '***' : `${s.slice(0, 4)}…${s.slice(-2)} (${s.length} chars)`;
}

/** Findings in one text: `{ rule, sample }` where the sample is masked. */
export function scanText(text, rules = RULES) {
  const out = [];
  for (const r of rules) {
    const m = r.re.exec(text);
    if (m) out.push({ rule: r.id, sample: mask(m[0]) });
  }
  return out;
}

export function scanDir(dir) {
  const findings = [];
  let files = 0;
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (TEXT.has(path.extname(e.name).toLowerCase())) {
        files++;
        for (const f of scanText(fs.readFileSync(p, 'utf8'))) findings.push({ file: path.relative(process.cwd(), p), ...f });
      }
    }
  };
  if (fs.existsSync(dir)) walk(dir);
  return { files, findings };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dirs = process.argv.slice(2).length ? process.argv.slice(2) : ['dist'];
  let bad = 0;
  for (const d of dirs) {
    if (!fs.existsSync(d)) { console.error(`check-secrets: ${d} does not exist (build first)`); process.exit(2); }
    const { files, findings } = scanDir(d);
    console.log(`check-secrets: ${d}: ${files} files scanned, ${findings.length} finding(s)`);
    for (const f of findings) console.log(`  ${f.file}  [${f.rule}]  ${f.sample}`);
    bad += findings.length;
  }
  process.exit(bad ? 1 : 0);
}
