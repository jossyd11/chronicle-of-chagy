/**
 * Text passes ported as patterns from the reference skills repos (rewritten here):
 *  - humanise: strips generic AI phrasing and em-dash chains.
 *  - sanitisePII: redacts personal and secret data before any text leaves the machine.
 *  - scoreText: a quick, explainable quality score used before (or instead of) the LLM panel.
 */

const AI_PHRASES: [RegExp, string][] = [
  [/\bdelve(?:s|d)? into\b/gi, 'explore'],
  [/\bdelve\b/gi, 'dig'],
  [/\bleverag(?:e|es|ed|ing)\b/gi, 'use'],
  [/\bin today's fast-paced (?:world|landscape)\b,?\s*/gi, ''],
  [/\bin the (?:ever-evolving|dynamic) (?:world|landscape) of\b/gi, 'in'],
  [/\b(?:unleash|unlock) the (?:power|potential) of\b/gi, 'use'],
  [/\bembark on (?:a|an|your) (?:journey|adventure)\b/gi, 'start'],
  [/\bgame[- ]changer\b/gi, 'big change'],
  [/\bseamless(?:ly)?\b/gi, ''],
  [/\brobust\b/gi, 'solid'],
  [/\btapestry\b/gi, 'mix'],
  [/\btestament to\b/gi, 'sign of'],
  [/\bfoster(?:s|ed|ing)?\b/gi, 'build'],
  [/\bpivotal\b/gi, 'key'],
  [/\bnavigat(?:e|ing) the complexities of\b/gi, 'handle'],
  [/\bwhether you're a [^,]+ or a [^,]+,\s*/gi, ''],
  [/\bit's (?:important|worth) (?:to note|noting) that\s*/gi, ''],
  [/\bin conclusion,?\s*/gi, ''],
  [/\bwithout further ado,?\s*/gi, ''],
  [/\bbuckle up[,.!]?\s*/gi, ''],
  [/\bget ready to\b/gi, ''],
  [/\bserves as\b/gi, 'is'],
  [/\bstands as\b/gi, 'is'],
];

export function humanise(text: string): { text: string; changes: number } {
  let changes = 0;
  let out = text;
  for (const [re, rep] of AI_PHRASES) {
    out = out.replace(re, () => { changes++; return rep; });
  }
  // em-dash chains become commas or full stops
  out = out.replace(/\s*—\s*/g, () => { changes++; return ', '; });
  out = out.replace(/ {2,}/g, ' ').replace(/ ,/g, ',').replace(/,\s*,/g, ',').replace(/^\s*,\s*/gm, '');
  // capitalise sentence starts that a removal left lower-case
  out = out.replace(/(^|[.!?]\s+)([a-z])/g, (_m, p: string, c: string) => p + c.toUpperCase());
  return { text: out.trim(), changes };
}

const PII: [string, RegExp][] = [
  ['email', /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi],
  ['phone', /(?<!\w)\+?\d[\d\s().-]{8,}\d(?!\w)/g],
  ['ip', /\b(?:\d{1,3}\.){3}\d{1,3}\b/g],
  ['secret', /\b(?:sk|pk|rk|ghp|gho|xox[abp])[-_][A-Za-z0-9_-]{16,}\b/g],
  ['aws-key', /\bAKIA[0-9A-Z]{16}\b/g],
  ['jwt', /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g],
  ['wallet', /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g],
  ['card', /\b(?:\d[ -]?){13,19}\b/g],
];

/** Redacts PII and secrets. Returns what was found (by kind) so the UI can report it. */
export function sanitisePII(text: string): { text: string; found: Record<string, number> } {
  const found: Record<string, number> = {};
  let out = text;
  for (const [kind, re] of PII) {
    out = out.replace(re, (m) => {
      // base58 check: wallet pattern only when it mixes digits and letters (avoids long words)
      if (kind === 'wallet' && !(/\d/.test(m) && /[a-z]/.test(m) && /[A-Z]/.test(m))) return m;
      found[kind] = (found[kind] ?? 0) + 1;
      return `[${kind.toUpperCase()} REDACTED]`;
    });
  }
  return { text: out, found };
}

export interface TextScore {
  score: number;
  parts: { name: string; score: number; note: string }[];
}

/** Explainable 0..100 score: hook, clarity, specificity, lead billing, AI phrasing, length fit. */
export function scoreText(text: string, opts: { lead: string; targetWords?: [number, number]; flags?: number }): TextScore {
  const parts: TextScore['parts'] = [];
  const sentences = text.split(/(?<=[.!?])\s+/).filter((s) => s.trim());
  const words = text.split(/\s+/).filter(Boolean);
  const first = sentences[0] ?? '';
  const firstWords = first.split(/\s+/).length;
  parts.push({ name: 'hook', score: firstWords <= 14 ? 20 : firstWords <= 22 ? 12 : 5, note: `First sentence is ${firstWords} words.` });
  const avg = words.length / Math.max(1, sentences.length);
  parts.push({ name: 'clarity', score: avg <= 18 ? 20 : avg <= 25 ? 12 : 5, note: `Average sentence ${avg.toFixed(1)} words.` });
  const leadFirst = text.toLowerCase().indexOf(opts.lead.toLowerCase());
  parts.push({ name: 'lead', score: leadFirst >= 0 && leadFirst < 200 ? 20 : leadFirst >= 0 ? 10 : 0, note: leadFirst >= 0 ? `${opts.lead} named at character ${leadFirst}.` : `${opts.lead} is not named.` });
  const ai = humanise(text).changes;
  parts.push({ name: 'voice', score: Math.max(0, 15 - ai * 5), note: `${ai} generic phrase(s).` });
  const flags = opts.flags ?? 0;
  parts.push({ name: 'claims', score: Math.max(0, 15 - flags * 5), note: `${flags} claims-guard flag(s).` });
  if (opts.targetWords) {
    const [lo, hi] = opts.targetWords;
    const ok = words.length >= lo && words.length <= hi;
    parts.push({ name: 'length', score: ok ? 10 : 3, note: `${words.length} words (target ${lo} to ${hi}).` });
  } else parts.push({ name: 'length', score: 10, note: `${words.length} words.` });
  return { score: parts.reduce((a, p) => a + p.score, 0), parts };
}
