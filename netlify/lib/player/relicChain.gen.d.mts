// Types for relicChain.gen.mjs, which `npm run build:relic-chain` bundles from relicChain.ts.
import type { RelicChain } from './relics';
export declare function umiRelicChain(rpcUrl: string, secret: Uint8Array): RelicChain;
