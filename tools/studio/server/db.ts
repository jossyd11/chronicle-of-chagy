/**
 * Storage: SQLite (node:sqlite, no native build) in data/studio.db. A small document store:
 * every record is JSON in `docs(kind, id)`, plus tables for comments, the cost log and the audit
 * trail. Roles exist in the data model (admin, editor, viewer); v1 runs as one local admin.
 */
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DATA } from './paths.ts';

export type Role = 'admin' | 'editor' | 'viewer';
export interface User { id: string; name: string; role: Role }

class Store {
  readonly sql: DatabaseSync;
  constructor(file: string) {
    this.sql = new DatabaseSync(file);
    this.sql.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS docs (kind TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL, PRIMARY KEY (kind, id));
      CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS comments (id INTEGER PRIMARY KEY AUTOINCREMENT, target TEXT NOT NULL, user_id TEXT NOT NULL, body TEXT NOT NULL, at TEXT NOT NULL, resolved INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS costs (id INTEGER PRIMARY KEY AUTOINCREMENT, campaign_id TEXT, provider TEXT, model TEXT, purpose TEXT, input_tokens INTEGER, output_tokens INTEGER, cost_usd REAL, at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, action TEXT NOT NULL, target TEXT, detail TEXT, at TEXT NOT NULL);
    `);
    this.sql.prepare(`INSERT OR IGNORE INTO users (id, name, role) VALUES ('admin', 'Admin', 'admin')`).run();
  }

  get<T>(kind: string, id: string): T | null {
    const r = this.sql.prepare('SELECT data FROM docs WHERE kind = ? AND id = ?').get(kind, id) as { data: string } | undefined;
    return r ? (JSON.parse(r.data) as T) : null;
  }

  list<T>(kind: string): T[] {
    return (this.sql.prepare('SELECT data FROM docs WHERE kind = ? ORDER BY updated DESC').all(kind) as { data: string }[]).map((r) => JSON.parse(r.data) as T);
  }

  put<T extends { id: string }>(kind: string, doc: T): T {
    const now = new Date().toISOString();
    this.sql.prepare(`INSERT INTO docs (kind, id, data, created, updated) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(kind, id) DO UPDATE SET data = excluded.data, updated = excluded.updated`).run(kind, doc.id, JSON.stringify(doc), now, now);
    return doc;
  }

  del(kind: string, id: string): void {
    this.sql.prepare('DELETE FROM docs WHERE kind = ? AND id = ?').run(kind, id);
  }

  user(id: string): User | null {
    return (this.sql.prepare('SELECT id, name, role FROM users WHERE id = ?').get(id) as User | undefined) ?? null;
  }

  users(): User[] {
    return this.sql.prepare('SELECT id, name, role FROM users').all() as unknown as User[];
  }

  comment(target: string, userId: string, body: string): void {
    this.sql.prepare('INSERT INTO comments (target, user_id, body, at) VALUES (?, ?, ?, ?)').run(target, userId, body, new Date().toISOString());
  }

  comments(target: string): { id: number; user_id: string; body: string; at: string; resolved: number }[] {
    return this.sql.prepare('SELECT id, user_id, body, at, resolved FROM comments WHERE target = ? ORDER BY id').all(target) as never;
  }

  resolveComment(id: number): void {
    this.sql.prepare('UPDATE comments SET resolved = 1 WHERE id = ?').run(id);
  }

  logCost(c: { campaignId: string | null; provider: string; model: string; purpose: string; inputTokens: number; outputTokens: number; costUsd: number }): void {
    this.sql.prepare('INSERT INTO costs (campaign_id, provider, model, purpose, input_tokens, output_tokens, cost_usd, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(c.campaignId, c.provider, c.model, c.purpose, c.inputTokens, c.outputTokens, c.costUsd, new Date().toISOString());
  }

  costs(campaignId?: string): { campaign_id: string | null; provider: string; model: string; purpose: string; input_tokens: number; output_tokens: number; cost_usd: number; at: string }[] {
    return (campaignId
      ? this.sql.prepare('SELECT * FROM costs WHERE campaign_id = ? ORDER BY id DESC').all(campaignId)
      : this.sql.prepare('SELECT * FROM costs ORDER BY id DESC LIMIT 500').all()) as never;
  }

  audit(userId: string, action: string, target: string, detail?: unknown): void {
    this.sql.prepare('INSERT INTO audit (user_id, action, target, detail, at) VALUES (?, ?, ?, ?, ?)').run(userId, action, target, detail === undefined ? null : JSON.stringify(detail), new Date().toISOString());
  }

  auditLog(target?: string): { user_id: string; action: string; target: string; detail: string | null; at: string }[] {
    return (target
      ? this.sql.prepare('SELECT user_id, action, target, detail, at FROM audit WHERE target = ? ORDER BY id DESC').all(target)
      : this.sql.prepare('SELECT user_id, action, target, detail, at FROM audit ORDER BY id DESC LIMIT 300').all()) as never;
  }
}

let store: Store | null = null;
export const db = (): Store => (store ??= new Store(process.env.STUDIO_DB ?? path.join(DATA, 'studio.db')));
