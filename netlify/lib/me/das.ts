import { isSolanaAddress, type HeldToken } from '../../../src/core/solana/me';

/**
 * The secondary source for holdings (SOL-R4): a standard Solana RPC that supports the Digital Asset Standard
 * (`getAssetsByOwner`), used only when Magic Eden fails. The RPC URL is a server secret (it usually carries a key).
 * Written from the DAS specification and tested against a fake; it has NOT been run against a live DAS endpoint.
 */
export async function holdingsFromDas(
  fetchFn: typeof fetch,
  rpcUrl: string,
  owner: string,
  collectionMint: string,
  timeoutMs = 8000,
): Promise<HeldToken[] | null> {
  if (!isSolanaAddress(owner) || !isSolanaAddress(collectionMint)) return null;
  let res: Response;
  try {
    res = await fetchFn(rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 'relics', method: 'getAssetsByOwner', params: { ownerAddress: owner, page: 1, limit: 1000 } }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    return null;
  }
  if (!res.ok) return null;
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    return null;
  }
  const items = (json as { result?: { items?: unknown } } | null)?.result?.items;
  if (!Array.isArray(items)) return null;
  const out: HeldToken[] = [];
  for (const it of items) {
    if (!it || typeof it !== 'object') continue;
    const a = it as { id?: unknown; grouping?: unknown; content?: { metadata?: { name?: unknown }; links?: { image?: unknown } } };
    const inCollection = Array.isArray(a.grouping) && a.grouping.some((g: { group_key?: unknown; group_value?: unknown }) => g?.group_key === 'collection' && g.group_value === collectionMint);
    if (!inCollection || !isSolanaAddress(a.id)) continue;
    const name = typeof a.content?.metadata?.name === 'string' ? a.content.metadata.name : 'Relic';
    const img = typeof a.content?.links?.image === 'string' && a.content.links.image.startsWith('https://') ? a.content.links.image : null;
    out.push({ mint: a.id, name: name.slice(0, 80), image: img });
    if (out.length >= 50) break;
  }
  return out;
}
