// Jolt cosmetic-physics spike (P6): sizes and step cost for debris (a crumbling wall, 24 to 96 boxes) on a flat floor.
// Not part of the build. Usage: JOLT_DIR=<dir with node_modules/jolt-physics> node scripts/jolt-spike.mjs
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
const dir = process.env.JOLT_DIR || path.resolve('..', '.tools', 'jolt');
const require = createRequire(path.join(dir, 'x.js'));
const pkgDir = path.join(dir, 'node_modules', 'jolt-physics', 'dist');
const sizes = {};
for (const f of ['jolt-physics.wasm.wasm', 'jolt-physics.wasm.js']) {
  const b = fs.readFileSync(path.join(pkgDir, f));
  sizes[f] = { raw: b.length, gzip: zlib.gzipSync(b, { level: 9 }).length, brotli: zlib.brotliCompressSync(b).length };
}
const initJolt = require('jolt-physics/wasm').default;
const t0 = performance.now();
const Jolt = await initJolt();
const initMs = performance.now() - t0;
const results = [];
for (const n of [24, 48, 96]) {
  const settings = new Jolt.JoltSettings();
  const objFilter = new Jolt.ObjectLayerPairFilterTable(2);
  objFilter.EnableCollision(0, 1); objFilter.EnableCollision(1, 1);
  const bp = new Jolt.BroadPhaseLayerInterfaceTable(2, 2);
  bp.MapObjectToBroadPhaseLayer(0, new Jolt.BroadPhaseLayer(0)); bp.MapObjectToBroadPhaseLayer(1, new Jolt.BroadPhaseLayer(1));
  settings.mObjectLayerPairFilter = objFilter;
  settings.mBroadPhaseLayerInterface = bp;
  settings.mObjectVsBroadPhaseLayerFilter = new Jolt.ObjectVsBroadPhaseLayerFilterTable(settings.mBroadPhaseLayerInterface, 2, settings.mObjectLayerPairFilter, 2);
  const jolt = new Jolt.JoltInterface(settings);
  const bi = jolt.GetPhysicsSystem().GetBodyInterface();
  const floor = bi.CreateBody(new Jolt.BodyCreationSettings(new Jolt.BoxShape(new Jolt.Vec3(50, 0.5, 50), 0.05, null), new Jolt.RVec3(0, -0.5, 0), new Jolt.Quat(0, 0, 0, 1), Jolt.EMotionType_Static, 0));
  bi.AddBody(floor.GetID(), Jolt.EActivation_DontActivate);
  const bodies = [];
  for (let i = 0; i < n; i++) {
    const s = new Jolt.BodyCreationSettings(new Jolt.BoxShape(new Jolt.Vec3(0.4, 0.25, 0.25), 0.02, null), new Jolt.RVec3((i % 8) * 0.9 - 3.6, 0.3 + Math.floor(i / 8) * 0.55, 0), new Jolt.Quat(0, 0, 0, 1), Jolt.EMotionType_Dynamic, 1);
    const b = bi.CreateBody(s);
    bi.AddBody(b.GetID(), Jolt.EActivation_Activate);
    bi.SetLinearVelocity(b.GetID(), new Jolt.Vec3((i % 5) - 2, 4, (i % 3) - 1));
    bodies.push(b);
  }
  const times = [];
  for (let step = 0; step < 300; step++) {
    const a = performance.now();
    jolt.Step(1 / 60, 1);
    times.push(performance.now() - a);
  }
  times.sort((x, y) => x - y);
  results.push({ boxes: n, steps: 300, msMedian: +times[150].toFixed(3), msP95: +times[285].toFixed(3), msMax: +times[299].toFixed(3) });
  Jolt.destroy(jolt);
}
console.log(JSON.stringify({ jolt: '1.1.2', sizes, initMs: +initMs.toFixed(0), results }, null, 1));
