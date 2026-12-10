/**
 * Every player-facing word on the Debt Exchange page, in one place. Pure data, no DOM.
 * Naming (docs/story-bible.md, "The Debt Exchange"): Stasis Bubble, Memory, Outrun MARU, the Back Room, the Hunted.
 * Host lines and Memory lines are DRAFT until the owner approves them.
 */
import type { SetSlug } from '../core/market/memories';
import memoryLines from './memoryLines.json';

/** One present-tense line per Memory (at most 90 characters), keyed by metadata file stem. Also read by `scripts/gen-relics.mjs`. */
export const MEMORY_LINES: Readonly<Record<string, string>> = memoryLines;

export const HOSTS = {
  pako: {
    name: 'PAKO',
    idle: 'I only look inside. Mostly.',
    garage: 'That one was in my garage.',
  },
  squirrel: {
    name: 'THE SQUIRREL',
    terms: 'No refunds. Snacks, maybe.',
    selling: "You'd sell THAT? Bold.",
    empty: "Shelf's empty. So is the snack jar.",
    spare: 'A spare. Now we can talk.',
  },
  maru: {
    name: 'MARU',
    start: 'MARU hears you.',
    win: "You're pulling ahead.",
    loss: 'He came for you.',
    escaped: "You're clear. He fell behind.",
    caught: 'Caught. Nothing is taken. Run again.',
  },
} as const;

