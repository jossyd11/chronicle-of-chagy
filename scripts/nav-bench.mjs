// Compares navmesh libraries on this world: navcat (pure JS) and recast-navigation (WASM).
// Neither is a project dependency; install them in a scratch folder and point NAVLIBS at its node_modules:
//   NAVLIBS=/path/to/node_modules node scripts/nav-bench.mjs
// Measures bundle size (minified, gzip), navmesh build time, polygon count, serialised size, query speed,
// and how the routes compare with the grid navigator's.
import { execFileSync } from 'node:child_process';
import { gzipSync } from 'node:zlib';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const LIBS = process.env.NAVLIBS;
if (!LIBS) { console.error('set NAVLIBS to a node_modules folder containing navcat and recast-navigation'); process.exit(2); }
const lib = (p) => pathToFileURL(`${LIBS}/${p}`).href;
mkdirSync('scripts/.gen', { recursive: true });
execFileSync('npx', ['rolldown', 'scripts/nav-bench.entry.ts', '-f', 'esm', '-o', 'scripts/.gen/navBench.mjs'], { stdio: 'pipe' });
const { world } = await import(pathToFileURL(process.cwd() + '/scripts/.gen/navBench.mjs').href);

const STEP = +(process.env.STEP || 1);
const { soup, grid } = world(STEP);
console.log(`world soup: ${soup.positions.length / 3} vertices, ${soup.indices.length / 3} triangles (step ${STEP} m)`);

const rnd = (() => { let s = 12345; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); })();
const pairs = [];
while (pairs.length < 300) {
  const a = [(rnd() - 0.5) * 230, (rnd() - 0.5) * 230];
  const b = [(rnd() - 0.5) * 230, (rnd() - 0.5) * 230];
  if (grid.isWalkable(a[0], a[1]) && grid.isWalkable(b[0], b[1])) pairs.push([a, b]);
}
const heightAt = (x, z) => { const i = Math.round((x - grid.grid.origin) / grid.grid.cell), j = Math.round((z - grid.grid.origin) / grid.grid.cell); return grid.grid.height[j * grid.grid.n + i]; };
const ms = (f) => { const t = performance.now(); const r = f(); return [r, performance.now() - t]; };
const polyLen = (pts) => pts.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);

// grid reference
const [, gridMs] = ms(() => { for (const [a, b] of pairs) grid.findPath(a[0], a[1], b[0], b[1], { maxNodes: 40000 }); });
const gridLens = pairs.map(([a, b]) => { const p = grid.findPath(a[0], a[1], b[0], b[1], { maxNodes: 40000 }); return p && !p.partial ? p.length : null; });
console.log(`grid navigator: ${(gridMs / pairs.length).toFixed(2)} ms per query (A*, 300 random cross-world pairs)`);

function report(name, build, query, serialise) {
  const [nm, buildMs] = ms(build);
  const bytes = serialise(nm);
  let ok = 0, ratioSum = 0, n = 0;
  const [, qMs] = ms(() => {
    pairs.forEach(([a, b], i) => {
      const r = query(nm, [a[0], heightAt(a[0], a[1]), a[1]], [b[0], heightAt(b[0], b[1]), b[1]]);
      if (r) { ok++; if (gridLens[i]) { ratioSum += polyLen(r) / gridLens[i]; n++; } }
    });
  });
  console.log(`${name}: build ${(buildMs / 1000).toFixed(1)} s, serialised ${(bytes.length / 1024).toFixed(0)} KB raw / ${(gzipSync(bytes).length / 1024).toFixed(0)} KB gzip, query ${(qMs / pairs.length).toFixed(3)} ms, ${ok}/${pairs.length} routes, mean length vs grid ${(ratioSum / Math.max(1, n)).toFixed(3)}`);
  return nm;
}

