import type { ProgressSnapshot } from './worldProgress';

/**
 * Versioned save data (requirement W7). Parsing never throws: any problem (missing key,
 * malformed JSON, wrong shape, unknown version) yields a fresh save, so a corrupt or outdated
 * save can never crash or soft-lock the game. The storage is a minimal interface so tests and
 * the browser's `localStorage` share one code path.
 */
export const SAVE_VERSION = 1;
export const SAVE_KEY = 'chagy.save';

export interface SaveData {
  version: number;
  progress: ProgressSnapshot;
  /** Seed for contract generation, advanced when the board refreshes. */
  contractSeed: number;
  currentRegion: string;
}

export interface SaveStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function freshSave(startRegion: string): SaveData {
  return { version: SAVE_VERSION, progress: { regions: {}, shards: 0, unlocks: [], completed: [] }, contractSeed: 1, currentRegion: startRegion };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Parses raw text into a save, or returns a fresh one on any problem. */
export function parseSave(raw: string | null, startRegion: string): SaveData {
  if (!raw) return freshSave(startRegion);
  try {
    const j: unknown = JSON.parse(raw);
    if (!isObj(j) || j.version !== SAVE_VERSION || !isObj(j.progress) || !isObj(j.progress.regions)) return freshSave(startRegion);
    const p = j.progress;
    return {
      version: SAVE_VERSION,
      progress: {
        regions: p.regions as ProgressSnapshot['regions'],
        shards: typeof p.shards === 'number' ? p.shards : 0,
        unlocks: Array.isArray(p.unlocks) ? (p.unlocks as unknown[]).filter((x): x is string => typeof x === 'string') : [],
        completed: Array.isArray(p.completed) ? (p.completed as unknown[]).filter((x): x is string => typeof x === 'string') : [],
      },
      contractSeed: typeof j.contractSeed === 'number' && Number.isFinite(j.contractSeed) ? Math.floor(j.contractSeed) : 1,
      currentRegion: typeof j.currentRegion === 'string' ? j.currentRegion : startRegion,
    };
  } catch {
    return freshSave(startRegion);
  }
}

export function serializeSave(data: SaveData): string {
  return JSON.stringify(data);
}

export function loadSave(storage: SaveStorage, startRegion: string): SaveData {
  try {
    return parseSave(storage.getItem(SAVE_KEY), startRegion);
  } catch {
    return freshSave(startRegion); // storage itself can throw (private mode, quota, disabled)
  }
}

/** Returns false if the write failed; the game keeps running either way. */
export function writeSave(storage: SaveStorage, data: SaveData): boolean {
  try {
    storage.setItem(SAVE_KEY, serializeSave(data));
    return true;
  } catch {
    return false;
  }
}
