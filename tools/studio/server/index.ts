/**
 * CHAGY Studio server: the API, the job queue and file serving. Local-first: binds to
 * 127.0.0.1 by default. If STUDIO_ADMIN_TOKEN is set, every /api call needs it (for hosting
 * behind a login). Secrets stay here; the browser never sees an API key.
 */
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { checkClaims, resolveFlag } from '../core/claims.ts';
import { checkShot, checkShotList } from '../core/cast.ts';
import { RATIO_PRESETS } from '../core/reframe.ts';
import { humanise, sanitisePII, scoreText } from '../core/text.ts';
import type { Shot, SpecPreset, StylePack } from '../core/types.ts';
import { director, gameBuildInfo, listCaptures, loadCapture } from '../capture/director.ts';
import { buildLogo, buildSecondaryMark, LOGO_DIR, poseSheet } from '../compose/logo.ts';
import { closeTemplates } from '../compose/templates.ts';
import { estimateBytes } from '../compose/graphics.ts';
import * as ctxLib from '../content/context.ts';
import { generate, recheck, revise } from '../content/generate.ts';
import { devlog, faq, featureArticle, hooks, storeListing, storyArticle } from '../content/offline.ts';
import { assets, indexAssets, setRights, type Rights } from './assets.ts';
import * as camp from './campaigns.ts';
import { db, type User } from './db.ts';
import { enqueue, getJob, listJobs, recoverJobs } from './jobs.ts';
import { renderCustom, renderKit, preflightFiles } from './kits.ts';
import { llmStatus } from './llm/index.ts';
import { APPROVED_LOGO, CAPTURES, CONTEXT, DATA, EXPORTS, GAME_BUILD, RENDERS, STUDIO_ROOT, UPLOADS, safeId, writeJson } from './paths.ts';

// .env (git-ignored) without a dependency
const envFile = path.join(STUDIO_ROOT, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '4mb' }));
app.use((_req, res, next) => { res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'no-referrer'); next(); });

const TOKEN = process.env.STUDIO_ADMIN_TOKEN ?? '';
function user(req: Request): User {
  return db().user(String(req.header('x-studio-user') ?? 'admin')) ?? db().user('admin')!;
}
app.use('/api', (req, res, next) => {
  if (TOKEN && req.header('authorization') !== `Bearer ${TOKEN}`) { res.status(401).json({ error: 'Unauthorised' }); return; }
  const u = user(req);
  if (req.method !== 'GET' && u.role === 'viewer') { res.status(403).json({ error: 'Viewers cannot change anything.' }); return; }
  next();
});

type H = (req: Request, res: Response) => unknown | Promise<unknown>;
const route = (h: H) => async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const out = await h(req, res);
    if (!res.headersSent) res.json(out ?? { ok: true });
  } catch (e) { next(e); }
};
const P = (req: Request, k: string): string => safeId(String(req.params[k]));
const adminOnly = (req: Request): void => { if (user(req).role !== 'admin') throw Object.assign(new Error('Admin only.'), { status: 403 }); };

// ---- status ------------------------------------------------------------------------------------
app.get('/api/health', route(() => ({ ok: true, game: gameBuildInfo(), llm: llmStatus(), gpu: process.env.CAPTURE_GPU === '1', user: 'admin' })));
app.get('/api/users', route(() => db().users()));

// ---- context -----------------------------------------------------------------------------------
app.get('/api/context', route(() => ({ productMarketing: ctxLib.productContext(), brand: ctxLib.brand(), lore: ctxLib.loreSections(), hookBank: ctxLib.hookBank() })));
app.put('/api/context/product-marketing', route((req) => {
  const text = String(req.body.text ?? '');
  const flags = checkClaims(text, { facts: ctxLib.facts(), lore: ctxLib.lore(), bannedTerms: ctxLib.bannedTerms(), use: 'internal' }).filter((f) => f.kind === 'banned-term');
  if (flags.length) throw Object.assign(new Error('The context file contains a banned term.'), { status: 400 });
  fs.writeFileSync(path.join(CONTEXT, 'product-marketing.md'), text);
  db().audit(user(req).id, 'context.edit', 'product-marketing.md');
}));
app.put('/api/context/brand', route((req) => {
  const b = req.body;
  if (!b?.cast?.some((c: { billing: string }) => c.billing === 'lead')) throw Object.assign(new Error('brand.json needs exactly one lead in cast.'), { status: 400 });
  ctxLib.saveBrand(b);
  db().audit(user(req).id, 'brand.edit', 'brand.json');
  return ctxLib.brand();
}));
app.get('/api/facts', route(() => ctxLib.facts()));
app.post('/api/facts/extract', route(() => enqueue('facts', 'Extract facts from the game', async (c) => {
  const { execFileSync } = await import('node:child_process');
  const out = execFileSync(process.execPath, ['--import', 'tsx', path.join(STUDIO_ROOT, 'scripts', 'extract-facts.ts')], { cwd: STUDIO_ROOT }).toString();
  c.log(out);
  return { output: out };
})));

