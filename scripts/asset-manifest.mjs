// Reads GLB JSON chunks (no dependencies) and prints one JSON record per file.
// Usage: node scripts/asset-manifest.mjs assets_incoming > assets_incoming/_manifest.json
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, relative } from 'node:path'

const root = process.argv[2] ?? 'assets_incoming'
const EXCLUDE = new Set(['hedo-SQRELV1.glb'])

function walk(d) {
  return readdirSync(d).flatMap((n) => {
    const p = join(d, n)
    return statSync(p).isDirectory() ? walk(p) : [p]
  })
}

function parseGlb(buf) {
  if (buf.toString('ascii', 0, 4) !== 'glTF') throw new Error('not glb')
  let off = 12
  let json = null
  let binLen = 0
  while (off < buf.length) {
    const len = buf.readUInt32LE(off)
    const type = buf.toString('ascii', off + 4, off + 8)
    if (type === 'JSON') json = JSON.parse(buf.toString('utf8', off + 8, off + 8 + len))
    else if (type.startsWith('BIN')) binLen = len
    off += 8 + len
  }
  return { json, binLen }
}

function analyse(file) {
  const buf = readFileSync(file)
  const sha = createHash('sha256').update(buf).digest('hex')
  const rec = { file: relative(root, file), bytes: buf.length, sha256: sha }
  if (!file.endsWith('.glb')) return rec
  const { json: g, binLen } = parseGlb(buf)
  const acc = g.accessors ?? []
  let tris = 0
  let verts = 0
  let prims = 0
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  let hasNormals = true
  let hasUv = true
  let hasTangent = false
  let hasJoints = false
  const modes = new Set()
  for (const m of g.meshes ?? []) {
    for (const p of m.primitives) {
      prims++
      modes.add(p.mode ?? 4)
      const pos = acc[p.attributes.POSITION]
      verts += pos.count
      if (p.indices !== undefined) tris += acc[p.indices].count / 3
      else tris += pos.count / 3
      if (!p.attributes.NORMAL) hasNormals = false
      if (p.attributes.TEXCOORD_0 === undefined) hasUv = false
      if (p.attributes.TANGENT !== undefined) hasTangent = true
      if (p.attributes.JOINTS_0 !== undefined) hasJoints = true
    }
  }
  // Bounding box from the scene graph, ignoring node transforms except a uniform report of them.
  const nodes = g.nodes ?? []
  const meshNodes = nodes.filter((n) => n.mesh !== undefined)
  for (const n of meshNodes) {
    for (const p of g.meshes[n.mesh].primitives) {
      const a = acc[p.attributes.POSITION]
      if (!a.min || !a.max) continue
      for (let i = 0; i < 3; i++) {
        min[i] = Math.min(min[i], a.min[i])
        max[i] = Math.max(max[i], a.max[i])
      }
    }
  }
  const size = max.map((v, i) => +(v - min[i]).toFixed(3))
  const mats = g.materials ?? []
  const imgs = g.images ?? []
  const texMeta = (g.textures ?? []).length
  const xforms = nodes.filter((n) => n.scale || n.rotation || n.matrix || n.translation).length
  rec.glb = {
    generator: g.asset?.generator ?? '',
    extensionsUsed: g.extensionsUsed ?? [],
    meshes: (g.meshes ?? []).length,
    primitives: prims,
    triangles: Math.round(tris),
    vertices: verts,
    primitiveModes: [...modes],
    materials: mats.length,
    materialNames: mats.map((m) => m.name ?? ''),
    textures: texMeta,
    images: imgs.map((i) => ({ mime: i.mimeType, bytes: g.bufferViews?.[i.bufferView]?.byteLength ?? null })),
    hasNormals,
    hasUv,
    hasTangent,
    nodes: nodes.length,
    nodesWithTransform: xforms,
    nodeNames: nodes.map((n) => n.name ?? '').slice(0, 12),
    skins: (g.skins ?? []).length,
    joints: (g.skins ?? []).reduce((s, k) => s + k.joints.length, 0),
    hasJointsAttr: hasJoints,
    animations: (g.animations ?? []).map((a) => ({
      name: a.name ?? '',
      channels: a.channels.length,
      duration: +Math.max(
        0,
        ...a.samplers.map((s) => acc[s.input]?.max?.[0] ?? 0),
      ).toFixed(3),
    })),
    morphTargets: (g.meshes ?? []).some((m) => m.primitives.some((p) => p.targets)),
    cameras: (g.cameras ?? []).length,
    bboxMin: min.map((v) => +v.toFixed(3)),
    bboxMax: max.map((v) => +v.toFixed(3)),
    size,
    binBytes: binLen,
    alphaModes: [...new Set(mats.map((m) => m.alphaMode ?? 'OPAQUE'))],
    doubleSided: mats.filter((m) => m.doubleSided).length,
    hasMetalRough: mats.some((m) => m.pbrMetallicRoughness?.metallicRoughnessTexture),
    hasNormalMap: mats.some((m) => m.normalTexture),
    hasEmissive: mats.some((m) => m.emissiveTexture || (m.emissiveFactor && m.emissiveFactor.some((v) => v > 0))),
  }
  return rec
}

const out = walk(root)
  .filter((f) => /\.(glb|obj|png)$/.test(f) && !EXCLUDE.has(f.split('/').pop()))
  .sort()
  .map((f) => {
    try {
      return analyse(f)
    } catch (e) {
      return { file: relative(root, f), error: String(e) }
    }
  })
console.log(JSON.stringify(out, null, 1))
