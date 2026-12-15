import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  ID_RE, MAX_BATCH, dimKey, idFromBytes, isPlainWeb, lenBucket, parseConsent, parseDimKey, privacySignal, refFromSearch, sanitizeBatch, REF_RE,
  type AnalyticsEvent,
} from '../src/core/analytics/events';
import { summarize, type CohortRow, type DayRow } from '../src/core/analytics/report';
import { analyticsRoute, prune, KEEP_DAYS, type AnalyticsDeps } from '../netlify/lib/analytics/analytics';
import { memoryKV } from '../netlify/lib/store';

const ID = 'a'.repeat(32);
const ID2 = 'b'.repeat(32);
const SITE = 'https://yawazoneera.netlify.app';
const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 15, 10, 0, 0);

describe('events', () => {
  it('reads the origin of a visit from UTM labels or src, and never throws', () => {
    expect(refFromSearch('')).toBe('direct');
    expect(refFromSearch('?utm_source=discord&utm_medium=daily_drop&utm_campaign=daily_challenge')).toBe('discord|daily_drop|daily_challenge');
    expect(refFromSearch('?utm_source=Player Share&utm_medium=copied_link')).toBe('player_share|copied_link');
    expect(refFromSearch('?utm_source=x')).toBe('x');
    expect(refFromSearch('?src=dappstore')).toBe('dappstore');
    expect(refFromSearch('?src=other')).toBe('direct');
    expect(refFromSearch('?c=abc&debug')).toBe('direct');
    expect(refFromSearch(null)).toBe('direct');
    fc.assert(fc.property(fc.string(), (s) => REF_RE.test(refFromSearch('?' + s)) && REF_RE.test(refFromSearch(s))));
  });

  it('buckets run length, and makes ids of 32 hex characters', () => {
    expect([0, 59, 60, 179, 180, 479, 480, 4000, NaN].map(lenBucket)).toEqual(['u1', 'u1', 'u3', 'u3', 'u8', 'u8', 'o8', 'o8', 'u1']);
    const id = idFromBytes(crypto.getRandomValues(new Uint8Array(16)));
    expect(ID_RE.test(id)).toBe(true);
    expect(idFromBytes(new Uint8Array(16))).toBe('0'.repeat(32));
  });

  it('keeps analytics off for every host except the plain web build', () => {
    const web = { mode: 'production', native: false, host: 'web', platform: 'web' };
    expect(isPlainWeb(web)).toBe(true);
    expect(isPlainWeb({ ...web, mode: 'playgama' })).toBe(false);
    expect(isPlainWeb({ ...web, mode: 'android' })).toBe(false);
    expect(isPlainWeb({ ...web, mode: 'android-staging' })).toBe(false);
    expect(isPlainWeb({ ...web, mode: 'cards' })).toBe(false);
    expect(isPlainWeb({ ...web, native: true })).toBe(false);
    expect(isPlainWeb({ ...web, host: 'playgama' })).toBe(false);
    expect(isPlainWeb({ ...web, platform: 'dappstore' })).toBe(false);
  });

  it('treats only an explicit yes as consent, and honours Do Not Track and Global Privacy Control', () => {
    expect([parseConsent('1'), parseConsent('0'), parseConsent(null), parseConsent('true'), parseConsent(undefined)]).toEqual(['yes', 'no', 'unset', 'unset', 'unset']);
    expect(privacySignal({ doNotTrack: '1' })).toBe(true);
    expect(privacySignal({ doNotTrack: 'yes' })).toBe(true);
    expect(privacySignal({ globalPrivacyControl: true })).toBe(true);
    expect(privacySignal({ doNotTrack: '0' })).toBe(false);
    expect(privacySignal({ doNotTrack: null })).toBe(false);
    expect(privacySignal(undefined)).toBe(false);
  });

  const good: AnalyticsEvent[] = [
    { n: 'session', ref: 'direct' },
    { n: 'link_open', ref: 'a|b|c', today: true },
    { n: 'run_start', daily: true, first: true, fast: false },
    { n: 'run_end', daily: false, win: true, len: 'u3' },
    { n: 'share', kind: 'card', via: 'share_sheet' },
  ];

  it('accepts the five events and drops every extra field', () => {
    const b = sanitizeBatch({ id: ID, events: good.map((e) => ({ ...e, score: 99999, name: 'Ada', email: 'a@b.c' })) });
    expect(b!.events).toEqual(good);
    expect(JSON.stringify(b)).not.toMatch(/score|Ada|email/);
  });

  it('rejects a bad id, bad events and oversize batches without throwing', () => {
    expect(sanitizeBatch({ id: 'nope', events: good })).toBeNull();
    expect(sanitizeBatch({ id: ID.toUpperCase(), events: good })).toBeNull();
    expect(sanitizeBatch({ id: ID, events: [] })).toBeNull();
    expect(sanitizeBatch({ id: ID, events: [{ n: 'hack' }, { n: 'session', ref: 'Has Space' }, { n: 'run_end', daily: 1, win: 1, len: 'u3' }, null, 5] })).toBeNull();
    expect(sanitizeBatch({ id: ID, events: Array(50).fill(good[0]) })!.events).toHaveLength(MAX_BATCH);
    expect(sanitizeBatch({ id: ID, events: [{ n: 'run_end', daily: true, win: true, len: 'o9' }] })).toBeNull();
    fc.assert(fc.property(fc.anything(), (x) => { sanitizeBatch(x); return true; }));
  });

  it('round-trips a counter key', () => {
    for (const e of good) {
      const k = dimKey(e);
      const p = parseDimKey(k);
      expect(p.n).toBe(e.n);
      expect(Object.keys(p.f).sort()).toEqual(Object.keys(e).filter((x) => x !== 'n').sort());
    }
    expect(dimKey({ n: 'run_end', daily: true, win: false, len: 'u1' })).toBe('run_end:daily=1,len=u1,win=0');
  });
});

