/**
 * Which build this is, from the Vite mode (inlined at build time, so the other builds' code drops out):
 * - web (default): Netlify and GitHub Pages; the only build with the Debt Exchange and no app store rules;
 * - `playgama`: the Playgama portal package;
 * - `android`, `android-staging`: the Android app (Solana dApp Store); release and test builds;
 * - `ios`, `ios-staging`: the iPhone and iPad app, installed outside the App Store (docs/IOS.md).
 */
const MODE: string = import.meta.env.MODE;

export const ANDROID_BUILD = MODE.startsWith('android');
export const IOS_BUILD = MODE.startsWith('ios');
/** A Capacitor app build (Android or iOS): bundled files, native plugins, no web-only pages. */
export const APP_BUILD = ANDROID_BUILD || IOS_BUILD;
export const PLAYGAMA_BUILD = MODE === 'playgama';
/** The plain web build. */
export const WEB_BUILD = !APP_BUILD && !PLAYGAMA_BUILD;