export const S = {
  page: {
    title: 'The Debt Exchange',
    back: '← PLAY THE GAME',
    dayStreak: (days: number) => `DAY STREAK ${days}`,
    graceFree: 'One missed day a week is free. This week it is still free.',
    graceUsed: 'One missed day a week is free. This week it is used.',
    /** First visit: no chain words. */
    leadFirst: 'Time is a debt, and the Yawa Zone trades in it.',
    lead: 'Time is a debt, and the Yawa Zone trades in it. Solana devnet, test money only.',
    practice: 'Practice mode: the onchain program is not deployed yet. Prices are real; rolls and calls are not recorded.',
  },
  tabs: {
    bubbles: 'BUBBLES',
    chase: 'OUTRUN',
    backRoom: 'BACK ROOM',
    label: 'Stations',
  },
  wallet: {
    chip: 'Wallet',
    guest: 'Guest',
    own: 'Wallet',
    airdrop: 'GET DEVNET SOL',
    useOwn: 'USE MY WALLET',
    useGuest: 'USE GUEST',
    unreachable: 'devnet unreachable',
    airdropLimited: 'The devnet airdrop is rate limited. Your address is copied: use faucet.solana.com.',
    noExtension: 'No Solana wallet found in this browser. The guest wallet works without one.',
    noAddress: 'The wallet did not share an address.',
    txFailed: (detail: string) => `Transaction failed: ${detail}`,
  },
  bubbles: {
    heading: 'STASIS BUBBLES',
    /** First visit: no chain words. */
    blurbFirst: 'A Stasis Bubble floats here, from the night the sky cracked. Tap it.',
    tapLabel: 'Tap the Stasis Bubble',
    keep: 'KEEP THE NEXT ONE',
    practiceFirst: 'Practice roll: this one is not kept.',
    blurb: 'Crack a bubble and free a Memory. MagicBlock VRF rolls it and it is minted to your wallet.',
    oddsLabel: 'Odds',
    holdLabel: 'Hold to crack the Stasis Bubble',
    daily: (sol: number) => `HOLD · DAILY BUBBLE · ${sol} SOL`,
    fragment: (sol: number) => `HOLD · FRAGMENT BUBBLE · ${sol} SOL`,
    fragments: (n: number, per: number) => `Run fragments: ${n} of ${per} for a rent-only bubble. They come from runs in the game.`,
    dailyUsed: 'Today\'s daily bubble is used. The next one is after 00:00 UTC.',
    paidToday: (used: number, cap: number) => `Paid bubbles today: ${used} of ${cap}.`,
    noFragments: 'Not enough run fragments yet. Finish runs in the game to collect them.',
    capReached: 'The limit of paid bubbles for today is reached. It starts again at 00:00 UTC.',
    pity: (dry: number, after: number) => `${after} Commons in a row guarantee a Rare or better. Yours so far: ${dry}.`,
    pityNow: 'Your next bubble is Rare or better.',
    crackPractice: 'HOLD TO CRACK A PRACTICE BUBBLE',
    crack: (sol: number) => `HOLD TO CRACK · ${sol} SOL`,
    streak: (sol: number) => `HOLD · REWARD BUBBLE · ${sol} SOL`,
    newTag: 'NEW',
    dupTag: 'DUPLICATE',
    progress: (setName: string, have: number, total: number) => `${setName} ${have}/${total}`,
    unknownMemory: 'That Memory is not in the table yet.',
    practiceRoll: 'Practice roll…',
    practiceNote: 'Practice roll: made in your browser, nothing minted.',
    signature: 'Waiting for your signature…',
    rolling: 'MagicBlock VRF is rolling…',
    minted: 'Rolled by VRF and minted to your wallet.',
    slow: 'The VRF answer is taking long. The Memory will appear in your collection.',
    noHunter: 'Hunter account not found.',
  },
  chase: {
    heading: 'OUTRUN MARU',
    liveMode: "MARU's signal is a live price. Call it higher or lower in 30 s: a won call pulls you 10 ahead of him, a lost call lets him 10 closer. Settled onchain in a MagicBlock Ephemeral Rollup. No stake, ever.",
    practiceMode: "MARU's signal is a live price, from the real MagicBlock oracle. A won call pulls you 10 ahead of him, a lost call lets him 10 closer. Practice mode: judged in your browser.",
    feedLabel: 'Signal feed',
    dailySignal: (name: string) => `Today's signal: ${name}. It changes at 00:00 UTC.`,
    today: 'TODAY',
    connecting: 'Connecting…',
    higher: '▲ HIGHER IN 30s',
    lower: '▼ LOWER IN 30s',
    streak: 'STREAK',
    best: 'BEST',
    record: 'WON / LOST',
    gap: 'GAP',
    viewLabel: 'CHAGY runs from MARU along the price line. The distance between them is the gap.',
    escaped: 'You outran MARU. A reward bubble is yours.',
    /** Practice grants nothing: say so. */
    escapedPractice: 'You outran MARU. In the real chase this earns a reward bubble.',
    caught: 'MARU caught you. Nothing is taken. The chase starts again.',
    waiting: 'Waiting for the live price.',
    stale: 'The price went stale. This call does not count.',
    delegating: 'First call: moving your record into the Ephemeral Rollup…',
    rollupSlow: 'The rollup has not picked up your record yet. Try again.',
    noRecord: 'Record not found on the rollup.',
    saving: 'Reward bubble earned: saving it to Solana…',
    tooLate: 'too late',
    result: (outcome: string, from: string, to: string) => `${outcome.toUpperCase()} · ${from} → ${to}`,
    timer: (seconds: string, entry: string, standing: string) => `${seconds}s · entry ${entry} · ${standing}`,
    feedLive: 'Live from the MagicBlock oracle',
    feedOld: (seconds: number) => `Price is ${seconds}s old`,
    feedDown: 'Cannot reach the MagicBlock rollup. Retrying…',
  },
  hunted: {
    heading: 'THE HUNTED',
    blurb: 'Who is furthest ahead of MARU right now.',
    empty: 'No one is running yet. Be first.',
    row: (who: string, gap: number, wins: number, losses: number) => `${who} · gap ${gap} · ${wins}W ${losses}L`,
  },
  echo: {
    race: 'RACE',
    racing: 'RACING',
    stop: 'STOP RACING',
    raceAria: (who: string) => `Race the Echo of ${who}`,
    track: 'Your gap and their Echo on the gap track, 0 to 100',
    you: 'YOU',
    echo: 'ECHO',
    ahead: (who: string, n: number) => `You are ${n} ahead of ${who}'s Echo.`,
    behind: (who: string, n: number) => `You are ${n} behind ${who}'s Echo.`,
    level: (who: string) => `You are level with ${who}'s Echo.`,
    unknown: (who: string) => `${who} has no record to read right now.`,
  },
  log: {
    heading: 'YOUR LOG',
    blurb: 'Counts kept in this browser only. They are never sent anywhere.',
    clear: 'CLEAR MY LOG',
    cracks: 'Bubbles cracked',
    practiceCracks: 'Practice bubbles',
    calls: 'Calls made',
    practiceCalls: 'Practice calls',
    days: 'Days here',
  },
  backRoom: {
    heading: 'THE BACK ROOM',
    blurb: 'The Squirrel sells from under the Mend Dome. Your Memories, and what other hunters have on the shelf.',
    mine: 'YOUR MEMORIES',
    shelf: 'ON THE SHELF',
    explorer: 'View on Explorer',
    sell: 'SELL',
    withdraw: 'WITHDRAW',
    buy: (sol: number) => `BUY · ${sol} SOL`,
    yourListing: 'Your listing',
    seller: (who: string) => `Seller ${who}`,
    priceLabel: (name: string) => `Price in SOL for ${name}`,
    enterPrice: 'Enter a price in SOL.',
    onShelf: (name: string) => `${name} is on the shelf.`,
    withdrawn: 'Listing withdrawn.',
    bought: (name: string) => `${name} is yours.`,
    noneYet: 'No Memories yet. Crack a Stasis Bubble.',
    emptyShelf: 'Nothing on the shelf yet.',
    spare: 'SPARE',
    sellSpare: (sol: number) => `SELL SPARE · ${sol} SOL`,
    offline: 'Opens when the program is deployed to devnet.',
  },
  dome: {
    chip: (calls: number, goal: number) => `DOME ${calls}/${goal}`,
    label: (calls: number, goal: number) => `Mend the Dome: ${calls} of ${goal} calls this week`,
    tip: "Everyone's calls mend the Dome. It starts again every Monday at 00:00 UTC.",
    full: 'The Dome is mended for this week.',
    yours: (calls: number) => `Your calls this week: ${calls}.`,
  },
  sets: {
    heading: 'YOUR SETS',
    count: (name: string, have: number, total: number) => `${name} ${have}/${total}`,
    complete: 'SET COMPLETE',
    story: 'STORY',
    missing: 'Not found yet',
    knot: 'THE KNOT',
    knotTitle: 'Title: OWED AND PAID',
  },
  story: {
    heading: (setName: string) => `${setName}: set complete`,
    next: 'NEXT',
    close: 'CLOSE',
    panel: (i: number, n: number) => `${i} of ${n}`,
    reward: (kind: string, title: string) => `SET REWARD: ${kind} and the title ${title}`,
    kinds: { visor: 'a visor colour', echo: 'an echo colour' },
    pending: 'It is in your Collection Book in the game.',
    practice: 'Practice: nothing here is kept.',
  },
  errors: {
    notDeployed: 'The Debt Exchange program is not deployed yet.',
    loadFailed: 'Could not load onchain data. Check your connection.',
  },
} as const;

