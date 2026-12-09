/** Market Calls: will the price be higher or lower in 30 s? Played in a MagicBlock Ephemeral Rollup. */
import { PublicKey } from '@solana/web3.js';
import { CALL_SECONDS, EMPTY_RECORD, STREAK_PER_REWARD, applyOutcome, judge, type Record_ } from '../core/market/rules';
import {
  DELEGATION_PROGRAM, ER_RPC, PROGRAM_ID, base, decodeDuel, fetchLeaders, instructions, pda, rollup, type Duel,
} from './chain';
import { current, onTick } from './feed';
import { $, action, el, short, sleep, state, toast } from './ui';
import { send } from './wallet';

let practiceRecord: Record_ = EMPTY_RECORD;
let live: { entry: number; endsAt: number; up: boolean } | null = null;

const showRecord = (r: Record_): void => {
  $('rec-streak').textContent = String(r.streak);
  $('rec-best').textContent = String(r.bestStreak);
  $('rec-wl').textContent = `${r.wins} / ${r.losses}`;
  $('rec-next').textContent = String(STREAK_PER_REWARD - (r.streak % STREAK_PER_REWARD));
};

function lock(on: boolean): void {
  $<HTMLButtonElement>('call-up').disabled = on;
  $<HTMLButtonElement>('call-down').disabled = on;
  $<HTMLSelectElement>('feed').disabled = on;
}

function result(outcome: string, from: number, to: number): void {
  const out = $('call-result');
  out.className = outcome;
  out.textContent = `${outcome.toUpperCase()} · ${from.toFixed(2)} → ${to ? to.toFixed(2) : 'too late'}`;
}

async function countdown(entry: number, up: boolean, ms: number): Promise<void> {
  live = { entry, up, endsAt: Date.now() + ms };
  await sleep(ms);
  live = null;
  $('timer').textContent = '';
}

async function practiceCall(up: boolean): Promise<void> {
  const start = current();
  if (!start) throw new Error('Waiting for the live price.');
  await countdown(start.price, up, CALL_SECONDS * 1000);
  const end = current();
  if (!end || Date.now() / 1000 - end.publishedAt > 10) throw new Error('The price went stale. This call does not count.');
  const outcome = judge(up, start.raw, end.raw);
  practiceRecord = applyOutcome(practiceRecord, outcome);
  result(outcome, start.price, end.price);
  showRecord(practiceRecord);
}

/** Creates the player's record on Solana and hands it to the rollup, once. */
async function ensureDelegated(): Promise<void> {
  const wallet = state.wallet;
  const address = pda.duel(wallet.publicKey);
  const info = await base.getAccountInfo(address);
  if (info?.owner.equals(DELEGATION_PROGRAM)) return;
  toast('First call: moving your record into the Ephemeral Rollup…');
  const res = await fetch(ER_RPC, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getIdentity' }),
  });
  const { result: id } = (await res.json()) as { result: { identity: string } };
  const ixs = info ? [] : [instructions.initDuel(wallet.publicKey)];
  ixs.push(instructions.delegateDuel(wallet.publicKey, new PublicKey(id.identity)));
  await send(wallet, ixs);
  for (let tries = 0; tries < 20; tries++) {
    if (await rollup.getAccountInfo(address)) return;
    await sleep(500);
  }
  throw new Error('The rollup has not picked up your record yet. Try again.');
}

async function readDuel(): Promise<Duel> {
  const info = await rollup.getAccountInfo(pda.duel(state.wallet.publicKey));
  if (!info) throw new Error('Record not found on the rollup.');
  return decodeDuel(info.data);
}

async function onchainCall(up: boolean): Promise<void> {
  const wallet = state.wallet;
  const feed = current();
  if (!feed) throw new Error('Waiting for the live price.');
  await ensureDelegated();
  await send(wallet, [instructions.openCall(wallet.publicKey, up, feed.address)], rollup);
  const opened = await readDuel();
  await countdown(Number(opened.openPrice) / 1e8, up, CALL_SECONDS * 1000 + 700);
  await send(wallet, [instructions.settleCall(wallet.publicKey, feed.address)], rollup);
  const done = await readDuel();
  const late = done.closePrice === 0n;
  result(judge(up, done.openPrice, done.closePrice, late), Number(done.openPrice) / 1e8, Number(done.closePrice) / 1e8);
  showRecord(done);
  if (done.rewards > opened.rewards) {
    toast('Streak reward earned: saving it to Solana…');
    await send(wallet, [instructions.commitDuel(wallet.publicKey)], rollup);
  }
  await refreshLeaders();
}

export async function refreshLeaders(): Promise<void> {
  if (!PROGRAM_ID) return;
  const rows = await fetchLeaders();
  const list = $('leaders');
  list.replaceChildren(
    ...rows.map((d) => el('li', d.owner.equals(state.wallet.publicKey) ? 'me' : '', `${short(d.owner)} · streak ${d.bestStreak} · ${d.wins}W ${d.losses}L`)),
  );
  if (rows.length === 0) list.append(el('li', '', 'No calls yet. Be first.'));
  const mine = rows.find((d) => d.owner.equals(state.wallet.publicKey));
  if (mine) showRecord(mine);
}

export function initCalls(): void {
  showRecord(EMPTY_RECORD);
  $('call-mode').textContent = PROGRAM_ID
    ? 'Settled onchain in a MagicBlock Ephemeral Rollup. No stake: you play for streaks.'
    : 'Practice mode: real MagicBlock oracle prices, judged in your browser.';
  $('leader-panel').hidden = !PROGRAM_ID;
  for (const [id, up] of [['call-up', true], ['call-down', false]] as const) {
    const button = $<HTMLButtonElement>(id);
    action(button, async () => {
      lock(true);
      $('call-result').textContent = '';
      try {
        await (PROGRAM_ID ? onchainCall(up) : practiceCall(up));
      } finally {
        live = null;
        lock(false);
      }
    });
  }
  onTick((tick) => {
    if (!live) return;
    const left = Math.max(0, (live.endsAt - Date.now()) / 1000);
    const ahead = tick.price === live.entry ? 'level' : tick.price > live.entry === live.up ? 'ahead' : 'behind';
    $('timer').textContent = `${left.toFixed(0)}s · entry ${live.entry.toFixed(2)} · ${ahead}`;
  });
}
