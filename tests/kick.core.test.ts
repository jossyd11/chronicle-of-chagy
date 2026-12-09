import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { parseCommand } from '../src/core/kick/commands';
import { EFFECT_COOLDOWN_S, EffectGate, VIEWER_COOLDOWN_S } from '../src/core/kick/effects';
import { ACTIVE_WINDOW_MS, buildBoard, mergeBest, validateRun, weekId, type BoardEntry, type Presence } from '../src/core/kick/leaderboard';
import { cleanLabel, cleanName, cleanText, isBlocked } from '../src/core/kick/names';
import { normalizeKickEvent } from '../src/core/kick/normalize';
import { sanitizeOverlayState } from '../src/core/kick/overlayState';
import { POLL_OPTIONS, Poll } from '../src/core/kick/poll';
import { KICK_REWARDS, rewardEffect } from '../src/core/kick/rewards';

describe('chat commands', () => {
  it('reads effects, aliases and votes, and ignores ordinary chat', () => {
    expect(parseCommand('!heal')).toEqual({ kind: 'effect', effect: 'heal' });
    expect(parseCommand('!SWARM now pls')).toEqual({ kind: 'effect', effect: 'swarm' });
    expect(parseCommand('!drop')).toEqual({ kind: 'effect', effect: 'power' });
    expect(parseCommand('!2')).toEqual({ kind: 'vote', option: 1 });
    expect(parseCommand('!vote 3')).toEqual({ kind: 'vote', option: 2 });
    expect(parseCommand('heal me')).toBeNull();
    expect(parseCommand('!4')).toBeNull();
    expect(parseCommand('!vote 9')).toBeNull();
    expect(parseCommand('[emote:1:KEKW] !heal')).toEqual({ kind: 'effect', effect: 'heal' });
    expect(parseCommand(42)).toBeNull();
  });

  it('never throws on any input', () => {
    fc.assert(fc.property(fc.anything(), (x) => { parseCommand(x); }));
  });
});

describe('names and text', () => {
  it('keeps plain names, strips markup and invisible characters, and caps length', () => {
    expect(cleanName('Gamer_99')).toBe('Gamer_99');
    expect(cleanName('<script>x</script>')).toBe('scriptxscript');
    expect(cleanName('a\u200bb\u202ec')).toBe('abc');
    expect(cleanName('x'.repeat(40))).toHaveLength(20);
    expect(cleanName('')).toBe('viewer');
    expect(cleanName(null)).toBe('viewer');
  });

  it('blocks offensive names, also spelled with digits', () => {
    expect(isBlocked('sh1t_lord')).toBe(true);
    expect(cleanName('Fuuck')).toBe('Fuuck'); // not a blocked root
    expect(cleanName('fuckboy')).toBe('viewer');
    expect(cleanName('n4z1fan')).toBe('viewer');
  });

  it('removes emote tags from chat and builds safe labels', () => {
    expect(cleanText('hi [emote:4148074:HYPERCLAP] there')).toBe('hi there');
    expect(cleanLabel('Old Campus <b>')).toBe('OLD CAMPUS B');
  });

  it('cleaned names only contain letters, digits and _ . -', () => {
    fc.assert(fc.property(fc.string(), (s) => /^[\p{L}\p{N}_.-]{1,20}$/u.test(cleanName(s))));
  });
});

describe('effect cooldowns', () => {
  it('holds each effect for its cooldown and each viewer for theirs', () => {
    const g = new EffectGate('normal');
    expect(g.tryUse('heal', 'a', 0).ok).toBe(true);
    expect(g.tryUse('heal', 'b', 1)).toMatchObject({ ok: false, reason: 'cooldown' });
    expect(g.tryUse('swarm', 'a', 2)).toMatchObject({ ok: false, reason: 'viewer' });
    expect(g.tryUse('swarm', 'b', 2).ok).toBe(true);
    expect(g.tryUse('heal', 'c', EFFECT_COOLDOWN_S.normal.heal).ok).toBe(true);
    expect(g.tryUse('power', 'a', VIEWER_COOLDOWN_S.normal).ok).toBe(true);
  });

  it('a new run makes every effect ready again', () => {
    const g = new EffectGate('low');
    g.tryUse('swarm', 'a', 0);
    g.resetEffects();
    expect(g.remaining('swarm', 1)).toBe(0);
  });
});

