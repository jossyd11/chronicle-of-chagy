// Bakes the world's navigation mesh at build time: src/assets/nav/world.navmesh.json.
// Run after any change to the terrain or the world layout:  npm run bake:nav
// The file records a hash of its input; tests/nav.baked.test.ts fails if the world has moved on.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { generateSoloNavMesh } from 'navcat/blocks';

mkdirSync('scripts/.gen', { recursive: true });
execFileSync('npx', ['rolldown', 'scripts/nav-bake.entry.ts', '-f', 'esm', '-o', 'scripts/.gen/navBake.mjs'], { stdio: 'pipe' });
const { soupAndHash } = await import(pathToFileURL(process.cwd() + '/scripts/.gen/navBake.mjs').href);

/** Soup step, in metres. Fine enough that a rock leaves a hole, coarse enough to bake in a second. */
const STEP = 1;
/** The agent the mesh is baked for: radius 0.7 (the grid's), climb 0.9 per metre run (WALK.maxSlope), 2 m tall. */
export const BAKE = { cellSize: 0.5, cellHeight: 0.3, radius: 0.7, climb: 0.6, height: 2, slopeDeg: 42 };

const { soup, hash } = soupAndHash(STEP);
const r = BAKE;
const options = {
  cellSize: r.cellSize, cellHeight: r.cellHeight, walkableRadiusWorld: r.radius, walkableRadiusVoxels: Math.ceil(r.radius / r.cellSize),
  walkableClimbWorld: r.climb, walkableClimbVoxels: Math.ceil(r.climb / r.cellHeight), walkableHeightWorld: r.height, walkableHeightVoxels: Math.ceil(r.height / r.cellHeight),
  walkableSlopeAngleDegrees: r.slopeDeg, borderSize: 0, minRegionArea: 8, mergeRegionArea: 20, maxSimplificationError: 1.3, maxEdgeLength: 24,
  maxVerticesPerPoly: 6, detailSampleDistance: 8, detailSampleMaxError: 3,
};
const t0 = performance.now();
const { navMesh } = generateSoloNavMesh({ positions: soup.positions, indices: soup.indices }, options);
const json = JSON.stringify({ version: 1, inputHash: hash, step: STEP, options, navMesh });
mkdirSync('src/assets/nav', { recursive: true });
writeFileSync('src/assets/nav/world.navmesh.json', json);
console.log(`navmesh baked in ${((performance.now() - t0) / 1000).toFixed(1)} s: ${(json.length / 1024).toFixed(0)} KB raw, ${(gzipSync(json).length / 1024).toFixed(0)} KB gzip, input ${hash}`);