/** Resolves a dotted path such as `bubbles.heading` for `data-s` attributes in market.html. */
export function lookup(path: string): string | undefined {
  let node: unknown = S;
  for (const key of path.split('.')) {
    if (typeof node !== 'object' || node === null) return undefined;
    node = (node as Record<string, unknown>)[key];
  }
  return typeof node === 'string' ? node : undefined;
}

/**
 * The three panels of a set's story card, played when the set is complete. DRAFT until the owner approves
 * them: every line comes from an event already in docs/story-bible.md, in the present tense, and none
 * explains the paradox. Each panel shows the art of a Memory from the set (`file`).
 */
export const STORY: Readonly<Record<SetSlug, readonly { file: string; line: string }[]>> = {
  lab: [
    { file: 'lab-the-reassembled-glass', line: 'A shattered glass pulls itself whole. CHAGY celebrates like a man who has already won.' },
    { file: 'lab-the-hairline-crack', line: 'The air in the lab cracks, hairline thin. The instruments call it an anomaly. He calls it a rounding error.' },
    { file: 'lab-lab-ablaze', line: 'MARU comes for the builder of the door. The lab burns. The visor survives.' },
  ],
  singularity: [
    { file: 'singularity-bad-spa', line: 'The cage is a bad spa. He keeps saying so.' },
    { file: 'singularity-the-neural-port', line: "A port in his skull, and MARU's own systems start to read clearly." },
    { file: 'singularity-the-open-cage', line: 'The door swings wide. Prime leads the rest out.' },
  ],
  garage: [
    { file: 'garage-christmas-eve', line: 'Christmas Eve. PAKO checks his garage and switches on a machine he should not have.' },
    { file: 'garage-mid-detonation', line: "BIGBANG's blast freezes mid-detonation, with PAKO inside, still reaching for the switch." },
    { file: 'garage-the-thaw', line: 'PAKO thaws. "You owe me a very expensive Christmas."' },
  ],
};
