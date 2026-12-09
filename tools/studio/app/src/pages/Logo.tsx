import { useState } from 'react';
import { api } from '../api';
import { Err, JobWatch, Tag, useAction, useApi } from '../ui';

export function Logo() {
  const logos = useApi<any[]>('/api/logo');
  const caps = useApi<any[]>('/api/captures');
  const ctx = useApi<any>('/api/context');
  const [job, setJob] = useState<string | null>(null);
  const [capId, setCapId] = useState<string>('');
  const cap = useApi<any>(capId ? `/api/captures/${capId}` : null);
  const [frame, setFrame] = useState<number | null>(null);
  const act = useAction();
  const poseCaps = (caps.data ?? []).filter((c) => c.shotId === 'logo-pose-chagy');
  const b = ctx.data?.brand;
  return (
    <>
      <h1>Logo & marks</h1>
      <p className="lead">The logo is built from a real in-game capture of CHAGY mid-action, isolated on a flat background with the game's own mask. Pick a pose, build the system in each wordmark option, then approve one. PAKO and the Squirrel get secondary marks.</p>
      {b && <div className="card">Current: wordmark <b>{b.fonts.wordmark ?? 'not chosen'}</b> · pose {b.logo.poseCaptureId ? `${b.logo.poseCaptureId} frame ${b.logo.poseFrame}` : 'not chosen'} · {b.logo.approved ? <Tag kind="ok">approved</Tag> : <Tag kind="warn">awaiting owner</Tag>}</div>}
      <div className="card">
        <h3>1. Capture pose candidates</h3>
        <button className="btn primary" onClick={() => act.run(() => api('/api/logo/poses', { body: {} }), (j) => setJob(j.id))}>Capture CHAGY poses (1600x1600)</button>
        <button className="btn" style={{ marginLeft: 8 }} onClick={() => act.run(() => api('/api/logo/secondary', { body: {} }), (j) => setJob(j.id))}>Build PAKO & Squirrel marks</button>
        <JobWatch id={job} onDone={() => { caps.reload(); logos.reload(); }} />
        <h3>2. Pick a frame</h3>
        <select value={capId} onChange={(e) => { setCapId(e.target.value); setFrame(null); }}><option value="">choose a pose capture</option>{poseCaps.map((c) => <option key={c.id} value={c.id}>{c.id}</option>)}</select>
        {cap.data && (
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', marginTop: 10 }}>
            {cap.data.frames.map((f: any) => (
              <img key={f.i} className="thumb sq" src={`/files/captures/${cap.data.id}/${f.file}`} loading="lazy" onClick={() => setFrame(f.i)} style={{ cursor: 'pointer', outline: frame === f.i ? '3px solid var(--echo)' : undefined }} title={`frame ${f.i}`} />
            ))}
          </div>
        )}
        <h3>3. Build the logo system</h3>
        <button className="btn primary" disabled={!capId || frame === null} onClick={() => act.run(() => api('/api/logo/build', { body: { captureId: capId, frame } }), (j) => setJob(j.id))}>Build in all wordmark options ({b?.fonts.wordmarkOptions.join(', ')})</button>
        <Err e={act.error} />
      </div>
      {(logos.data ?? []).map((l) => (
        <div className="card" key={l.dir}>
          <div className="row"><h3 style={{ margin: 0 }}>{l.font}</h3>
            {l.legibility.map((g: any) => <Tag key={g.size} kind={g.ok ? 'ok' : 'block'}>{g.size}px {g.ok ? 'legible' : 'check'} ({Math.round(g.ink * 100)}% ink, {g.components} shapes)</Tag>)}
            <button className="btn primary" onClick={() => act.run(() => api('/api/logo/choose', { body: { font: l.font, captureId: l.captureId, frame: l.frame } }), () => ctx.reload())}>Approve this logo</button>
          </div>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', marginTop: 10 }}>
            {['lockup-horizontal-dark', 'lockup-stacked-dark', 'lockup-horizontal-light', 'lockup-horizontal-onecolor-white', 'mark-icon-512', 'mark-512', 'mark-32', 'usage-sheet'].map((f) => (
              <a key={f} href={`/files/brand/logo/${l.dir}/${f}.png`} target="_blank" rel="noreferrer"><img className="thumb sq" src={`/files/brand/logo/${l.dir}/${f}.png`} title={f} style={{ background: f.includes('white') ? '#333' : undefined }} /></a>
            ))}
            <video src={`/files/brand/logo/${l.dir}/stinger.mp4`} controls muted style={{ width: '100%' }} />
          </div>
        </div>
      ))}
      <div className="card"><h3>Secondary marks</h3><div className="row">
        {['pako', 'hedonistic-squirrel'].map((w) => <img key={w} className="thumb sq" style={{ width: 160 }} src={`/files/brand/logo/secondary/${w}/mark-512.png`} alt={w} onError={(e) => ((e.target as HTMLImageElement).style.display = 'none')} />)}
      </div></div>
    </>
  );
}
