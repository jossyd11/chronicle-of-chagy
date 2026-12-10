/** Outrun MARU: will MARU's signal (a live price) be higher or lower in 30 s? Played in a MagicBlock Ephemeral Rollup. */
import { PublicKey } from '@solana/web3.js';
import { BubbleAudio } from '../audio/bubbleAudio';
import { applyCall, applyGap, heartbeat, type ChaseEvent } from '../core/market/chase';
import { CALL_SECONDS, EMPTY_RECORD, judge, type Outcome, type Record_ } from '../core/market/rules';
import {
  DELEGATION_PROGRAM, ER_RPC, PROGRAM_ID, base, decodeDuel, fetchDuels, fetchLeaders, instructions, pda, rollup, type Duel,
} from './chain';
import { ChaseView } from './chaseView';
import { countCall } from './log';
import { initEcho, onPick, pick, racing, setDuels, setMine } from './echoRace';
import { current, getHistory, onTick } from './feed';
import { HOSTS, S } from './strings';
import { $, action, el, say, short, sleep, state, toast, wallet as currentWallet } from './ui';
import { send } from './wallet';

let practiceRecord: Record_ = EMPTY_RECORD;
let live: { entry: number; endsAt: number; up: boolean } | null = null;
let view: ChaseView;
const audio = new BubbleAudio();

const showRecord = (r: Record_): void => {
  $('rec-gap').textContent = String(r.gap);
  setMine(r.gap);
  $('rec-streak').textContent = String(r.streak);
  $('rec-best').textContent = String(r.bestStreak);
  $('rec-wl').textContent = `${r.wins} / ${r.losses}`;
};

function lock(on: boolean): void {
  $<HTMLButtonElement>('call-up').disabled = on;
  $<HTMLButtonElement>('call-down').disabled = on;
  $<HTMLSelectElement>('feed').disabled = on;
}

function result(outcome: string, from: number, to: number): void {
  const out = $('call-result');
  out.className = outcome;
  out.textContent = S.chase.result(outcome, from.toFixed(2), to ? to.toFixed(2) : S.chase.tooLate);
}

/** Plays a settled call in the chase view. Being caught or escaping sends MARU to the end of the range, then the gap resets to 50. */
function resolve(outcome: Outcome, event: ChaseEvent, finalGap: number): void {
  countCall(!PROGRAM_ID);
  if (outcome === 'win') view.play('surge');
  if (outcome === 'loss') view.play('lunge');
  const note = $('chase-note');
  note.textContent = '';
  if (event === 'escaped' || event === 'caught') {
    const escaped = event === 'escaped';
    view.setGap(escaped ? 100 : 0);
    view.play(event);
    note.textContent = escaped ? (PROGRAM_ID ? S.chase.escaped : S.chase.escapedPractice) : S.chase.caught;
    say('host-chase', 'maru', escaped ? HOSTS.maru.escaped : HOSTS.maru.caught);
    window.setTimeout(() => view.setGap(finalGap), 1100);
    return;
  }
  view.setGap(finalGap);
  if (outcome === 'win') say('host-chase', 'maru', HOSTS.maru.win);
  else if (outcome === 'loss') say('host-chase', 'maru', HOSTS.maru.loss);
}

/** The 30 s of a call. The last five seconds have a heartbeat. */
async function countdown(entry: number, up: boolean, ms: number): Promise<void> {
  live = { entry, up, endsAt: Date.now() + ms };
  const beat = window.setInterval(() => {
    const left = (live ? live.endsAt - Date.now() : 0) / 1000;
    view.setHeartbeat(heartbeat(left));
    if (heartbeat(left)) audio.heartbeat();
  }, 1000);
  try {
    await sleep(ms);
  } finally {
    window.clearInterval(beat);
    view.setHeartbeat(false);
    live = null;
    $('timer').textContent = '';
  }
}

async function practiceCall(up: boolean): Promise<void> {
  const start = current();
  if (!start) throw new Error(S.chase.waiting);
  await countdown(start.price, up, CALL_SECONDS * 1000);
  const end = current();
  if (!end || Date.now() / 1000 - end.publishedAt > 10) throw new Error(S.chase.stale);
  const outcome = judge(up, start.raw, end.raw);
  const step = applyCall(practiceRecord, outcome);
  practiceRecord = step.record;
  result(outcome, start.price, end.price);
  showRecord(practiceRecord);
  resolve(outcome, step.event, practiceRecord.gap);
}

