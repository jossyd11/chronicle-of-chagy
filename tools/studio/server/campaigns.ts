/**
 * Campaign workflow: Brief -> Plan -> Capture -> Compose -> Score -> Review -> Approved -> Exported.
 * Only admins approve; approval is blocked while claims flags are open, while a video fails the
 * flash check, or while cast rules block an asset. Export writes a pack per channel with assets,
 * captions, hashtags, alt text, a posting schedule and provenance manifests.
 */
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import sharp from 'sharp';
import { canApprove } from '../core/claims.ts';
import { checkOutline, coverage, type CoverageAsset, type CoverageReport } from '../core/cast.ts';
import { faqSchema, articleSchema, videoGameSchema } from '../core/schema.ts';
import type { Provenance } from '../core/types.ts';
import { director, loadCapture } from '../capture/director.ts';
import { composeVideo, type ComposeResult } from '../compose/video.ts';
import { encodeImage } from '../compose/graphics.ts';
import { currentLogo } from '../compose/logo.ts';
import { closeTemplates } from '../compose/templates.ts';
import { brand, facts, shot as loadShot, shots as allShots, style as loadStyle } from '../content/context.ts';
import { generate, type Draft } from '../content/generate.ts';
import { devlog, faq, hooks, socialPost, storeListing, storyArticle } from '../content/offline.ts';
import { buildTimeline, DEFAULT_BRIEF, planCampaign, type CampaignBrief, type CampaignPlan } from '../content/planner.ts';
import { db, type User } from './db.ts';
import { CAPTURES, EXPORTS, RENDERS, safeId, writeJson } from './paths.ts';

export type Stage = 'brief' | 'plan' | 'capture' | 'compose' | 'score' | 'review' | 'approved' | 'exported';

export interface VideoAsset { key: string; name: string; aspect: string; file: string; report: Omit<ComposeResult, 'file'>; approved?: { by: string; at: string } | null; cast: CoverageAsset['cast'] }
export interface StillAsset { key: string; name: string; shotId: string; captureId: string; file: string; width: number; height: number; approved?: { by: string; at: string } | null; cast: CoverageAsset['cast'] }

export interface Campaign {
  id: string;
  name: string;
  stage: Stage;
  brief: CampaignBrief;
  plan: CampaignPlan | null;
  captures: Record<string, string>;
  videos: VideoAsset[];
  stills: StillAsset[];
  drafts: string[];
  coverage: CoverageReport | null;
  exports: { at: string; zip: string; by: string }[];
  createdAt: string;
  updatedAt: string;
}

type Ctx = { progress: (p: number, m?: string) => void; log: (l: string) => void };

const save = (c: Campaign): Campaign => db().put('campaign', { ...c, updatedAt: new Date().toISOString() });
export const getCampaign = (id: string): Campaign => {
  const c = db().get<Campaign>('campaign', id);
  if (!c) throw Object.assign(new Error(`No campaign ${id}`), { status: 404 });
  return c;
};
export const listCampaigns = (): Campaign[] => db().list<Campaign>('campaign');
export const getDraft = (id: string): Draft => {
  const d = db().get<Draft>('draft', id);
  if (!d) throw Object.assign(new Error(`No draft ${id}`), { status: 404 });
  return d;
};
export const saveDraft = (d: Draft): Draft => db().put('draft', d);

export function createCampaign(name: string, brief: Partial<CampaignBrief>, user: User): Campaign {
  const id = safeId(`c-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}-${Date.now().toString(36)}`);
  const now = new Date().toISOString();
  const c: Campaign = { id, name, stage: 'brief', brief: { ...DEFAULT_BRIEF, ...brief }, plan: null, captures: {}, videos: [], stills: [], drafts: [], coverage: null, exports: [], createdAt: now, updatedAt: now };
  db().audit(user.id, 'campaign.create', id, { name });
  return save(c);
}

export function planStep(id: string, user: User): Campaign {
  const c = getCampaign(id);
  c.plan = planCampaign(c.brief, allShots(), brand(), facts(), loadStyle(c.brief.styleId));
  c.stage = 'plan';
  db().audit(user.id, 'campaign.plan', id, { shots: c.plan.shots.length, issues: c.plan.issues });
  return save(c);
}

