/**
 * Where the game keeps its small saved values (settings, best score, daily progress, ad counters;
 * every key starts with `chagy.`). Synchronous, like `localStorage`, so callers stay simple.
 *
 * - Default: the browser's `localStorage`.
 * - Playgama build: everything lives in one Bridge storage entry (`chagy`), read once before the
 *   game starts and written back shortly after a change, so it reaches the platform's cloud
 *   saves (Playgama requires all saves to go through Bridge storage). Nothing touches
 *   `localStorage` there.
 * Any storage error is swallowed: a failed save never stops the game.
 */
export interface PersistBackend {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Until the Playgama build swaps in Bridge storage, it keeps values in memory (no localStorage). */
const memoryData = new Map<string, string>();
const memoryBackend: PersistBackend = {
  getItem: (k) => memoryData.get(k) ?? null,
  setItem: (k, v) => void memoryData.set(k, String(v)),
  removeItem: (k) => void memoryData.delete(k),
};

const browserBackend: PersistBackend = import.meta.env.MODE === 'playgama' ? memoryBackend : {
  getItem: (k) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  setItem: (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* full or blocked: the value is just not kept */
    }
  },
  removeItem: (k) => {
    try {
      localStorage.removeItem(k);
    } catch {
      /* blocked */
    }
  },
};

let backend: PersistBackend = browserBackend;

export const persist: PersistBackend = {
  getItem: (k) => backend.getItem(k),
  setItem: (k, v) => backend.setItem(k, v),
  removeItem: (k) => backend.removeItem(k),
};

/** Swaps the backend (once, before the game loads). */
export function usePersistBackend(b: PersistBackend): void {
  backend = b;
}

/**
 * A backend over one stored JSON object: `initial` is what was loaded; `write` is called with
 * the whole object, at most once per `delayMs`, after changes.
 */
export function snapshotBackend(initial: Record<string, string>, write: (all: Record<string, string>) => void, delayMs = 800): PersistBackend & { flush(): void } {
  const data: Record<string, string> = {};
  for (const [k, v] of Object.entries(initial)) if (typeof v === 'string') data[k] = v;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const flush = (): void => {
    if (timer) clearTimeout(timer);
    timer = null;
    try {
      write({ ...data });
    } catch {
      /* the next change tries again */
    }
  };
  const schedule = (): void => {
    if (!timer) timer = setTimeout(flush, delayMs);
  };
  return {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null),
    setItem: (k, v) => {
      if (data[k] === String(v)) return;
      data[k] = String(v);
      schedule();
    },
    removeItem: (k) => {
      if (!(k in data)) return;
      delete data[k];
      schedule();
    },
    flush,
  };
}

/** Parses the stored snapshot; anything malformed is an empty save, never an error. */
export function parseSnapshot(raw: unknown): Record<string, string> {
  let v = raw;
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      return {};
    }
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  const out: Record<string, string> = {};
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) if (k.startsWith('chagy.') && typeof val === 'string') out[k] = val;
  return out;
}
