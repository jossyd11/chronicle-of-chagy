import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';

/** Loads a URL, with reload and error state. */
export function useApi<T>(url: string | null, deps: unknown[] = []): { data: T | null; error: string | null; reload: () => void; loading: boolean } {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!url) return;
    let live = true;
    setLoading(true);
    api<T>(url).then((d) => { if (live) { setData(d); setError(null); } }).catch((e) => live && setError(String(e.message ?? e))).finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [url, n, ...deps]);
  return { data, error, loading, reload: useCallback(() => setN((x) => x + 1), []) };
}

/** Runs an action, shows its error, and calls `after` on success. */
export function useAction(): { run: (f: () => Promise<unknown>, after?: (r: any) => void) => Promise<void>; busy: boolean; error: string | null; clear: () => void } {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return {
    busy, error, clear: () => setError(null),
    run: async (f, after) => {
      setBusy(true); setError(null);
      try { const r = await f(); after?.(r); } catch (e) { setError(String((e as Error).message ?? e)); } finally { setBusy(false); }
    },
  };
}

/** Polls a job until it finishes. */
export function JobWatch({ id, onDone }: { id: string | null; onDone?: (job: any) => void }) {
  const [job, setJob] = useState<any>(null);
  useEffect(() => {
    if (!id) return;
    let live = true;
    const tick = async (): Promise<void> => {
      const j = await api(`/api/jobs/${id}`).catch(() => null);
      if (!live) return;
      setJob(j);
      if (j && (j.status === 'done' || j.status === 'failed')) { onDone?.(j); return; }
      setTimeout(tick, 1500);
    };
    void tick();
    return () => { live = false; };
  }, [id]);
  if (!id || !job) return null;
  return (
    <div className="card">
      <div className="row"><b>{job.title}</b><Tag kind={job.status === 'failed' ? 'block' : job.status === 'done' ? 'ok' : 'info'}>{job.status}</Tag><span className="muted">{job.message}</span></div>
      <div className="progress" style={{ marginTop: 8 }}><div style={{ width: `${Math.round(job.progress * 100)}%` }} /></div>
      {job.error && <div className="err">{job.error}</div>}
    </div>
  );
}

export const Tag = ({ kind = 'info', children }: { kind?: 'ok' | 'warn' | 'block' | 'info'; children: ReactNode }) => <span className={`tag ${kind}`}>{children}</span>;
export const Err = ({ e }: { e: string | null }) => (e ? <div className="err">{e}</div> : null);
export const Bytes = ({ n }: { n: number }) => <>{n >= 1e6 ? `${(n / 1e6).toFixed(2)} MB` : `${Math.round(n / 1e3)} kB`}</>;

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label>{label}{children}</label>;
}