// ---- navcat ----
{
  const navcat = await import(lib('navcat/dist/index.js'));
  const blocks = await import(lib('navcat/dist/blocks.js'));
  const cellSize = 0.5, cellHeight = 0.3, radius = 0.7, climb = 0.6, height = 2;
  const options = {
    cellSize, cellHeight, walkableRadiusWorld: radius, walkableRadiusVoxels: Math.ceil(radius / cellSize), walkableClimbWorld: climb,
    walkableClimbVoxels: Math.ceil(climb / cellHeight), walkableHeightWorld: height, walkableHeightVoxels: Math.ceil(height / cellHeight),
    walkableSlopeAngleDegrees: 42, borderSize: 0, minRegionArea: 8, mergeRegionArea: 20, maxSimplificationError: 1.3, maxEdgeLength: 24,
    maxVerticesPerPoly: 6, detailSampleDistance: 3, detailSampleMaxError: 0.6,
  };
  const half = [1.5, 4, 1.5];
  report('navcat', () => blocks.generateSoloNavMesh({ positions: soup.positions, indices: soup.indices }, options).navMesh,
    (nm, a, b) => { const r = navcat.findPath(nm, a, b, half, navcat.DEFAULT_QUERY_FILTER); return r.success ? r.path.map((p) => [p.position[0], p.position[2]]) : null; },
    (nm) => Buffer.from(JSON.stringify(nm)));
}

// ---- recast-navigation (WASM) ----
{
  const core = await import(lib('@recast-navigation/core/dist/index.mjs'));
  const gen = await import(lib('@recast-navigation/generators/dist/index.mjs'));
  await core.init();
  report('recast', () => gen.generateSoloNavMesh(soup.positions, soup.indices, {
    cs: 0.5, ch: 0.3, walkableSlopeAngle: 42, walkableHeight: Math.ceil(2 / 0.3), walkableClimb: Math.ceil(0.6 / 0.3), walkableRadius: Math.ceil(0.7 / 0.5),
    maxEdgeLen: 48, maxSimplificationError: 1.3, minRegionArea: 8, mergeRegionArea: 20, maxVertsPerPoly: 6, detailSampleDist: 3, detailSampleMaxError: 0.6,
  }).navMesh,
    (nm, a, b) => { const q = nm.__q ??= new core.NavMeshQuery(nm); const r = q.computePath({ x: a[0], y: a[1], z: a[2] }, { x: b[0], y: b[1], z: b[2] }, { halfExtents: { x: 1.5, y: 4, z: 1.5 } }); return r.success && r.path.length ? r.path.map((p) => [p.x, p.z]) : null; },
    (nm) => Buffer.from(core.exportNavMesh(nm)));
}

// ---- runtime bundle sizes (bundled next to the libraries so they resolve) ----
const ROLLDOWN = `${process.cwd()}/node_modules/.bin/rolldown`;
const SCRATCH = `${LIBS}/..`;
for (const [name, entry, note] of [
  ['navcat', "export { findPath, DEFAULT_QUERY_FILTER } from 'navcat';", 'pure JS, query side only'],
  ['recast-core', "export { init, NavMeshQuery, importNavMesh } from '@recast-navigation/core';", 'JS glue plus the WASM'],
]) {
  const f = `${SCRATCH}/${name}.entry.mjs`;
  writeFileSync(f, entry);
  try {
    execFileSync(ROLLDOWN, [f, '-f', 'esm', '-m', '-o', `${SCRATCH}/${name}.bundle.mjs`], { cwd: SCRATCH, stdio: 'pipe' });
    const b = readFileSync(`${SCRATCH}/${name}.bundle.mjs`);
    console.log(`runtime ${name}: ${(b.length / 1024).toFixed(0)} KB minified, ${(gzipSync(b).length / 1024).toFixed(0)} KB gzip (${note})`);
  } catch (e) { console.log(`runtime ${name}: bundle failed (${String(e.stderr || e.message).slice(0, 300)})`); }
}
