import { api } from '../api';
import { useApi } from '../ui';

export function Checklists() {
  const lists = useApi<any[]>('/api/checklists');
  const toggle = async (l: any, id: string): Promise<void> => {
    const done = l.state.includes(id) ? l.state.filter((x: string) => x !== id) : [...l.state, id];
    await api(`/api/checklists/${l.id}`, { method: 'PUT', body: { done } });
    lists.reload();
  };
  return (
    <>
      <h1>Checklists</h1>
      <p className="lead">Launch and community checklists. Items link to the source lists instead of copying them. Edit the items in tools/studio/checklists/*.json.</p>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(380px, 1fr))' }}>
        {(lists.data ?? []).map((l) => (
          <div className="card" key={l.id}>
            <h3>{l.name} <span className="muted">({l.state.length}/{l.items.length})</span></h3>
            {l.items.map((it: any) => (
              <label key={it.id} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start', color: 'var(--ink)', fontSize: 15, margin: '6px 0' }}>
                <input type="checkbox" checked={l.state.includes(it.id)} onChange={() => toggle(l, it.id)} />
                <span>{it.text} {it.source && <a href={it.source} target="_blank" rel="noreferrer">source</a>}</span>
              </label>
            ))}
            <div className="muted" style={{ fontSize: 12 }}>{l.note}</div>
          </div>
        ))}
      </div>
    </>
  );
}
