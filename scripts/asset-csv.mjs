// Builds docs/asset_manifest.csv from assets_incoming/_manifest.json plus a hand-written category table.
// Usage: node scripts/asset-manifest.mjs assets_incoming > assets_incoming/_manifest.json && node scripts/asset-csv.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const INC = 'assets_incoming'
const man = JSON.parse(readFileSync(join(INC, '_manifest.json'), 'utf8'))

// Decisions from visual inspection of assets_incoming/_thumbs (4-view sheets).
const CAT = {
  'folder_a/base_basic_pbr.glb': ['enemy', 'heavy_brute_robot', 'enemy_brute_dark_a', 'use: runtime source', 'static A-pose mesh, no rig, wide shoulder pads'],
  'folder_a/base_basic_shaded.glb': ['enemy', 'heavy_brute_robot', 'enemy_brute_dark_a_shaded', 'skip: baked-lighting duplicate of pbr', 'same geometry as pbr, 1 baked texture'],
  'folder_b/base_basic_pbr.glb': ['enemy', 'humanoid_robot_white', 'enemy_humanoid_white_a', 'use: runtime source', 'static mesh, no rig, hunched pose with head forward'],
  'folder_b/base_basic_shaded.glb': ['enemy', 'humanoid_robot_white', 'enemy_humanoid_white_a_shaded', 'skip: baked-lighting duplicate of pbr', ''],
  'folder_c/base_basic_pbr.glb': ['enemy', 'tracked_crab_walker_blue', 'enemy_tracker_blue_a', 'use: runtime source (decimate, 60k tris)', 'static mesh, no rig; blue tracked crab, not the red vehicle'],
  'folder_c/base_basic_shaded.glb': ['enemy', 'tracked_crab_walker_blue', 'enemy_tracker_blue_a_shaded', 'skip: baked-lighting duplicate of pbr', ''],
  'folder_d/base_basic_pbr.glb': ['enemy', 'humanoid_robot_gold', 'enemy_humanoid_gold_a', 'use: runtime source', 'static mesh, no rig, slender black and gold'],
  'folder_d/base_basic_shaded.glb': ['enemy', 'humanoid_robot_gold', 'enemy_humanoid_gold_a_shaded', 'skip: baked-lighting duplicate of pbr', ''],
  'loose/Meshy_AI_SciFi_Castle_Tower_Remesh_10k_20261203_texture_remesh_tri.glb': ['building', 'walking_tower', 'bld_shared_tower_walker_a', 'use: landmark', 'steampunk tower on mechanical legs; 59.6 MB from textures'],
  'loose/Pumpkin_Cottage_Remeshed_10k_20261203_texture_remesh_tri.glb': ['building', 'pumpkin_cottage', 'bld_shared_cottage_pumpkin_a', 'use: prop building (instance)', 'warm orange palette'],
  'loose/Robotic_Crab_Vehicle_Red_20261204_animate.glb': ['vehicle', 'crab_vehicle_red', 'veh_shared_crab_red_a', 'use: Phase 7', 'skinned, 24 joints, 0 animation clips despite "animate" in file name'],
}

function pngDims(glbPath, imgIndex) {
  const b = readFileSync(glbPath)
  let off = 12
  let json
  let binStart = 0
  while (off < b.length) {
    const len = b.readUInt32LE(off)
    const t = b.toString('ascii', off + 4, off + 8)
    if (t === 'JSON') json = JSON.parse(b.toString('utf8', off + 8, off + 8 + len))
    else binStart = off + 8
    off += 8 + len
  }
  return json.images.map((im) => {
    const bv = json.bufferViews[im.bufferView]
    const s = binStart + (bv.byteOffset ?? 0)
    return b.readUInt32BE(s + 16) + 'x' + b.readUInt32BE(s + 20)
  })
}

const cols = ['file', 'category', 'what_it_is', 'proposed_name', 'decision', 'bytes', 'sha256', 'triangles', 'vertices', 'meshes', 'materials', 'textures', 'texture_px', 'bbox_xyz', 'rig_joints', 'anim_clips', 'uv', 'normals', 'tangents', 'extensions', 'generator', 'notes', 'license']
const rows = [cols.join(',')]
const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"'
for (const r of man) {
  if (!r.glb) {
    rows.push([r.file, 'texture/source', r.file.endsWith('.obj') ? 'mesh export' : 'texture map', '', 'skip: folder_a source map, baked into GLB', r.bytes, r.sha256].map(q).join(',') + ',,,,,,,,,,,,,,unknown')
    continue
  }
  const g = r.glb
  const [cat, what, name, decision, note] = CAT[r.file] ?? ['?', '?', '?', '?', '']
  const dims = pngDims(join(INC, r.file))
  rows.push([r.file, cat, what, name, decision, r.bytes, r.sha256, g.triangles, g.vertices, g.meshes, g.materials, g.textures, dims.join(' '), g.size.join('x'), g.joints, g.animations.length, g.hasUv, g.hasNormals, g.hasTangent, g.extensionsUsed.join(' '), g.generator, note, 'owner confirmed rights to use'].map(q).join(','))
}
writeFileSync('docs/asset_manifest.csv', rows.join('\n') + '\n')
console.log(rows.length - 1, 'rows')
