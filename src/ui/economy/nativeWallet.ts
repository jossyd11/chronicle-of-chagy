import { registerPlugin } from '@capacitor/core';

/**
 * The Android app's Solana wallet (android/app/src/main/java/app/chronicleofchagy/wallet/):
 * Mobile Wallet Adapter to the phone's wallet app, the Seed Vault Wallet on a Seeker.
 * Message signing only. Present only in the Android app.
 */
export interface SolanaWalletPlugin {
  available(): Promise<{ available: boolean }>;
  /**
   * Sign In With Solana in one wallet visit: connect, then sign `template` (siwsTemplate) with the
   * connected address filled in. Rejects with a code: DECLINED, CLOSED, TIMEOUT, WALLET_ERROR,
   * NO_WALLET, BUSY, BAD_REQUEST or FAILED.
   */
  signIn(options: { template: string }): Promise<{ address: string; signedMessage: string; signature: string }>;
  disconnect(): Promise<void>;
}

/** Words for the player, by the plugin's failure code. */
export function walletFailure(err: unknown): { code: string; text: string } {
  const code = (err as { code?: unknown })?.code;
  const msg = err instanceof Error ? err.message : '';
  switch (code) {
    case 'DECLINED': return { code, text: 'Not approved in the wallet. Tap LINK WALLET to try again.' };
    case 'CLOSED': return { code, text: 'The wallet closed before it finished. Tap LINK WALLET and approve both steps: Connect, then Sign In.' };
    case 'TIMEOUT': return { code, text: 'The wallet did not answer in time. Open your wallet app once, then try again.' };
    case 'BUSY': return { code, text: 'Your wallet is already open: finish there first.' };
    case 'NO_WALLET': return { code, text: 'No Solana wallet app found on this phone. Install Phantom, Solflare or Backpack (on a Seeker: the Seed Vault Wallet).' };
    default: return { code: typeof code === 'string' ? code : 'FAILED', text: msg || 'The wallet did not sign in.' };
  }
}

export const SolanaWallet = registerPlugin<SolanaWalletPlugin>('SolanaWallet');

export const isNativeApp = (): boolean => !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.();
