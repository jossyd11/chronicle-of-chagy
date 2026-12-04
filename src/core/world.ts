import { clamp } from './math';

export interface Circle2 {
  x: number;
  z: number;
  r: number;
}

/**
 * How unstable the Yawa Zone is, 0..1. It rises with Time Debt, with every time power used, and
 * with every use of the Mend Dome. CHAGY stays at full strength while the world pays the price.
 */
export function instability(debt01: number, powersUsed: number, domeUses: number): number {
  const d = Number.isFinite(debt01) ? clamp(debt01, 0, 1) : 0;
  return clamp(0.55 * d + 0.02 * Math.min(Math.max(powersUsed, 0), 15) + 0.06 * Math.min(Math.max(domeUses, 0), 5), 0, 1);
}

export const MAX_RIFTS = 3;

/** Time rifts open from wave 2, and more of them as the world frays. */
export function riftCount(wave: number, inst: number): number {
  if (wave < 2) return 0;
  return Math.min(MAX_RIFTS, 1 + (wave >= 4 ? 1 : 0) + (inst > 0.6 ? 1 : 0));
}

export function insideAny(x: number, z: number, circles: readonly Circle2[]): boolean {
  for (const c of circles) if (Math.hypot(x - c.x, z - c.z) < c.r) return true;
  return false;
}
