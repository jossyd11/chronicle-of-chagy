/**
 * Provider-agnostic text generation. Keys live in tools/studio/.env on the server, never in the
 * browser. Every call: PII sanitiser first, retries with back-off, a cost log entry per campaign.
 *
 * Providers:
 *  - offline (default): no network. Returns null so callers use the deterministic writers in
 *    content/offline.ts, built only from facts.json and the lore folder.
 *  - openai-compatible: any /chat/completions endpoint (OpenAI, OpenRouter, Together, local servers).
 *  - anthropic: the Messages API.
 */
import { sanitisePII } from '../../core/text.ts';
import { db } from '../db.ts';

export interface LlmMessage { role: 'user' | 'assistant'; content: string }
export interface LlmRequest { system: string; messages: LlmMessage[]; maxTokens?: number; temperature?: number; campaignId?: string | null; purpose: string }
export interface LlmResult { text: string; provider: string; model: string; inputTokens: number; outputTokens: number; costUsd: number; redacted: Record<string, number> }

export interface LlmStatus { provider: string; model: string; ready: boolean; note: string }

const env = (k: string, d = ''): string => (process.env[k] ?? d).trim();

export function llmStatus(): LlmStatus {
  const provider = env('LLM_PROVIDER', 'offline');
  const model = env('LLM_MODEL');
  if (provider === 'offline') return { provider, model: 'offline-writer', ready: true, note: 'Offline: drafts are assembled from facts.json and the lore. Set LLM_PROVIDER in tools/studio/.env for model-written drafts.' };
  const key = env('LLM_API_KEY');
  if (!key) return { provider, model, ready: false, note: 'LLM_API_KEY is not set in tools/studio/.env.' };
  if (!model) return { provider, model, ready: false, note: 'LLM_MODEL is not set in tools/studio/.env.' };
  return { provider, model, ready: true, note: `${provider} ${model}` };
}

async function withRetry<T>(fn: () => Promise<T>, tries = 3): Promise<T> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try { return await fn(); } catch (e) {
      last = e;
      const status = (e as { status?: number }).status ?? 0;
      if (status && status < 500 && status !== 429) break;
      await new Promise((r) => setTimeout(r, 800 * 2 ** i));
    }
  }
  throw last;
}

async function call(url: string, headers: Record<string, string>, body: unknown): Promise<Record<string, unknown>> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 120000);
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: ctl.signal });
    const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    if (!r.ok) throw Object.assign(new Error(`LLM ${r.status}: ${JSON.stringify(j).slice(0, 300)}`), { status: r.status });
    return j;
  } finally { clearTimeout(t); }
}

/** Returns null when the provider is offline (callers fall back to the offline writer). */
export async function complete(req: LlmRequest): Promise<LlmResult | null> {
  const st = llmStatus();
  if (st.provider === 'offline') return null;
  if (!st.ready) throw new Error(st.note);
  const redacted: Record<string, number> = {};
  const clean = (s: string): string => {
    const r = sanitisePII(s);
    for (const [k, v] of Object.entries(r.found)) redacted[k] = (redacted[k] ?? 0) + v;
    return r.text;
  };
  const system = clean(req.system);
  const messages = req.messages.map((m) => ({ ...m, content: clean(m.content) }));
  const key = env('LLM_API_KEY');
  const model = st.model;
  let text = '', inTok = 0, outTok = 0;
  if (st.provider === 'anthropic') {
    const j = await withRetry(() => call('https://api.anthropic.com/v1/messages', { 'x-api-key': key, 'anthropic-version': '2023-06-01' }, { model, system, messages, max_tokens: req.maxTokens ?? 1500, temperature: req.temperature ?? 0.7 }));
    text = ((j.content as { type: string; text?: string }[]) ?? []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    const u = (j.usage ?? {}) as { input_tokens?: number; output_tokens?: number };
    inTok = u.input_tokens ?? 0; outTok = u.output_tokens ?? 0;
  } else if (st.provider === 'openai-compatible') {
    const base = env('LLM_BASE_URL', 'https://api.openai.com/v1').replace(/\/$/, '');
    const j = await withRetry(() => call(`${base}/chat/completions`, { authorization: `Bearer ${key}` }, { model, messages: [{ role: 'system', content: system }, ...messages], max_tokens: req.maxTokens ?? 1500, temperature: req.temperature ?? 0.7 }));
    text = ((j.choices as { message: { content: string } }[]) ?? [])[0]?.message?.content ?? '';
    const u = (j.usage ?? {}) as { prompt_tokens?: number; completion_tokens?: number };
    inTok = u.prompt_tokens ?? 0; outTok = u.completion_tokens ?? 0;
  } else throw new Error(`Unknown LLM_PROVIDER "${st.provider}".`);
  const cost = (inTok * Number(env('LLM_PRICE_INPUT', '0')) + outTok * Number(env('LLM_PRICE_OUTPUT', '0'))) / 1e6;
  db().logCost({ campaignId: req.campaignId ?? null, provider: st.provider, model, purpose: req.purpose, inputTokens: inTok, outputTokens: outTok, costUsd: cost });
  return { text: text.trim(), provider: st.provider, model, inputTokens: inTok, outputTokens: outTok, costUsd: cost, redacted };
}
