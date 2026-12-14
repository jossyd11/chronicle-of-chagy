import { registerPlugin } from '@capacitor/core';
import type { SiwsInput } from '../../core/solana/siws';

/**
 * The Android app's Solana wallet (android/app/src/main/java/app/chronicleofchagy/wallet/):
 * Mobile Wallet Adapter to the phone's wallet app, the Seed Vault Wallet on a Seeker.
 * Message signing only. Present only in the Android app.
 */
export interface SolanaWalletPlugin {
  available(): Promise<{ available: boolean }>;
  /** Sign one UTF-8 message; resolves to the wallet's base58 address and a base64 signature. */
  signMessage(options: { message: string }): Promise<{ address: string; signature: string }>;
  /** Sign In With Solana: the wallet builds and signs the standard sign-in message from these fields. */
  signIn(options: SiwsInput): Promise<{ address: string; signedMessage: string; signature: string }>;
  disconnect(): Promise<void>;
}

export const SolanaWallet = registerPlugin<SolanaWalletPlugin>('SolanaWallet');

export const isNativeApp = (): boolean => !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.();
