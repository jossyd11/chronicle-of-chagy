/** The Debt Exchange page (market.html): web only, Solana devnet. */
import '@fontsource/orbitron/latin-700.css';
import '@fontsource/orbitron/latin-900.css';
import '@fontsource/rajdhani/latin-500.css';
import '@fontsource/rajdhani/latin-600.css';
import './market.css';
import { initCaches } from './caches';
import { initCalls, refreshLeaders } from './calls';
import { PROGRAM_ID } from './chain';
import { initFeed } from './feed';
import { refreshExchange } from './exchange';
import { S } from './strings';
import { $, action, applyStrings, short, state, toast } from './ui';
import { airdrop, balanceSol, extensionWallet, guestWallet } from './wallet';

async function showWallet(): Promise<void> {
  const w = state.wallet;
  $('address').textContent = `${w.kind === 'guest' ? S.wallet.guest : S.wallet.own} ${short(w.publicKey)}`;
  try {
    $('balance').textContent = `${(await balanceSol(w)).toFixed(3)} SOL`;
  } catch {
    $('balance').textContent = S.wallet.unreachable;
  }
}

const quiet = (p: Promise<unknown>): void => void p.catch(() => toast(S.errors.loadFailed, true));

function reload(): void {
  void showWallet();
  quiet(refreshExchange());
  quiet(refreshLeaders());
}

applyStrings();
$('notice').hidden = !!PROGRAM_ID;
action($<HTMLButtonElement>('airdrop'), async () => {
  try {
    await airdrop(state.wallet);
  } catch {
    await navigator.clipboard?.writeText(state.wallet.publicKey.toBase58()).catch(() => undefined);
    throw new Error(S.wallet.airdropLimited);
  }
  await showWallet();
});
action($<HTMLButtonElement>('connect'), async () => {
  state.wallet = state.wallet.kind === 'guest' ? await extensionWallet() : guestWallet();
  $('connect').textContent = state.wallet.kind === 'guest' ? S.wallet.useOwn : S.wallet.useGuest;
  reload();
});

initFeed();
initCaches();
initCalls();
window.addEventListener('relics-changed', reload);
reload();
