/**
 * End-to-end sample campaign from the real game: plan, capture, compose, drafts, score, approve
 * (as admin, only items with no blockers), export. Resumable: captures are kept, so if the time
 * budget (BUDGET_MIN, default 25) runs out, run it again and it continues.
 *
 *   npm run sample                       # 1280x720 + 720x1280 (fast in software GL)
 *   SAMPLE_HD=1 npm run sample           # 1920x1080 + 1080x1920
 */
import fs from 'node:fs';
import path from 'node:path';
import { director } from '../capture/director.ts';
import { closeTemplates } from '../compose/templates.ts';
import { approve, blockers, captureStep, composeStep, createCampaign, draftStep, exportStep, getCampaign, getDraft, planStep, scoreStep } from '../server/campaigns.ts';
import { db } from '../server/db.ts';
import { DATA, readJson, writeJson } from '../server/paths.ts';

const STATE = path.join(DATA, 'sample.json');
const deadline = Date.now() + Number(process.env.BUDGET_MIN ?? 25) * 60000;
const hd = process.env.SAMPLE_HD === '1';
const admin = db().user('admin')!;
const log = (m: string): void => console.log(`${new Date().toISOString().slice(11, 19)} ${m}`);
const ctx = { progress: () => undefined, log };

let id = fs.existsSync(STATE) ? readJson<{ id: string }>(STATE).id : null;
if (!id || !db().get('campaign', id)) {
  const c = createCampaign('Sample: dApp Store launch week', {
    goal: 'Launch week on the Solana Mobile dApp Store', styleId: 'hype', fps: 30, ads: [6, 15, 30], promoSec: 30,
    landscape: hd ? { width: 1920, height: 1080 } : { width: 1280, height: 720 },
    portrait: hd ? { width: 1080, height: 1920 } : { width: 720, height: 1280 },
  }, admin);
  id = c.id;
  writeJson(STATE, { id });
  log(`created ${id}`);
}
let c = getCampaign(id);
if (!c.plan) { c = planStep(id, admin); log(`planned ${c.plan!.shots.length} shots, ${c.plan!.captures.length} captures, ${c.plan!.videos.length} videos`); }

c = await captureStep(id, ctx, { deadline });
const missing = c.plan!.captures.filter((p) => !c.captures[p.key]);
if (missing.length) {
  log(`captures done ${c.plan!.captures.length - missing.length}/${c.plan!.captures.length}; run again to continue`);
  await director().close();
  process.exit(0);
}
if (!c.videos.length) { log('composing'); c = await composeStep(id, ctx); }
if (!c.drafts.length) { c = await draftStep(id, admin); log(`${c.drafts.length} drafts`); }
c = scoreStep(id);
const bl = blockers(c);
const blockedTargets = new Set(bl.map((b) => b.target));
for (const t of [...c.videos.map((v) => v.key), ...c.stills.map((s) => s.key), ...c.drafts]) {
  if (blockedTargets.has(t)) continue;
  try { c = approve(id, t, admin); } catch (e) { log(`not approved ${t}: ${(e as Error).message}`); }
}
const ex = await exportStep(id, admin);
await closeTemplates();
await director().close();
c = getCampaign(id);
log(`export ${ex.zip} (${ex.files} files; skipped: ${ex.skipped.join('; ') || 'none'})`);
log(`stage ${c.stage}; blockers: ${bl.map((b) => b.reason).join(' | ') || 'none'}`);
for (const v of c.videos) log(`video ${v.name}: ${v.report.width}x${v.report.height} ${v.report.durationSec.toFixed(1)}s ${(v.report.bytes / 1e6).toFixed(1)}MB energy=${v.report.energy.checks.map((k) => `${k.name}:${k.ok ? 'ok' : 'NO'}`).join(',')}`);
for (const r of c.coverage?.rows ?? []) log(`coverage ${r.name}: ${r.appearances}/${c.coverage!.assets} hero=${r.asHero} ${r.ok ? 'ok' : 'below'}`);
for (const d of c.drafts) { const x = getDraft(d); log(`draft ${x.kind} ${x.status} score=${x.score} flags=${x.flags.length}`); }