/** Films every planned capture (each shot at 16:9 and 9:16, with CHAGY masks). */
export async function captureStep(id: string, ctx: Ctx, opts: { scale?: number; deadline?: number } = {}): Promise<Campaign> {
  let c = getCampaign(id);
  if (!c.plan) throw new Error('Plan the campaign first.');
  const scale = opts.scale ?? 1;
  const list = c.plan.captures;
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (c.captures[p.key] && fs.existsSync(path.join(CAPTURES, c.captures[p.key], 'meta.json'))) continue;
    if (opts.deadline && Date.now() > opts.deadline) { ctx.log('time budget reached; run again to continue'); return getCampaign(id); }
    ctx.progress(i / list.length, `capturing ${p.key}`);
    ctx.log(`capture ${p.key} ${Math.round(p.width * scale)}x${Math.round(p.height * scale)}`);
    const meta = await director().capture(loadShot(p.shotId), {
      width: Math.round((p.width * scale) / 2) * 2, height: Math.round((p.height * scale) / 2) * 2, fps: c.brief.fps, format: 'jpg', masks: p.masks, label: `${c.id}:${p.key}`,
      onProgress: (q, m) => ctx.progress((i + q) / list.length, `${p.key}: ${m}`),
    });
    c = getCampaign(id);
    c.captures[p.key] = meta.id;
    save(c);
    ctx.log(`  ${meta.frames.length} frames, ${meta.msPerFrame} ms/frame`);
  }
  c = getCampaign(id);
  if (c.plan && c.plan.captures.every((p) => c.captures[p.key])) c.stage = 'capture';
  return save(c);
}

const castOf = (shotIds: string[]): CoverageAsset['cast'] => {
  const out = new Map<string, CoverageAsset['cast'][number]['role']>();
  for (const sid of shotIds) for (const e of loadShot(sid).cast) if (!out.has(e.id) || e.role === 'hero') out.set(e.id, e.role);
  return [...out].map(([id, role]) => ({ id, role }));
};

/** Composes every planned video and exports the stills from the captures. */
export async function composeStep(id: string, ctx: Ctx): Promise<Campaign> {
  let c = getCampaign(id);
  if (!c.plan) throw new Error('Plan the campaign first.');
  const b = brand();
  const style = loadStyle(c.brief.styleId);
  const logo = currentLogo(b);
  const videos: VideoAsset[] = [];
  for (let i = 0; i < c.plan.videos.length; i++) {
    const v = c.plan.videos[i];
    ctx.progress(i / (c.plan.videos.length + 1), `composing ${v.name}`);
    const capFor = (shotId: string) => {
      const capId = c.captures[`${shotId}@${v.aspect}`];
      if (!capId) return null;
      const m = loadCapture(capId);
      return { id: m.id, durationSec: m.frames.length / m.fps, shot: m.shot };
    };
    const tl = buildTimeline(v, capFor, c.brief, style, b);
    const r = await composeVideo(tl, { brand: b, style, logoFile: logo.lockup, maxBytes: v.kind === 'ad' ? 30_000_000 : null, outName: `${c.id}-${v.key}`, onProgress: (q, m) => ctx.progress((i + q) / (c.plan!.videos.length + 1), `${v.name}: ${m}`) });
    ctx.log(`${v.name}: ${r.width}x${r.height} ${r.durationSec.toFixed(1)} s ${(r.bytes / 1e6).toFixed(1)} MB, energy ${r.energy.ok ? 'ok' : 'check'}, flash ${r.flash.ok ? 'ok' : 'FAIL'}`);
    const { file, ...report } = r;
    const used = [...new Set(tl.clips.map((cl) => loadCapture(cl.captureId).shotId))];
    videos.push({ key: v.key, name: v.name, aspect: v.aspect, file, report, approved: null, cast: castOf(used) });
  }
  await closeTemplates();
  const stills: StillAsset[] = [];
  for (const s of c.plan.stills) {
    const capId = c.captures[`${s.shotId}@16:9`];
    if (!capId) continue;
    const m = loadCapture(capId);
    const f = m.frames.reduce((a, x) => (Math.abs(x.t - s.t) < Math.abs(a.t - s.t) ? x : a), m.frames[0]);
    const buf = await sharp(path.join(CAPTURES, capId, f.file)).png().toBuffer();
    const out = path.join(RENDERS, c.id, `still-${s.shotId}.png`);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, (await encodeImage(buf, { format: 'png' })).buffer);
    stills.push({ key: `still-${s.shotId}`, name: s.name, shotId: s.shotId, captureId: capId, file: out, width: m.width, height: m.height, approved: null, cast: castOf([s.shotId]) });
  }
  c = getCampaign(id);
  c.videos = videos;
  c.stills = stills;
  c.stage = 'compose';
  return save(c);
}

