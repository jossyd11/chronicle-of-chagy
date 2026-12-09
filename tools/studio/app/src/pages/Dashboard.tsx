import { useEffect } from 'react';
import { Tag, useApi, Err } from '../ui';

export function Dashboard() {
  const health = useApi<any>('/api/health');
  const jobs = useApi<any[]>('/api/jobs');
  const camps = useApi<any[]>('/api/campaigns');
  const caps = useApi<any[]>('/api/captures');
  useEffect(() => { const t = setInterval(jobs.reload, 3000); return () => clearInterval(t); }, []);
  const h = health.data;
  return (
    <>
      <h1>Dashboard</h1>
      <p className="lead">CHAGY Studio films the real game, composes stills and videos from those captures, writes copy from verified facts, and exports approved packs with provenance.</p>
      <Err e={health.error} />
      {h && (
        <div className="grid">
          <div className="card"><h3>Game capture build</h3>
            {h.game ? <><Tag kind="ok">ready</Tag><div className="muted">game {String(h.game.commit).slice(0, 12)}<br />built {new Date(h.game.builtAt).toLocaleString()}</div></> : <><Tag kind="block">missing</Tag><div className="muted">Run <code>npm run game</code> in tools/studio.</div></>}
          </div>
          <div className="card"><h3>Text generation</h3><Tag kind={h.llm.ready ? 'ok' : 'warn'}>{h.llm.provider}</Tag><div className="muted">{h.llm.note}</div></div>
          <div className="card"><h3>Renderer</h3><Tag kind={h.gpu ? 'ok' : 'warn'}>{h.gpu ? 'GPU' : 'software GL'}</Tag><div className="muted">{h.gpu ? 'CAPTURE_GPU=1' : 'About 1 to 2 s per 1080p frame in software. Set CAPTURE_GPU=1 on a GPU machine.'}</div></div>
          <div className="card"><h3>Library</h3><div>{camps.data?.length ?? 0} campaigns · {caps.data?.length ?? 0} captures</div></div>
        </div>
      )}
      <h2>Jobs</h2>
      <div className="card">
        <table><thead><tr><th>Job</th><th>Status</th><th>Progress</th><th>Message</th><th>Started</th></tr></thead>
          <tbody>{(jobs.data ?? []).slice(0, 25).map((j) => (
            <tr key={j.id}><td>{j.title}</td><td><Tag kind={j.status === 'failed' ? 'block' : j.status === 'done' ? 'ok' : 'info'}>{j.status}</Tag></td>
              <td style={{ width: 140 }}><div className="progress"><div style={{ width: `${Math.round(j.progress * 100)}%` }} /></div></td>
              <td className="muted">{j.error ?? j.message}</td><td className="muted">{j.startedAt ? new Date(j.startedAt).toLocaleTimeString() : ''}</td></tr>
          ))}</tbody></table>
        {!jobs.data?.length && <div className="muted">No jobs yet.</div>}
      </div>
    </>
  );
}
