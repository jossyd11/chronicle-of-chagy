import { useMemo, useState } from 'react';
import { api } from '../api';
import { Bytes, Err, Field, JobWatch, Tag, useAction, useApi } from '../ui';

export function BrandStudio() {
  const specs = useApi<any[]>('/api/specs');
  const kits = useApi<any[]>('/api/kits');
  const shots = useApi<any[]>('/api/shots');
  const ratios = useApi<string[]>('/api/ratios');
  const styles = useApi<any[]>('/api/styles');
  const [specId, setSpecId] = useState('solana-dapp-store');
  const [hud, setHud] = useState(true);
  const [videos, setVideos] = useState(1);
  const [job, setJob] = useState<string | null>(null);
  const [edit, setEdit] = useState<string | null>(null);
  const act = useAction();
  const spec = useMemo(() => specs.data?.find((s) => s.id === specId), [specs.data, specId]);

  // format engine
  const [r, setR] = useState({ shotId: 'chagy-hero-campus', ratio: '16:9', width: 1920, height: 1080, lock: true, scale: 1, format: 'png', quality: 92, maxMB: 0, hud: false, opaque: false });
  const setRatio = (ratio: string): void => {
    const [a, b] = ratio.split(':').map(Number);
    setR({ ...r, ratio, height: a && b ? Math.round((r.width * b) / a) : r.height });
  };

  return (
    <>
      <h1>Brand Asset Studio</h1>
      <p className="lead">Destination presets are data (specs/*.json) with their source link and the date they were checked. A kit renders every required asset from real captures at its exact size, runs preflight, and only zips when everything passes.</p>
      <h2>Destination kits</h2>
      <div className="card">
        <div className="row">
          <Field label="Destination"><select value={specId} onChange={(e) => setSpecId(e.target.value)}>{(specs.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
          {spec && <Tag kind={spec.status === 'verified' ? 'ok' : 'warn'}>{spec.status === 'verified' ? `verified ${spec.verifiedOn}` : 'unverified'}</Tag>}
          <label style={{ flexDirection: 'row', alignItems: 'center' }}><input type="checkbox" checked={hud} onChange={(e) => setHud(e.target.checked)} /> HUD on screenshots</label>
          <Field label="Preview videos"><input type="number" min={0} max={4} value={videos} onChange={(e) => setVideos(+e.target.value)} style={{ width: 60 }} /></Field>
          <button className="btn primary" disabled={act.busy} onClick={() => act.run(() => api('/api/kits', { body: { specId, hud, previewVideos: videos } }), (j) => setJob(j.id))}>Render kit</button>
          <button className="btn" onClick={() => setEdit(edit ? null : JSON.stringify(spec, null, 2))}>{edit ? 'Close editor' : 'Edit preset'}</button>
        </div>
        {spec && (
          <table style={{ marginTop: 10 }}><thead><tr><th>Asset</th><th>Size</th><th>Formats</th><th>Limit</th><th>Count</th><th>Rules</th></tr></thead><tbody>
            {spec.assets.map((a: any) => <tr key={a.kind}><td>{a.name}</td><td>{a.width ? `${a.width}x${a.height}` : a.textLimit ? `${a.textLimit} chars` : '—'}</td><td>{a.format.join(', ')}</td>
              <td>{a.maxBytes ? <Bytes n={a.maxBytes} /> : ''}{a.maxBytesVideo ? <> / video <Bytes n={a.maxBytesVideo} /></> : ''}</td><td>{a.countMin ?? 1}{a.countMax && a.countMax !== a.countMin ? ` to ${a.countMax}` : ''}</td>
              <td className="muted">{[a.opaque && 'opaque', a.matchFirst && 'match first', a.safeArea && `safe area (${a.safeArea.shape ?? 'rect'})`].filter(Boolean).join(', ')}</td></tr>)}
          </tbody></table>
        )}
        {spec?.notes && <div className="muted" style={{ marginTop: 8 }}>{spec.notes} {spec.sourceUrl && <a href={spec.sourceUrl} target="_blank" rel="noreferrer">source</a>}</div>}
        {edit !== null && (
          <>
            <textarea value={edit} onChange={(e) => setEdit(e.target.value)} style={{ marginTop: 10, minHeight: 300 }} />
            <button className="btn" onClick={() => act.run(() => api(`/api/specs/${JSON.parse(edit).id}`, { method: 'PUT', body: JSON.parse(edit) }), () => { specs.reload(); setEdit(null); })}>Save preset</button>
          </>
        )}
        <Err e={act.error} />
      </div>
      <JobWatch id={job} onDone={kits.reload} />
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(420px, 1fr))' }}>
        {(kits.data ?? []).map((k) => (
          <div className="card" key={k.id}>
            <div className="row"><b>{k.id}</b>{k.preflight.ok ? <Tag kind="ok">preflight pass</Tag> : <Tag kind="block">preflight fail</Tag>}{k.zip && <a className="btn" href={k.zip}>Download zip</a>}</div>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', marginTop: 8 }}>
              {k.files.filter((f: string) => /\.(png|jpg|webp|gif)$/.test(f)).map((f: string) => <a key={f} href={`/files/exports/${k.id}/${f}`} target="_blank" rel="noreferrer"><img className="thumb sq" src={`/files/exports/${k.id}/${f}`} title={f} /></a>)}
            </div>
            {k.preflight.checklist.map((c: any) => <div key={c.kind}>{c.ok ? <Tag kind="ok">✓</Tag> : <Tag kind="block">✗</Tag>} {c.name}: {c.have}/{c.required}</div>)}
            {k.preflight.issues.map((i: any, n: number) => <div key={n} className="flag">{i.message}</div>)}
          </div>
        ))}
      </div>

      <h2>Format engine (any ratio, any size, 1x to 4x)</h2>
      <div className="card">
        <div className="row">
          <Field label="Shot"><select value={r.shotId} onChange={(e) => setR({ ...r, shotId: e.target.value })}>{(shots.data ?? []).filter((s) => s.kind !== 'isolated').map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
          <Field label="Ratio"><select value={r.ratio} onChange={(e) => setRatio(e.target.value)}>{[...(ratios.data ?? []), 'custom'].map((x) => <option key={x}>{x}</option>)}</select></Field>
          <Field label="Width"><input type="number" value={r.width} onChange={(e) => { const w = +e.target.value; const [a, b] = r.ratio.split(':').map(Number); setR({ ...r, width: w, height: r.lock && a && b ? Math.round((w * b) / a) : r.height }); }} style={{ width: 90 }} /></Field>
          <Field label="Height"><input type="number" value={r.height} onChange={(e) => setR({ ...r, height: +e.target.value, ratio: r.lock ? r.ratio : 'custom' })} style={{ width: 90 }} /></Field>
          <label style={{ flexDirection: 'row', alignItems: 'center' }}><input type="checkbox" checked={r.lock} onChange={(e) => setR({ ...r, lock: e.target.checked })} /> lock ratio</label>
          <Field label="Scale"><select value={r.scale} onChange={(e) => setR({ ...r, scale: +e.target.value })}>{[1, 2, 3, 4].map((x) => <option key={x} value={x}>{x}x</option>)}</select></Field>
          <Field label="Format"><select value={r.format} onChange={(e) => setR({ ...r, format: e.target.value })}>{['png', 'jpg', 'webp', 'gif'].map((x) => <option key={x}>{x}</option>)}</select></Field>
          <Field label={`Quality ${r.quality}`}><input type="range" min={30} max={100} value={r.quality} onChange={(e) => setR({ ...r, quality: +e.target.value })} /></Field>
          <Field label="Size target MB (0 = off)"><input type="number" step="0.5" value={r.maxMB} onChange={(e) => setR({ ...r, maxMB: +e.target.value })} style={{ width: 70 }} /></Field>
          <label style={{ flexDirection: 'row', alignItems: 'center' }}><input type="checkbox" checked={r.hud} onChange={(e) => setR({ ...r, hud: e.target.checked })} /> HUD</label>
          <label style={{ flexDirection: 'row', alignItems: 'center' }}><input type="checkbox" checked={r.opaque} onChange={(e) => setR({ ...r, opaque: e.target.checked })} /> opaque</label>
        </div>
        <div className="muted" style={{ margin: '8px 0' }}>Renders at {r.width * r.scale}x{r.height * r.scale} px from the game itself (not an upscale). Limits 16 to 8192 px per side.</div>
        <button className="btn primary" onClick={() => act.run(() => api('/api/render', { body: { shotId: r.shotId, width: r.width, height: r.height, scale: r.scale, format: r.format, quality: r.quality, maxBytes: r.maxMB ? r.maxMB * 1e6 : null, hud: r.hud, opaque: r.opaque } }), (j) => setJob(j.id))}>Render</button>
      </div>

      <h2>Style packs</h2>
      <div className="grid">{(styles.data ?? []).map((s) => <StyleCard key={s.id} s={s} onSave={styles.reload} />)}</div>
    </>
  );
}

function StyleCard({ s, onSave }: { s: any; onSave: () => void }) {
  const [v, setV] = useState(s);
  const act = useAction();
  return (
    <div className="card">
      <div className="row"><b>{s.name}</b>{s.adSafe && <Tag kind="ok">ad-safe</Tag>}</div>
      <div className="muted" style={{ fontSize: 13 }}>{s.description}</div>
      {Object.keys(v.intensity).map((k) => (
        <Field key={k} label={`${k} ${v.intensity[k].toFixed(2)}`}><input type="range" min={0} max={1} step={0.05} value={v.intensity[k]} onChange={(e) => setV({ ...v, intensity: { ...v.intensity, [k]: +e.target.value } })} /></Field>
      ))}
      <button className="btn" onClick={() => act.run(() => api(`/api/styles/${s.id}`, { method: 'PUT', body: v }), onSave)}>Save</button>
      <Err e={act.error} />
    </div>
  );
}
