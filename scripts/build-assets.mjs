// Builds runtime GLBs from assets_incoming/ (raw, git-ignored) into src/assets/world/.
// Originals are never modified. Usage: node scripts/build-assets.mjs
import { execFileSync } from 'node:child_process'
import { mkdirSync, statSync } from 'node:fs'

const OUT = 'src/assets/world'
mkdirSync(OUT, { recursive: true })

// [source, runtime base name, [lod, texture px, simplify ratio]...]
// lod0 is for high quality and close range, lod1 is for medium/low quality and far range.
const A = 'assets_incoming/'
const JOBS = [
  [A + 'folder_a/base_basic_pbr.glb', 'enemy_brute_dark_a', [[0, 1024, 0.5], [1, 512, 0.2]]],
  [A + 'folder_b/base_basic_pbr.glb', 'enemy_humanoid_white_a', [[0, 1024, 0.5], [1, 512, 0.2]]],
  [A + 'folder_c/base_basic_pbr.glb', 'enemy_tracker_blue_a', [[0, 1024, 0.17], [1, 512, 0.07]]],
  [A + 'folder_d/base_basic_pbr.glb', 'enemy_humanoid_gold_a', [[0, 1024, 0.5], [1, 512, 0.2]]],
  [A + 'loose/Meshy_AI_SciFi_Castle_Tower_Remesh_10k_20261203_texture_remesh_tri.glb', 'bld_shared_tower_walker_a', [[0, 1024, 1], [1, 512, 0.2]]],
  [A + 'loose/Pumpkin_Cottage_Remeshed_10k_20261203_texture_remesh_tri.glb', 'bld_shared_cottage_pumpkin_a', [[0, 1024, 1], [1, 512, 0.2]]],
  [A + 'loose/Robotic_Crab_Vehicle_Red_20261204_animate.glb', 'veh_shared_crab_red_a', [[0, 1024, 1], [1, 512, 0.35]]],
]

for (const [src, name, lods] of JOBS) {
  for (const [lod, tex, ratio] of lods) {
    const dst = `${OUT}/${name}_lod${lod}.glb`
    const args = ['-y', '@gltf-transform/cli@4.5.1', 'optimize', src, dst, '--compress', 'meshopt', '--texture-compress', 'webp', '--texture-size', String(tex)]
    if (ratio < 1) args.push('--simplify', 'true', '--simplify-ratio', String(ratio), '--simplify-error', '0.05')
    else args.push('--simplify', 'false')
    execFileSync('npx', args, { stdio: 'pipe' })
    console.log(`${name}_lod${lod}`.padEnd(36), (statSync(dst).size / 1024).toFixed(0).padStart(6), 'KB')
  }
}
