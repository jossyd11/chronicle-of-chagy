/**
 * Campaign planner: from a brief, picks real shots that obey the cast rules and coverage,
 * proposes captures (with sizes per aspect), timelines for promos and ad cuts, stills, posts and
 * articles. Pure apart from reading the libraries.
 */
import { checkShot } from '../core/cast.ts';
import type { Brand, FactsFile, Shot, StylePack, Timeline } from '../core/types.ts';
import { cutCaptions, hooks } from './offline.ts';

export interface CampaignBrief {
  goal: string;
  audience: string;
  channels: string[];
  tone: string;
  styleId: string;
  deadline?: string;
  /** Output sizes. */
  landscape: { width: number; height: number };
  portrait: { width: number; height: number };
  fps: number;
  /** Ad lengths to cut. */
  ads: number[];
  promoSec: number;
}

export const DEFAULT_BRIEF: CampaignBrief = {
  goal: 'Launch week on the Solana Mobile dApp Store',
  audience: 'Mobile action players on Solana Mobile phones',
  channels: ['x', 'tiktok', 'youtube', 'telegram', 'discord'],
  tone: 'cinematic, confident',
  styleId: 'hype',
  landscape: { width: 1920, height: 1080 },
  portrait: { width: 1080, height: 1920 },
  fps: 30,
  ads: [6, 15, 30],
  promoSec: 30,
};

export interface PlannedCapture { key: string; shotId: string; width: number; height: number; aspect: '16:9' | '9:16'; masks: string[] }

export interface CampaignPlan {
  shots: { shotId: string; why: string; cast: string[] }[];
  captures: PlannedCapture[];
  stills: { shotId: string; t: number; name: string }[];
  videos: { key: string; name: string; aspect: '16:9' | '9:16'; lengthSec: number; kind: 'promo' | 'ad'; shotIds: string[]; hook: string }[];
  posts: { channel: string; shotId: string; angle: string }[];
  articles: { kind: 'story' | 'devlog'; chapter?: number }[];
  issues: string[];
}

const usable = (s: Shot, brand: Brand, facts: FactsFile): boolean =>
  s.kind !== 'isolated' && s.durationSec > 0 && !checkShot(s, brand, facts, 'gameplay').some((i) => i.severity === 'block');

/** Orders shots: hooks first, then combat and hero moments, ensembles spread through, scenery last. */
function rank(s: Shot): number {
  const t = new Set(s.tags ?? []);
  return (t.has('hook') ? 0 : 10) + (t.has('combat') || t.has('hero') ? 0 : 3) + (t.has('scenery') ? 6 : 0) + (t.has('end-card') ? 8 : 0);
}

export function planCampaign(brief: CampaignBrief, library: Shot[], brand: Brand, facts: FactsFile, style: StylePack): CampaignPlan {
  const issues: string[] = [];
  const ok = library.filter((s) => usable(s, brand, facts)).sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id));
  const blocked = library.filter((s) => s.kind !== 'isolated' && !usable(s, brand, facts));
  for (const b of blocked) issues.push(`Shot "${b.name}" is blocked for gameplay use (cast or planned-feature rules) and was left out.`);
  const supporting = brand.cast.filter((c) => c.billing === 'supporting' && c.status === 'available').map((c) => c.id);
  const withCast = (id: string): Shot[] => ok.filter((s) => s.cast.some((c) => c.id === id));

  // choose up to 7 shots: hooks and combat, at least one with each supporting character, an ensemble
  const chosen: Shot[] = [];
  const take = (s: Shot | undefined): void => { if (s && !chosen.includes(s)) chosen.push(s); };
  take(ok.find((s) => s.tags?.includes('echo')));
  take(ok.find((s) => s.tags?.includes('hook') && s.tags?.includes('combat')));
  take(ok.find((s) => s.tags?.includes('finisher')));
  take(ok.find((s) => s.tags?.includes('ensemble') && supporting.every((id) => s.cast.some((c) => c.id === id))));
  // each supporting character also gets a dedicated shot beside CHAGY (the ensemble alone is not
  // enough: allies move, and narrow portrait frames can lose them)
  for (const id of supporting) take(withCast(id).find((s) => s.cast.length === 2 && s.tags?.includes('combat')) ?? withCast(id).find((s) => !chosen.includes(s)));
  take(ok.find((s) => s.tags?.includes('vehicle')));
  take(ok.find((s) => s.tags?.includes('storm') || s.tags?.includes('fire')));
  take(ok.find((s) => s.tags?.includes('end-card')) ?? ok.find((s) => s.tags?.includes('scenery')));
  const shots = chosen.slice(0, 9);
  for (const id of supporting) if (!shots.some((s) => s.cast.some((c) => c.id === id))) issues.push(`No usable shot features ${id}.`);

  const captures: PlannedCapture[] = [];
  for (const s of shots) {
    // a mask per cast member: exact visibility for coverage and caption honesty
    const masks = [...new Set(['chagy', ...s.cast.map((c) => c.id)])];
    captures.push({ key: `${s.id}@16:9`, shotId: s.id, width: brief.landscape.width, height: brief.landscape.height, aspect: '16:9', masks });
    captures.push({ key: `${s.id}@9:16`, shotId: s.id, width: brief.portrait.width, height: brief.portrait.height, aspect: '9:16', masks });
  }
  const hookList = hooks(facts, 10, brief.goal);
  const videos: CampaignPlan['videos'] = [];
  const ids = shots.map((s) => s.id);
  const endShot = shots.find((s) => s.tags?.includes('end-card'));
  const action = ids.filter((id) => id !== endShot?.id);
  videos.push({ key: 'promo-16x9', name: `Promo ${brief.promoSec}s 16:9`, aspect: '16:9', lengthSec: brief.promoSec, kind: 'promo', shotIds: [...action, ...(endShot ? [endShot.id] : [])], hook: hookList[0] ?? '' });
  videos.push({ key: 'promo-9x16', name: `Promo ${brief.promoSec}s 9:16`, aspect: '9:16', lengthSec: brief.promoSec, kind: 'promo', shotIds: [...action, ...(endShot ? [endShot.id] : [])], hook: hookList[0] ?? '' });
  for (const len of brief.ads) {
    const n = len <= 6 ? 2 : len <= 15 ? 4 : 6;
    videos.push({ key: `ad-${len}s`, name: `Ad ${len}s ${len >= 30 ? '16:9' : '9:16'}`, aspect: len >= 30 ? '16:9' : '9:16', lengthSec: len, kind: 'ad', shotIds: action.slice(0, n), hook: hookList[(len / 3) % hookList.length | 0] ?? hookList[0] ?? '' });
  }
  const stills = shots.filter((s) => s.beats?.some((b) => b.hero)).slice(0, 3).map((s) => ({ shotId: s.id, t: s.beats!.find((b) => b.hero)!.t, name: `${s.name} (still)` }));
  if (stills.length < 3) for (const s of shots) if (stills.length < 3 && !stills.some((x) => x.shotId === s.id)) stills.push({ shotId: s.id, t: Math.min(1.5, s.durationSec / 2), name: `${s.name} (still)` });
  const posts = brief.channels.flatMap((ch, i) => [{ channel: ch, shotId: shots[i % shots.length]?.id ?? '', angle: brief.goal }]);
  void style;
  return { shots: shots.map((s) => ({ shotId: s.id, why: s.tags?.join(', ') ?? '', cast: s.cast.map((c) => c.id) })), captures, stills, videos, posts, articles: [{ kind: 'story', chapter: 3 }, { kind: 'devlog' }], issues };
}