describe('chat votes', () => {
  it('one vote per viewer, changeable while open; ties go to the earlier option', () => {
    const p = new Poll(POLL_OPTIONS, 30);
    p.vote('a', 1, 0);
    p.vote('b', 2, 1);
    p.vote('a', 2, 2);
    expect(p.tally()).toEqual([0, 0, 2]);
    expect(p.winner()).toBe(2);
    expect(p.vote('c', 0, 31)).toBe(false);
    expect(p.vote('c', 7, 3)).toBe(false);
    const tie = new Poll(POLL_OPTIONS, 30);
    tie.vote('a', 2, 0);
    tie.vote('b', 0, 0);
    expect(tie.winner()).toBe(0);
    expect(new Poll(POLL_OPTIONS, 30).winner()).toBeNull();
  });
});

describe('channel rewards', () => {
  it('maps the game rewards by title and ignores the streamer\'s own', () => {
    for (const r of KICK_REWARDS) expect(rewardEffect(r.title)).toBe(r.effect);
    expect(rewardEffect('Song Request')).toBeNull();
    expect(new Set(KICK_REWARDS.map((r) => r.title)).size).toBe(KICK_REWARDS.length);
  });
});

describe('Kick webhook payloads', () => {
  const b = { user_id: 7, username: 'streamer' };
  it('normalises the subscribed event types', () => {
    expect(normalizeKickEvent('chat.message.sent', { broadcaster: b, sender: { user_id: 9, username: 'v1' }, content: '!heal [emote:1:x]' }, 'm1', 5)).toEqual({
      broadcasterId: 7,
      event: { id: 'm1', at: 5, type: 'chat', user: { id: 9, name: 'v1' }, text: '!heal' },
    });
    expect(normalizeKickEvent('channel.subscription.gifts', { broadcaster: b, gifter: { is_anonymous: true }, giftees: [{}, {}, {}] }, 'm2', 5)?.event).toMatchObject({ type: 'gift_subs', count: 3, user: { id: null, name: 'Anonymous' } });
    expect(normalizeKickEvent('kicks.gifted', { broadcaster: b, sender: { user_id: 3, username: 'big' }, gift: { amount: 500, name: 'Rage Quit' } }, 'm3', 5)?.event).toMatchObject({ type: 'kicks', amount: 500 });
    expect(normalizeKickEvent('channel.reward.redemption.updated', { broadcaster: b, id: 'R1', status: 'pending', reward: { id: 'W1', title: 'YZG: Heal the streamer' }, redeemer: { user_id: 4, username: 'r' } }, 'm4', 5)?.event).toMatchObject({ type: 'redemption', redemptionId: 'R1', rewardTitle: 'YZG: Heal the streamer', status: 'pending' });
    expect(normalizeKickEvent('livestream.status.updated', { broadcaster: b, is_live: true }, 'm5', 5)?.event).toMatchObject({ type: 'live', live: true });
  });

  it('drops unknown types and bodies without a broadcaster', () => {
    expect(normalizeKickEvent('moderation.banned', { broadcaster: b }, 'm', 1)).toBeNull();
    expect(normalizeKickEvent('channel.followed', { follower: {} }, 'm', 1)).toBeNull();
    fc.assert(fc.property(fc.string(), fc.anything(), (t, body) => { normalizeKickEvent(t, body, 'm', 1); }));
  });
});