// ---- claims, text tools ----------------------------------------------------------------------------
app.post('/api/claims/check', route((req) => {
  const text = String(req.body.text ?? '');
  const flags = checkClaims(text, { facts: ctxLib.facts(), lore: ctxLib.lore(), bannedTerms: ctxLib.bannedTerms(), use: req.body.use ?? 'social' });
  return { flags, humanised: humanise(text), pii: sanitisePII(text).found, score: scoreText(text, { lead: ctxLib.brand().shortName, flags: flags.length }) };
}));

// ---- assets ------------------------------------------------------------------------------------
app.get('/api/assets', route(() => assets()));
app.post('/api/assets/index', route(async () => indexAssets()));
app.patch('/api/assets/rights', route((req) => {
  adminOnly(req);
  const rights = String(req.body.rights) as Rights;
  if (!['unknown', 'cleared', 'restricted'].includes(rights)) throw Object.assign(new Error('rights must be unknown, cleared or restricted'), { status: 400 });
  setRights(String(req.body.path), rights, req.body.license, req.body.note);
  db().audit(user(req).id, 'asset.rights', String(req.body.path), { rights, license: req.body.license });
  return indexAssets();
}));
app.post('/api/assets/upload', express.raw({ type: '*/*', limit: '300mb' }), route(async (req) => {
  const name = safeId(String(req.query.name ?? '').replace(/[^\w.-]+/g, '_'));
  fs.writeFileSync(path.join(UPLOADS, name), req.body as Buffer);
  return indexAssets();
}));

// ---- shots -------------------------------------------------------------------------------------
app.get('/api/shots', route(() => {
  const b = ctxLib.brand(), f = ctxLib.facts();
  return ctxLib.shots().map((s) => ({ ...s, issues: checkShot(s, b, f, 'gameplay') }));
}));
app.get('/api/shots/:id', route((req) => ctxLib.shot(P(req, 'id'))));
app.put('/api/shots/:id', route((req) => {
  const s = { ...(req.body as Shot), id: P(req, 'id') };
  if (!s.name || !Array.isArray(s.cast) || !(s.durationSec > 0)) throw Object.assign(new Error('A shot needs name, cast[] and durationSec > 0.'), { status: 400 });
  ctxLib.saveShot(s);
  return { shot: s, issues: checkShot(s, ctxLib.brand(), ctxLib.facts(), 'gameplay') };
}));
app.delete('/api/shots/:id', route((req) => ctxLib.deleteShot(P(req, 'id'))));
app.post('/api/shots/check', route((req) => checkShotList(req.body.shots as Shot[], ctxLib.brand(), ctxLib.facts(), req.body.use ?? 'gameplay')));

// ---- capture -----------------------------------------------------------------------------------
app.post('/api/capture', route((req) => {
  const s = ctxLib.shot(safeId(String(req.body.shotId)));
  const issues = checkShot(s, ctxLib.brand(), ctxLib.facts(), s.kind === 'isolated' ? 'internal' : 'gameplay').filter((i) => i.severity === 'block');
  if (issues.length && !req.body.internal) throw Object.assign(new Error(`Blocked: ${issues.map((i) => i.message).join(' ')}`), { status: 409 });
  const width = Number(req.body.width ?? 1280), height = Number(req.body.height ?? 720);
  return enqueue('capture', `Capture ${s.name} ${width}x${height}`, (c) => director().capture(s, {
    width, height, fps: Number(req.body.fps ?? 30), format: req.body.format === 'png' ? 'png' : 'jpg', hud: req.body.hud, masks: req.body.masks ?? ['chagy'],
    stillsAt: req.body.stillsAt, durationSec: req.body.durationSec, onProgress: c.progress,
  }), s.id);
}));
app.get('/api/captures', route(() => listCaptures().map(({ frames, ...m }) => ({ ...m, frameCount: frames.length, first: frames[0]?.file, mid: frames[Math.floor(frames.length / 2)]?.file }))));
app.get('/api/captures/:id', route((req) => loadCapture(P(req, 'id'))));
app.delete('/api/captures/:id', route((req) => { fs.rmSync(path.join(CAPTURES, P(req, 'id')), { recursive: true, force: true }); }));

