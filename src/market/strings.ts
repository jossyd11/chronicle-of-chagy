/**
 * Every player-facing word on the Debt Exchange page, in one place. Pure data, no DOM.
 * Naming (docs/story-bible.md, "The Debt Exchange"): Stasis Bubble, Memory, Outrun MARU, the Back Room, the Hunted.
 * Host lines and Memory lines are DRAFT until the owner approves them.
 */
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
    crackPractice: 'HOLD TO CRACK A PRACTICE BUBBLE',
    crack: (sol: number) => `HOLD TO CRACK · ${sol} SOL`,
    streak: (sol: number) => `HOLD · REWARD BUBBLE · ${sol} SOL`,
    newTag: 'NEW',
    dupTag: 'DUPLICATE',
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
    offline: 'Opens when the program is deployed to devnet.',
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
