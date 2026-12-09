/**
 * Claims guard. Every generated or edited text goes through `checkClaims` before it can be
 * approved. It flags what the game cannot back up: numbers that are not in the facts, superlatives,
 * feature words the game does not have, planned features, financial language, the banned contest
 * term, and themes that ad platforms restrict. Flags are data; an admin resolves each one.
 */
import type { ClaimFlag, FactsFile, FlagKind } from './types';

export interface ClaimContext {
  facts: FactsFile;
  /** Free text the copy may also draw on (the lore folder). Numbers and names found here count as known. */
  lore?: string;
  /** Terms that must never appear (root banned-terms.json). Matched case-insensitively, ignoring separators. */
  bannedTerms?: string[];
  /** Verified source text this draft was built from (e.g. the git log for a devlog). Counts as known. */
  sourceText?: string;
  /** Where the text will be used. Ads and store copy are stricter about planned features. */
  use?: 'ad' | 'store' | 'social' | 'article' | 'internal';
}

/** Ranking and "best" claims: blocked. */
export const SUPERLATIVES = [
  'best', 'greatest', 'first-ever', 'first ever', 'the first game', 'first game', 'the only game', 'only game', 'ultimate',
  'number one', 'no. 1', '#1', 'top-rated', 'top rated', 'award-winning', 'award winning', 'unmatched', 'unrivaled',
  'unrivalled', 'unbeatable', 'revolutionary', 'world\'s', 'most advanced', 'biggest', 'largest', 'fastest', 'flawless',
  'industry-leading', 'never before seen', 'groundbreaking', 'game-changing', 'game changer', 'masterpiece', 'must-play',
];
/** Puffery: allowed after review (warn). */
export const SOFT_SUPERLATIVES = ['perfect', 'legendary', 'insane', 'incredible', 'amazing', 'stunning', 'breathtaking', 'mind-blowing'];

export const FINANCIAL = [
  'earn', 'earning', 'earnings', 'profit', 'profits', 'returns', 'return on', 'roi', 'invest', 'investing', 'investment', 'investor',
  'yield', 'staking', 'passive income', 'get rich', 'to the moon', 'pump', 'token price', 'price prediction',
  'airdrop', 'airdrops', 'trading', 'buy the dip', 'financial', 'financial advice', 'guaranteed', 'money back',
  'cash out', 'cashout', 'play-to-earn', 'play to earn', 'p2e', 'nft drop', 'mint now', 'whitelist', 'presale', 'apy', 'apr',
  'dividend', 'portfolio', 'wealth', 'riches', 'free money', 'crypto rewards', 'win crypto', 'win sol', 'sol rewards',
];

/** Feature words that games often claim. Flagged unless facts.json has them. */
export const FEATURE_WATCHLIST = [
  'multiplayer', 'co-op', 'coop', 'pvp', 'pve', 'online', 'mmo', 'raid', 'raids', 'guild', 'guilds', 'clan', 'clans',
  'battle pass', 'season pass', 'loot box', 'loot boxes', 'gacha', 'crafting', 'ranked', 'tournament', 'tournaments',
  'leaderboard', 'leaderboards', 'cross-platform', 'crossplay', 'cross-play', 'ios', 'iphone', 'steam', 'console',
  'playstation', 'xbox', 'switch', 'vr', 'ar', 'nft', 'nfts', 'token', 'tokens', 'blockchain', 'web3', 'skins', 'cosmetics',
  'voice chat', 'chat', 'campaign mode', 'story mode', 'level editor', 'mod support', 'procedurally generated', 'roguelike',
  'roguelite', 'open world', 'open-world', 'boss rush', 'achievements', 'cloud save', 'controller support', 'offline mode',
  'free to play', 'free-to-play', 'in-app purchases', 'subscription', 'daily rewards', 'pets', 'housing', 'fishing',
];