describe('analytics server', () => {
  function setup(opts: { key?: string } = {}) {
    const kv = memoryKV();
    const clock = { t: T0 };
    const d: AnalyticsDeps = { kv, now: () => clock.t, site: SITE, reportKey: opts.key };
    const call = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Response> =>
      analyticsRoute(new Request(`${SITE}${path}`, { method, headers: { origin: SITE, ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers }, ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}) }), d);
    return { kv, clock, d, call };
  }
  const session = (ref = 'direct'): AnalyticsEvent => ({ n: 'session', ref });

  it('counts events by day, and counts an install once per day', async () => {
    const { kv, call } = setup();
    expect((await call('POST', '/api/a/e', { id: ID, events: [session(), { n: 'run_start', daily: true, first: true, fast: true }] })).status).toBe(202);
    expect((await call('POST', '/api/a/e', { id: ID, events: [{ n: 'run_end', daily: true, win: true, len: 'u3' }] })).status).toBe(202);
    expect((await call('POST', '/api/a/e', { id: ID2, events: [session('discord|daily_drop|daily_challenge')] })).status).toBe(202);
    const day = (await kv.get<{ ev: Record<string, number>; dau: number; fresh: number; refs: string[] }>('d/2026-12-15'))!;
    expect(day.dau).toBe(2);
    expect(day.fresh).toBe(2);
    expect(day.ev['session:ref=direct']).toBe(1);
    expect(day.ev['session:ref=discord|daily_drop|daily_challenge']).toBe(1);
    expect(day.ev['run_start:daily=1,fast=1,first=1']).toBe(1);
    expect(day.ev['run_end:daily=1,len=u3,win=1']).toBe(1);
  });

  it('follows returning installs into cohorts, so day 1 and day 7 return can be read', async () => {
    const { clock, call, kv } = setup({ key: 'k'.repeat(32) });
    await call('POST', '/api/a/e', { id: ID, events: [session()] });
    await call('POST', '/api/a/e', { id: ID2, events: [session()] });
    clock.t += DAY;
    await call('POST', '/api/a/e', { id: ID, events: [session()] });
    clock.t += 6 * DAY; // day 7
    await call('POST', '/api/a/e', { id: ID, events: [session()] });
    const coh = (await kv.get<{ n: number; d: Record<string, number> }>('coh/2026-12-15'))!;
    expect(coh).toEqual({ n: 2, d: { '0': 2, '1': 1, '7': 1 } });
    const rep = await (await call('GET', '/api/a/report', undefined, { authorization: `Bearer ${'k'.repeat(32)}` })).json() as { summary: { retentionD1: number; retentionD7: number; newInstalls: number } };
    expect(rep.summary.retentionD1).toBe(0.5);
    expect(rep.summary.retentionD7).toBe(0.5);
    expect(rep.summary.newInstalls).toBe(2);
  });

  it('stores no id, address or free text in any counter, and only the install record carries the id', async () => {
    const { kv, call } = setup();
    await call('POST', '/api/a/e', { id: ID, events: [session('a|b|c'), { n: 'share', kind: 'story', via: 'copied_link' }] }, { 'x-forwarded-for': '203.0.113.9', 'user-agent': 'Mozilla/5.0 Test' });
    for (const [k, v] of (kv as unknown as { data: Map<string, unknown> }).data) {
      const text = JSON.stringify(v);
      expect(text).not.toContain('203.0.113.9');
      expect(text).not.toContain('Mozilla');
      if (!k.startsWith('i/')) expect(text).not.toContain(ID);
    }
    expect(JSON.stringify((kv as unknown as { data: Map<string, unknown> }).data.get(`i/${ID}`))).toBe('{"first":"2026-12-15","last":"2026-12-15","day":"2026-12-15","n":2}');
  });

  it('refuses cross-site posts, bad bodies, big bodies and unknown paths', async () => {
    const { call } = setup();
    expect((await call('POST', '/api/a/e', { id: ID, events: [session()] }, { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
    expect((await call('POST', '/api/a/e', { id: ID, events: [session()] }, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await call('POST', '/api/a/e', 'not json')).status).toBe(400);
    expect((await call('POST', '/api/a/e', { id: 'x', events: [session()] })).status).toBe(400);
    expect((await call('POST', '/api/a/e', 'x'.repeat(5000))).status).toBe(413);
    expect((await call('GET', '/api/a/e')).status).toBe(404);
    expect((await call('POST', '/api/a/other', {})).status).toBe(404);
  });

  it('limits one install to 200 events a day, and a new day starts fresh', async () => {
    const { call, clock } = setup();
    const batch = { id: ID, events: Array(8).fill(session()) };
    let ok = 0;
    for (let i = 0; i < 30; i++) if ((await call('POST', '/api/a/e', batch)).status === 202) ok++;
    expect(ok).toBe(25);
    expect((await call('POST', '/api/a/e', batch)).status).toBe(429);
    clock.t += DAY;
    expect((await call('POST', '/api/a/e', batch)).status).toBe(202);
  });

  it('caps how many distinct counters and origins a day can hold', async () => {
    const { kv, call } = setup();
    for (let i = 0; i < 70; i++) {
      const id = i.toString(16).padStart(32, '0');
      await call('POST', '/api/a/e', { id, events: [session(`src${i}`)] });
    }
    const day = (await kv.get<{ ev: Record<string, number>; refs: string[] }>('d/2026-12-15'))!;
    expect(day.refs.length).toBe(50);
    expect(day.ev['session:ref=other']).toBe(20);
    expect(Object.keys(day.ev).length).toBeLessThanOrEqual(200);
  });

  it('forget deletes the install record and nothing else', async () => {
    const { kv, call } = setup();
    await call('POST', '/api/a/e', { id: ID, events: [session()] });
    expect(await kv.get(`i/${ID}`)).not.toBeNull();
    expect((await call('POST', '/api/a/forget', { id: ID })).status).toBe(200);
    expect(await kv.get(`i/${ID}`)).toBeNull();
    expect(await kv.get('d/2026-12-15')).not.toBeNull();
    expect((await call('POST', '/api/a/forget', { id: 'bad' })).status).toBe(400);
    expect((await call('POST', '/api/a/forget', { id: ID }, { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
  });

  it('the report needs the owner key, and is off without one', async () => {
    const key = 'k'.repeat(32);
    const on = setup({ key });
    expect((await on.call('GET', '/api/a/report')).status).toBe(404);
    expect((await on.call('GET', '/api/a/report', undefined, { authorization: 'Bearer wrong' })).status).toBe(404);
    expect((await on.call('GET', `/api/a/report?key=${key}`)).status).toBe(404); // a key in the address is never accepted
    expect((await on.call('GET', '/api/a/report', undefined, { authorization: `Bearer ${key}` })).status).toBe(200);
    const off = setup();
    expect((await off.call('GET', '/api/a/report', undefined, { authorization: 'Bearer anything' })).status).toBe(404);
  });

  it('prune deletes install records not seen for 90 days and keeps the rest', async () => {
    const { kv, call, clock } = setup();
    await call('POST', '/api/a/e', { id: ID, events: [session()] });
    clock.t += (KEEP_DAYS - 1) * DAY;
    await call('POST', '/api/a/e', { id: ID2, events: [session()] });
    clock.t += 2 * DAY;
    expect(await prune(kv, clock.t)).toBe(1);
    expect(await kv.get(`i/${ID}`)).toBeNull();
    expect(await kv.get(`i/${ID2}`)).not.toBeNull();
    expect(await prune(kv, clock.t)).toBe(0);
  });
});

describe('summary', () => {
  const row = (day: string, ev: Record<string, number>, dau = 1, fresh = 0): DayRow => ({ day, ev, refs: [], dau, fresh, over: 0 });

  it('computes the playbook measures from the counters', () => {
    const days = [
      row('2026-12-14', { 'session:ref=direct': 6, 'session:ref=discord|daily_drop|daily_challenge': 4, 'run_start:daily=1,fast=1,first=1': 5, 'run_start:daily=0,fast=0,first=0': 5, 'run_end:daily=1,len=u3,win=1': 3, 'run_end:daily=1,len=u1,win=0': 1, 'share:kind=card,via=share_sheet': 2, 'link_open:ref=a,today=1': 3 }, 4, 3),
      row('2026-12-15', { 'session:ref=direct': 2 }, 2, 1),
    ];
    const s = summarize(days, [], '2026-12-15');
    expect(s.avgDau).toBe(3);
    expect(s.newInstalls).toBe(4);
    expect(s.sessions).toBe(12);
    expect(s.sessionsByRef[0]).toEqual({ ref: 'direct', sessions: 8 });
    expect(s.runsStarted).toBe(10);
    expect(s.dailyRunsStarted).toBe(5);
    expect(s.winRate).toBe(0.75);
    expect(s.activation60).toBeCloseTo(5 / 12);
    expect(s.sharesPer100Runs).toBe(20);
    expect(s.linkOpens).toBe(3);
    expect(s.retentionD1).toBeNull();
  });

  it('gives null, not zero, when there is nothing to divide by', () => {
    const s = summarize([], [], '2026-12-15');
    expect([s.winRate, s.activation60, s.sharesPer100Runs, s.retentionD1, s.retentionD7]).toEqual([null, null, null, null, null]);
    expect(s.avgDau).toBe(0);
  });

  it('only counts cohorts old enough to have been seen at that return day', () => {
    const cohorts: CohortRow[] = [{ first: '2026-12-01', n: 10, d: { '0': 10, '1': 4, '7': 2 } }, { first: '2026-12-14', n: 10, d: { '0': 10, '1': 6 } }];
    const s = summarize([], cohorts, '2026-12-15');
    expect(s.retentionD1).toBe(10 / 20);
    expect(s.retentionD7).toBe(2 / 10);
  });
});
