import { CAMPUS, CITY_BOX, COAST_X, DOME, WORLD_HALF } from '../core/map';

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
`;