describe('streamers leaderboard', () => {
  it('ISO weeks roll over on Monday (UTC)', () => {
    expect(weekId(Date.UTC(2026, 11, 1))).toBe('2026-W49');
    expect(weekId(Date.UTC(2026, 11, 6, 23, 59))).toBe('2026-W49');
    expect(weekId(Date.UTC(2026, 11, 7))).toBe('2026-W50');
    expect(weekId(Date.UTC(2027, 0, 1))).toBe('2026-W53');
    expect(weekId(Date.UTC(2025, 11, 29))).toBe('2026-W01');
  });

  it('refuses implausible run reports', () => {
    const ok = { score: 1000, tier: 3, region: 'Old Campus', kills: 12, seconds: 200, chatEffects: 2 };
    expect(validateRun(ok)).toEqual({ ...ok, region: 'OLD CAMPUS' });
    expect(validateRun({ ...ok, seconds: 5 })).toEqual({ error: 'run too short' });
    expect(validateRun({ ...ok, score: -1 })).toHaveProperty('error');
    expect(validateRun({ ...ok, score: 1.5 })).toHaveProperty('error');
    expect(validateRun({ ...ok, score: 9e9 })).toHaveProperty('error');
    expect(validateRun(null)).toHaveProperty('error');
  });

  it('keeps each streamer\'s best of the week and counts every run', () => {
    const who = { userId: 1, name: 'a', slug: 'a', avatar: '' };
    const run = (score: number) => ({ score, tier: 2, region: 'X', kills: 1, seconds: 60, chatEffects: 0 });
    const a = mergeBest(null, run(100), who, 1);
    expect(a).toMatchObject({ improved: true, entry: { best: 100, runs: 1 } });
    const b = mergeBest(a.entry, run(50), who, 2);
    expect(b).toMatchObject({ improved: false, entry: { best: 100, runs: 2, at: 1 } });
    expect(mergeBest(b.entry, run(150), who, 3)).toMatchObject({ improved: true, entry: { best: 150, runs: 3, at: 3 } });
  });

  it('ranks by best, joins live state, and lists active streamers without a run last', () => {
    const now = 10_000_000;
    const e = (userId: number, best: number, at: number): BoardEntry => ({ userId, name: `s${userId}`, slug: `s${userId}`, avatar: '', best, tier: 1, region: 'X', runs: 1, at });
    const p = (userId: number, lastSeen: number, live: boolean, playing: boolean, score = 0): Presence => ({ userId, name: `s${userId}`, slug: `s${userId}`, avatar: '', lastSeen, live, playing, score, tier: 1, region: 'X' });
    const rows = buildBoard([e(1, 500, 1), e(2, 900, 2), e(3, 500, 0)], [p(2, now - 1000, true, true, 321), p(1, now - ACTIVE_WINDOW_MS - 1, true, true), p(4, now, false, false)], now);
    expect(rows.map((r) => r.userId)).toEqual([2, 3, 1, 4]);
    expect(rows[0]).toMatchObject({ rank: 1, active: true, live: true, current: 321 });
    expect(rows[2]).toMatchObject({ active: false, live: false, current: null });
    expect(rows[3]).toMatchObject({ best: 0, active: true });
    expect(buildBoard([e(1, 500, 1), e(2, 900, 2)], [p(2, now, false, false)], now, { liveOnly: true }).map((r) => r.userId)).toEqual([2]);
  });
});

describe('overlay state', () => {
  it('keeps only known, in-range, plain-text fields', () => {
    const s = sanitizeOverlayState({
      chatOn: true,
      run: { playing: true, score: 1e12, tier: 3, region: 'old campus<x>', hp: -5, seconds: 61.6 },
      poll: { options: [{ label: 'ROBOT SWARM', votes: 4 }, { label: 'x' }, {}, { label: 'extra' }], secondsLeft: 12, total: 4 },
      cooldowns: { heal: 3, swarm: 'no' },
      alerts: [{ id: 'a', kind: 'follow', title: 'NEW FOLLOWER', sub: '@v joined', at: 1 }, { id: 'b', kind: 'evil', title: 'x' }],
      extra: 'dropped',
    }, 99);
    expect(s).toMatchObject({ v: 1, at: 99, chatOn: true, daily: false, run: { score: 1e9, region: 'OLD CAMPUSX', hp: 0, seconds: 62 }, cooldowns: { heal: 3, swarm: 0, power: 0 } });
    expect(s.poll!.options).toHaveLength(3);
    expect(s.alerts.map((a) => a.id)).toEqual(['a']);
    expect(s.show.cta).toBe(true);
    expect('extra' in s).toBe(false);
  });

  it('never throws', () => {
    fc.assert(fc.property(fc.anything(), (x) => { sanitizeOverlayState(x, 1); }));
  });
});
