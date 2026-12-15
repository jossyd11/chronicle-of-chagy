import { createHash, timingSafeEqual } from 'node:crypto';
import { ID_RE, dimKey, sanitizeBatch, type AnalyticsEvent } from '../../../src/core/analytics/events';
import { summarize, type CohortDoc, type CohortRow, type DayDoc, type DayRow } from '../../../src/core/analytics/report';
import { daysBetween, utcDayKey } from '../../../src/core/social';
import type { CasKV } from '../store';

/**
 * Anonymous usage counts (docs/ANALYTICS.md). The game sends them only after the player said yes.
 *
 *   POST /api/a/e        up to 8 events from one install (≤ 4 KB)
 *   POST /api/a/forget   delete the install record of an id (the player turned counts off)
 *   GET  /api/a/report   the counters and the summary, for the owner (Authorization: Bearer <ANALYTICS_REPORT_KEY>)
 *
 * What is stored: per-day counters (how many of each event, with its enumerated fields), a
 * per-install record (first and last day seen, and today's event count) and per-cohort return
 * counts. No IP address, no user agent, no timestamps finer than a day, no free text. Install
 * records are deleted 90 days after the last visit (`prune`, run daily) or at once on `forget`.
 * The counters hold no id, so they stay when an install record is deleted.
 */

const MAX_BODY = 4096;
const MAX_EVENTS_PER_INSTALL_PER_DAY = 200;
/** Distinct counters one day may hold (a flood of odd values cannot grow a document without limit). */
const MAX_COUNTERS = 200;
const MAX_REFS = 50;
/** Install records are kept this long after the last visit. */
export const KEEP_DAYS = 90;
const COHORT_DAYS = 90;
const CAS_TRIES = 8;

const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const json = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });

export interface AnalyticsDeps {
  kv: CasKV;
  now: () => number;
  /** The site's own address, for the same-origin check. */
  site: string;
  /** The owner's report key (an environment setting). Without it the report is switched off. */
  reportKey: string | undefined;
}

interface Install {
  first: string;
  last: string;
  /** The day `n` counts events for. */
  day: string;
  n: number;
}

/** Browsers send these on their own; a page on another site cannot post here. */
function sameOrigin(req: Request, site: string): boolean {
  if (req.headers.get('sec-fetch-site') === 'cross-site') return false;
  const origin = req.headers.get('origin');
  return !origin || origin === site || origin === new URL(req.url).origin;
}

/** Read-modify-write with compare-and-set, retried when two requests collide. False if it never won. */
async function update<T>(kv: CasKV, key: string, init: () => T, fn: (v: T) => void): Promise<boolean> {
  for (let i = 0; i < CAS_TRIES; i++) {
    const { value, tag } = await kv.getTagged<T>(key);
    const v = value ?? init();
    fn(v);
    if (await kv.setIfTag(key, v, tag)) return true;
  }
  return false;
}

const emptyDay = (): DayDoc => ({ ev: {}, refs: [], dau: 0, fresh: 0, over: 0 });
const emptyCohort = (): CohortDoc => ({ n: 0, d: {} });

function digest(s: string): Buffer {
  return createHash('sha256').update(s).digest();
}

function reportAllowed(req: Request, key: string | undefined): boolean {
  if (!key) return false;
  const m = /^Bearer\s+(.{1,200})$/.exec(req.headers.get('authorization') ?? '');
  return !!m && timingSafeEqual(digest(m[1]!), digest(key));
}

