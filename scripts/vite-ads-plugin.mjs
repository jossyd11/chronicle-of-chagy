// `virtual:chagy-ads`: the ads config for this build mode.
// - default (web) build: `null`. No ad unit IDs, no App ID and no AdMob code in the bundle.
// - `--mode android`: production IDs from src/config/ads.android.json (release APK).
// - `--mode android-staging`: Google's sample test IDs from src/config/ads.test.json only
//   (debug and staging APKs); the production file is not read at all.
// - `--mode ios`: production iOS IDs from src/config/ads.ios.json. That file does not exist until the
//   owner creates the iOS app in AdMob; without it the iOS release build has no ads at all.
// - `--mode ios-staging`: Google's sample iOS IDs from src/config/ads.ios.test.json.
// - `--mode playgama`: no IDs at all; ads go through the Playgama Bridge (the platform's own).
// CHAGY_ADMOB_TEST_DEVICES (comma-separated device IDs from logcat or the Xcode console) registers test devices.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ID = 'virtual:chagy-ads';
const RESOLVED = '\0' + ID;

export const ANDROID_MODES = { android: 'release', 'android-staging': 'staging' };
export const IOS_MODES = { ios: 'release', 'ios-staging': 'staging' };
/** Every app (Capacitor) build mode: no web-only pages, ads through AdMob. */
export const APP_MODES = { ...ANDROID_MODES, ...IOS_MODES };

const ADS_FILES = {
  android: { release: 'ads.android.json', staging: 'ads.test.json' },
  ios: { release: 'ads.ios.json', staging: 'ads.ios.test.json' },
};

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
      const build = APP_MODES[mode];
      if (!build) return 'export default null;\n';
      const os = mode in IOS_MODES ? 'ios' : 'android';
      const path = resolve(root, 'src/config', ADS_FILES[os][build]);
      if (!existsSync(path)) {
        this.warn(`${ADS_FILES[os][build]} not found: this ${os} ${build} build has no ads`);
        return 'export default null;\n';
      }
      const cfg = JSON.parse(readFileSync(path, 'utf8'));
      const devices = (process.env.CHAGY_ADMOB_TEST_DEVICES ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter((s) => /^[A-Za-z0-9-]{8,64}$/.test(s));
      return [
        `export default {`,
        `  kind: 'admob',`,
        `  os: ${JSON.stringify(os)},`,
        `  build: ${JSON.stringify(build)},`,
        `  units: ${JSON.stringify(cfg.units)},`,
        `  testDevices: ${JSON.stringify(devices)},`,
        `  switchUrl: 'https://jossyd11.github.io/chronicle-of-chagy/ads-switch.json',`,
        `  loadProvider: () => import('/src/ui/ads/admobProvider.ts'),`,
        `};`,
      ].join('\n');
    },
  };
}
