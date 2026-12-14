/** Region palettes for card backdrops, read from the game's own environment profiles. */
import { PROFILES } from '../../src/core/environment/profiles';
import { REGIONS } from '../../src/core/regions/regionData';
import type { Rgb } from '../../src/core/environment/profile';

export interface Palette {
  region: string;
  profile: string;
  zenith: string;
  horizon: string;
  sun: string;
  fog: string;
  ground: string;
  hemiSky: string;
}

const h = (c: Rgb): string => '#' + c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('');

export function regionPalette(regionId: string): Palette {
  const region = REGIONS[regionId];
  if (!region) throw new Error(`unknown region ${regionId}`);
  const p = PROFILES[region.profileId];
  if (!p) throw new Error(`region ${regionId} uses unknown profile ${region.profileId}`);
  return {
    region: regionId,
    profile: p.id,
    zenith: h(p.sky.zenith),
    horizon: h(p.sky.horizon),
    sun: h(p.lighting.sun),
    fog: h(p.fog.color),
    ground: h(p.lighting.hemiGround),
    hemiSky: h(p.lighting.hemiSky),
  };
}