// ---- brand asset studio ----------------------------------------------------------------------------
app.get('/api/specs', route(() => ctxLib.specs()));
app.put('/api/specs/:id', route((req) => {
  const s = { ...(req.body as SpecPreset), id: P(req, 'id') };
  if (!Array.isArray(s.assets)) throw Object.assign(new Error('A preset needs assets[].'), { status: 400 });
  if (s.status === 'verified' && !s.verifiedOn) throw Object.assign(new Error('A verified preset needs verifiedOn.'), { status: 400 });
  ctxLib.saveSpec(s);
  return s;
}));
app.get('/api/ratios', route(() => RATIO_PRESETS));
app.post('/api/kits', route((req) => enqueue('kit', `Kit: ${req.body.specId}`, (c) => renderKit(req.body, c), String(req.body.specId))));
app.get('/api/kits', route(() => fs.readdirSync(EXPORTS).filter((d) => d.startsWith('kit-') && fs.existsSync(path.join(EXPORTS, d, 'preflight.json'))).sort().reverse().map((d) => ({
  id: d, preflight: JSON.parse(fs.readFileSync(path.join(EXPORTS, d, 'preflight.json'), 'utf8')), files: fs.readdirSync(path.join(EXPORTS, d)), zip: fs.existsSync(path.join(EXPORTS, `${d}.zip`)) ? `/files/exports/${d}.zip` : null,
}))));
app.post('/api/render', route((req) => enqueue('render', `Render ${req.body.shotId} ${req.body.ratio ?? `${req.body.width}x${req.body.height}`} ${req.body.scale ?? 1}x`, (c) => renderCustom(req.body, c), String(req.body.shotId))));
app.post('/api/estimate', route(async (req) => {
  const cap = loadCapture(safeId(String(req.body.captureId)));
  const f = cap.frames[0];
  const buf = fs.readFileSync(path.join(CAPTURES, cap.id, f.file));
  return { bytes: await estimateBytes(buf, Number(req.body.width), Number(req.body.height), { format: req.body.format ?? 'png', quality: req.body.quality }) };
}));
app.post('/api/preflight', route((req) => preflightFiles(String(req.body.specId), (req.body.items as { kind: string; file: string }[]).map((i) => ({ kind: i.kind, file: resolveDataFile(i.file) })))));
app.get('/api/styles', route(() => ctxLib.styles()));
app.put('/api/styles/:id', route((req) => { const s = { ...(req.body as StylePack), id: P(req, 'id') }; ctxLib.saveStyle(s); return s; }));

// ---- logo ----------------------------------------------------------------------------------------
app.post('/api/logo/poses', route(() => enqueue('logo', 'Capture logo pose candidates', async (c) => {
  const s = ctxLib.shot('logo-pose-chagy');
  const meta = await director().capture(s, { width: 1600, height: 1600, fps: 12, format: 'png', masks: ['chagy'], onProgress: c.progress });
  return { captureId: meta.id, ...(await poseSheet(meta.id)) };
})));
app.post('/api/logo/build', route((req) => enqueue('logo', 'Build logo system', async (c) => {
  const b = ctxLib.brand();
  const fonts: string[] = req.body.font ? [String(req.body.font)] : b.fonts.wordmarkOptions;
  const out = [];
  for (const [i, f] of fonts.entries()) {
    c.progress(i / fonts.length, `wordmark ${f}`);
    out.push(await buildLogo(b, safeId(String(req.body.captureId)), Number(req.body.frame), f));
  }
  await closeTemplates();
  return out;
})));
app.post('/api/logo/secondary', route(() => enqueue('logo', 'Secondary marks (PAKO, Squirrel)', async (c) => {
  const b = ctxLib.brand();
  const res: Record<string, unknown> = {};
  for (const [shotId, who] of [['mark-pako', 'pako'], ['mark-squirrel', 'hedonistic-squirrel']] as const) {
    c.progress(shotId === 'mark-pako' ? 0 : 0.5, shotId);
    const meta = await director().capture(ctxLib.shot(shotId), { width: 1200, height: 1200, fps: 12, format: 'png', masks: [who], stillsAt: [0.5] });
    res[who] = await buildSecondaryMark(b, meta.id, who);
  }
  return res;
})));
app.post('/api/logo/choose', route((req) => {
  adminOnly(req);
  const b = ctxLib.brand();
  b.fonts.wordmark = String(req.body.font);
  b.logo = { ...b.logo, poseCaptureId: String(req.body.captureId), poseFrame: Number(req.body.frame), approved: true };
  ctxLib.saveBrand(b);
  db().audit(user(req).id, 'logo.approve', 'brand.json', req.body);
  return b;
}));
app.get('/api/logo', route(() => {
  if (!fs.existsSync(LOGO_DIR)) return [];
  return fs.readdirSync(LOGO_DIR).filter((d) => fs.existsSync(path.join(LOGO_DIR, d, 'logo.json'))).map((d) => ({ dir: d, ...JSON.parse(fs.readFileSync(path.join(LOGO_DIR, d, 'logo.json'), 'utf8')) }));
}));

