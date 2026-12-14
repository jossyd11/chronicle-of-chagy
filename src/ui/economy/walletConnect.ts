/**
 * Finding a Solana wallet and asking it to sign a message, through the Wallet Standard: browser
 * wallets (Phantom, Solflare, Backpack…) register themselves, and on Android browsers the
 * Mobile Wallet Adapter (@solana-mobile/wallet-standard-mobile, loaded only when needed) offers the
 * phone's own wallet app (Seeker's Seed Vault wallet, Phantom, Solflare). Message signing only:
 * no transaction is ever built here.
 */

import { siwsMessage, type SiwsInput } from '../../core/solana/siws';

interface WalletAccount {
  address: string;
  publicKey: Uint8Array;
}

export interface StdWallet {
  name: string;
  icon: string;
  accounts: readonly WalletAccount[];
  features: Record<string, unknown>;
}

interface ConnectFeature {
  connect(input?: { silent?: boolean }): Promise<{ accounts: readonly WalletAccount[] }>;
}

interface SignMessageFeature {
  signMessage(...inputs: { account: WalletAccount; message: Uint8Array }[]): Promise<{ signedMessage: Uint8Array; signature: Uint8Array }[]>;
}

let mwa: Promise<void> | null = null;

/** Offer the phone's wallet app on Android browsers (Mobile Wallet Adapter). Once. */
function registerMobileWallet(site: string): Promise<void> {
  mwa ??= import('@solana-mobile/wallet-standard-mobile')
    .then((m) => {
      m.registerMwa({
        appIdentity: { name: 'YAWA ZONE', uri: site, icon: 'icon-192.png' },
        chains: ['solana:mainnet'],
      });
    })
    .catch((err) => console.info('[wallet] Mobile Wallet Adapter not available', err));
  return mwa;
}

/** Wallets that can connect and sign a message. */
export async function findWallets(site: string): Promise<StdWallet[]> {
  if (/Android/i.test(navigator.userAgent)) await registerMobileWallet(site);
  const found: StdWallet[] = [];
  type Register = (...ws: StdWallet[]) => () => void;
  const api: { register: Register } = Object.freeze({
    register: (...ws: StdWallet[]) => {
      for (const w of ws) if (!found.includes(w)) found.push(w);
      return () => undefined;
    },
  });
  const onRegister = (e: Event): void => {
    const cb = (e as CustomEvent<(api: { register: Register }) => void>).detail;
    try {
      cb(api);
    } catch {
      /* a broken wallet is skipped */
    }
  };
  window.addEventListener('wallet-standard:register-wallet', onRegister);
  window.dispatchEvent(new CustomEvent('wallet-standard:app-ready', { detail: api }));
  // wallets answer synchronously; give slow ones a moment
  await new Promise((r) => setTimeout(r, 150));
  window.removeEventListener('wallet-standard:register-wallet', onRegister);
  return found.filter((w) => 'standard:connect' in w.features && 'solana:signMessage' in w.features);
}

const toBase64 = (b: Uint8Array): string => {
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s);
};

const fromBytes = (b: Uint8Array): string => toBase64(b);

interface SignInFeature {
  signIn(...inputs: Record<string, string>[]): Promise<{ account: WalletAccount; signedMessage: Uint8Array; signature: Uint8Array }[]>;
}

/**
 * Sign In With Solana through a browser wallet: its own sign-in screen for our domain when it has
 * one (`solana:signIn`), else the same standard message through signMessage after connecting.
 */
export async function signInWithWallet(w: StdWallet, input: SiwsInput): Promise<{ address: string; signedMessage: string; signature: string }> {
  if ('solana:signIn' in w.features) {
    const [out] = await (w.features['solana:signIn'] as SignInFeature).signIn({ ...input });
    if (!out?.signature) throw new Error('The wallet did not sign in.');
    return { address: out.account.address, signedMessage: fromBytes(out.signedMessage), signature: fromBytes(out.signature) };
  }
  const { accounts } = await (w.features['standard:connect'] as ConnectFeature).connect();
  const account = accounts[0];
  if (!account) throw new Error('The wallet shared no account.');
  const text = new TextEncoder().encode(siwsMessage(input, account.address));
  const [out] = await (w.features['solana:signMessage'] as SignMessageFeature).signMessage({ account, message: text });
  if (!out?.signature) throw new Error('The wallet did not sign.');
  return { address: account.address, signedMessage: fromBytes(text), signature: fromBytes(out.signature) };
}

/** Connect to a wallet and have it sign `message`. Returns the address and a base64 signature. */
export async function signWithWallet(w: StdWallet, message: string): Promise<{ address: string; signature: string }> {
  const { accounts } = await (w.features['standard:connect'] as ConnectFeature).connect();
  const account = accounts[0];
  if (!account) throw new Error('The wallet shared no account.');
  const [out] = await (w.features['solana:signMessage'] as SignMessageFeature).signMessage({ account, message: new TextEncoder().encode(message) });
  if (!out?.signature) throw new Error('The wallet did not sign.');
  return { address: account.address, signature: toBase64(out.signature) };
}
