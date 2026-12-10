import * as THREE from 'three';
import { BY_ID, glowOf, type Slot } from '../core/economy/catalog';
import { VISOR_CYAN } from './visorBeam';

/**
 * What the equipped cosmetics look like to the renderer. One shared object: the Echo Shadow, the
 * echo's shots and rings, and the visor beam all read it. Every glow goes through `glowOf`, which
 * clamps the strength to the emissive cap, so no skin can outshine the lighting budget (MP-R10).
 * The default cosmetics reproduce the colours the game always had, so equipping them changes nothing.
 */
const DEFAULT_ECHO_GLOW = new THREE.Color(0.3 * 1.6, 0.95 * 1.6, 1.0 * 1.6);

export interface Look {
  /** Multiplies the Echo Shadow's debt-driven colour channel by channel; (1, 1, 1) is the default skin. */
  echoRatio: THREE.Color;
  /** Colour of the echo's shots and of its rings and sparks (hex, sRGB). */
  echoShotHex: number;
  echoFxHex: number;
  /** The text under the player's name (the equipped title). */
  title: string;
}

export const look: Look = { echoRatio: new THREE.Color(1, 1, 1), echoShotHex: 0x4df3ff, echoFxHex: 0x6ff7ff, title: 'TIME DEBTOR' };

const asHex = (g: [number, number, number]): number => {
  const m = Math.max(1, ...g);
  return new THREE.Color().setRGB(g[0] / m, g[1] / m, g[2] / m).getHex();
};

/** Apply an equipped set (and, in the shop, a preview that overrides one slot). */
export function applyLook(equipped: Readonly<Record<Slot, string>>, preview: Partial<Record<Slot, string>> = {}): void {
  const pick = (slot: Slot): string => preview[slot] ?? equipped[slot];
  const echo = BY_ID.get(pick('echo'));
  const g = echo ? glowOf(echo) : null;
  if (g && echo?.id !== 'echo.cyan') {
    look.echoRatio.setRGB(g[0] / DEFAULT_ECHO_GLOW.r, g[1] / DEFAULT_ECHO_GLOW.g, g[2] / DEFAULT_ECHO_GLOW.b);
    const h = asHex(g);
    look.echoShotHex = h;
    look.echoFxHex = h;
  } else {
    look.echoRatio.setRGB(1, 1, 1);
    look.echoShotHex = 0x4df3ff;
    look.echoFxHex = 0x6ff7ff;
  }
  const visor = BY_ID.get(pick('visor'));
  const v = visor ? glowOf(visor) : null;
  if (v) VISOR_CYAN.setRGB(v[0], v[1], v[2]);
  else VISOR_CYAN.setRGB(0.1, 0.95, 1); // an unknown id falls back to the beam the game always had
  look.title = BY_ID.get(pick('title'))?.text ?? 'TIME DEBTOR';
}
