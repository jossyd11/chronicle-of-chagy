import { create, createCollection, fetchCollection, mplCore } from '@metaplex-foundation/mpl-core';
import { generateSigner, keypairIdentity, publicKey } from '@metaplex-foundation/umi';
import { createUmi } from '@metaplex-foundation/umi-bundle-defaults';
import { base58 } from '@metaplex-foundation/umi/serializers';
import type { RelicChain } from './relics';

/** Metaplex Core through Umi: the server's authority signs and pays for the collection and every mint. */
export function umiRelicChain(rpcUrl: string, secret: Uint8Array): RelicChain {
  const umi = createUmi(rpcUrl, 'confirmed').use(mplCore());
  const kp = umi.eddsa.createKeypairFromSecretKey(secret);
  umi.use(keypairIdentity(kp));
  return {
    authority: kp.publicKey.toString(),
    async balanceSol() {
      return Number((await umi.rpc.getBalance(kp.publicKey)).basisPoints) / 1e9;
    },
    async createCollection({ name, uri }) {
      const c = generateSigner(umi);
      await createCollection(umi, { collection: c, name, uri }).sendAndConfirm(umi);
      return c.publicKey.toString();
    },
    async mint({ collection, owner, name, uri }) {
      const asset = generateSigner(umi);
      const col = await fetchCollection(umi, publicKey(collection));
      const r = await create(umi, { asset, collection: col, name, uri, owner: publicKey(owner) }).sendAndConfirm(umi);
      return { asset: asset.publicKey.toString(), signature: base58.deserialize(r.signature)[0] };
    },
  };
}
