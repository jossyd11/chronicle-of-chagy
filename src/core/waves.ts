export type EnemyKind = 'scrapper' | 'drone' | 'brute' | 'maru' | 'trooper' | 'sentinel' | 'tracker' | 'colossus';

export const FINAL_WAVE = 5;

export const THREAT: Record<EnemyKind, number> = { scrapper: 1, drone: 2, brute: 5, maru: 30, trooper: 2, sentinel: 3, tracker: 3, colossus: 8 };

export interface WaveSpawn {
  kind: EnemyKind;
  count: number;
}

export interface WaveDef {
  number: number;
  spawns: WaveSpawn[];
  isBoss: boolean;
  threat: number;
}

export function waveComposition(n: number): WaveDef {
  const number = Math.min(Math.max(Math.floor(n), 1), FINAL_WAVE);
  const spawns: WaveSpawn[] = [];
  if (number === FINAL_WAVE) {
    spawns.push({ kind: 'maru', count: 1 }, { kind: 'scrapper', count: 6 });
  } else {
    spawns.push({ kind: 'scrapper', count: 4 + 2 * number });
    if (number >= 2) spawns.push({ kind: 'drone', count: 2 * (number - 1) });
    if (number >= 3) spawns.push({ kind: 'brute', count: number - 2 });
  }
  const threat = spawns.reduce((sum, s) => sum + THREAT[s.kind] * s.count, 0);
  return { number, spawns, isBoss: number === FINAL_WAVE, threat };
}

/** Flatten a wave into a spawn order: heavy units first, fodder after, so waves open with a threat. */
export function spawnQueue(def: WaveDef): EnemyKind[] {
  const order: EnemyKind[] = ['maru', 'brute', 'drone', 'scrapper'];
  const out: EnemyKind[] = [];
  for (const kind of order) {
    const s = def.spawns.find((x) => x.kind === kind);
    if (s) for (let i = 0; i < s.count; i++) out.push(kind);
  }
  return out;
}
