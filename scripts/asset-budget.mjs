// Per-asset budget check for shipped GLBs: triangles, draw calls (primitives), texture size, file size, LOD ratio.
// Usage: node scripts/asset-budget.mjs [--json] [--update-report]    (budgets live in scripts/asset-budgets.json)
// Shipped GLBs are meshopt-compressed, so the decoder is needed to open them (build-time dev dependency).
import { readdirSync, statSync, readFileSync, writeFileSync } from 'node:fs';
import { join, basename, relative } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const ROOT = new URL('../src/assets', import.meta.url).pathname;
const budgets = JSON.parse(readFileSync(new URL('./asset-budgets.json', import.meta.url), 'utf8'));
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

function* glbs(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (name !== 'source') yield* glbs(p); }
    else if (name.endsWith('.glb')) yield p;
  }
}

function classify(file) {
  for (const c of budgets.classes) if (new RegExp(c.match).test(file)) return c;
  return budgets.default;
}

async function measure(path) {
  const doc = await io.read(path);
  const root = doc.getRoot();
  let tris = 0, verts = 0, prims = 0;
  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      prims++;
      const idx = prim.getIndices();
      const pos = prim.getAttribute('POSITION');
      verts += pos ? pos.getCount() : 0;
      tris += idx ? idx.getCount() / 3 : (pos ? pos.getCount() / 3 : 0);
    }
  }
  let maxTex = 0;
  const textures = root.listTextures().map((t) => { const s = t.getSize() ?? [0, 0]; maxTex = Math.max(maxTex, s[0], s[1]); return `${s[0]}x${s[1]}`; });
  return {
    tris: Math.round(tris), verts, drawCalls: prims, materials: root.listMaterials().length, textures: textures.length, maxTexture: maxTex,
    joints: root.listSkins().reduce((n, s) => n + s.listJoints().length, 0), clips: root.listAnimations().length,
    kb: Math.round(statSync(path).size / 1024),
  };
}

const rows = [];
const failures = [];
for (const path of glbs(ROOT)) {
  const name = basename(path);
  const rel = relative(ROOT, path);
  const m = await measure(path);
  const cls = classify(name);
  const bad = [];
  if (m.tris > cls.maxTris) bad.push(`triangles ${m.tris} > ${cls.maxTris}`);
  if (m.drawCalls > cls.maxDrawCalls) bad.push(`draw calls ${m.drawCalls} > ${cls.maxDrawCalls}`);
  if (m.maxTexture > cls.maxTexture) bad.push(`texture ${m.maxTexture} > ${cls.maxTexture}`);
  if (m.kb > cls.maxKB) bad.push(`size ${m.kb} KB > ${cls.maxKB} KB`);
  rows.push({ file: rel, class: cls.name, ...m, ok: bad.length === 0, bad });
  if (bad.length) failures.push(`${rel}: ${bad.join('; ')}`);
}

// LOD pairs: the far mesh must be clearly cheaper than the near one
const byBase = new Map();
for (const r of rows) { const mm = /^(.*)_lod(\d)\.glb$/.exec(basename(r.file)); if (mm) { (byBase.get(mm[1]) ?? byBase.set(mm[1], {}).get(mm[1]))[mm[2]] = r; } }
const lods = [];
const warnings = [];
for (const [base, l] of byBase) {
  if (!l[0] || !l[1]) { failures.push(`${base}: missing a LOD (has ${Object.keys(l).join(', ')})`); continue; }
  const ratio = l[1].tris / Math.max(1, l[0].tris);
  lods.push({ base, lod0: l[0].tris, lod1: l[1].tris, ratio: +ratio.toFixed(2) });
  if (ratio > budgets.lodWarnRatio) warnings.push(`${base}: lod1 is ${(ratio * 100).toFixed(0)}% of lod0; a far LOD should be about half (UV seams can block the simplifier; re-run build-assets with a looser --simplify-error from the raw source)`);
  if (ratio > budgets.lodMaxRatio) failures.push(`${base}: lod1 is ${(ratio * 100).toFixed(0)}% of lod0 (limit ${budgets.lodMaxRatio * 100}%)`);
}

if (process.argv.includes('--json')) console.log(JSON.stringify({ rows, lods, warnings, failures }, null, 1));
else {
  console.log('file'.padEnd(46), 'class'.padEnd(10), 'tris'.padStart(7), 'draws'.padStart(5), 'tex'.padStart(5), 'KB'.padStart(6), ' ok');
  for (const r of rows) console.log(r.file.padEnd(46), r.class.padEnd(10), String(r.tris).padStart(7), String(r.drawCalls).padStart(5), String(r.maxTexture).padStart(5), String(r.kb).padStart(6), r.ok ? ' ok' : ' FAIL');
  console.log('\nLOD pairs (lod1 / lod0 triangles):');
  for (const l of lods) console.log(' ', l.base.padEnd(34), String(l.lod1).padStart(6), '/', String(l.lod0).padEnd(6), `${(l.ratio * 100).toFixed(0)}%`);
  if (warnings.length) console.log('\nWARNINGS:\n' + warnings.map((f) => ' - ' + f).join('\n'));
  if (failures.length) console.log('\nFAILURES:\n' + failures.map((f) => ' - ' + f).join('\n'));
}
if (process.argv.includes('--update-report')) writeFileSync(new URL('../docs/asset_budget_report.json', import.meta.url), JSON.stringify({ rows, lods, warnings }, null, 1) + '\n');
process.exit(failures.length ? 1 : 0);
