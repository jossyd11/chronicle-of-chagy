/**
 * In-process job queue. Captures and renders are heavy (one headless browser), so jobs run one at
 * a time in order. Each job keeps progress, a log and its result; the UI polls /api/jobs.
 */
import { db } from './db.ts';

export interface Job {
  id: string;
  kind: string;
  title: string;
  status: 'queued' | 'running' | 'done' | 'failed';
  progress: number;
  message: string;
  log: string[];
  result?: unknown;
  error?: string;
  target?: string;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
}

type Ctx = { progress: (p: number, msg?: string) => void; log: (line: string) => void };

const queue: { job: Job; run: (c: Ctx) => Promise<unknown> }[] = [];
let busy = false;

function save(job: Job): void {
  db().put('job', job);
}

export function enqueue(kind: string, title: string, run: (c: Ctx) => Promise<unknown>, target?: string): Job {
  const job: Job = { id: `job-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, kind, title, status: 'queued', progress: 0, message: 'queued', log: [], target, createdAt: new Date().toISOString() };
  save(job);
  queue.push({ job, run });
  void pump();
  return job;
}

async function pump(): Promise<void> {
  if (busy) return;
  const next = queue.shift();
  if (!next) return;
  busy = true;
  const { job, run } = next;
  job.status = 'running';
  job.startedAt = new Date().toISOString();
  save(job);
  let lastSave = 0;
  const ctx: Ctx = {
    progress: (p, msg) => {
      job.progress = Math.max(0, Math.min(1, p));
      if (msg) job.message = msg;
      if (Date.now() - lastSave > 1000) { save(job); lastSave = Date.now(); }
    },
    log: (line) => { job.log.push(`${new Date().toISOString().slice(11, 19)} ${line}`); if (job.log.length > 400) job.log.splice(0, 100); save(job); },
  };
  try {
    job.result = await run(ctx);
    job.status = 'done';
    job.progress = 1;
    job.message = 'done';
  } catch (e) {
    job.status = 'failed';
    job.error = e instanceof Error ? e.message : String(e);
    job.message = job.error.slice(0, 200);
    job.log.push(`ERROR ${job.error}`);
  }
  job.finishedAt = new Date().toISOString();
  save(job);
  busy = false;
  void pump();
}

export const getJob = (id: string): Job | null => db().get<Job>('job', id);
export const listJobs = (): Job[] => db().list<Job>('job').slice(0, 100);

/** Jobs left "running" by a crash are marked failed at start-up. */
export function recoverJobs(): void {
  for (const j of db().list<Job>('job')) {
    if (j.status === 'running' || j.status === 'queued') { j.status = 'failed'; j.error = 'Server restarted while this job was pending.'; save(j); }
  }
}