async function receive(req: Request, d: AnalyticsDeps): Promise<Response> {
  if (!sameOrigin(req, d.site)) return json(403, { error: 'forbidden' });
  const raw = await req.text();
  if (raw.length > MAX_BODY) return json(413, { error: 'too large' });
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return json(400, { error: 'bad json' });
  }
  const batch = sanitizeBatch(parsed);
  if (!batch) return json(400, { error: 'bad events' });

  const today = utcDayKey(d.now());
  const key = `i/${batch.id}`;
  const { value: seen, tag } = await d.kv.getTagged<Install>(key);
  const countedToday = seen && seen.day === today ? seen.n : 0;
  if (countedToday + batch.events.length > MAX_EVENTS_PER_INSTALL_PER_DAY) return json(429, { error: 'too many' });

  const next: Install = { first: seen?.first ?? today, last: today, day: today, n: countedToday + batch.events.length };
  // only the request that wins this write counts the install as new or active today
  if (!(await d.kv.setIfTag(key, next, tag))) return json(503, { error: 'busy' });
  const isNew = !seen;
  const newDay = !seen || seen.last !== today;

  const ok = await update(d.kv, `d/${today}`, emptyDay, (doc) => {
    // updates retry on a collision, so each pass starts from the stored document
    if (newDay) doc.dau++;
    if (isNew) doc.fresh++;
    for (const e of batch.events) {
      const ev = withRef(e, doc.refs);
      const k = dimKey(ev);
      if (!(k in doc.ev) && Object.keys(doc.ev).length >= MAX_COUNTERS) doc.over++;
      else doc.ev[k] = (doc.ev[k] ?? 0) + 1;
    }
  });
  if (newDay) {
    const offset = daysBetween(next.first, today);
    if (offset >= 0 && offset <= COHORT_DAYS) {
      await update(d.kv, `coh/${next.first}`, emptyCohort, (c) => {
        if (offset === 0) c.n++;
        c.d[String(offset)] = (c.d[String(offset)] ?? 0) + 1;
      });
    }
  }
  return ok ? json(202, { ok: true }) : json(503, { error: 'busy' });
}

/** An origin the day has not seen before, once the day holds too many, is counted as `other`. */
function withRef(e: AnalyticsEvent, refs: string[]): AnalyticsEvent {
  if (e.n !== 'session' && e.n !== 'link_open') return e;
  if (e.ref === 'direct' || e.ref === 'other' || refs.includes(e.ref)) return e;
  if (refs.length < MAX_REFS) {
    refs.push(e.ref);
    return e;
  }
  return { ...e, ref: 'other' };
}

async function forget(req: Request, d: AnalyticsDeps): Promise<Response> {
  if (!sameOrigin(req, d.site)) return json(403, { error: 'forbidden' });
  const raw = await req.text();
  if (raw.length > MAX_BODY) return json(413, { error: 'too large' });
  let id: unknown;
  try {
    id = (JSON.parse(raw) as { id?: unknown }).id;
  } catch {
    return json(400, { error: 'bad json' });
  }
  if (typeof id !== 'string' || !ID_RE.test(id)) return json(400, { error: 'bad id' });
  await d.kv.delete(`i/${id}`);
  return json(200, { ok: true });
}

async function report(req: Request, d: AnalyticsDeps): Promise<Response> {
  if (!reportAllowed(req, d.reportKey)) return json(404, { error: 'not found' });
  const n = Math.min(Math.max(Number(new URL(req.url).searchParams.get('days')) || 30, 1), 120);
  const dayKeys = (await d.kv.list('d/')).slice(-n);
  const cohKeys = (await d.kv.list('coh/')).slice(-n);
  const days = (await Promise.all(dayKeys.map(async (k): Promise<DayRow | null> => {
    const v = await d.kv.get<DayDoc>(k);
    return v ? { day: k.slice(2), ...v } : null;
  }))).filter((x): x is DayRow => !!x);
  const cohorts = (await Promise.all(cohKeys.map(async (k): Promise<CohortRow | null> => {
    const v = await d.kv.get<CohortDoc>(k);
    return v ? { first: k.slice(4), ...v } : null;
  }))).filter((x): x is CohortRow => !!x);
  return json(200, { today: utcDayKey(d.now()), days, cohorts, summary: summarize(days, cohorts, utcDayKey(d.now())) });
}

export async function analyticsRoute(req: Request, d: AnalyticsDeps): Promise<Response> {
  const path = new URL(req.url).pathname.replace(/\/+$/, '');
  try {
    if (req.method === 'POST' && path === '/api/a/e') return await receive(req, d);
    if (req.method === 'POST' && path === '/api/a/forget') return await forget(req, d);
    if (req.method === 'GET' && path === '/api/a/report') return await report(req, d);
    return json(404, { error: 'not found' });
  } catch (err) {
    console.error('[analytics] failed', err instanceof Error ? err.message : 'error');
    return json(500, { error: 'server error' });
  }
}

/** Deletes install records not seen for `KEEP_DAYS` days. Returns how many it deleted. */
export async function prune(kv: CasKV, now: number, limit = 1000): Promise<number> {
  const today = utcDayKey(now);
  let deleted = 0;
  for (const key of await kv.list('i/')) {
    if (deleted >= limit) break;
    const v = await kv.get<Install>(key);
    if (!v || daysBetween(v.last, today) > KEEP_DAYS) {
      await kv.delete(key);
      deleted++;
    }
  }
  return deleted;
}