/** Themes ad platforms restrict; the squirrel's "hedonistic" trait must stay playful. */
export const SENSITIVE = [
  'drunk', 'drinking', 'booze', 'beer', 'wine', 'vodka', 'alcohol', 'tequila', 'hangover', 'get high', 'getting high', 'stoned', 'weed',
  'cannabis', 'drugs', 'drug', 'pills', 'tripping', 'sexy', 'sex', 'nude', 'naked', 'adult', 'nsfw', 'gambling',
  'gamble', 'casino', 'bet', 'betting', 'gore', 'gory', 'blood', 'bloody', 'kill count', 'murder',
];

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100, thousand: 1000, million: 1e6, dozens: -1, hundreds: -1, thousands: -1, millions: -1,
};

const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Word-boundary regex for a phrase; tolerant of hyphen/space differences. */
function phraseRe(p: string): RegExp {
  const body = esc(p.toLowerCase()).replace(/\\-|\s+/g, '[\\s-]?');
  const pre = /^[a-z0-9]/i.test(p) ? '(?<![a-z0-9])' : '';
  const post = /[a-z0-9]$/i.test(p) ? '(?![a-z0-9])' : '';
  return new RegExp(pre + body + post, 'gi');
}

function knownVocabulary(ctx: ClaimContext): { text: string; numbers: Set<number>; planned: { name: string; id: string }[] } {
  const parts: string[] = [];
  const numbers = new Set<number>();
  const planned: { name: string; id: string }[] = [];
  for (const f of ctx.facts.facts) {
    const names = [f.name, ...(f.aliases ?? [])];
    if (f.status === 'planned') for (const n of names) planned.push({ name: n, id: f.id });
    else parts.push(...names, f.detail ?? '', String(f.value ?? ''));
    if (typeof f.value === 'number') numbers.add(f.value);
    for (const m of `${f.name} ${f.detail ?? ''} ${f.value ?? ''}`.matchAll(/\d+(?:\.\d+)?/g)) numbers.add(Number(m[0]));
  }
  const lore = `${ctx.lore ?? ''}\n${ctx.sourceText ?? ''}`;
  for (const m of lore.matchAll(/\d+(?:\.\d+)?/g)) numbers.add(Number(m[0]));
  return { text: (parts.join(' \n ') + ' \n ' + lore).toLowerCase(), numbers, planned };
}

let seq = 0;
const flagId = (): string => `f${Date.now().toString(36)}${(seq++).toString(36)}`;

/** Normalises a banned term so "Foo-bar 2026", "foobar" and "FOO BAR" all match the same entry. */
function bannedRe(term: string): RegExp {
  const letters = term.toLowerCase().replace(/[^a-z0-9]/g, '').split('');
  return new RegExp(letters.map(esc).join('[\\s\\-_.]*'), 'gi');
}

