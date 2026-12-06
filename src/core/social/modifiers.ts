/**
 * Daily modifiers (S1-R7): config only. Each one is a set of multipliers the game reads at
 * fixed hook points; anything a modifier does not name stays neutral. Names and descriptions
 * are in `src/i18n/strings.ts` under `mod.<id>.name` and `mod.<id>.desc`.
 */

export interface RunMods {
  /** Multiplies the heat of every grass hit. 0 means grass never burns. */
  fireHeat: number;
  /** Multiplies gravity on CHAGY's jumps and falls. */
  gravity: number;
  /** Multiplies the Rift Cages in the run (total and active at once). Whole number. */
  allyMult: number;
  /** Fraction of max health CHAGY starts the run with (max health itself is unchanged). */
  startHealth: number;
  /** Holds the weather at full rain. */
  forceRain: boolean;
  /** Multiplies damage CHAGY and his allies deal. */
  damageDealt: number;
  /** Multiplies damage CHAGY takes. */
  damageTaken: number;
  /** Multiplies patrol sizes (at least one enemy per patrol). */
  enemyScale: number;
  /** Multiplies MARU's health. */
  bossHp: number;
  /** Multiplies Time Debt gained. The only knob that touches Time Debt, used by `time-surge`. */
  debtGain: number;
}

export const NEUTRAL_MODS: Readonly<RunMods> = Object.freeze({
  fireHeat: 1, gravity: 1, allyMult: 1, startHealth: 1, forceRain: false,
  damageDealt: 1, damageTaken: 1, enemyScale: 1, bossHp: 1, debtGain: 1,
});

export interface DailyModifierDef {
  id: string;
  /** Only the knobs this modifier changes. */
  mods: Partial<RunMods>;
  /** Weather label the challenge reports for this modifier, if it forces one. */
  weather?: string;
}

export const DAILY_MODIFIERS: readonly DailyModifierDef[] = [
  { id: 'fire-season', mods: { fireHeat: 1.6 } },
  { id: 'low-gravity', mods: { gravity: 0.55 } },
  { id: 'double-allies', mods: { allyMult: 2, startHealth: 0.5 } },
  { id: 'rain-day', mods: { forceRain: true, fireHeat: 0 }, weather: 'rain' },
  { id: 'glass-cannon', mods: { damageDealt: 1.6, damageTaken: 1.6 } },
  { id: 'silent-night', mods: { enemyScale: 0.6, bossHp: 1.6 } },
  { id: 'time-surge', mods: { debtGain: 1.35 } },
];

export function modifierById(id: string): DailyModifierDef | null {
  return DAILY_MODIFIERS.find((m) => m.id === id) ?? null;
}

/** The full knob set for a modifier id (neutral for an unknown id). */
export function modsFor(id: string): Readonly<RunMods> {
  const def = modifierById(id);
  return Object.freeze({ ...NEUTRAL_MODS, ...(def ? def.mods : {}) });
}
