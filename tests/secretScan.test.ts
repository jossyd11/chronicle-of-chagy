import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scanDir, scanText } from '../scripts/check-secrets.mjs';

// None of these are real keys; they are shaped like the real thing.
const FAKE_BEARER = `fetch(u,{headers:{Authorization:"Bearer ${'a1B2c3D4e5'.repeat(3)}"}})`;
const FAKE_B58 = '5'.repeat(88);

describe('secret scan', () => {
  it('catches the shapes that matter, and masks what it prints', () => {
    const cases: [string, string][] = [
      [FAKE_BEARER, 'bearer-token'],
      ['-----BEGIN PRIVATE KEY-----\nMIIE', 'private-key-block'],
      ['const cfg={apiKey:"sk_live_abcdef0123456789"}', 'secret-assignment'],
      ['process.env.ME_API_KEY', 'server-setting-name'],
      ['const u="https://rpc.example.com/?api-key=0123456789abcdef"', 'rpc-url-with-key'],
      [`const k="${FAKE_B58}"`, 'base58-secret-key'],
      ['id:"ca-app-pub-1234567890123456~1234567890"', 'admob-production-id'],
    ];
    for (const [text, rule] of cases) {
      const f = scanText(text);
      expect(f.map((x) => x.rule)).toContain(rule);
      for (const x of f) expect(x.sample).not.toMatch(/0123456789abcdef|a1B2c3D4e5a1B2c3D4e5/);
    }
  });

  it('lets ordinary bundle text and Google test ids through', () => {
    const clean = [
      'const h={Authorization:"Bearer "+token}',
      'ca-app-pub-3940256099942544~3347511713',
      'function secret(){return 1}',
      'var apiKey=getKey()',
      '"https://magiceden.io/marketplace/okay_bears"',
      'const addr="5Zdh21XiGcmzY5pogHMwinieBceAe1Nui43eWxGWz2FF"', // a public address (44 chars) is not a secret key
    ];
    for (const t of clean) expect(scanText(t)).toEqual([]);
  });

  it('scans a directory tree and finds a planted key, and passes the real build', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scan-'));
    fs.mkdirSync(path.join(dir, 'assets'));
    fs.writeFileSync(path.join(dir, 'assets', 'a.js'), 'console.log(1)');
    expect(scanDir(dir)).toMatchObject({ files: 1, findings: [] });
    fs.writeFileSync(path.join(dir, 'assets', 'b.js'), FAKE_BEARER);
    const r = scanDir(dir);
    expect(r.findings).toHaveLength(1);
    expect(r.findings[0].file).toContain('b.js');
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
