// Types for riftChain.gen.mjs, which `npm run build:rift-chain` bundles from riftChain.ts.
import type { RiftChain } from './rift';
export declare function umiRiftChain(rpcUrl: string, secret: Uint8Array | null): RiftChain;
