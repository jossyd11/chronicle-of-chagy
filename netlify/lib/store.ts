import { getStore } from '@netlify/blobs';

/**
 * The small key-value interface the Kick handlers use. In production it is a Netlify Blobs
 * store; tests use memoryKV().
 */
export interface KV {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
  /** Keys under `prefix`, sorted. */
  list(prefix: string): Promise<string[]>;
}

/** A KV that can write only if nobody else wrote in between (compare-and-set), for money. */
export interface CasKV extends KV {
  /** The value and a version tag; tag null when the key does not exist. */
  getTagged<T>(key: string): Promise<{ value: T | null; tag: string | null }>;
  /** Write only if the key still has `tag` (null: only if it does not exist). False when someone else wrote first. */
  setIfTag(key: string, value: unknown, tag: string | null): Promise<boolean>;
}

const STORE_NAME = 'kick-streamer-mode';

/**
 * The site's Blobs store, strongly consistent (the event queue is read right after it is
 * written). Normally the Functions runtime provides the Blobs context. If it does not (some CLI
 * deploys), NETLIFY_BLOBS_TOKEN plus the site ID configure the store by hand.
 */
export function blobKV(env: (k: string) => string | undefined, name: string = STORE_NAME): CasKV {
  let store: ReturnType<typeof getStore>;
  try {
    store = getStore({ name, consistency: 'strong' });
  } catch (err) {
    const siteID = env('NETLIFY_SITE_ID') ?? env('SITE_ID');
    const token = env('NETLIFY_BLOBS_TOKEN');
    if (!siteID || !token) throw err;
    store = getStore({ name, siteID, token });
  }
  return {
    get: async <T>(key: string) => ((await store.get(key, { type: 'json' })) as T | null) ?? null,
    set: async (key, value) => {
      await store.setJSON(key, value);
    },
    delete: async (key) => {
      await store.delete(key);
    },
    list: async (prefix) => {
      const { blobs } = await store.list({ prefix });
      return blobs.map((b) => b.key).sort();
    },
    getTagged: async <T>(key: string) => {
      const r = await store.getWithMetadata(key, { type: 'json' });
      return r ? { value: (r.data as T) ?? null, tag: r.etag ?? null } : { value: null, tag: null };
    },
    setIfTag: async (key, value, tag) => {
      const r = tag === null ? await store.setJSON(key, value, { onlyIfNew: true }) : await store.setJSON(key, value, { onlyIfMatch: tag });
      return r.modified;
    },
  };
}

/** An in-memory KV for tests and local runs. */
export function memoryKV(): CasKV & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  const tags = new Map<string, number>();
  let n = 0;
  return {
    data,
    getTagged: async <T>(key: string) => (data.has(key) ? { value: structuredClone(data.get(key)) as T, tag: String(tags.get(key)) } : { value: null, tag: null }),
    setIfTag: async (key, value, tag) => {
      const cur = data.has(key) ? String(tags.get(key)) : null;
      if (cur !== tag) return false;
      data.set(key, structuredClone(value));
      tags.set(key, ++n);
      return true;
    },
    get: async <T>(key: string) => (data.has(key) ? (structuredClone(data.get(key)) as T) : null),
    set: async (key, value) => {
      data.set(key, structuredClone(value));
      tags.set(key, ++n);
    },
    delete: async (key) => {
      data.delete(key);
      tags.delete(key);
    },
    list: async (prefix) => [...data.keys()].filter((k) => k.startsWith(prefix)).sort(),
  };
}
