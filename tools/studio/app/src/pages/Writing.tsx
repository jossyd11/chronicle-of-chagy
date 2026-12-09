import { useState } from 'react';
import { api } from '../api';
import { Err, Field, Tag, useAction, useApi } from '../ui';

/** One draft: text, claims flags (resolve each), score, comments, edit, revise, approve. */
export function DraftCard({ id, onChange }: { id: string; onChange?: () => void }) {
  const d = useApi<any>(`/api/drafts/${id}`);
  const [edit, setEdit] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [instr, setInstr] = useState('');
  const [comment, setComment] = useState('');
  const act = useAction();
  const done = (): void => { d.reload(); onChange?.(); };
  if (!d.data) return <div className="card muted">loading {id}<Err e={d.error} /></div>;
  const x = d.data.draft;
  const open = x.flags.filter((f: any) => !f.resolved);
  return (
    <div className="card">
      <div className="row">
        <b>{x.title}</b><Tag>{x.kind}</Tag><Tag>{x.use}</Tag><Tag kind={x.status === 'approved' ? 'ok' : 'info'}>{x.status}</Tag>
        <Tag kind={x.score >= 75 ? 'ok' : 'warn'}>score {x.score}</Tag>{open.length ? <Tag kind="block">{open.length} open flag(s)</Tag> : <Tag kind="ok">claims clear</Tag>}
        <span className="muted" style={{ fontSize: 12 }}>{x.skill} v{x.skillVersion} · {x.provider}/{x.model}</span>
      </div>
      {edit === null ? <pre>{x.text}</pre> : <textarea value={edit} onChange={(e) => setEdit(e.target.value)} />}
      {x.flags.map((f: any) => (
        <div key={f.id} className={`flag ${f.resolved ? 'done' : f.severity === 'warn' ? 'warn' : ''}`}>
          <b>{f.kind}</b> “{f.text}”: {f.message}
          {f.resolved ? <span className="muted"> resolved by {f.resolved.by}: {f.resolved.note}</span> : f.kind !== 'banned-term' && (
            <span className="row" style={{ display: 'inline-flex', marginLeft: 8 }}>
              <input placeholder={f.kind === 'financial' ? 'human-approval note (required)' : 'why it is OK (source)'} value={note} onChange={(e) => setNote(e.target.value)} style={{ width: 260 }} />
              <button className="btn" onClick={() => act.run(() => api(`/api/drafts/${id}/resolve`, { body: { flagId: f.id, note } }), done)}>Resolve</button>
            </span>
          )}
        </div>
      ))}
      <details><summary className="muted">Score breakdown</summary>{x.scoreParts.map((p: any) => <div key={p.name} className="muted">{p.name}: {p.score} · {p.note}</div>)}</details>
      <div className="row" style={{ marginTop: 8 }}>
        {edit === null ? <button className="btn" onClick={() => setEdit(x.text)}>Edit</button> : <button className="btn primary" onClick={() => act.run(() => api(`/api/drafts/${id}`, { method: 'PATCH', body: { text: edit } }), () => { setEdit(null); done(); })}>Save & re-check</button>}
        <input placeholder="Revise with instructions…" value={instr} onChange={(e) => setInstr(e.target.value)} style={{ width: 260 }} />
        <button className="btn" onClick={() => act.run(() => api(`/api/drafts/${id}/revise`, { body: { instructions: instr } }), done)}>Revise</button>
        <button className="btn primary" disabled={!!open.length || x.status === 'approved'} onClick={() => act.run(() => api(`/api/drafts/${id}/approve`, { body: {} }), done)}>Approve</button>
      </div>
      <div style={{ marginTop: 8 }}>
        {d.data.comments.map((c: any) => <div key={c.id} className="muted" style={{ fontSize: 13 }}>💬 {c.user_id}: {c.body}</div>)}
        <div className="row"><input placeholder="Comment" value={comment} onChange={(e) => setComment(e.target.value)} style={{ width: 360 }} /><button className="btn" onClick={() => act.run(() => api('/api/comments', { body: { target: `draft:${id}`, body: comment } }), () => { setComment(''); d.reload(); })}>Add</button></div>
      </div>
      <Err e={act.error} />
    </div>
  );
}

export function Writing() {
  const drafts = useApi<any[]>('/api/drafts');
  const ctx = useApi<any>('/api/context');
  const facts = useApi<any>('/api/facts');
  const [chapter, setChapter] = useState(3);
  const [factId, setFactId] = useState('feat-echo-shadow');
  const [probe, setProbe] = useState('Team up in multiplayer raids, earn tokens and become the best player.');
  const [probeRes, setProbeRes] = useState<any>(null);
  const act = useAction();
  const chapters = (ctx.data?.lore ?? []).filter((s: any) => s.chapter);
  const gen = (body: unknown): Promise<void> => act.run(() => api('/api/articles', { body }), drafts.reload);
  return (
    <>
      <h1>Articles & copy</h1>
      <p className="lead">Storyline articles come from the story bible, devlogs from real commits, explainers from facts. Every draft goes through the humaniser and the claims guard; approval waits until each flag is resolved.</p>
      <div className="card">
        <div className="row">
          <Field label="Story chapter"><select value={chapter} onChange={(e) => setChapter(+e.target.value)}>{chapters.map((c: any) => <option key={c.chapter} value={c.chapter}>{c.chapter}. {c.title}</option>)}</select></Field>
          <button className="btn primary" onClick={() => gen({ kind: 'story', chapter })}>Storyline article</button>
          <button className="btn" onClick={() => gen({ kind: 'devlog', days: 21 })}>Devlog (21 days)</button>
          <Field label="Feature"><select value={factId} onChange={(e) => setFactId(e.target.value)}>{(facts.data?.facts ?? []).filter((f: any) => f.status === 'available' && ['feature', 'weapon', 'powerup', 'ability', 'vehicle'].includes(f.kind)).map((f: any) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></Field>
          <button className="btn" onClick={() => gen({ kind: 'feature', factId })}>Feature explainer</button>
          <button className="btn" onClick={() => gen({ kind: 'faq' })}>FAQ + schema</button>
          <button className="btn" onClick={() => gen({ kind: 'store' })}>Store listing</button>
        </div>
        <Err e={act.error} />
      </div>
      <div className="card">
        <h3>Claims guard playground</h3>
        <textarea style={{ minHeight: 70 }} value={probe} onChange={(e) => setProbe(e.target.value)} />
        <button className="btn" onClick={() => act.run(() => api('/api/claims/check', { body: { text: probe, use: 'ad' } }), setProbeRes)}>Check</button>
        {probeRes && <>{probeRes.flags.map((f: any) => <div key={f.id} className={`flag ${f.severity === 'warn' ? 'warn' : ''}`}><b>{f.kind}</b> “{f.text}”: {f.message}</div>)}{!probeRes.flags.length && <Tag kind="ok">no flags</Tag>}<div className="muted">score {probeRes.score.score}</div></>}
      </div>
      <h2>Drafts</h2>
      {(drafts.data ?? []).filter((d) => !d.campaignId).map((d) => <DraftCard key={d.id} id={d.id} onChange={drafts.reload} />)}
    </>
  );
}
