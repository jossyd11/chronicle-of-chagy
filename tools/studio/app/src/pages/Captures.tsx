import { useState } from 'react';
import { api } from '../api';
import { Tag, useAction, useApi } from '../ui';

export function Captures() {
  const list = useApi<any[]>('/api/captures');
  const [open, setOpen] = useState<string | null>(null);
  const detail = useApi<any>(open ? `/api/captures/${open}` : null);
  const act = useAction();
  const m = detail.data;
  return (
    <>
      <h1>Captures</h1>
      <p className="lead">Every capture is real footage from the game build, with the seed, settings, game commit and per-frame cast measurements (where CHAGY, PAKO and the Squirrel are on screen).</p>
      {m && (
        <div className="card">
          <div className="row"><h3 style={{ margin: 0 }}>{m.shot.name}</h3><Tag>{m.width}x{m.height}</Tag><Tag>{m.fps} fps</Tag><Tag>{m.frames.length} frames</Tag><Tag kind={m.hud ? 'info' : 'ok'}>{m.hud ? 'HUD on' : 'HUD off'}</Tag><Tag kind="ok">deterministic</Tag>
            <button className="btn" onClick={() => setOpen(null)}>Close</button></div>
          <div className="muted">game {String(m.game.commit).slice(0, 12)} · {m.msPerFrame} ms/frame · {m.gpu ? 'GPU' : 'software GL'} · seed {m.shot.seed}{m.notes.length ? ` · notes: ${m.notes.join('; ')}` : ''}</div>
          <div className="grid" style={{ marginTop: 10, gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))' }}>
            {m.frames.filter((_: any, i: number) => i % Math.max(1, Math.floor(m.frames.length / 12)) === 0).map((f: any) => (
              <div key={f.i}><img className="thumb" src={`/files/captures/${m.id}/${f.file}`} loading="lazy" /><div className="muted" style={{ fontSize: 12 }}>t {f.t.toFixed(2)}s · CHAGY {f.cast.chagy?.inFrame ? `${(f.cast.chagy.area * 100).toFixed(0)}%` : 'off'}</div></div>
            ))}
          </div>
        </div>
      )}
      <div className="grid">{(list.data ?? []).map((c) => (
        <div className="card" key={c.id}>
          <img className="thumb" src={`/files/captures/${c.id}/${c.mid ?? c.first}`} loading="lazy" onClick={() => setOpen(c.id)} style={{ cursor: 'pointer' }} />
          <div><b>{c.shot.name}</b></div>
          <div className="muted" style={{ fontSize: 13 }}>{c.width}x{c.height} · {c.frameCount} frames · {new Date(c.startedAt).toLocaleString()}</div>
          <div className="row"><button className="btn" onClick={() => setOpen(c.id)}>Frames</button><button className="btn danger" onClick={() => act.run(() => api(`/api/captures/${c.id}`, { method: 'DELETE' }), list.reload)}>Delete</button></div>
        </div>
      ))}</div>
    </>
  );
}
