import { useRef, useState } from 'react';
import { api } from '../api';
import { Err, Field, JobWatch, Tag, useAction, useApi } from '../ui';

const BLANK = { id: 'new-shot', name: 'New shot', kind: 'gameplay', tags: [], cast: [{ id: 'chagy', role: 'hero' }], location: { x: 0, z: 96 }, seed: 1, timeOfDay: 0.05, hud: false, warmupSec: 1, durationSec: 3, setup: [], actions: [], camera: { mode: 'follow' }, beats: [] };

export function Shots() {
  const list = useApi<any[]>('/api/shots');
  const [sel, setSel] = useState<any>(null);
  const [text, setText] = useState('');
  const [job, setJob] = useState<string | null>(null);
  const [size, setSize] = useState({ w: 1920, h: 1080 });
  const [hud, setHud] = useState(false);
  const act = useAction();
  const frame = useRef<HTMLIFrameElement>(null);
  const pick = (s: any): void => { const { issues, ...shot } = s; setSel(s); setText(JSON.stringify(shot, null, 2)); };
  const parsed = (): any => JSON.parse(text);

  const preview = async (): Promise<void> => {
    const w = frame.current?.contentWindow as any;
    if (!w?.__capture) throw new Error('The preview is still loading (or the capture build is missing: run "npm run game").');
    w.__capture.stage(parsed());
    w.__capture.roll();
  };

  return (
    <>
      <h1>Shots</h1>
      <p className="lead">A shot is JSON: seed, place, time, weather, cast, setup, a timeline of real inputs, and a camera. The Director films it deterministically from the game. Shots that need planned features, or where supporting cast leads, are blocked from gameplay use.</p>
      <div className="split">
        <div>
          <div className="row" style={{ marginBottom: 8 }}><button className="btn" onClick={() => pick({ ...BLANK, issues: [] })}>+ New shot</button></div>
          <div className="card" style={{ maxHeight: 640, overflowY: 'auto' }}>
            <table><tbody>{(list.data ?? []).map((s) => (
              <tr key={s.id} style={{ cursor: 'pointer', background: sel?.id === s.id ? '#0f2a30' : undefined }} onClick={() => pick(s)}>
                <td><b>{s.name}</b><div className="muted">{s.id} · {s.kind} · {s.durationSec}s</div></td>
                <td>{s.cast.map((c: any) => <Tag key={c.id} kind={c.role === 'hero' ? 'info' : 'ok'}>{c.id}</Tag>)}</td>
                <td>{s.issues.some((i: any) => i.severity === 'block') ? <Tag kind="block">blocked</Tag> : s.issues.length ? <Tag kind="warn">check</Tag> : <Tag kind="ok">ok</Tag>}</td>
              </tr>
            ))}</tbody></table>
          </div>
        </div>
        <div>
          <iframe ref={frame} className="preview" src="/game/index.html?capture=1&nosw" title="Live game preview (capture build)" />
          <div className="muted" style={{ fontSize: 13 }}>Live preview of the capture build, in real time. Final captures are rendered frame by frame on the server.</div>
          {sel && (
            <div className="card" style={{ marginTop: 10 }}>
              {sel.issues?.map((i: any, k: number) => <div key={k} className={`flag ${i.severity === 'warn' ? 'warn' : ''}`}>{i.message}</div>)}
              <textarea style={{ minHeight: 320 }} value={text} onChange={(e) => setText(e.target.value)} />
              <div className="row" style={{ marginTop: 8 }}>
                <button className="btn" onClick={() => act.run(preview)}>Play in preview</button>
                <button className="btn" onClick={() => act.run(() => api(`/api/shots/${parsed().id}`, { method: 'PUT', body: parsed() }), (r) => { list.reload(); pick({ ...r.shot, issues: r.issues }); })}>Save</button>
                <button className="btn danger" onClick={() => act.run(() => api(`/api/shots/${parsed().id}`, { method: 'DELETE' }), () => { setSel(null); list.reload(); })}>Delete</button>
              </div>
              <div className="row" style={{ marginTop: 10 }}>
                <Field label="Width"><input type="number" value={size.w} onChange={(e) => setSize({ ...size, w: +e.target.value })} style={{ width: 90 }} /></Field>
                <Field label="Height"><input type="number" value={size.h} onChange={(e) => setSize({ ...size, h: +e.target.value })} style={{ width: 90 }} /></Field>
                <label style={{ flexDirection: 'row', alignItems: 'center' }}><input type="checkbox" checked={hud} onChange={(e) => setHud(e.target.checked)} /> HUD</label>
                <button className="btn primary" onClick={() => act.run(() => api('/api/capture', { body: { shotId: parsed().id, width: size.w, height: size.h, hud, format: 'jpg', internal: parsed().kind === 'isolated' } }), (j) => setJob(j.id))}>Capture clip</button>
                <button className="btn" onClick={() => act.run(() => api('/api/capture', { body: { shotId: parsed().id, width: size.w, height: size.h, hud, format: 'png', stillsAt: (parsed().beats ?? []).map((b: any) => b.t).slice(0, 4), internal: parsed().kind === 'isolated' } }), (j) => setJob(j.id))}>Capture stills at beats</button>
              </div>
              <Err e={act.error} />
              <JobWatch id={job} />
            </div>
          )}
        </div>
      </div>
    </>
  );
}
