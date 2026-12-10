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

const STORE_NAME = 'kick-streamer-mode';

/**
 * The site's Blobs store, strongly consistent (the event queue is read right after it is
 * written). Normally the Functions runtime provides the Blobs context. If it does not (some CLI
 * deploys), NETLIFY_BLOBS_TOKEN plus the site ID configure the store by hand.
 */
export function blobKV(env: (k: string) => string | undefined, name: string = STORE_NAME): KV {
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
  };
}

/** An in-memory KV for tests and local runs. */
export function memoryKV(): KV & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    get: async <T>(key: string) => (data.has(key) ? (structuredClone(data.get(key)) as T) : null),
    set: async (key, value) => {
      data.set(key, structuredClone(value));
    },
    delete: async (key) => {
      data.delete(key);
    },
    list: async (prefix) => [...data.keys()].filter((k) => k.startsWith(prefix)).sort(),
  };
}
