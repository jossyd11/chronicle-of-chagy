import { CAMPUS, CITY_BOX, COAST_X, DESERT, DOME, INDUSTRIAL_BOX, WINTER, WORLD_HALF } from '../core/map';

const f = (n: number): string => n.toFixed(3);

/** GLSL twin of `regionWeights`/`riverZ` in core/map.ts, shared by the ground and grass shaders. */
export const REGION_GLSL = /* glsl */ `
  float sstep(float a, float b, float v){ float t = clamp((v - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
  // x campus, y city, z coast, w dome
  vec4 regionW(vec2 p){
    vec2 cc = vec2(${f((CITY_BOX.x0 + CITY_BOX.x1) / 2)}, ${f((CITY_BOX.z0 + CITY_BOX.z1) / 2)});
    vec2 q = abs(p - cc) - vec2(${f((CITY_BOX.x1 - CITY_BOX.x0) / 2)}, ${f((CITY_BOX.z1 - CITY_BOX.z0) / 2)});
    float city = 1.0 - sstep(-2.0, 6.0, max(q.x, q.y));
    float campus = 1.0 - sstep(${f(CAMPUS.r - 3)}, ${f(CAMPUS.r + 5)}, length(p - vec2(${f(CAMPUS.x)}, ${f(CAMPUS.z)})));
    float coast = sstep(${f(COAST_X - 4)}, ${f(COAST_X + 4)}, p.x);
    float dome = 1.0 - sstep(${f(DOME.r + 2)}, ${f(DOME.r + 12)}, length(p - vec2(${f(DOME.x)}, ${f(DOME.z)})));
    return vec4(campus, city, coast, dome);
  }
  float riverD(vec2 p){ return abs(p.y - (38.0 + 11.0 * sin(p.x * 0.045) + 4.0 * sin(p.x * 0.11 + 1.3))); }
  const float WORLD_HALF_F = ${f(WORLD_HALF)};
  // x desert, y industrial. Kept separate from regionW's vec4 so existing callers (grass density)
  // do not have to change when a region is added.
  vec2 regionW2(vec2 p){
    float desert = 1.0 - sstep(${f(DESERT.r - 6)}, ${f(DESERT.r + 14)}, length(p - vec2(${f(DESERT.x)}, ${f(DESERT.z)})));
    vec2 icc = vec2(${f((INDUSTRIAL_BOX.x0 + INDUSTRIAL_BOX.x1) / 2)}, ${f((INDUSTRIAL_BOX.z0 + INDUSTRIAL_BOX.z1) / 2)});
    vec2 iq = abs(p - icc) - vec2(${f((INDUSTRIAL_BOX.x1 - INDUSTRIAL_BOX.x0) / 2)}, ${f((INDUSTRIAL_BOX.z1 - INDUSTRIAL_BOX.z0) / 2)});
    float industrial = 1.0 - sstep(-2.0, 8.0, max(iq.x, iq.y));
    return vec2(desert, industrial);
  }
  // Pure Winter weight, mirrors regionWeights().winter
  float winterW(vec2 p){ return 1.0 - sstep(${f(WINTER.r - 10)}, ${f(WINTER.r + 10)}, length(p - vec2(${f(WINTER.x)}, ${f(WINTER.z)}))); }
`;