/**
 * Builds a timeline for a planned video from finished captures. Clip lengths follow the style's
 * pacing; each clip starts just before the shot's hero beat so the action lands on screen.
 */
export function buildTimeline(v: CampaignPlan['videos'][number], captureFor: (shotId: string) => { id: string; durationSec: number; shot: Shot } | null, brief: CampaignBrief, style: StylePack, brand: Brand, cta = 'Play free in your browser'): Timeline {
  const size = v.aspect === '16:9' ? brief.landscape : brief.portrait;
  const endLen = v.lengthSec <= 6 ? 1.5 : 2.5;
  const body = v.lengthSec - endLen;
  const caps = v.shotIds.map((id) => captureFor(id)).filter((c): c is NonNullable<typeof c> => !!c);
  if (!caps.length) throw new Error(`No captures for ${v.name}.`);
  const clips: Timeline['clips'] = [];
  const used: typeof caps = [];
  let t = 0, k = 0;
  const { minCutSec, maxCutSec } = style.pacing;
  while (t < body - 0.05 && k < 60) {
    const c = caps[k % caps.length];
    const hero = c.shot.beats?.find((b) => b.hero);
    const len = Math.min(maxCutSec, Math.max(minCutSec, (body - t) < maxCutSec * 1.5 ? body - t : minCutSec + ((k * 0.37) % 1) * (maxCutSec - minCutSec)), c.durationSec);
    const round = Math.floor(k / caps.length);
    let start = hero ? Math.max(0, hero.t - Math.min(0.35, len / 3)) : 0;
    start = Math.min(start + round * 0.5, Math.max(0, c.durationSec - len));
    const take = Math.min(len, body - t, c.durationSec - start);
    if (take < 0.2) { k++; continue; }
    clips.push({ captureId: c.id, in: +start.toFixed(3), out: +(start + take).toFixed(3), label: c.shot.name, hero: !!hero && hero.t >= start && hero.t < start + take });
    used.push(c);
    t += take;
    k++;
  }
  // the end card sits over the last clip extended (or a held tail of the closing shot)
  const last = caps[caps.length - 1];
  const tail = Math.min(endLen, last.durationSec);
  clips.push({ captureId: last.id, in: +(Math.max(0, last.durationSec - tail)).toFixed(3), out: +last.durationSec.toFixed(3), label: 'end card' });
  used.push(last);
  const total = clips.reduce((a, c) => a + (c.out - c.in), 0);
  const lens = clips.slice(0, -1).map((c) => c.out - c.in);
  const caps2 = cutCaptions(used.slice(0, -1).map((c) => c.shot), v.hook, lens, cta).filter((c) => c.end - c.start >= 0.6);
  return {
    id: v.key, name: v.name, width: size.width, height: size.height, fps: brief.fps, styleId: style.id, clips,
    overlays: [
      { type: 'title', start: 0, end: Math.min(1.8, lens[0] ?? 1.8), text: v.hook, sub: '' },
      ...(v.lengthSec >= 15 ? [{ type: 'lowerThird' as const, start: Math.min(3, total / 3), end: Math.min(5.5, total / 2), text: 'CHAGY', sub: 'Mad scientist. Time is a debt.' }] : []),
      { type: 'endCard', start: +(total - tail).toFixed(3), end: +total.toFixed(3), text: cta, sub: brand.links.play.replace(/^https?:\/\//, '') },
    ],
    captions: caps2.slice(1),
    cta,
  };
}