/** Writes all text drafts for the campaign (posts, hooks, ad scripts, story, devlog, store, FAQ). */
export async function draftStep(id: string, user: User): Promise<Campaign> {
  const c = getCampaign(id);
  if (!c.plan) throw new Error('Plan the campaign first.');
  const b = brand(), f = facts();
  const out: Draft[] = [];
  const mk = (suffix: string): string => safeId(`${c.id}-${suffix}`);
  for (const p of c.plan.posts) {
    const s = p.shotId ? loadShot(p.shotId) : null;
    const offline = socialPost(b, p.channel, p.angle, s, f);
    out.push(await generate({ id: mk(`post-${p.channel}`), campaignId: c.id, kind: 'post', skill: 'social', use: 'social', title: `${p.channel} post${s ? `: ${s.name}` : ''}`,
      task: `Write one ${p.channel} post for: ${p.angle}. It goes with real footage of "${s?.name ?? 'CHAGY'}" (cast: ${s?.cast.map((x) => x.id).join(', ') ?? 'chagy'}). Include alt text. Link: ${b.links.play}.`,
      offline: () => ({ text: offline.text, data: offline }) }));
  }
  const hk = hooks(f, 10, c.brief.goal);
  out.push(await generate({ id: mk('hooks'), campaignId: c.id, kind: 'hooks', skill: 'hook-writer', use: 'ad', title: 'Hook variants', task: `Write 10 hooks for: ${c.brief.goal}.`, offline: () => ({ text: hk.join('\n'), data: { hooks: hk } }) }));
  for (const v of c.plan.videos) {
    out.push(await generate({ id: mk(`script-${v.key}`), campaignId: c.id, kind: 'script', skill: v.kind === 'ad' ? 'ad-creative' : 'video', use: v.kind === 'ad' ? 'ad' : 'social', title: `${v.name} script`,
      task: `Write the on-screen captions for a ${v.lengthSec}s ${v.aspect} cut using these real shots in order: ${v.shotIds.map((s) => loadShot(s).name).join('; ')}. Hook: "${v.hook}".`,
      offline: () => ({ text: [v.hook, ...v.shotIds.map((s) => {
        const sh = loadShot(s);
        return sh.tags?.includes('scenery') ? sh.name : `${sh.name}.`;
      }), 'Play free in your browser.'].join('\n') }) }));
  }
  for (const a of c.plan.articles) {
    if (a.kind === 'story') {
      const art = storyArticle(a.chapter ?? 1, f);
      const d = await generate({ id: mk(`story-${a.chapter}`), campaignId: c.id, kind: 'article', skill: 'story-article', use: 'article', title: art.title, withLore: true,
        task: `Turn chapter ${a.chapter} of the story bible into an article of 400 to 700 words. Headline names CHAGY.`, offline: () => ({ text: art.markdown, data: art }), targetWords: [300, 900] });
      const issues = checkOutline(d.text.split('\n')[0].replace(/^#\s*/, ''), (d.text.match(/^## .+$/gm) ?? []).map((s) => s.slice(3)), b);
      d.data = { ...(d.data as object), castIssues: issues, schema: articleSchema({ title: art.title, description: art.description, datePublished: new Date().toISOString().slice(0, 10), author: 'Pardesco Sync Playable Products' }, b) };
      out.push(d);
    } else {
      const art = devlog(f);
      const d = await generate({ id: mk('devlog'), campaignId: c.id, kind: 'article', skill: 'devlog', use: 'article', title: art.title, task: 'Write a devlog from the recent commits below.\n' + art.markdown, offline: () => ({ text: art.markdown, data: art }), sourceText: art.sourceText });
      d.data = { ...(d.data as object), schema: articleSchema({ title: art.title, description: art.description, datePublished: new Date().toISOString().slice(0, 10), author: 'Pardesco Sync Playable Products' }, b) };
      out.push(d);
    }
  }
  const sl = storeListing(b, f);
  out.push(await generate({ id: mk('store'), campaignId: c.id, kind: 'store', skill: 'store-listing', use: 'store', title: 'dApp Store listing text', task: 'Write the dApp Store listing fields: app-name (max 25), short-description (max 50), long-description, whats-new. Return JSON in a ```json block.', offline: () => ({ text: Object.entries(sl).map(([k, v]) => `[${k}]\n${v}`).join('\n\n'), data: sl }) }));
  const fq = faq(b, f);
  out.push(await generate({ id: mk('faq'), campaignId: c.id, kind: 'faq', skill: 'ai-seo', use: 'article', title: 'FAQ with schema', task: 'Write a short FAQ about the game.', offline: () => ({ text: fq.map((x) => `Q: ${x.q}\nA: ${x.a}`).join('\n\n'), data: { items: fq, schema: faqSchema(fq), game: videoGameSchema(b, f) } }) }));
  for (const d of out) saveDraft({ ...d, status: 'review' });
  const fresh = getCampaign(id);
  fresh.drafts = out.map((d) => d.id);
  db().audit(user.id, 'campaign.drafts', id, { drafts: out.length });
  return save(fresh);
}

/** Score: cast coverage across every asset and a summary of open issues. */
export function scoreStep(id: string): Campaign {
  const c = getCampaign(id);
  const b = brand();
  const assets: CoverageAsset[] = [
    // a video only counts a supporting character the footage measurably shows (exact masks)
    ...c.videos.map((v) => ({
      id: v.key, name: v.name,
      cast: v.cast.filter((m) => m.role === 'hero' || (v.report.energy.supportCoverage[m.id] ?? 0) > 0),
      onScreen: { chagy: v.report.energy.chagyOnScreen, ...v.report.energy.supportCoverage },
    })),
    ...c.stills.map((s) => ({ id: s.key, name: s.name, cast: s.cast })),
  ];
  for (const did of c.drafts) {
    const d = getDraft(did);
    if (d.kind !== 'post' && d.kind !== 'article') continue;
    const cast = b.cast.filter((m) => new RegExp(m.name.replace(/^Hedonistic /, ''), 'i').test(d.text)).map((m) => ({ id: m.id, role: (m.billing === 'lead' ? 'hero' : 'support') as 'hero' | 'support' }));
    assets.push({ id: d.id, name: d.title, cast });
  }
  c.coverage = coverage(assets, b);
  c.stage = 'review';
  return save(c);
}

export interface Blocker { target: string; reason: string }

export function blockers(c: Campaign): Blocker[] {
  const out: Blocker[] = [];
  for (const did of c.drafts) {
    const d = getDraft(did);
    const ok = canApprove(d.flags);
    if (!ok.ok) out.push({ target: d.id, reason: `${ok.open.length} open claims flag(s) in "${d.title}"` });
    const ci = (d.data as { castIssues?: { severity: string; message: string }[] } | undefined)?.castIssues ?? [];
    for (const i of ci.filter((x) => x.severity === 'block')) out.push({ target: d.id, reason: i.message });
  }
  for (const v of c.videos) if (!v.report.flash.ok) out.push({ target: v.key, reason: `${v.name} fails the flash check` });
  for (const i of c.coverage?.issues ?? []) if (i.severity === 'block') out.push({ target: i.assetId ?? i.castId ?? 'campaign', reason: i.message });
  return out;
}

/** Approves one item (draft, video or still). Admin only, never with open blockers on it. */
export function approve(campaignId: string, target: string, user: User): Campaign {
  if (user.role !== 'admin') throw Object.assign(new Error('Only an admin can approve.'), { status: 403 });
  const c = getCampaign(campaignId);
  const bl = blockers(c).filter((b) => b.target === target);
  if (bl.length) throw Object.assign(new Error(`Cannot approve: ${bl.map((b) => b.reason).join('; ')}`), { status: 409 });
  const stamp = { by: user.id, at: new Date().toISOString() };
  if (c.drafts.includes(target)) {
    const d = getDraft(target);
    saveDraft({ ...d, status: 'approved', approvedBy: user.id, approvedAt: stamp.at });
  } else {
    const v = c.videos.find((x) => x.key === target);
    const s = c.stills.find((x) => x.key === target);
    if (!v && !s) throw Object.assign(new Error(`Unknown item ${target}`), { status: 404 });
    if (v) v.approved = stamp;
    if (s) s.approved = stamp;
  }
  db().audit(user.id, 'approve', `${campaignId}/${target}`);
  const all = c.drafts.every((d) => getDraft(d).status === 'approved') && c.videos.every((v) => v.approved) && c.stills.every((s) => s.approved);
  if (all && c.stage === 'review') c.stage = 'approved';
  return save(c);
}

/** Exports approved items as one zip with a folder per channel plus provenance for every file. */
export async function exportStep(id: string, user: User): Promise<{ zip: string; files: number; skipped: string[] }> {
  const c = getCampaign(id);
  const b = brand();
  const z = new JSZip();
  const skipped: string[] = [];
  let n = 0;
  const prov = (base: Provenance | null, file: string, extra: Partial<Provenance>): Provenance => ({
    tool: 'chagy-studio', toolVersion: '1.0.0', file, kind: 'asset', createdAt: new Date().toISOString(), capturedFromGame: true,
    game: { repo: 'jossyd11/chronicle-of-chagy', commit: null, build: null }, shots: [], assets: [], ...base, ...extra,
  });
  const schedule: { day: number; channel: string; file: string; text: string; altText: string; hashtags: string[] }[] = [];
  for (const v of c.videos) {
    if (!v.approved) { skipped.push(v.name); continue; }
    const name = `video/${v.key}.mp4`;
    z.file(name, fs.readFileSync(v.file));
    const base = JSON.parse(fs.readFileSync(v.report.provenanceFile, 'utf8')) as Provenance;
    z.file(`${name}.provenance.json`, JSON.stringify(prov(base, name, { approval: v.approved }), null, 2));
    z.file(`video/${v.key}.report.json`, JSON.stringify({ energy: v.report.energy, flash: v.report.flash, loudness: v.report.loudness, warnings: v.report.warnings }, null, 2));
    n++;
  }
  for (const s of c.stills) {
    if (!s.approved) { skipped.push(s.name); continue; }
    const name = `stills/${s.key}.png`;
    z.file(name, fs.readFileSync(s.file));
    const m = loadCapture(s.captureId);
    z.file(`${name}.provenance.json`, JSON.stringify(prov(null, name, { kind: 'still', game: { repo: 'jossyd11/chronicle-of-chagy', commit: m.game.commit, build: m.game.builtAt }, shots: [{ id: m.shotId, seed: m.shot.seed, captureId: m.id }], approval: s.approved }), null, 2));
    n++;
  }
  let day = 0;
  for (const did of c.drafts) {
    const d = getDraft(did);
    if (d.status !== 'approved') { skipped.push(d.title); continue; }
    const p = prov(null, '', { kind: d.kind, capturedFromGame: false, text: { skill: d.skill, skillVersion: d.skillVersion, promptVersion: d.promptVersion, model: d.model, provider: d.provider }, approval: { by: d.approvedBy ?? '', at: d.approvedAt ?? '' } });
    if (d.kind === 'post') {
      const ch = d.id.split('-post-')[1] ?? 'social';
      const data = (d.data ?? {}) as { altText?: string; hashtags?: string[] };
      const file = `${ch}/post.txt`;
      z.file(file, d.text);
      z.file(`${ch}/alt-text.txt`, data.altText ?? '');
      z.file(`${ch}/hashtags.txt`, (data.hashtags ?? b.hashtags.slice(0, 3)).join(' '));
      z.file(`${file}.provenance.json`, JSON.stringify({ ...p, file }, null, 2));
      schedule.push({ day: day++, channel: ch, file, text: d.text, altText: data.altText ?? '', hashtags: data.hashtags ?? [] });
    } else {
      const file = `text/${d.id.replace(`${c.id}-`, '')}.${d.kind === 'article' ? 'md' : 'txt'}`;
      z.file(file, d.text);
      if ((d.data as { schema?: unknown })?.schema) z.file(file.replace(/\.\w+$/, '.schema.json'), JSON.stringify((d.data as { schema: unknown }).schema, null, 2));
      z.file(`${file}.provenance.json`, JSON.stringify({ ...p, file }, null, 2));
    }
    n++;
  }
  z.file('schedule.json', JSON.stringify({ campaign: c.name, start: c.brief.deadline ?? null, posts: schedule }, null, 2));
  z.file('coverage.json', JSON.stringify(c.coverage, null, 2));
  z.file('README.txt', `${c.name}\nExported ${new Date().toISOString()} by ${user.id} from CHAGY Studio.\nEvery file has a .provenance.json: game commit, shots, seeds, settings, text model and approval.\nNo auto-posting: post each item by hand following schedule.json.\nSkipped (not approved): ${skipped.join('; ') || 'none'}\n`);
  const zip = path.join(EXPORTS, `${c.id}-${Date.now().toString(36)}.zip`);
  fs.writeFileSync(zip, await z.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
  c.exports.push({ at: new Date().toISOString(), zip, by: user.id });
  if (c.stage === 'approved') c.stage = 'exported';
  save(c);
  writeJson(`${zip}.manifest.json`, { files: n, skipped });
  db().audit(user.id, 'export', id, { zip: path.basename(zip), files: n });
  return { zip, files: n, skipped };
}
