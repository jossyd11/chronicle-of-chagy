import { useState } from 'react';
import { api, fileUrl } from '../api';
import { Bytes, Err, Field, JobWatch, Tag, useAction, useApi } from '../ui';
import { DraftCard } from './Writing';

const STAGES = ['brief', 'plan', 'capture', 'compose', 'score', 'review', 'approved', 'exported'];

export function Campaigns() {
  const list = useApi<any[]>('/api/campaigns');
  const styles = useApi<any[]>('/api/styles');
  const [open, setOpen] = useState<string | null>(() => location.hash.split('/')[1] ?? null);
  const [name, setName] = useState('Launch week');
  const [goal, setGoal] = useState('Launch week on the Solana Mobile dApp Store');
  const [styleId, setStyle] = useState('hype');
  const act = useAction();
  if (open) return <CampaignView id={open} back={() => { setOpen(null); location.hash = 'campaigns'; list.reload(); }} />;
  return (
    <>
      <h1>Campaigns</h1>
      <p className="lead">Brief → Plan → Capture → Compose → Score → Review → Approved → Exported. Only an admin approves, and approval is blocked while any claims flag, flash failure or cast rule is open.</p>
      <div className="card">
        <h3>New campaign</h3>
        <div className="row">
          <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Goal"><input style={{ width: 420 }} value={goal} onChange={(e) => setGoal(e.target.value)} /></Field>
          <Field label="Style"><select value={styleId} onChange={(e) => setStyle(e.target.value)}>{(styles.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
          <button className="btn primary" disabled={act.busy} onClick={() => act.run(() => api('/api/campaigns', { body: { name, brief: { goal, styleId } } }), (c) => { location.hash = `campaigns/${c.id}`; setOpen(c.id); })}>Create</button>
        </div>
        <Err e={act.error} />
      </div>
      <div className="grid">{(list.data ?? []).map((c) => (
        <div className="card" key={c.id} style={{ cursor: 'pointer' }} onClick={() => { location.hash = `campaigns/${c.id}`; setOpen(c.id); }}>
          <h3>{c.name}</h3><Tag>{c.stage}</Tag><div className="muted">{c.brief.goal}</div>
          <div className="muted">{c.videos.length} videos · {c.stills.length} stills · {c.drafts.length} drafts</div>
        </div>
      ))}</div>
    </>
  );
}

function CampaignView({ id, back }: { id: string; back: () => void }) {
  const d = useApi<any>(`/api/campaigns/${id}`);
  const [job, setJob] = useState<string | null>(null);
  const [aspect, setAspect] = useState<'all' | '16:9' | '9:16'>('all');
  const act = useAction();
  const c = d.data?.campaign;
  if (!c) return <><button className="btn" onClick={back}>← Campaigns</button><Err e={d.error} /></>;
  const step = STAGES.indexOf(c.stage);
  const blockers: any[] = d.data.blockers;
  const call = (url: string, body: unknown = {}) => act.run(() => api(url, { body }), (r) => { if (r?.id?.startsWith?.('job-')) setJob(r.id); d.reload(); });
  const approve = (target: string) => act.run(() => api(`/api/campaigns/${id}/approve`, { body: { target } }), d.reload);
  return (
    <>
      <button className="btn" onClick={back}>← Campaigns</button>
      <h1 style={{ marginTop: 12 }}>{c.name}</h1>
      <div className="stepper">{STAGES.map((s, i) => <span key={s} className={i < step ? 'done' : i === step ? 'now' : ''}>{s}</span>)}</div>
      <div className="card">
        <div className="muted">{c.brief.goal} · style {c.brief.styleId} · {c.brief.landscape.width}x{c.brief.landscape.height} and {c.brief.portrait.width}x{c.brief.portrait.height} at {c.brief.fps} fps · ads {c.brief.ads.join('/')} s</div>
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn" onClick={() => call(`/api/campaigns/${id}/plan`)}>1. Plan</button>
          <button className="btn" disabled={!c.plan} onClick={() => call(`/api/campaigns/${id}/capture`)}>2. Capture from the game</button>
          <button className="btn" disabled={!Object.keys(c.captures).length} onClick={() => call(`/api/campaigns/${id}/compose`)}>3. Compose videos & stills</button>
          <button className="btn" disabled={!c.plan} onClick={() => call(`/api/campaigns/${id}/drafts`)}>4. Write drafts</button>
          <button className="btn" onClick={() => call(`/api/campaigns/${id}/score`)}>5. Score & coverage</button>
          <button className="btn primary" disabled={!['approved', 'exported', 'review'].includes(c.stage)} onClick={() => act.run(() => api(`/api/campaigns/${id}/export`, { body: {} }), (r) => { d.reload(); window.open(r.url); })}>Export pack</button>
        </div>
        <Err e={act.error} />
      </div>
      <JobWatch id={job} onDone={() => d.reload()} />

      {blockers.length > 0 && <div className="card"><h3>Blocking approval</h3>{blockers.map((b, i) => <div key={i} className="flag">{b.reason} <span className="muted">({b.target})</span></div>)}</div>}

      {c.plan && (
        <>
          <h2>Plan</h2>
          <div className="card">
            <table><thead><tr><th>Shot</th><th>Cast</th><th>Why</th><th>Captured</th></tr></thead><tbody>
              {c.plan.shots.map((s: any) => <tr key={s.shotId}><td>{s.shotId}</td><td>{s.cast.join(', ')}</td><td className="muted">{s.why}</td>
                <td>{['16:9', '9:16'].map((a) => c.captures[`${s.shotId}@${a}`] ? <Tag key={a} kind="ok">{a}</Tag> : <Tag key={a} kind="warn">{a}</Tag>)}</td></tr>)}
            </tbody></table>
            {c.plan.issues.map((i: string, k: number) => <div key={k} className="flag warn">{i}</div>)}
          </div>
        </>
      )}

      {c.videos.length > 0 && (
        <>
          <h2>Videos <span className="row" style={{ display: 'inline-flex', marginLeft: 12 }}>{(['all', '16:9', '9:16'] as const).map((a) => <button key={a} className={`btn ${aspect === a ? 'primary' : ''}`} onClick={() => setAspect(a)}>{a}</button>)}</span></h2>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))' }}>
            {c.videos.filter((v: any) => aspect === 'all' || v.aspect === aspect).map((v: any) => (
              <div className="card" key={v.key}>
                <div className="row"><b>{v.name}</b>{v.approved ? <Tag kind="ok">approved</Tag> : <button className="btn" onClick={() => approve(v.key)}>Approve</button>}</div>
                <video src={fileUrl(v.file)} controls muted playsInline style={{ maxHeight: 420, marginTop: 8 }} />
                <div className="muted">{v.report.width}x{v.report.height} · {v.report.durationSec.toFixed(1)} s · <Bytes n={v.report.bytes} /> · {v.report.loudness ? `${v.report.loudness.integrated.toFixed(1)} LUFS` : 'no audio'}</div>
                <table style={{ marginTop: 6 }}><tbody>{v.report.energy.checks.map((ch: any) => <tr key={ch.name}><td>{ch.ok ? <Tag kind="ok">ok</Tag> : <Tag kind="warn">check</Tag>}</td><td>{ch.name}</td><td className="muted">{ch.value}</td></tr>)}</tbody></table>
                {v.report.warnings.map((w: string, i: number) => <div key={i} className="flag warn">{w}</div>)}
              </div>
            ))}
          </div>
        </>
      )}

      {c.stills.length > 0 && (
        <>
          <h2>Stills</h2>
          <div className="grid">{c.stills.map((s: any) => (
            <div className="card" key={s.key}><img className="thumb" src={fileUrl(s.file)} /><div className="row"><b>{s.name}</b>{s.approved ? <Tag kind="ok">approved</Tag> : <button className="btn" onClick={() => approve(s.key)}>Approve</button>}</div><div className="muted">{s.width}x{s.height} · capture {s.captureId}</div></div>
          ))}</div>
        </>
      )}

      {c.coverage && (
        <>
          <h2>Cast coverage</h2>
          <div className="card">
            <table><thead><tr><th>Character</th><th>Billing</th><th>Appears in</th><th>As hero</th><th>Required</th><th></th></tr></thead><tbody>
              {c.coverage.rows.map((r: any) => <tr key={r.id}><td>{r.name}</td><td>{r.billing}</td><td>{r.appearances} of {c.coverage.assets} ({Math.round(r.share * 100)}%)</td><td>{r.asHero}</td><td className="muted">{r.required}</td><td>{r.ok ? <Tag kind="ok">ok</Tag> : <Tag kind="warn">below</Tag>}</td></tr>)}
            </tbody></table>
            <h3>Per asset</h3>
            <table><thead><tr><th>Asset</th>{c.coverage.rows.map((r: any) => <th key={r.id}>{r.name}</th>)}</tr></thead><tbody>
              {c.coverage.matrix.map((m: any) => <tr key={m.assetId}><td>{m.name}</td>{c.coverage.rows.map((r: any) => <td key={r.id} className="muted">{m.cells[r.id]}</td>)}</tr>)}
            </tbody></table>
            {c.coverage.issues.map((i: any, k: number) => <div key={k} className={`flag ${i.severity === 'warn' ? 'warn' : ''}`}>{i.message}</div>)}
          </div>
        </>
      )}

      {c.drafts.length > 0 && (
        <>
          <h2>Drafts</h2>
          {c.drafts.map((did: string) => <DraftCard key={did} id={did} onChange={d.reload} />)}
        </>
      )}

      <h2>Exports, costs, audit</h2>
      <div className="card">
        {c.exports.map((e: any, i: number) => <div key={i}><a href={fileUrl(e.zip)}>{e.zip.split('/').pop()}</a> <span className="muted">{new Date(e.at).toLocaleString()} by {e.by}</span></div>)}
        <div className="muted" style={{ marginTop: 8 }}>LLM cost: ${d.data.costs.reduce((a: number, x: any) => a + x.cost_usd, 0).toFixed(4)} over {d.data.costs.length} call(s)</div>
        <details><summary className="muted">Audit trail ({d.data.audit.length})</summary><pre>{d.data.audit.map((a: any) => `${a.at} ${a.user_id} ${a.action} ${a.detail ?? ''}`).join('\n')}</pre></details>
      </div>
    </>
  );
}
