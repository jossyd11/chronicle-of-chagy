/** `package.json` version, injected by `vite.config.ts`. */
declare const __APP_VERSION__: string;

/** The ads config for this build mode (scripts/vite-ads-plugin.mjs); null in the web build. Typed in src/ui/ads/adsBuild.ts. */
declare module 'virtual:chagy-ads' {
  const config: unknown;
  export default config;
}