export function checkClaims(text: string, ctx: ClaimContext): ClaimFlag[] {
  const flags: ClaimFlag[] = [];
  const vocab = knownVocabulary(ctx);
  const use = ctx.use ?? 'social';
  const add = (kind: FlagKind, severity: 'block' | 'warn', m: { 0: string; index?: number }, message: string): void => {
    const idx = m.index ?? 0;
    if (flags.some((f) => f.kind === kind && f.index === idx)) return;
    flags.push({ id: flagId(), kind, severity, text: m[0], index: idx, message, resolved: null });
  };

  for (const term of ctx.bannedTerms ?? []) {
    for (const m of text.matchAll(bannedRe(term))) add('banned-term', 'block', m, 'Banned term. Remove it.');
  }

  for (const p of FINANCIAL) {
    for (const m of text.matchAll(phraseRe(p))) {
      add('financial', 'block', m, 'Financial language. Copy must not promise returns, urge trading or imply financial advice.');
    }
  }

  for (const p of SUPERLATIVES) {
    for (const m of text.matchAll(phraseRe(p))) add('superlative', 'block', m, 'Superlative or ranking claim. Remove it or cite a verifiable source.');
  }

  for (const p of FEATURE_WATCHLIST) {
    if (vocab.text.includes(p.toLowerCase())) continue;
    for (const m of text.matchAll(phraseRe(p))) add('unknown-feature', 'block', m, `"${m[0]}" is not a feature in facts.json.`);
  }

  for (const pl of vocab.planned) {
    if (pl.name.length < 4) continue;
    for (const m of text.matchAll(phraseRe(pl.name))) {
      const strict = use === 'ad' || use === 'store' || use === 'social';
      add('planned-feature', strict ? 'block' : 'warn', m, `"${m[0]}" is planned, not in the game yet (${pl.id}).${strict ? ' Not allowed in ads, store or social copy.' : ' Label it as planned.'}`);
    }
  }

  for (const p of SOFT_SUPERLATIVES) {
    for (const m of text.matchAll(phraseRe(p))) add('superlative', 'warn', m, 'Puffery. Keep it only if the footage backs it up.');
  }

  for (const p of SENSITIVE) {
    for (const m of text.matchAll(phraseRe(p))) add('sensitive', 'warn', m, 'Restricted theme for ads (alcohol, drugs, adult, gambling or graphic violence). Rephrase or confirm it is fine for this channel.');
  }

  // numbers: digits and number words must exist in the facts or the lore
  for (const m of text.matchAll(/(?<![\w#])\d+(?:[.,]\d+)?\s*(?:%|k|m|x|\+)?/gi)) {
    const n = Number(m[0].replace(/[^\d.]/g, ''));
    if (!Number.isFinite(n)) continue;
    const tail = m[0].trim().slice(-1).toLowerCase();
    if (tail === '+' || tail === '%' || tail === 'k' || tail === 'm') {
      add('unverified-number', 'block', m, 'Quantity claim with a multiplier or percentage. Only exact numbers from facts.json are allowed.');
      continue;
    }
    if (!vocab.numbers.has(n)) add('unverified-number', 'block', m, `The number ${n} is not in facts.json or the lore.`);
  }
  for (const [w, n] of Object.entries(NUMBER_WORDS)) {
    for (const m of text.matchAll(phraseRe(w))) {
      if (n < 0) add('unverified-number', 'block', m, 'Vague quantity claim ("dozens", "hundreds", ...). Use an exact fact or drop it.');
      else if (!vocab.numbers.has(n) && n > 2) add('unverified-number', 'warn', m, `"${m[0]}" (${n}) is not a number in facts.json or the lore.`);
    }
  }

  // capitalised names the game does not know (warn): two or more Title Case words, or ALLCAPS words
  const LEAD = /^(?:(?:the|a|an|and|but|this|that|when|then|now|play|enter|join|get|try|watch|meet|free|explore|fight|ride|find|survive|thaw|unbind|outrun|beat|face|use|with|in|on|at|of)[ \t]+)+/i;
  for (const m of text.matchAll(/\b(?:[A-Z][a-z]+(?:[ \t]+(?:of|the)[ \t]+|[ \t]+)){1,3}[A-Z][a-z]+\b|\b[A-Z]{3,}(?:[ \t]+[A-Z]{3,})*\b/g)) {
    const name = m[0].toLowerCase();
    if (vocab.text.includes(name)) continue;
    const rest = name.replace(LEAD, '');
    if (rest !== name && (rest.length < 3 || vocab.text.includes(rest))) continue;
    const first = (m.index ?? 0) === 0 || /[.!?:\n]\s*$/.test(text.slice(0, m.index));
    if (first && !/[ \t]/.test(m[0])) continue;
    add('unknown-name', 'warn', m, `"${m[0]}" is not a name in facts.json or the lore. Check the spelling or the claim.`);
  }

  return flags.sort((a, b) => a.index - b.index);
}

/** Approval is blocked while any flag is unresolved. Financial and banned-term flags need a written note. */
export function canApprove(flags: ClaimFlag[]): { ok: boolean; open: ClaimFlag[] } {
  const open = flags.filter((f) => !f.resolved || ((f.kind === 'financial' || f.kind === 'banned-term') && !(f.resolved.note ?? '').trim()));
  return { ok: open.length === 0, open };
}

/** Resolving a banned-term flag is not possible: the text must change. */
export function resolveFlag(flags: ClaimFlag[], id: string, by: string, note: string): ClaimFlag[] {
  return flags.map((f) => {
    if (f.id !== id) return f;
    if (f.kind === 'banned-term') throw new Error('A banned term cannot be accepted. Edit the text.');
    if (f.kind === 'financial' && note.trim().length < 10) throw new Error('Financial flags need a written human-approval note (at least 10 characters).');
    return { ...f, resolved: { by, at: new Date().toISOString(), note } };
  });
}
