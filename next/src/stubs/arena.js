// Stub arena: implements docs/module-contract.md with plain primitives so the game lane
// can run before src/arena.js exists. Loaded by main.js when the URL has ?stub=1.
import * as THREE from '../../vendor/three.module.js';

export const COURT = { halfW: 4.5, halfL: 9, netTop: 2.4, attackZ: 3 };

const ELEV = THREE.MathUtils.degToRad(62);

export function createArena(renderer) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8fd8ff);
  scene.fog = new THREE.Fog(0x8fd8ff, 40, 90);

  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);

  scene.add(new THREE.HemisphereLight(0xdff3ff, 0xf3c98b, 1.1));
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.2);
  sun.position.set(6, 14, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 13, bottom: -13, near: 1, far: 40 });
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  const mat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 });

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), mat(0xf0d29a));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // kerb, court halves, lines
  const kerb = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.12, 24.6), mat(0xe9e2d4));
  kerb.position.y = 0.04; kerb.receiveShadow = true; scene.add(kerb);
  for (const s of [1, -1]) {
    const half = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), mat(s > 0 ? 0xf6c27a : 0xf3b46e));
    half.rotation.x = -Math.PI / 2; half.position.set(0, 0.105, s * 4.5); half.receiveShadow = true;
    scene.add(half);
  }
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const line = (w, d, x, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), lineMat);
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.11, z); scene.add(m);
  };
  line(9.1, 0.1, 0, 9); line(9.1, 0.1, 0, -9); line(0.1, 18.1, 4.5, 0); line(0.1, 18.1, -4.5, 0); line(9, 0.08, 0, 0);
  line(9, 0.08, 0, 3); line(9, 0.08, 0, -3);

  // net
  for (const x of [-4.85, 4.85]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.6, 10), mat(0x334155));
    post.position.set(x, 1.3, 0); post.castShadow = true; scene.add(post);
  }
  const net = new THREE.Mesh(new THREE.PlaneGeometry(9.7, 0.9),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
  net.position.set(0, 1.9, 0); scene.add(net);
  const band = new THREE.Mesh(new THREE.BoxGeometry(9.7, 0.1, 0.05), mat(0xffffff));
  band.position.set(0, 2.37, 0); band.castShadow = true; scene.add(band);

  // simple scenery so the screen is never empty sky: dunes, trees, crowd posts
  const dune = mat(0xe8c788);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const m = new THREE.Mesh(new THREE.SphereGeometry(4 + (i % 3), 16, 10), dune);
    m.position.set(Math.cos(a) * 26, -2, Math.sin(a) * 26); m.scale.y = 0.6; scene.add(m);
  }
  const trunk = mat(0x9a6b3f), leaf = mat(0x3fa34d);
  for (const [x, z] of [[-8, -6], [8, -3], [-8, 4], [8.5, 7], [-7, -12], [7, -12], [0, -15]]) {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.22, 3, 8), trunk);
    t.position.set(x, 1.5, z); t.castShadow = true; scene.add(t);
    const l = new THREE.Mesh(new THREE.SphereGeometry(1.1, 12, 8), leaf);
    l.position.set(x, 3.2, z); l.scale.y = 0.55; l.castShadow = true; scene.add(l);
  }
  const crowd = [];
  const crowdColors = [0xff5a5f, 0x3b82f6, 0xffd23f, 0x5ff0c8, 0xb57bff];
  for (let i = 0; i < 26; i++) {
    const side = i % 2 ? 1 : -1;
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.25, 0.5, 4, 8), mat(crowdColors[i % 5]));
    m.position.set(side * (6.4 + (i % 3) * 0.7), 0.6, -9 + (i >> 1) * 1.45);
    m.castShadow = true; scene.add(m); crowd.push(m);
  }

  // --- camera fit: whole court plus kerb visible between the HUD pads, as large as possible
  const fitPts = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    fitPts.push(new THREE.Vector3(sx * 5.3, 0, sz * 10.4));
    fitPts.push(new THREE.Vector3(sx * 4.6, 1.6, sz * 9.6)); // heads of characters at back corners
  }
  fitPts.push(new THREE.Vector3(-4.9, 2.3, 0), new THREE.Vector3(4.9, 2.3, 0));
  const base = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  let tz = 0, dist = 20;

  function place(d, z) {
    camera.position.set(0, Math.sin(ELEV) * d, z + Math.cos(ELEV) * d);
    camera.lookAt(0, 0, z);
    camera.updateMatrixWorld(true);
  }
  function bounds() {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const p of fitPts) {
      tmp.copy(p).project(camera);
      x0 = Math.min(x0, tmp.x); x1 = Math.max(x1, tmp.x); y0 = Math.min(y0, tmp.y); y1 = Math.max(y1, tmp.y);
    }
    return { x0, x1, y0, y1 };
  }

  function resize(w, h, pads = {}) {
    const top = pads.top || 0, bottom = pads.bottom || 0;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const margin = 6;
    const yTop = 1 - 2 * (top + margin) / h;          // NDC of top of the free band
    const yBot = -1 + 2 * (bottom + margin) / h;
    const xLim = 1 - 2 * margin / w;
    const yc = (yTop + yBot) / 2;
    const fitsAt = (d) => {
      // find target z that centres the court in the band
      let lo = -10, hi = 10;
      for (let i = 0; i < 28; i++) {
        const mid = (lo + hi) / 2;
        place(d, mid);
        const b = bounds();
        // moving camera + target toward -z slides the court down the screen
        if ((b.y0 + b.y1) / 2 > yc) hi = mid; else lo = mid;
      }
      tz = (lo + hi) / 2;
      place(d, tz);
      const b = bounds();
      return b.x0 >= -xLim && b.x1 <= xLim && b.y0 >= yBot && b.y1 <= yTop;
    };
    let lo = 5, hi = 80;
    for (let i = 0; i < 26; i++) {
      const mid = (lo + hi) / 2;
      if (fitsAt(mid)) hi = mid; else lo = mid;
    }
    dist = hi;
    fitsAt(dist);
    base.copy(camera.position);
  }

  let shakeAmt = 0;
  function shake(amount) { shakeAmt = Math.min(1, Math.max(shakeAmt, amount)); }

  function update(dt, t) {
    for (let i = 0; i < crowd.length; i++) crowd[i].position.y = 0.6 + Math.abs(Math.sin(t * 3 + i)) * 0.12;
    shakeAmt = Math.max(0, shakeAmt - dt * 2.5);
    const s = shakeAmt * shakeAmt * 0.35;
    camera.position.set(base.x + (Math.random() - 0.5) * s, base.y + (Math.random() - 0.5) * s, base.z + (Math.random() - 0.5) * s);
  }

  return { scene, camera, resize, update, shake };
}
