import { useEffect, useState } from 'react';
import { api } from '../api';
import { Bytes, Err, Tag, useAction, useApi } from '../ui';

export function Context() {
  const ctx = useApi<any>('/api/context');
  const facts = useApi<any>('/api/facts');
  const assets = useApi<any[]>('/api/assets');
  const [pm, setPm] = useState('');
  const [brand, setBrand] = useState('');
  const act = useAction();
  useEffect(() => { if (ctx.data) { setPm(ctx.data.productMarketing); setBrand(JSON.stringify(ctx.data.brand, null, 2)); } }, [ctx.data]);
  const b = ctx.data?.brand;
  const setBilling = (id: string, billing: string): void => {
    const nb = JSON.parse(brand);
    nb.cast = nb.cast.map((c: any) => (c.id === id ? { ...c, billing } : c));
    setBrand(JSON.stringify(nb, null, 2));
  };
  const setStatus = (id: string, status: string): void => {
    const nb = JSON.parse(brand);
    nb.cast = nb.cast.map((c: any) => (c.id === id ? { ...c, status } : c));
    setBrand(JSON.stringify(nb, null, 2));
  };
  return (
    <>
      <h1>Context & assets</h1>
      <p className="lead">Every skill reads the product context first. Facts are extracted from the game code with file and line. Cast billing and status live in brand.json and change without code.</p>
      <Err e={act.error} />
      {b && (
        <div className="card">
          <h3>Cast and billing</h3>
          <table><thead><tr><th>Character</th><th>Billing</th><th>Status</th><th>Notes</th></tr></thead><tbody>
            {JSON.parse(brand || '{"cast":[]}').cast.map((c: any) => (
              <tr key={c.id}><td><b>{c.name}</b></td>
                <td><select value={c.billing} onChange={(e) => setBilling(c.id, e.target.value)}><option>lead</option><option>supporting</option></select></td>
                <td><select value={c.status} onChange={(e) => setStatus(c.id, e.target.value)}><option>available</option><option>planned</option><option>internal-only</option></select></td>
                <td className="muted">{c.notes}</td></tr>
            ))}
          </tbody></table>
          <details><summary className="muted">brand.json (colours, fonts, logo rules, coverage, links)</summary><textarea style={{ minHeight: 300 }} value={brand} onChange={(e) => setBrand(e.target.value)} /></details>
          <button className="btn primary" onClick={() => act.run(() => api('/api/context/brand', { method: 'PUT', body: JSON.parse(brand) }), ctx.reload)}>Save brand.json</button>
        </div>
      )}
      <div className="card">
        <h3>product-marketing.md</h3>
        <textarea style={{ minHeight: 340 }} value={pm} onChange={(e) => setPm(e.target.value)} />
        <button className="btn primary" onClick={() => act.run(() => api('/api/context/product-marketing', { method: 'PUT', body: { text: pm } }), ctx.reload)}>Save</button>
      </div>
      <div className="card">
        <div className="row"><h3 style={{ margin: 0 }}>Facts</h3>{facts.data && <span className="muted">{facts.data.facts.length} facts at game {String(facts.data.commit).slice(0, 10)}, {new Date(facts.data.extractedAt).toLocaleString()}</span>}
          <button className="btn" onClick={() => act.run(() => api('/api/facts/extract', { body: {} }), () => setTimeout(facts.reload, 4000))}>Re-extract from the game</button></div>
        <div style={{ maxHeight: 360, overflowY: 'auto', marginTop: 8 }}><table><thead><tr><th>Fact</th><th>Kind</th><th>Status</th><th>Detail</th><th>Source</th></tr></thead><tbody>
          {(facts.data?.facts ?? []).map((f: any) => <tr key={f.id}><td>{f.name}</td><td>{f.kind}</td><td><Tag kind={f.status === 'available' ? 'ok' : 'warn'}>{f.status}</Tag></td><td className="muted">{f.detail}</td><td className="muted">{f.source.file}:{f.source.line}</td></tr>)}
        </tbody></table></div>
      </div>
      <div className="card">
        <div className="row"><h3 style={{ margin: 0 }}>Asset library</h3><button className="btn" onClick={() => act.run(() => api('/api/assets/index', { body: {} }), assets.reload)}>Re-index</button>
          <label className="btn" style={{ flexDirection: 'row' }}>Upload (Drive art, cleared music)<input type="file" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; await fetch(`/api/assets/upload?name=${encodeURIComponent(f.name)}`, { method: 'POST', body: f }); assets.reload(); }} /></label></div>
        <table style={{ marginTop: 8 }}><thead><tr><th>Path</th><th>Type</th><th>Size</th><th>Rights</th><th></th></tr></thead><tbody>
          {(assets.data ?? []).map((a) => <tr key={a.id}><td>{a.path}</td><td>{a.type}</td><td><Bytes n={a.bytes} />{a.width ? ` · ${a.width}x${a.height}` : ''}</td>
            <td><Tag kind={a.rights === 'cleared' ? 'ok' : a.rights === 'restricted' ? 'block' : 'warn'}>{a.rights}</Tag> <span className="muted">{a.license}</span></td>
            <td>{a.rights !== 'cleared' && <button className="btn" onClick={() => { const lic = prompt('Licence or proof of rights for this asset:'); if (lic) void act.run(() => api('/api/assets/rights', { method: 'PATCH', body: { path: a.path, rights: 'cleared', license: lic } }), assets.reload); }}>Mark cleared</button>}</td></tr>)}
        </tbody></table>
      </div>
      <div className="card"><h3>Lore</h3>{(ctx.data?.lore ?? []).map((s: any) => <details key={s.title}><summary>{s.chapter ? `Chapter ${s.chapter}: ` : ''}{s.title}</summary><pre>{s.body}</pre></details>)}</div>
    </>
  );
}