// ---- content -------------------------------------------------------------------------------------
app.get('/api/skills', route(() => ctxLib.skills()));
app.get('/api/llm', route(() => ({ status: llmStatus(), costs: db().costs() })));
app.post('/api/articles', route(async (req) => {
  const f = ctxLib.facts(), b = ctxLib.brand();
  const kind = String(req.body.kind ?? 'story');
  const id = safeId(`a-${kind}-${Date.now().toString(36)}`);
  const art = kind === 'story' ? storyArticle(Number(req.body.chapter ?? 1), f) : kind === 'devlog' ? devlog(f, Number(req.body.days ?? 21)) : kind === 'feature' ? featureArticle(f, String(req.body.factId)) : null;
  if (kind === 'faq') {
    const items = faq(b, f);
    return camp.saveDraft({ ...(await generate({ id, campaignId: null, kind: 'faq', skill: 'ai-seo', use: 'article', title: 'FAQ', task: 'Write a short FAQ.', offline: () => ({ text: items.map((x) => `Q: ${x.q}\nA: ${x.a}`).join('\n\n'), data: { items } }) })), status: 'review' });
  }
  if (kind === 'store') {
    const sl = storeListing(b, f);
    return camp.saveDraft({ ...(await generate({ id, campaignId: null, kind: 'store', skill: 'store-listing', use: 'store', title: 'Store listing', task: 'Write store listing fields as JSON.', offline: () => ({ text: Object.entries(sl).map(([k, v]) => `[${k}]\n${v}`).join('\n\n'), data: sl }) })), status: 'review' });
  }
  if (!art) throw Object.assign(new Error('kind must be story, devlog, feature, faq or store'), { status: 400 });
  return camp.saveDraft({ ...(await generate({ id, campaignId: null, kind: 'article', skill: kind === 'devlog' ? 'devlog' : 'story-article', use: 'article', title: art.title, withLore: kind === 'story', task: `Write this article (400 to 700 words) from the source below.\n${art.markdown}`, offline: () => ({ text: art.markdown, data: art }), sourceText: 'sourceText' in art ? (art as { sourceText: string }).sourceText : undefined })), status: 'review' });
}));
app.get('/api/hooks', route(() => hooks(ctxLib.facts(), 12, '')));
app.get('/api/drafts', route(() => db().list('draft')));
app.get('/api/drafts/:id', route((req) => ({ draft: camp.getDraft(P(req, 'id')), comments: db().comments(`draft:${P(req, 'id')}`) })));
app.patch('/api/drafts/:id', route((req) => camp.saveDraft({ ...recheck(camp.getDraft(P(req, 'id')), String(req.body.text), user(req).id, String(req.body.note ?? 'edit')), status: 'review' })));
app.post('/api/drafts/:id/resolve', route((req) => {
  adminOnly(req);
  const d = camp.getDraft(P(req, 'id'));
  return camp.saveDraft({ ...d, flags: resolveFlag(d.flags, String(req.body.flagId), user(req).id, String(req.body.note ?? '')) });
}));
app.post('/api/drafts/:id/revise', route(async (req) => camp.saveDraft({ ...(await revise(camp.getDraft(P(req, 'id')), String(req.body.instructions ?? ''), user(req).id)), status: 'review' })));
app.post('/api/drafts/:id/approve', route((req) => {
  adminOnly(req);
  const d = camp.getDraft(P(req, 'id'));
  if (d.campaignId) return camp.approve(d.campaignId, d.id, user(req));
  const open = d.flags.filter((f) => !f.resolved);
  if (open.length) throw Object.assign(new Error(`Cannot approve: ${open.length} open flag(s).`), { status: 409 });
  return camp.saveDraft({ ...d, status: 'approved', approvedBy: user(req).id, approvedAt: new Date().toISOString() });
}));
app.post('/api/comments', route((req) => { db().comment(String(req.body.target), user(req).id, String(req.body.body)); return db().comments(String(req.body.target)); }));
app.get('/api/comments', route((req) => db().comments(String(req.query.target))));
app.post('/api/comments/:id/resolve', route((req) => db().resolveComment(Number(req.params.id))));

