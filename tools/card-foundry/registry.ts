/**
 * The slab registry (docs/CARDS_BLUEPRINT.md, Addendum A): which real graded slab is which card.
 * `cards/registry.json` starts empty and gets one row per slab, only from real values (the grader's
 * certificate, the grade on the label, and later the mint and listing). Nothing is guessed, and a
 * card can have many slabs (a numbered run). The server's matching reads it by certificate number.
 */
export const GRADERS = ['PSA', 'BGS', 'CGC'] as const;
export type Grader = (typeof GRADERS)[number];

export interface Slab {
  cardId: string;
  grader: Grader;
  /** The grader's certificate number, as printed, digits only (kept as text so leading zeros survive). */
  certId: string;
  /** The grade on the label: 1 to 10, halves allowed. */
  grade: string;
  /** The on-chain mint, once the slab is vaulted and tokenized. */
  mint?: string;
  /** The listing page, https only. */
  url?: string;
}

export interface Registry { version: 1; slabs: Slab[] }

const KEYS = new Set(['cardId', 'grader', 'certId', 'grade', 'mint', 'url']);
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function emptyRegistry(): Registry {
  return { version: 1, slabs: [] };
}

/** Problems with a registry: unknown cards, malformed or repeated certificates and mints, non-https links, stray keys. */
export function validateRegistry(input: unknown, deck: { cards: readonly { id: string }[] }): string[] {
  const errs: string[] = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) return ['registry must be an object'];
  const r = input as Record<string, unknown>;
  if (r.version !== 1) errs.push('version must be 1');
  for (const k of Object.keys(r)) if (k !== 'version' && k !== 'slabs') errs.push(`unknown key "${k}"`);
  if (!Array.isArray(r.slabs)) return [...errs, 'slabs must be an array'];
  const ids = new Set(deck.cards.map((c) => c.id));
  const certs = new Map<string, number>();
  const mints = new Map<string, number>();
  r.slabs.forEach((raw: unknown, i) => {
    const at = `slabs[${i}]`;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { errs.push(`${at} must be an object`); return; }
    const s = raw as Record<string, unknown>;
    for (const k of Object.keys(s)) if (!KEYS.has(k)) errs.push(`${at}: unknown key "${k}"`);
    if (typeof s.cardId !== 'string' || !ids.has(s.cardId)) errs.push(`${at}: cardId "${String(s.cardId)}" is not a card in the deck`);
    if (!(GRADERS as readonly unknown[]).includes(s.grader)) errs.push(`${at}: grader must be one of ${GRADERS.join(', ')}`);
    if (typeof s.certId !== 'string' || !/^[0-9]{6,12}$/.test(s.certId)) errs.push(`${at}: certId must be 6 to 12 digits, as text`);
    if (typeof s.grade !== 'string' || !/^(10|[1-9](\.5)?)$/.test(s.grade)) errs.push(`${at}: grade must be 1 to 10, halves allowed, as text`);
    if (s.mint !== undefined && (typeof s.mint !== 'string' || !BASE58.test(s.mint))) errs.push(`${at}: mint is not a Solana address`);
    if (s.url !== undefined) {
      let ok = false;
      try { const u = new URL(String(s.url)); ok = u.protocol === 'https:' && !u.username && !u.password; } catch { ok = false; }
      if (!ok) errs.push(`${at}: url must be a plain https address`);
    }
    if (typeof s.grader === 'string' && typeof s.certId === 'string') {
      const key = `${s.grader}:${s.certId}`;
      if (certs.has(key)) errs.push(`${at}: ${key} is already on slabs[${certs.get(key)}]; one certificate is one slab`);
      else certs.set(key, i);
    }
    if (typeof s.mint === 'string') {
      if (mints.has(s.mint)) errs.push(`${at}: this mint is already on slabs[${mints.get(s.mint)}]`);
      else mints.set(s.mint, i);
    }
  });
  return errs;
}

/** `PSA:140597679` to card id: how the server resolves a certificate (Addendum A, matching step 2). */
export function slabsByCert(reg: Registry): Map<string, string> {
  return new Map(reg.slabs.map((s) => [`${s.grader}:${s.certId}`, s.cardId]));
}

/** Slabs per card, for the summary. */
export function slabCounts(reg: Registry, deck: { cards: readonly { id: string }[] }): Map<string, number> {
  const out = new Map(deck.cards.map((c) => [c.id, 0]));
  for (const s of reg.slabs) out.set(s.cardId, (out.get(s.cardId) ?? 0) + 1);
  return out;
}
