import type { StreamEvent } from './kickTypes';
import { cleanName, cleanText } from './names';

/** The Kick webhook event types Streamer Mode subscribes to (all version 1). */
export const KICK_EVENT_TYPES = [
  'chat.message.sent',
  'channel.followed',
  'channel.subscription.new',
  'channel.subscription.renewal',
  'channel.subscription.gifts',
  'channel.reward.redemption.updated',
  'kicks.gifted',
  'livestream.status.updated',
] as const;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {});
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

function user(v: unknown): { id: number | null; name: string } {
  const u = obj(v);
  if (u.is_anonymous === true) return { id: null, name: 'Anonymous' };
  return { id: num(u.user_id), name: cleanName(u.username) };
}

/**
 * Turns a Kick webhook body into a StreamEvent for the broadcaster it belongs to. Returns null
 * for unknown types or bodies without a broadcaster. Only the fields the game uses are kept.
 */
export function normalizeKickEvent(type: string, body: unknown, messageId: string, at: number): { broadcasterId: number; event: StreamEvent } | null {
  const b = obj(body);
  const broadcasterId = num(obj(b.broadcaster).user_id);
  if (broadcasterId === null || !messageId) return null;
  const base = { id: messageId, at };
  let event: StreamEvent | null = null;
  switch (type) {
    case 'chat.message.sent':
      event = { ...base, type: 'chat', user: user(b.sender), text: cleanText(b.content) };
      break;
    case 'channel.followed':
      event = { ...base, type: 'follow', user: user(b.follower) };
      break;
    case 'channel.subscription.new':
    case 'channel.subscription.renewal':
      event = { ...base, type: 'sub', user: user(b.subscriber), count: num(b.duration) ?? 1 };
      break;
    case 'channel.subscription.gifts':
      event = { ...base, type: 'gift_subs', user: user(b.gifter), count: Array.isArray(b.giftees) ? b.giftees.length : 1 };
      break;
    case 'kicks.gifted': {
      const g = obj(b.gift);
      event = { ...base, type: 'kicks', user: user(b.sender), amount: num(g.amount) ?? 0, text: cleanText(g.name, 32) };
      break;
    }
    case 'channel.reward.redemption.updated': {
      const r = obj(b.reward);
      event = { ...base, type: 'redemption', user: user(b.redeemer), redemptionId: str(b.id), rewardId: str(r.id), rewardTitle: cleanText(r.title, 60), status: str(b.status) };
      break;
    }
    case 'livestream.status.updated':
      event = { ...base, type: 'live', user: user(b.broadcaster), live: b.is_live === true };
      break;
  }
  return event ? { broadcasterId, event } : null;
}
