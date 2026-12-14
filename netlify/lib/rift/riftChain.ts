import { createSignerFromKeypair, keypairIdentity, publicKey, transactionBuilder, type Signer } from '@metaplex-foundation/umi';
import { createUmi } from '@metaplex-foundation/umi-bundle-defaults';
import { base58, u32 } from '@metaplex-foundation/umi/serializers';
import { RIFT_PROGRAM_ID, type RiftChain } from './rift';

/**
 * The Solana side of the RIFT ORACLE through Umi. Pre-bundled at build time
 * (npm run build:chains → riftChain.gen.mjs) and loaded only when needed, like the Relics client.
 * Account order follows programs/yawa_rift: the #[vrf] macro appends program_identity,
 * vrf_program and slot_hashes after the declared accounts.
 */
const VRF_PROGRAM = publicKey('Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz');
/** MagicBlock's base-layer oracle queue (the same address on mainnet and devnet). */
const ORACLE_QUEUE = publicKey('Cuj97ggrhhidhbu39TijNVqE74xvKJ69gDervRUXAxGh');
const SLOT_HASHES = publicKey('SysvarS1otHashes111111111111111111111111111');
const SYSTEM = publicKey('11111111111111111111111111111111');
/** sha256("global:request_day")[0..8] */
const REQUEST_DAY = Uint8Array.from([0, 173, 125, 82, 253, 152, 185, 175]);

export function umiRiftChain(rpcUrl: string, secret: Uint8Array | null): RiftChain {
  const umi = createUmi(rpcUrl, { commitment: 'confirmed' });
  const program = publicKey(RIFT_PROGRAM_ID);
  const pda = (seeds: Uint8Array[]) => umi.eddsa.findPda(program, seeds)[0];
  const enc = (s: string) => new TextEncoder().encode(s);
  const config = pda([enc('config')]);
  const identity = pda([enc('identity')]);
  const dayAddress = (day: number) => pda([enc('day'), u32().serialize(day)]);
  let signer: Signer | null = null;
  if (secret) {
    const kp = umi.eddsa.createKeypairFromSecretKey(secret);
    signer = createSignerFromKeypair(umi, kp);
    umi.use(keypairIdentity(kp));
  }
  return {
    authority: async () => (signer ? signer.publicKey.toString() : null),
    balanceSol: async () => (signer ? Number((await umi.rpc.getBalance(signer.publicKey)).basisPoints) / 1e9 : 0),
    dayAddress: async (day) => dayAddress(day).toString(),
    readDay: async (day) => {
      const a = await umi.rpc.getAccount(dayAddress(day));
      return a.exists && a.owner.toString() === RIFT_PROGRAM_ID ? a.data : null;
    },
    requestDay: async (day) => {
      if (!signer) throw new Error('read-only rift client');
      const data = new Uint8Array(12);
      data.set(REQUEST_DAY, 0);
      data.set(u32().serialize(day), 8);
      const res = await transactionBuilder()
        .add({
          instruction: {
            programId: program,
            keys: [
              { pubkey: signer.publicKey, isSigner: true, isWritable: true },
              { pubkey: config, isSigner: false, isWritable: false },
              { pubkey: dayAddress(day), isSigner: false, isWritable: true },
              { pubkey: ORACLE_QUEUE, isSigner: false, isWritable: true },
              { pubkey: SYSTEM, isSigner: false, isWritable: false },
              { pubkey: identity, isSigner: false, isWritable: false },
              { pubkey: VRF_PROGRAM, isSigner: false, isWritable: false },
              { pubkey: SLOT_HASHES, isSigner: false, isWritable: false },
            ],
            data,
          },
          signers: [signer],
          bytesCreatedOnChain: 0,
        })
        .sendAndConfirm(umi);
      return base58.deserialize(res.signature)[0];
    },
  };
}
