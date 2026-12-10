/** Devnet wallets: an instant guest key kept in this browser, or an injected wallet (Phantom, Solflare). */
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, Transaction, TransactionInstruction } from '@solana/web3.js';
import { base } from './chain';
import { S } from './strings';

const STORE = 'chagy-market-guest';

interface Injected {
  publicKey: PublicKey | null;
  connect(): Promise<unknown>;
  signTransaction(tx: Transaction): Promise<Transaction>;
}

export interface Wallet {
  kind: 'guest' | 'extension';
  publicKey: PublicKey;
  sign(tx: Transaction): Promise<Transaction>;
}

/** True when this browser already holds a guest key. Checking never creates one. */
export function hasStoredGuest(): boolean {
  try {
    return localStorage.getItem(STORE) !== null;
  } catch {
    return false;
  }
}

/** The guest key is for devnet only: it sits in this browser's storage. */
export function guestWallet(): Wallet {
  let key: Keypair | null = null;
  try {
    const saved = localStorage.getItem(STORE);
    if (saved) key = Keypair.fromSecretKey(new Uint8Array(JSON.parse(saved) as number[]));
  } catch {
    key = null;
  }
  if (!key) {
    key = Keypair.generate();
    try {
      localStorage.setItem(STORE, JSON.stringify([...key.secretKey]));
    } catch {
      // private window: the wallet lasts until the page closes
    }
  }
  const pair = key;
  return {
    kind: 'guest',
    publicKey: pair.publicKey,
    sign: async (tx) => {
      tx.partialSign(pair);
      return tx;
    },
  };
}

export async function extensionWallet(): Promise<Wallet> {
  const w = window as unknown as { phantom?: { solana?: Injected }; solflare?: Injected; solana?: Injected };
  const provider = w.phantom?.solana ?? w.solflare ?? w.solana;
  if (!provider) throw new Error(S.wallet.noExtension);
  await provider.connect();
  const publicKey = provider.publicKey;
  if (!publicKey) throw new Error(S.wallet.noAddress);
  return { kind: 'extension', publicKey, sign: (tx) => provider.signTransaction(tx) };
}

/** Signs, sends and waits for confirmation on Solana or on the rollup. */
export async function send(wallet: Wallet, ixs: TransactionInstruction[], connection: Connection = base): Promise<string> {
  const latest = await connection.getLatestBlockhash();
  const tx = new Transaction({ feePayer: wallet.publicKey, ...latest }).add(...ixs);
  const signed = await wallet.sign(tx);
  const signature = await connection.sendRawTransaction(signed.serialize(), { skipPreflight: connection !== base });
  const result = await connection.confirmTransaction({ signature, ...latest });
  if (result.value.err) throw new Error(S.wallet.txFailed(JSON.stringify(result.value.err)));
  return signature;
}

export const balanceSol = async (wallet: Wallet): Promise<number> => (await base.getBalance(wallet.publicKey)) / LAMPORTS_PER_SOL;

export async function airdrop(wallet: Wallet): Promise<void> {
  const signature = await base.requestAirdrop(wallet.publicKey, LAMPORTS_PER_SOL);
  await base.confirmTransaction({ signature, ...(await base.getLatestBlockhash()) });
}
