// Spike Squad screens: a live 3D stage built from the game's own arena and characters (copies in this folder).
// One WebGL canvas, shared by Home, Match found and Result: each page calls stage.attach(hostEl) and stage.show(shot).
// If WebGL fails, stage.ok is false and pages show their still picture instead.
import * as THREE from '../vendor/three.module.js';
import { createCharacter, createBall, MODEL_OPTIONS } from './characters.js';
import { createArena } from './arena.js';

MODEL_OPTIONS.skip = ['wisp']; // no wisp.glb yet: the procedural figure stands in, without a 404
// The hosted artifact cannot serve .glb files from models/, so there the models are uploaded assets.
if (!/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
  Object.assign(MODEL_OPTIONS.urls, {
    ember: '/_blob/bdfae108baf0cfd8464873d315d6f444', glace: '/_blob/94f626073b53da4adf95e4513162373a',
    mirage: '/_blob/76afe74ed1d39bc7ad15844eaa348af6', boulder: '/_blob/f7665d9cfae4cb93786b2186549a2758',
  });
}

let S = null;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function build() {
  const canvas = document.createElement('canvas');
  canvas.className = 'stage3d';
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (e) { return { ok: false }; }
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  const arena = createArena(renderer);
  const { scene, camera } = arena;
  const chars = new Map(); // key -> { c, home: Vector3, ry, hop }
  const ball = createBall();
  scene.add(ball.group || ball.mesh || ball);
  const ballObj = ball.group || ball.mesh || ball;
  ballObj.visible = false;

  const cam = { pos: new THREE.Vector3(0, 3, 15), look: new THREE.Vector3(0, 1.2, 4), fov: 44, from: null, to: null, t0: 0, dur: 0 };
  let host = null, w = 0, h = 0, running = false, last = 0, raf = 0, onFrame = null, lens = { x: 0, y: 0 };

  function size() {
    if (!host) return;
    const r = host.getBoundingClientRect(), fit = (window.app && window.app.fit) || 1;
    const nw = Math.round(r.width / fit), nh = Math.round(r.height / fit);
    if (!nw || !nh || (nw === w && nh === h)) return;
    w = nw; h = nh;
    arena.resize(w, h, { top: 0, bottom: 0 }); // lets the arena place its vignette and stands for this size
    renderer.setSize(w, h, false);
    camera.clearViewOffset();
    placeCam();
  }
  function placeCam() {
    camera.fov = cam.fov; camera.aspect = w / h; camera.updateProjectionMatrix();
    camera.position.copy(cam.pos).add(new THREE.Vector3(lens.x, lens.y, 0));
    camera.lookAt(cam.look);
    camera.updateMatrixWorld(true);
  }
  const ro = new ResizeObserver(size);

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const t = now / 1000, dt = last ? Math.min(0.05, t - last) : 1 / 60;
    last = t;
    // camera glide between shots
    if (cam.to) {
      const k = Math.min(1, (now - cam.t0) / cam.dur), e = 1 - Math.pow(1 - k, 3);
      cam.pos.lerpVectors(cam.from.pos, cam.to.pos, e);
      cam.look.lerpVectors(cam.from.look, cam.to.look, e);
      cam.fov = cam.from.fov + (cam.to.fov - cam.from.fov) * e;
      if (k >= 1) cam.to = null;
    }
    // a slow breathing drift so the scene never sits still
    if (!reduced()) { lens.x = Math.sin(t * 0.21) * 0.25; lens.y = Math.sin(t * 0.17 + 1) * 0.08; }
    arena.update(dt, t); // first: it resets the camera to the game's spot, which placeCam then overrides
    placeCam();
    for (const e of chars.values()) {
      if (e.hop) {
        const k = (now - e.hop.t0) / e.hop.dur;
        if (k >= 1) { e.c.group.position.y = 0; e.hop = null; }
        else if (k > 0) e.c.group.position.y = Math.sin(k * Math.PI) * e.hop.h;
      }
      e.c.update(dt, t);
    }
    onFrame && onFrame(dt, t);
    renderer.render(scene, camera);
  }

  return {
    ok: true, canvas, scene, camera, THREE, ball: ballObj,
    get host() { return host; },
    attach(el) {
      if (host === el) return;
      if (host) ro.unobserve(host);
      host = el; w = h = 0;
      el.prepend(canvas);
      ro.observe(el);
      size();
    },
    start() { if (running) return; running = true; last = 0; raf = requestAnimationFrame(frame); },
    stop() { running = false; cancelAnimationFrame(raf); },
    onFrame(fn) { onFrame = fn; },
    // the cast: [{ key, kind, team: 'player' | 'rival', x, z, ry, mode }]
    cast(list) {
      const keep = new Set(list.map((p) => p.key));
      for (const [k, e] of chars) if (!keep.has(k)) { scene.remove(e.c.group); e.c.group.visible = false; }
      for (const p of list) {
        let e = chars.get(p.key);
        if (!e || e.kind !== p.kind || e.team !== p.team) {
          if (e) scene.remove(e.c.group);
          e = { c: createCharacter(p.kind, p.team), kind: p.kind, team: p.team, hop: null };
          chars.set(p.key, e);
        }
        if (!e.c.group.parent) scene.add(e.c.group);
        e.c.group.visible = true;
        e.c.group.position.set(p.x, 0, p.z);
        e.c.group.rotation.y = p.ry ?? 0;
        e.c.setDim && e.c.setDim(0);
        e.c.setBadge && e.c.setBadge(false);
        e.c.setMode(p.mode || 'idle');
      }
    },
    get(key) { return chars.get(key)?.c; },
    mode(key, m, length) { const e = chars.get(key); if (e) e.c.setMode(m, length); },
    hop(key, h = 0.6, dur = 420, delay = 0) { const e = chars.get(key); if (e && !reduced()) e.hop = { t0: performance.now() + delay, dur, h }; },
    // shot: { pos: [x, y, z], look: [x, y, z], fov }, glide ms (0 = cut)
    shot(s, ms = 0) {
      const to = { pos: new THREE.Vector3(...s.pos), look: new THREE.Vector3(...s.look), fov: s.fov ?? cam.fov };
      if (!ms || reduced()) { cam.pos.copy(to.pos); cam.look.copy(to.look); cam.fov = to.fov; cam.to = null; if (w) placeCam(); return; }
      cam.from = { pos: cam.pos.clone(), look: cam.look.clone(), fov: cam.fov };
      cam.to = to; cam.t0 = performance.now(); cam.dur = ms;
    },
    shake(a) { arena.shake(a); },
  };
}

// One stage for the whole prototype: WebGL contexts are expensive on phones.
export function getStage() {
  if (!S) { S = build(); window.__stage = S; }
  return S;
}
