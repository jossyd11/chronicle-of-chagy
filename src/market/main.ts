/** The Debt Exchange page (market.html): web only, Solana devnet. */
import '@fontsource/orbitron/latin-700.css';
import '@fontsource/orbitron/latin-900.css';
import '@fontsource/rajdhani/latin-500.css';
import '@fontsource/rajdhani/latin-600.css';
import './market.css';
import './crack.css';
import './sets.css';
import { initCaches } from './caches';
import { initCalls, refreshLeaders } from './calls';
import { PROGRAM_ID } from './chain';
import { initFeed } from './feed';
import { refreshSoon } from './exchange';
import { dayOf, graceAvailable } from '../core/market/days';
import { publishFacts } from './bridge';
import { initDome } from './dome';
import { initLog } from './log';
import { initTabs, initWalletChip } from './scene';
import { onStanding, refreshStanding, refreshStandingSoon } from './standing';
import { S } from './strings';
import { $, action, applyStrings, readTwice, short, state, wallet } from './ui';
import { applyVisit } from './visit';
import { airdrop, balanceSol, extensionWallet, guestWallet } from './wallet';

async function showWallet(): Promise<void> {
  const w = state.wallet;
  if (!w) return;
  $('address').textContent = `${w.kind === 'guest' ? S.wallet.guest : S.wallet.own} ${short(w.publicKey)}`;
  try {
    $('balance').textContent = `${(await balanceSol(w)).toFixed(3)} SOL`;
  } catch {
    $('balance').textContent = S.wallet.unreachable;
  }
}

const quiet = (read: () => Promise<unknown>): void => void readTwice(read, S.errors.loadFailed);

function reload(afterAction = true): void {
  void showWallet();
  refreshSoon(afterAction);
  quiet(refreshLeaders);
}

applyStrings();
const first = applyVisit();
initTabs();
initWalletChip();
$('notice').hidden = !!PROGRAM_ID;
action($<HTMLButtonElement>('airdrop'), async () => {
  try {
    await airdrop(wallet());
  } catch {
    await navigator.clipboard?.writeText(wallet().publicKey.toBase58()).catch(() => undefined);
    throw new Error(S.wallet.airdropLimited);
  }
  await showWallet();
});
action($<HTMLButtonElement>('connect'), async () => {
  const next = wallet().kind === 'guest' ? await extensionWallet() : guestWallet();
  state.wallet = next;
  $('connect').textContent = next.kind === 'guest' ? S.wallet.useOwn : S.wallet.useGuest;
  refreshStandingSoon(); // a different wallet has different records
  reload();
});

// the day streak chip: shown once there is a streak; its tooltip says whether this week's free missed day is still free
onStanding((s) => {
  if (s) publishFacts(s); // the game's title link reads these
  const chip = $('streak-chip');
  const d = s?.duel;
  chip.hidden = !d || d.dayStreak === 0;
  if (!d || d.dayStreak === 0) return;
  chip.textContent = S.page.dayStreak(d.dayStreak);
  chip.title = graceAvailable({ day: d.day, streak: d.dayStreak, graceWeek: d.graceWeek }, dayOf(Date.now() / 1000)) ? S.page.graceFree : S.page.graceUsed;
});

initFeed();
initLog();
initDome();
initCaches(first);
initCalls();
window.addEventListener('relics-changed', () => reload());
// the first look of the page load: once each, nothing is stale yet. After this, `standing.ts` re-reads on its own when a bubble or reward changes
void refreshStanding().catch(() => undefined);
reload(false);
