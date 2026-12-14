import type { RiftChain, RiftConfig } from './rift';

/**
 * Settings (Netlify → Site configuration → Environment variables):
 *   MB_ENABLED=true          run the scheduled draw (reads work without it)
 *   RIFT_NETWORK=devnet|mainnet  (default devnet); RIFT_RPC_URL overrides the RPC
 *   RIFT_AUTHORITY_SECRET    the rift authority's 64-byte secret key (JSON array); required on mainnet.
 *                            On devnet it can instead be stored sealed through /api/rift/admin/setup.
 */
export function riftConfig(): { env: (k: string) => string | undefined; config: RiftConfig } {
  const env = (k: string): string | undefined => {
    const g = globalThis as unknown as { Netlify?: { env?: { get(k: string): string | undefined } }; process?: { env?: Record<string, string | undefined> } };
    return g.Netlify?.env?.get(k) ?? g.process?.env?.[k];
  };
  const network = env('RIFT_NETWORK') === 'mainnet' ? 'mainnet' : 'devnet';
  const rpc = env('RIFT_RPC_URL') ?? (network === 'mainnet' ? 'https://api.mainnet-beta.solana.com' : 'https://api.devnet.solana.com');
  return {
    env,
    config: {
      network,
      envSecret: parseSecret(env('RIFT_AUTHORITY_SECRET')),
      sealKey: env('KICK_CLIENT_SECRET') ?? null,
      // the owner's diagnostics reader key (the same as for Relics); only its hash is here
      adminKeyHash: '372c1d965dc1f062c1248c2c7fc4a8c094a6d532428719e3fa1a47421c3298a8',
      chain: (secret) => lazyChain(rpc, secret),
    },
  };
}

function parseSecret(v: string | undefined): Uint8Array | null {
  if (!v) return null;
  try {
    const arr = JSON.parse(v) as number[];
    return Array.isArray(arr) && arr.length === 64 ? Uint8Array.from(arr) : null;
  } catch {
    return null;
  }
}

/** The Umi client, pre-bundled (npm run build:chains) and loaded only when a call needs it. */
function lazyChain(rpc: string, secret: Uint8Array | null): RiftChain {
  let loaded: Promise<RiftChain> | null = null;
  const get = (): Promise<RiftChain> => (loaded ??= import('./riftChain.gen.mjs').then((m) => m.umiRiftChain(rpc, secret)));
  return {
    authority: async () => (await get()).authority(),
    balanceSol: async () => (await get()).balanceSol(),
    dayAddress: async (d) => (await get()).dayAddress(d),
    readDay: async (d) => (await get()).readDay(d),
    requestDay: async (d) => (await get()).requestDay(d),
  };
}
