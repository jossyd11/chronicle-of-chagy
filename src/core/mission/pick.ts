import type { Region } from '../map';
import { TEMPLATES } from './templates';
import type { Capabilities, MissionKind, MissionTemplate } from './types';

export interface Pick {
  kind: MissionKind;
  template: MissionTemplate;
  /** True when the kind asked for could not run here and a simpler one stands in. */
  degraded: boolean;
}

const CLASSIC: readonly MissionKind[] = ['hunt', 'defend', 'survive'];

function find(kind: MissionKind): MissionTemplate | undefined {
  return TEMPLATES.find((t) => t.kind === kind);
}

/**
 * Resolves the kind the rotation asks for into a template that can run now. A kind that does not
 * fit the region, is not yet offered at this tier, or needs a system that is missing, becomes
 * its template's fallback (and that, in turn, is checked the same way). The three original kinds
 * fit everywhere and need nothing, so a rotation of only those resolves to itself.
 * Deterministic: same inputs, same pick.
 */
export function pickTemplate(kind: MissionKind, region: Region, tier: number, caps: Capabilities): Pick {
  let k: MissionKind = kind;
  let degraded = false;
  for (let hops = 0; hops < 4; hops++) {
    const t = find(k);
    if (!t) break;
    const fits = t.regions.includes(region) && tier + 1 >= t.difficulty && (t.needs ?? []).every((n) => caps[n]);
    if (fits) return { kind: t.kind, template: t, degraded };
    if (!t.fallback) break;
    k = t.fallback;
    degraded = true;
  }
  // nothing fits: the first original kind always can
  const safe = CLASSIC.find((c) => find(c)) ?? 'hunt';
  return { kind: safe, template: find(safe)!, degraded: true };
}
