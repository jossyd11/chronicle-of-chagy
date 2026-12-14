/**
 * Sign In With Solana (SIWS): the standard sign-in message wallets recognise. Instead of an
 * anonymous text, the wallet shows a proper "Sign in to yawazoneera.netlify.app" screen and checks
 * that the domain is the one asking. That is what removes the caution wallets show for unknown
 * plain-text signatures. Same format as Phantom's SIWS and Solana Mobile's MWA sign-in. Pure.
 */

export interface SiwsInput {
  domain: string;
  statement: string;
  uri: string;
  version: '1';
  chainId: string;
  /** At least 8 letters and digits (MWA requires it). */
  nonce: string;
  issuedAt: string;
  expirationTime: string;
}

/** The message text for this input and address, field order as the standard (and MWA) writes it. */
export function siwsMessage(i: SiwsInput, address: string): string {
  const head = `${i.domain} wants you to sign in with your Solana account:\n${address}`;
  const fields = [`URI: ${i.uri}`, `Version: ${i.version}`, `Chain ID: ${i.chainId}`, `Nonce: ${i.nonce}`, `Issued At: ${i.issuedAt}`, `Expiration Time: ${i.expirationTime}`];
  return `${head}\n\n${i.statement}\n\n${fields.join('\n')}`;
}

/** Where the address goes in a template the Android app fills in once the wallet has connected. */
export const SIWS_ADDRESS_SLOT = '{ADDRESS}';

/** The message with the address left open (the native wallet plugin fills it in). */
export const siwsTemplate = (i: SiwsInput): string => siwsMessage(i, SIWS_ADDRESS_SLOT);

/**
 * Does a signed sign-in message (as the wallet built it) belong to this request? Wallets may
 * leave out optional fields or add others, so the checks are on what matters: our domain on the
 * first line, the signing address, our statement, our nonce, and not expired.
 */
export function checkSiws(text: string, expect: SiwsInput, address: string, now: number): string | null {
  const lines = text.split('\n');
  if (lines[0] !== `${expect.domain} wants you to sign in with your Solana account:`) return 'wrong domain';
  if (lines[1] !== address) return 'wrong address';
  if (!lines.includes(expect.statement)) return 'wrong statement';
  if (!lines.includes(`Nonce: ${expect.nonce}`)) return 'wrong nonce';
  const exp = lines.find((l) => l.startsWith('Expiration Time: '));
  const when = Date.parse((exp ?? `Expiration Time: ${expect.expirationTime}`).slice('Expiration Time: '.length));
  if (!Number.isFinite(when) || when < now) return 'expired';
  return null;
}
