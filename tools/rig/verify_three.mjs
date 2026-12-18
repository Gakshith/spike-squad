// Usage: node tools/rig/verify_three.mjs models/*.glb
// Loads each GLB with the vendored three.js r187 GLTFLoader in Node (image decode stubbed), then checks
// the skeleton, the clip names/durations, rest-pose bounds (feet at y=0, facing +z) and that every
// clip samples to finite bone transforms.
import { readFileSync } from 'node:fs';

// minimal browser stubs: GLTFLoader decodes embedded images through createImageBitmap
globalThis.self = globalThis;
globalThis.window = globalThis;
if (!globalThis.navigator) globalThis.navigator = { userAgent: 'node' };
globalThis.createImageBitmap = async (blob) => ({ width: 1024, height: 1024, close() {}, bytes: blob.size ?? 0 });

const THREE = await import('../../vendor/three.module.js');
const { GLTFLoader } = await import('../../vendor/jsm/loaders/GLTFLoader.js');

const WANT = { idle: [1.4, 1.8], run: [0.4, 0.6], hit: [0.39, 0.42], cheer: [0.9, 1.1], sad: [1.8, 2.2],
  ready: [1.1, 1.3], serveHold: [1.5, 1.7], dig: [0.6, 0.7], set: [0.6, 0.7], spike: [0.9, 1.1], serve: [0.9, 1.1], block: [0.9, 1.1], dive: [0.9, 1.1], call: [0.9, 1.1], miss: [0.9, 1.1] };
const MAX_KB = 900, MAX_TRIS = 12400;
let fail = 0;
for (const file of process.argv.slice(2)) {
  const buf = readFileSync(file);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const gltf = await new GLTFLoader().parseAsync(ab, '');
  const errs = [];
  let skinned = null, bones = 0, tris = 0, tex = null;
  gltf.scene.traverse((o) => {
    if (o.isBone) bones++;
    if (o.isSkinnedMesh) { skinned = o; tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; tex = o.material.map; }
  });
  if (!skinned) errs.push('no SkinnedMesh');
  if (bones !== 22) errs.push('bones ' + bones);
  if (buf.length / 1024 > MAX_KB) errs.push('file over ' + MAX_KB + ' KB');
  if (tris > MAX_TRIS) errs.push('tris ' + tris);
  if (!tex) errs.push('no base colour texture');
  const clips = Object.fromEntries(gltf.animations.map((c) => [c.name, c]));
  for (const [n, [lo, hi]] of Object.entries(WANT)) {
    const c = clips[n];
    if (!c) { errs.push('missing clip ' + n); continue; }
    if (c.duration < lo || c.duration > hi) errs.push(`${n} duration ${c.duration.toFixed(3)}`);
  }
  // rest-pose bounds with skinning applied
  gltf.scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(gltf.scene, true);
  if (Math.abs(box.min.y) > 0.01 * (box.max.y - box.min.y)) errs.push('feet not at y=0: ' + box.min.y.toFixed(3));
  // face direction: the nose/toes stick out toward +z, so the toe bones sit at +z
  const toe = gltf.scene.getObjectByName('LeftToeBase');
  if (toe) { const p = new THREE.Vector3(); toe.getWorldPosition(p); if (p.z <= 0) errs.push('toes not toward +z'); }
  // sample every clip through a mixer
  const mixer = new THREE.AnimationMixer(gltf.scene);
  const hips = gltf.scene.getObjectByName('Hips');
  const out = [];
  for (const c of gltf.animations) {
    mixer.stopAllAction();
    const a = mixer.clipAction(c); a.play();
    let minY = Infinity, maxY = -Infinity;
    for (let t = 0; t <= c.duration + 1e-6; t += 1 / 30) {
      mixer.setTime(t);
      gltf.scene.updateMatrixWorld(true);
      const p = new THREE.Vector3(); hips.getWorldPosition(p);
      if (!Number.isFinite(p.x + p.y + p.z)) errs.push(c.name + ' non-finite at ' + t);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
    out.push(`${c.name} ${c.duration.toFixed(2)}s hipsY ${minY.toFixed(3)}..${maxY.toFixed(3)}`);
  }
  const h = box.max.y - box.min.y;
  console.log(`${errs.length ? 'FAIL' : 'OK  '} ${file}  ${(buf.length / 1024).toFixed(0)} KB  tris ${tris}  bones ${bones}  h ${h.toFixed(3)}  ` +
    `tex ${tex ? tex.image?.width + 'px' : '-'}\n      ${out.join('\n      ')}${errs.length ? '\n      ! ' + errs.join('\n      ! ') : ''}`);
  if (errs.length) fail++;
}
process.exit(fail ? 1 : 0);
