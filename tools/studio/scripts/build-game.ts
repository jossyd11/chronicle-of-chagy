/**
 * Builds the game with the capture bridge into data/game-build (VITE_CAPTURE=1), records the
 * commit, and proves the bridge is there. The production build (npm run build at the repo root)
 * is untouched: it never sets VITE_CAPTURE.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { GAME_BUILD, GAME_ROOT, writeJson } from '../server/paths.ts';

const vite = path.join(GAME_ROOT, 'node_modules', '.bin', process.platform === 'win32' ? 'vite.cmd' : 'vite');
if (!fs.existsSync(vite)) {
  console.error('The game has no node_modules. Run "npm ci" at the repo root first.');
  process.exit(1);
}
execFileSync(vite, ['build', '--outDir', GAME_BUILD, '--emptyOutDir'], { cwd: GAME_ROOT, stdio: 'inherit', env: { ...process.env, VITE_CAPTURE: '1' } });
const assets = fs.readdirSync(path.join(GAME_BUILD, 'assets'));
const bridge = assets.some((f) => f.startsWith('captureBridge'));
if (!bridge) {
  console.error('The capture bridge chunk is missing from the capture build.');
  process.exit(1);
}
let commit = 'unknown';
try {
  commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: GAME_ROOT }).toString().trim();
  const dirty = execFileSync('git', ['status', '--porcelain', '--', 'src'], { cwd: GAME_ROOT }).toString().trim();
  if (dirty) commit += '-dirty';
} catch { /* not a git checkout */ }
writeJson(path.join(GAME_BUILD, '.studio-build.json'), { commit, builtAt: new Date().toISOString(), bridge });
console.log(`capture build ready at ${path.relative(GAME_ROOT, GAME_BUILD)} (game ${commit.slice(0, 12)})`);