/** Creates the player's record on Solana and hands it to the rollup, once. */
async function ensureDelegated(): Promise<void> {
  const wallet = currentWallet();
  const address = pda.duel(wallet.publicKey);
  const info = await base.getAccountInfo(address);
  if (info?.owner.equals(DELEGATION_PROGRAM)) return;
  toast(S.chase.delegating);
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
  throw new Error(S.chase.rollupSlow);
}

async function readDuel(): Promise<Duel> {
  const info = await rollup.getAccountInfo(pda.duel(currentWallet().publicKey));
  if (!info) throw new Error(S.chase.noRecord);
  return decodeDuel(info.data);
}

async function onchainCall(up: boolean): Promise<void> {
  const wallet = currentWallet();
  const feed = current();
  if (!feed) throw new Error(S.chase.waiting);
  await ensureDelegated();
  await send(wallet, [instructions.openCall(wallet.publicKey, up, feed.address)], rollup);
  const opened = await readDuel();
  await countdown(Number(opened.openPrice) / 1e8, up, CALL_SECONDS * 1000 + 700);
  await send(wallet, [instructions.settleCall(wallet.publicKey, feed.address)], rollup);
  const done = await readDuel();
  const late = done.closePrice === 0n;
  const outcome = judge(up, done.openPrice, done.closePrice, late);
  result(outcome, Number(done.openPrice) / 1e8, Number(done.closePrice) / 1e8);
  showRecord(done);
  // the program's own counters decide an escape; the same rules say whether this call was a catch
  const escaped = done.rewards > opened.rewards;
  resolve(outcome, escaped ? 'escaped' : applyGap(opened.gap, outcome).event === 'caught' ? 'caught' : 'none', done.gap);
  if (escaped) {
    toast(S.chase.saving);
    await send(wallet, [instructions.commitDuel(wallet.publicKey)], rollup);
    window.dispatchEvent(new Event('rewards-changed'));
  }
  window.dispatchEvent(new Event('calls-changed')); // the day streak may have grown
  await refreshLeaders();
}

export async function refreshLeaders(): Promise<void> {
  if (!PROGRAM_ID) return;
  const rows = await fetchLeaders();
  const list = $('leaders');
  const me = state.wallet?.publicKey;
  list.replaceChildren(
    ...rows.map((d) => {
      const id = d.owner.toBase58();
      const mineRow = !!me && d.owner.equals(me);
      const li = el('li', mineRow ? 'me' : '', S.hunted.row(short(d.owner), d.gap, d.wins, d.losses));
      if (!mineRow) {
        const on = racing() === id;
        const b = el('button', `echo-pick${on ? ' on' : ''}`, on ? S.echo.racing : S.echo.race);
        b.ariaLabel = S.echo.raceAria(short(d.owner));
        b.ariaPressed = String(on);
        b.addEventListener('click', () => pick(racing() === id ? null : id));
        li.append(' ', b);
      }
      return li;
    }),
  );
  if (rows.length === 0) list.append(el('li', '', S.hunted.empty));
  setDuels(await fetchDuels());
  const mine = me ? rows.find((d) => d.owner.equals(me)) : undefined;
  if (mine && !live) {
    showRecord(mine);
    view.setGap(mine.gap);
  }
}

export function initCalls(): void {
  initEcho();
  onPick(() => void refreshLeaders());
  showRecord(EMPTY_RECORD);
  view = new ChaseView($<HTMLCanvasElement>('chase'), getHistory);
  view.start();
  $('call-mode').textContent = PROGRAM_ID ? S.chase.liveMode : S.chase.practiceMode;
  $('leader-panel').hidden = !PROGRAM_ID;
  for (const [id, up] of [['call-up', true], ['call-down', false]] as const) {
    const button = $<HTMLButtonElement>(id);
    action(button, async () => {
      audio.unlock();
      lock(true);
      $('call-result').textContent = '';
      $('chase-note').textContent = '';
      say('host-chase', 'maru', HOSTS.maru.start);
      try {
        await (PROGRAM_ID ? onchainCall(up) : practiceCall(up));
      } finally {
        live = null;
        lock(false);
      }
    });
  }
  onTick((tick) => {
    view.pushed();
    if (!live) return;
    const left = Math.max(0, (live.endsAt - Date.now()) / 1000);
    const ahead = tick.price === live.entry ? 'level' : tick.price > live.entry === live.up ? 'ahead' : 'behind';
    $('timer').textContent = S.chase.timer(left.toFixed(0), live.entry.toFixed(2), ahead);
  });
}