// ---- campaigns -----------------------------------------------------------------------------------
app.get('/api/campaigns', route(() => camp.listCampaigns()));
app.post('/api/campaigns', route((req) => camp.createCampaign(String(req.body.name ?? 'Campaign'), req.body.brief ?? {}, user(req))));
app.get('/api/campaigns/:id', route((req) => { const c = camp.getCampaign(P(req, 'id')); return { campaign: c, blockers: camp.blockers(c), costs: db().costs(c.id), audit: db().auditLog(c.id) }; }));
app.patch('/api/campaigns/:id/brief', route((req) => { const c = camp.getCampaign(P(req, 'id')); c.brief = { ...c.brief, ...req.body }; return db().put('campaign', c); }));
app.post('/api/campaigns/:id/plan', route((req) => camp.planStep(P(req, 'id'), user(req))));
app.post('/api/campaigns/:id/capture', route((req) => enqueue('campaign', `Capture campaign ${P(req, 'id')}`, (c) => camp.captureStep(P(req, 'id'), c, { scale: req.body.scale }), P(req, 'id'))));
app.post('/api/campaigns/:id/compose', route((req) => enqueue('campaign', `Compose campaign ${P(req, 'id')}`, (c) => camp.composeStep(P(req, 'id'), c), P(req, 'id'))));
app.post('/api/campaigns/:id/drafts', route(async (req) => camp.draftStep(P(req, 'id'), user(req))));
app.post('/api/campaigns/:id/score', route((req) => camp.scoreStep(P(req, 'id'))));
app.post('/api/campaigns/:id/approve', route((req) => camp.approve(P(req, 'id'), String(req.body.target), user(req))));
app.post('/api/campaigns/:id/export', route(async (req) => { adminOnly(req); const r = await camp.exportStep(P(req, 'id'), user(req)); return { ...r, url: `/files/exports/${path.basename(r.zip)}` }; }));

// ---- jobs ----------------------------------------------------------------------------------------
app.get('/api/jobs', route(() => listJobs().map(({ log, result, ...j }) => ({ ...j, logTail: log.slice(-3) }))));
app.get('/api/jobs/:id', route((req) => getJob(String(req.params.id))));

// ---- checklists ----------------------------------------------------------------------------------
app.get('/api/checklists', route(() => fs.readdirSync(ctxLib.CHECKLISTS_DIR).filter((f) => f.endsWith('.json')).map((f) => {
  const list = JSON.parse(fs.readFileSync(path.join(ctxLib.CHECKLISTS_DIR, f), 'utf8'));
  return { ...list, state: db().get<{ id: string; done: string[] }>('checklist', list.id)?.done ?? [] };
})));
app.put('/api/checklists/:id', route((req) => db().put('checklist', { id: P(req, 'id'), done: req.body.done ?? [] })));

// ---- files ---------------------------------------------------------------------------------------
function resolveDataFile(rel: string): string {
  const p = path.normalize(path.join(DATA, rel.replace(/^\/?files\//, '')));
  if (!p.startsWith(DATA + path.sep)) throw Object.assign(new Error('Bad path'), { status: 400 });
  return p;
}
const statics: [string, string][] = [['/files/captures', CAPTURES], ['/files/renders', RENDERS], ['/files/exports', EXPORTS], ['/files/brand', path.join(DATA, 'brand')], ['/files/approved-logo', APPROVED_LOGO], ['/files/uploads', UPLOADS]];
for (const [url, dir] of statics) app.use(url, express.static(dir, { dotfiles: 'deny', index: false }));
// the capture build, for the live shot preview (iframe: /game/index.html?capture=1&nosw)
app.use('/game', express.static(GAME_BUILD, { index: 'index.html' }));
const appBuild = path.join(DATA, 'app-build');
if (fs.existsSync(appBuild)) {
  app.use(express.static(appBuild));
  app.get(/^\/(?!api|files|game).*/, (_req, res) => res.sendFile(path.join(appBuild, 'index.html')));
}

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const e = err as { status?: number; message?: string };
  res.status(e.status ?? 500).json({ error: e.message ?? String(err) });
});

recoverJobs();
const port = Number(process.env.STUDIO_PORT ?? 5181);
const host = process.env.STUDIO_HOST ?? '127.0.0.1';
writeJson(path.join(DATA, 'server.json'), { port, host, startedAt: new Date().toISOString() });
app.listen(port, host, () => console.log(`CHAGY Studio API on http://${host}:${port} (LLM: ${llmStatus().provider})`));

process.on('SIGINT', async () => { await director().close(); process.exit(0); });
