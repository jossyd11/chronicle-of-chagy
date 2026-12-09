/**
 * Text generation through the skill library. The prompt is always: product context, then the
 * skill, then the facts and lore the task needs, then the task. Output goes through the humaniser
 * and the claims guard and is scored. Offline (no LLM) uses the deterministic writers instead.
 */
import { checkClaims } from '../core/claims.ts';
import { humanise, scoreText } from '../core/text.ts';
import type { ClaimFlag } from '../core/types.ts';
import { complete } from '../server/llm/index.ts';
import { bannedTerms, brand, facts, lore, productContext, skill } from './context.ts';

export const PROMPT_VERSION = '1.0.0';

export interface Draft {
  id: string;
  campaignId: string | null;
  kind: string;
  skill: string;
  skillVersion: string;
  promptVersion: string;
  use: 'ad' | 'store' | 'social' | 'article' | 'internal';
  title: string;
  text: string;
  data?: unknown;
  flags: ClaimFlag[];
  score: number;
  scoreParts: { name: string; score: number; note: string }[];
  provider: string;
  model: string;
  status: 'draft' | 'review' | 'approved';
  approvedBy?: string | null;
  approvedAt?: string | null;
  history: { at: string; by: string; note: string; text: string }[];
  createdAt: string;
}

export function compactFacts(): string {
  const f = facts();
  return f.facts.map((x) => `${x.id} | ${x.kind} | ${x.name}${x.aliases?.length ? ` (${x.aliases.slice(0, 3).join(', ')})` : ''} | ${x.status}${x.detail ? ` | ${x.detail}` : ''}`).join('\n');
}

export function systemPrompt(skillName: string): string {
  const s = skill(skillName);
  const b = brand();
  return [
    '# Product context', productContext(),
    `# Skill: ${s.name} (v${s.version})`, s.body,
    '# Cast and billing', b.cast.map((c) => `- ${c.name}: ${c.billing}, ${c.status}. ${c.notes ?? ''}`).join('\n'),
    '# Verified facts (id | kind | name | status | detail). Cite nothing else. Planned facts are not playable.', compactFacts(),
    '# Hard rules',
    '- Only facts above or in the lore. No numbers that are not there. No rankings or superlatives.',
    '- No financial language (earn, profit, returns, airdrop, trading, investment).',
    '- CHAGY leads every piece; PAKO and the Hedonistic Squirrel support.',
    '- Plain, confident English. No em-dashes. No filler.',
  ].join('\n\n');
}

export async function generate(opts: {
  id: string; campaignId: string | null; kind: string; skill: string; use: Draft['use']; title: string; task: string;
  withLore?: boolean; offline: () => { text: string; data?: unknown }; targetWords?: [number, number];
  /** Verified source the draft is built from; the claims guard treats it as known. */
  sourceText?: string;
}): Promise<Draft> {
  const s = skill(opts.skill);
  let text: string, data: unknown, provider = 'offline', model = 'offline-writer';
  const llm = await complete({
    system: systemPrompt(opts.skill),
    messages: [{ role: 'user', content: `${opts.withLore ? `# Lore\n${lore()}\n\n` : ''}# Task\n${opts.task}` }],
    campaignId: opts.campaignId,
    purpose: `${opts.kind}:${opts.skill}`,
  });
  if (llm) {
    text = llm.text;
    provider = llm.provider;
    model = llm.model;
    const j = /```json\s*([\s\S]*?)```/.exec(text);
    if (j) { try { data = JSON.parse(j[1]); } catch { /* keep text */ } }
  } else {
    const o = opts.offline();
    text = o.text;
    data = o.data;
  }
  const h = humanise(text);
  text = h.text;
  const flags = checkClaims(text, { facts: facts(), lore: lore(), bannedTerms: bannedTerms(), use: opts.use, sourceText: opts.sourceText });
  const sc = scoreText(text, { lead: brand().shortName, flags: flags.length, targetWords: opts.targetWords });
  return {
    id: opts.id, campaignId: opts.campaignId, kind: opts.kind, skill: s.name, skillVersion: s.version, promptVersion: PROMPT_VERSION, use: opts.use,
    title: opts.title, text, data: opts.sourceText ? { ...(data as object), sourceText: opts.sourceText } : data, flags, score: sc.score, scoreParts: sc.parts, provider, model, status: 'draft', history: [], createdAt: new Date().toISOString(),
  };
}

/** Re-checks a draft after an edit; keeps resolutions for flags whose text is unchanged. */
export function recheck(d: Draft, newText: string, by: string, note: string): Draft {
  const sourceText = (d.data as { sourceText?: string } | undefined)?.sourceText;
  const flags = checkClaims(newText, { facts: facts(), lore: lore(), bannedTerms: bannedTerms(), use: d.use, sourceText });
  for (const f of flags) {
    const old = d.flags.find((o) => o.kind === f.kind && o.text === f.text && o.resolved);
    if (old && f.kind !== 'banned-term') f.resolved = old.resolved;
  }
  const sc = scoreText(newText, { lead: brand().shortName, flags: flags.filter((f) => !f.resolved).length });
  return { ...d, text: newText, flags, score: sc.score, scoreParts: sc.parts, status: 'draft', approvedBy: null, approvedAt: null, history: [...d.history, { at: new Date().toISOString(), by, note, text: d.text }] };
}

/** "Revise with instructions": LLM rewrite when configured, else humanise and strip flagged words. */
export async function revise(d: Draft, instructions: string, by: string): Promise<Draft> {
  const llm = await complete({
    system: systemPrompt(d.skill),
    messages: [{ role: 'user', content: `Revise this draft. Instructions: ${instructions}\n\nOpen claims-guard flags to fix:\n${d.flags.filter((f) => !f.resolved).map((f) => `- "${f.text}": ${f.message}`).join('\n')}\n\nDraft:\n${d.text}\n\nReturn only the revised text.` }],
    campaignId: d.campaignId,
    purpose: `revise:${d.skill}`,
  });
  let text: string;
  if (llm) text = llm.text;
  else {
    text = d.text;
    for (const f of d.flags.filter((x) => !x.resolved && (x.kind === 'superlative' || x.kind === 'banned-term'))) text = text.split(f.text).join('').replace(/ {2,}/g, ' ');
    text = humanise(text).text;
  }
  return recheck(d, text, by, `revise: ${instructions}`);
}
