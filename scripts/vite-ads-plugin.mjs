// `virtual:chagy-ads`: the ads config for this build mode.
// - default (web) build: `null`. No ad unit IDs, no App ID and no AdMob code in the bundle.
// - `--mode android`: production IDs from src/config/ads.android.json (release APK).
// - `--mode android-staging`: Google's sample test IDs from src/config/ads.test.json only
//   (debug and staging APKs); the production file is not read at all.
// - `--mode fireos`: the Amazon Appstore build (docs/FIRE_OS.md). DT Exchange standalone
//   (src/config/ads.fireos.json), never Google Mobile Ads: Fire OS devices mostly lack Google
//   Play Services, which AdMob needs. A placeholder config (no real DT Console app yet) ships
//   with no ads, same as any build with no ads config at all.
// - `--mode playgama`: no IDs at all; ads go through the Playgama Bridge (the platform's own).
// CHAGY_ADMOB_TEST_DEVICES (comma-separated device IDs from logcat) registers test devices.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ID = 'virtual:chagy-ads';
const RESOLVED = '\0' + ID;

export const ANDROID_MODES = { android: 'release', 'android-staging': 'staging', fireos: 'fireos' };

/** @param {string} mode */
export function adsConfigPlugin(mode) {
  let root = process.cwd();
  return {
    name: 'chagy-ads-config',
    configResolved(cfg) {
      root = cfg.root;
    },
    resolveId(source) {
      return source === ID ? RESOLVED : null;
    },
    load(id) {
      if (id !== RESOLVED) return null;
      if (mode === 'playgama') return `export default { kind: 'playgama', loadProvider: () => import('/src/ui/ads/playgamaProvider.ts') };\n`;
      if (mode === 'fireos') {
        // Amazon Appstore build: DT Exchange standalone, never Google Mobile Ads (docs/FIRE_OS.md).
        // Its own switch key ('fireos' in ads-switch.json), independent of the dApp Store's release/staging.
        const cfg = JSON.parse(readFileSync(resolve(root, 'src/config', 'ads.fireos.json'), 'utf8'));
        return [
          `export default {`,
          `  kind: 'dtexchange',`,
          `  appId: ${JSON.stringify(cfg.appId)},`,
          `  placements: ${JSON.stringify(cfg.placements)},`,
          `  switchUrl: 'https://yawazoneera.netlify.app/ads-switch.json',`,
          `  loadProvider: () => import('/src/ui/ads/dtExchangeProvider.ts'),`,
          `};`,
        ].join('\n');
      }
      const build = ANDROID_MODES[mode];
      if (!build) return 'export default null;\n';
      const file = build === 'release' ? 'ads.android.json' : 'ads.test.json';
      const cfg = JSON.parse(readFileSync(resolve(root, 'src/config', file), 'utf8'));
      const devices = (process.env.CHAGY_ADMOB_TEST_DEVICES ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter((s) => /^[A-Za-z0-9-]{8,64}$/.test(s));
      return [
        `export default {`,
        `  kind: 'admob',`,
        `  build: ${JSON.stringify(build)},`,
        `  units: ${JSON.stringify(cfg.units)},`,
        `  testDevices: ${JSON.stringify(devices)},`,
        // the game's site (Netlify) serves public/ads-switch.json; builds up to 1.0.0 read the GitHub Pages copy
        `  switchUrl: 'https://yawazoneera.netlify.app/ads-switch.json',`,
        `  loadProvider: () => import('/src/ui/ads/admobProvider.ts'),`,
        `};`,
      ].join('\n');
    },
  };
}
