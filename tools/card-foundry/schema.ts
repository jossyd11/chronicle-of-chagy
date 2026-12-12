/**
 * Card Foundry data model (Series 1). Pure types plus a dependency-free structural validator.
 * Nothing here reads the game: `validate.ts` checks a deck against the game's real data.
 * This folder is a tool. The game bundle must never import from it (tests/cardFoundry.test.ts).
 */
export const CARD_TYPES = ['hero', 'ally', 'enemy', 'weapon', 'vehicle', 'region', 'moment', 'relic'] as const;
export const CARD_RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary'] as const;
export const ART_KINDS = ['model', 'scene', 'procedural', 'pending'] as const;

export type CardType = (typeof CARD_TYPES)[number];
export type CardRarity = (typeof CARD_RARITIES)[number];
export type ArtKind = (typeof ART_KINDS)[number];

/** Where the card's art comes from. `ref` is a repo path (model) or a typed game id (scene). */
export interface CardArtSource {
  kind: ArtKind;
  /** model: repo-relative .glb path. scene, procedural, pending: a typed game id such as `region:<id>`, `weapon:<id>`, `enemy:<id>`, `intro:<id>`. */
  ref: string;
  /** Required when kind is 'pending' or the art needs owner action. */
  todo?: string;
}

/** How the capture studio renders this card (see src/cardstudio). */
export interface CardStudio {
  subject: 'chagy' | 'echo' | 'ally' | 'enemy' | 'weapon' | 'vehicle' | 'scene';
  /** ally id, enemy kind (or `bigbang`), weapon id, `crab`, `chagy`, or scene id. */
  ref: string;
  action?: string;
  weapon?: string;
  /** Key of POSES in src/cardstudio/spec.ts. */
  camera: string;
  /** Rim light colour, `#rrggbb`. */
  rim: string;
}

export interface CardStat {
  label: string;
  /** Printed value. Must equal String(<value at ref in the game>). */
  value: string;
  /** Dot path into the game-data tree, e.g. `ally.prime.maxHealth` (see gameData.ts). */
  ref: string;
}

export interface CardFlavour {
  text: string;
  /** Repo-relative file the line is quoted from. The text must appear in it verbatim. */
  source: string;
}

export interface CardListing {
  url?: string;
  /** On-chain identifiers, filled in only once real values exist. */
  chain?: Record<string, string>;
}

export interface CardDef {
  id: string;
  number: number;
  setSize: number;
  name: string;
  /** `game:<path>` (a name in game data, matched case-insensitively as a substring of `name`)
   *  or `doc:<file>` (the name appears in that repo file). */
  nameRef: string;
  subtitle?: string;
  /** `doc:<file>` the subtitle phrase appears in. */
  subtitleRef?: string;
  type: CardType;
  rarity: CardRarity;
  parallel?: 'alphaLegion';
  /** Typed game id this card represents, e.g. `ally:prime`, `weapon:sniper`. Must resolve. */
  gameRef: string;
  source: CardArtSource;
  pose?: string;
  studio: CardStudio;
  /** Region id from the game's region graph. */
  background?: string;
  stats: CardStat[];
  flavour?: CardFlavour;
  artDirection?: string;
  /** Open items for the human lead. Never silently dropped. */
  todos?: string[];
  /** Addendum A: filled in after grading and listing. Empty until real values exist. */
  certId?: string;
  listing?: CardListing;
}

export interface CardDeck {
  series: string;
  title: string;
  setSize: number;
  cards: CardDef[];
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

/** Structural check only. Returns a list of problems; empty means the shape is valid. */
export function validateShape(input: unknown): string[] {
  const errs: string[] = [];
  if (!isObj(input)) return ['deck must be an object'];
  if (!isStr(input.series)) errs.push('deck.series missing');
  if (!isStr(input.title)) errs.push('deck.title missing');
  if (!Number.isInteger(input.setSize) || (input.setSize as number) < 1) errs.push('deck.setSize must be a positive integer');
  if (!Array.isArray(input.cards)) return [...errs, 'deck.cards must be an array'];

  input.cards.forEach((c: unknown, i) => {
    const at = `cards[${i}]`;
    if (!isObj(c)) { errs.push(`${at} must be an object`); return; }
    const id = isStr(c.id) ? c.id : at;
    const e = (m: string) => errs.push(`${id}: ${m}`);
    if (!isStr(c.id) || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(c.id)) e('id must be kebab-case');
    if (!Number.isInteger(c.number) || (c.number as number) < 1) e('number must be a positive integer');
    if (!Number.isInteger(c.setSize) || (c.setSize as number) < 1) e('setSize must be a positive integer');
    if (!isStr(c.name)) e('name missing');
    if (!isStr(c.nameRef) || !/^(game|doc):/.test(c.nameRef)) e('nameRef must start with game: or doc:');
    if (c.subtitle !== undefined && (!isStr(c.subtitle) || !isStr(c.subtitleRef))) e('subtitle needs a subtitleRef');
    if (!(CARD_TYPES as readonly unknown[]).includes(c.type)) e(`type must be one of ${CARD_TYPES.join(', ')}`);
    if (!(CARD_RARITIES as readonly unknown[]).includes(c.rarity)) e(`rarity must be one of ${CARD_RARITIES.join(', ')}`);
    if (c.parallel !== undefined && c.parallel !== 'alphaLegion') e('parallel must be alphaLegion');
    if (!isStr(c.gameRef) || !/^[a-z]+:[a-z0-9-]+$/.test(c.gameRef)) e('gameRef must look like kind:id');
    if (!isObj(c.source)) e('source missing');
    else {
      if (!(ART_KINDS as readonly unknown[]).includes(c.source.kind)) e('source.kind invalid');
      if (!isStr(c.source.ref)) e('source.ref missing');
      if (c.source.kind === 'pending' && !isStr(c.source.todo)) e('pending art needs source.todo');
    }
    if (!isObj(c.studio) || !isStr(c.studio.subject) || !isStr(c.studio.ref) || !isStr(c.studio.camera) || !/^#[0-9a-f]{6}$/i.test(String(c.studio.rim))) e('studio needs subject, ref, camera and a #rrggbb rim');
    if (!Array.isArray(c.stats)) e('stats must be an array');
    else c.stats.forEach((s: unknown, j) => {
      if (!isObj(s) || !isStr(s.label) || !isStr(s.value) || !isStr(s.ref)) e(`stats[${j}] needs label, value, ref (strings)`);
    });
    if (c.flavour !== undefined && (!isObj(c.flavour) || !isStr(c.flavour.text) || !isStr(c.flavour.source))) e('flavour needs text and source');
    if (c.todos !== undefined && (!Array.isArray(c.todos) || !c.todos.every(isStr))) e('todos must be strings');
    if (c.certId !== undefined && typeof c.certId !== 'string') e('certId must be a string');
    if (c.listing !== undefined && !isObj(c.listing)) e('listing must be an object');
  });
  return errs;
}
