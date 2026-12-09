import { useState } from 'react';
import { Tag, useApi } from '../ui';

export function Skills() {
  const skills = useApi<any[]>('/api/skills');
  const llm = useApi<any>('/api/llm');
  const [open, setOpen] = useState<string | null>(null);
  const total = (llm.data?.costs ?? []).reduce((a: number, c: any) => a + c.cost_usd, 0);
  return (
    <>
      <h1>Skills & costs</h1>
      <p className="lead">Prompt packs in tools/studio/skills/&lt;name&gt;/SKILL.md. Every prompt is product context, then the skill, then facts and lore, then the task. Add a skill by adding a folder.</p>
      {llm.data && <div className="card"><Tag kind={llm.data.status.ready ? 'ok' : 'warn'}>{llm.data.status.provider}</Tag> {llm.data.status.note} · spent ${total.toFixed(4)} over {llm.data.costs.length} call(s)</div>}
      <div className="grid">{(skills.data ?? []).map((s) => (
        <div className="card" key={s.name} onClick={() => setOpen(open === s.name ? null : s.name)} style={{ cursor: 'pointer' }}>
          <div className="row"><b>{s.name}</b><Tag>{s.kind}</Tag><span className="muted">v{s.version}</span></div>
          <div className="muted">{s.description}</div>
          {open === s.name && <pre>{s.body}</pre>}
        </div>
      ))}</div>
      {!!llm.data?.costs.length && (
        <div className="card"><h3>Cost log</h3><table><thead><tr><th>When</th><th>Campaign</th><th>Purpose</th><th>Model</th><th>Tokens in/out</th><th>USD</th></tr></thead><tbody>
          {llm.data.costs.map((c: any, i: number) => <tr key={i}><td>{new Date(c.at).toLocaleString()}</td><td>{c.campaign_id}</td><td>{c.purpose}</td><td>{c.model}</td><td>{c.input_tokens}/{c.output_tokens}</td><td>{c.cost_usd.toFixed(4)}</td></tr>)}
        </tbody></table></div>
      )}
    </>
  );
}
