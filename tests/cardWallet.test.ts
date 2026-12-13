import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { cardWalletOn } from '../src/core/solana/cardWallet';
import { parseSolanaSwitch, SWITCH_OFF } from '../src/core/solana/solanaSwitch';

const on = parseSolanaSwitch({ v: 1, enabled: true, ticker: false, holdings: false, cards: true });
const base = { flag: true, externalLinks: true, sw: on, platform: 'web' as const };

describe('card wallet gate', () => {
  it('is on only when every condition holds', () => {
    expect(cardWalletOn(base)).toBe(true);
    expect(cardWalletOn({ ...base, flag: false })).toBe(false);
    expect(cardWalletOn({ ...base, externalLinks: false })).toBe(false);
    expect(cardWalletOn({ ...base, sw: SWITCH_OFF })).toBe(false);
    expect(cardWalletOn({ ...base, sw: parseSolanaSwitch({ v: 1, enabled: true, cards: false }) })).toBe(false);
  });
  it('is never on for Playgama and works on Android', () => {
    expect(cardWalletOn({ ...base, platform: 'playgama' })).toBe(false);
    expect(cardWalletOn({ ...base, platform: 'android' })).toBe(true);
  });
  it('ships off: the served switch and the flag default', () => {
    const served = parseSolanaSwitch(JSON.parse(readFileSync('public/solana-switch.json', 'utf8')));
    expect(served.cards).toBe(false);
    expect(readFileSync('src/game/features.ts', 'utf8')).toMatch(/cardWallet: false/);
  });
});
