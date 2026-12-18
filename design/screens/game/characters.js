// Spike Squad — characters, ball and effects.
// COPY for the screens prototype (design/screens). Source of truth: src/characters.js. Only change here: MODEL_OPTIONS.skip.
// Implements the characters section of docs/module-contract.md (v2).
// Each character is ONE skinned mesh: the procedural figure below, or models/<id>.glb when it exists.
// Both are posed by the same solver (class Rig): poses are written once, as body angles plus hand
// targets, so the hands meet the ball at the same place on every body.
// Units: metres. A scale 1 character is 2.0 tall and faces +z.
import * as THREE from '../vendor/three.module.js';

export const KINDS = [
  { id: 'ember',   name: 'Ember',   power: 'Fireball',   accent: 0xff7a1a, speed: 3.4, reach: 0.65, cd: 1, scale: 1.0,
    desc: 'A fast, flat shot. Only someone close can stop it.' },
  { id: 'glace',   name: 'Glace',   power: 'Ice Ball',   accent: 0x7fd8ff, speed: 2.9, reach: 0.65, cd: 1, scale: 1.0,
    desc: 'A slow lob. Whoever returns it is frozen for 3 turns.' },
  { id: 'mirage',  name: 'Mirage',  power: 'Split',      accent: 0xb57bff, speed: 3.1, reach: 0.65, cd: 1, scale: 1.0,
    desc: 'Two balls fly over. Only one is real.' },
  { id: 'boulder', name: 'Boulder', power: 'Quake Slam', accent: 0x9aa3ad, speed: 2.3, reach: 1.15, cd: 2, scale: 1.14,
    desc: 'The shockwave shoves rivals away from the landing spot.' },
  { id: 'wisp',    name: 'Wisp',    power: 'Vanish',     accent: 0x5ff0c8, speed: 3.8, reach: 0.65, cd: 1, scale: 1.0,
    desc: 'The ball disappears in flight and shows up late.' },
];

const KIND_BY_ID = Object.fromEntries(KINDS.map((k) => [k.id, k]));
const TEAM = { player: 0x3b82f6, rival: 0xff5a5f };
const TAU = Math.PI * 2;

// ───────────────────────────────────────────── helpers

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
function M(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  return new THREE.Matrix4().compose(V3(x, y, z), _q.clone().setFromEuler(_e.set(rx, ry, rz)), V3(sx, sy, sz));
}
const mul = (...ms) => ms.reduce((a, b) => new THREE.Matrix4().multiplyMatrices(a, b));
const col = (c) => (c && c.isColor ? c : new THREE.Color(c));
const mix = (a, b, t) => col(a).clone().lerp(col(b), t);
const shade = (c, k) => col(c).clone().multiplyScalar(k);
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (k, dt) => 1 - Math.exp(-k * dt);

// Matrix that puts a +y-up primitive at `pos`, pointing along `dir`, with its local -z (the side a
// tuft bends toward) facing `back` as closely as possible.
function orient(pos, dir, back = V3(0, 0, -1), sx = 1, sy = 1, sz = 1) {
  const Y = dir.clone().normalize();
  let Z = back.clone().addScaledVector(Y, -back.dot(Y));
  if (Z.lengthSq() < 1e-6) Z = V3(1, 0, 0).cross(Y);
  Z.normalize().negate();
  const X = new THREE.Vector3().crossVectors(Y, Z).normalize();
  const m = new THREE.Matrix4().makeBasis(X, Y, Z);
  m.scale(V3(sx, sy, sz));
  m.setPosition(pos);
  return m;
}

let detail = 0.7; // one knob for the detail of every primitive (faces use more, see buildFace)
const seg = (n, min = 6) => Math.max(min, Math.round(n * detail));
const G = {
  sphere: (r, w = 13, h = 9) => new THREE.SphereGeometry(r, seg(w), seg(h, 4)),
  cap: (r, thetaLen, w = 26, h = 10) => new THREE.SphereGeometry(r, seg(w), seg(h, 4), 0, TAU, 0, thetaLen),
  capsule: (r, len, cs = 3, rs = 9) => new THREE.CapsuleGeometry(r, len, Math.min(2, cs), seg(rs)),
  cyl: (rt, rb, h, s = 16, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg(s), 1, open),
  cone: (r, h, s = 12) => new THREE.ConeGeometry(r, h, seg(s), 1),
  torus: (R, t, rs = 5, ts = 18, arc = TAU) => new THREE.TorusGeometry(R, t, seg(rs, 5), seg(ts, 8), arc),
  lathe: (pts, s = 22) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg(s)),
  ico: (r, d) => new THREE.IcosahedronGeometry(r, Math.min(2, d)),
  octa: (r) => new THREE.OctahedronGeometry(r, 0),
  box: (w, h, d) => new THREE.BoxGeometry(w, h, d),
};

// Closed elliptical tube through rings [y, rx, rz = rx, zOffset = 0], listed bottom to top.
// u runs around from the front (0) over the wearer's left, v runs evenly with height.
function tube(rings, n = 12, cap = true) {
  const pos = [], uv = [], idx = [], y0 = rings[0][0], y1 = rings[rings.length - 1][0];
  const R = cap ? [[y0, 0.0005, 0.0005, rings[0][3]], ...rings, [y1, 0.0005, 0.0005, rings[rings.length - 1][3]]] : rings;
  for (const [y, rx, rz = rx, zo = 0] of R) for (let i = 0; i <= n; i++) {
    const a = (i / n) * TAU;
    pos.push(Math.sin(a) * rx, y, Math.cos(a) * rz + zo); uv.push(i / n, (y - y0) / (y1 - y0));
  }
  for (let r = 0; r < R.length - 1; r++) for (let i = 0; i < n; i++) {
    const a = r * (n + 1) + i, b = a + n + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const N = g.attributes.normal, v = new THREE.Vector3(); // close the shading seam at u = 0 / 1
  for (let r = 0; r < R.length; r++) {
    const a = r * (n + 1), b = a + n;
    v.set(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize();
    N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z);
  }
  return g;
}
// Smoothly resample control rings so limbs curve instead of showing corners.
function rings(ctrl, n) {
  const out = [], m = ctrl.length;
  const at = (k, j) => { const r = ctrl[Math.max(0, Math.min(m - 1, k))]; return j === 2 ? (r[2] ?? r[1]) : j === 3 ? (r[3] ?? 0) : r[j]; };
  for (let i = 0; i <= n; i++) {
    const x = (i / n) * (m - 1), k = Math.min(m - 2, Math.floor(x)), t = x - k;
    out.push([0, 1, 2, 3].map((j) => { const a = at(k - 1, j), b = at(k, j), c = at(k + 1, j), d = at(k + 2, j);
      return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - 3 * c + d - a) * t * t * t); }));
  }
  return out;
}

// Tapered, bent strand (hair tuft, flame, hood tip). Base at origin, tip at +y, bends toward -z.
function tuftGeo(len, r, bend = 0.3, seg = 10, flat = 1) {
  const pts = [[0, -r * 0.3], [r * 0.75, 0], [r, len * 0.18], [r * 0.86, len * 0.45], [r * 0.52, len * 0.72], [r * 0.2, len * 0.92], [0, len]];
  const g = G.lathe(pts, seg);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = Math.max(0, p.getY(i) / len);
    p.setZ(i, p.getZ(i) * flat - bend * len * t * t);
  }
  g.computeVertexNormals();
  return g;
}

// ───────────────────────────────────────────── texture atlas (per kind + team)

const ATLAS = 512;
const REG = {
  jersey: [0, 0, 512, 256],
  shorts: [0, 256, 256, 128],
  stone: [256, 256, 128, 128],
  knit: [384, 256, 128, 128],
  hair: [0, 384, 128, 128],
  cloth: [128, 384, 128, 128],
  white: [256, 384, 64, 64],
};
function regionUV(name, u, v) {
  const [x, y, w, h] = REG[name], p = 3;
  return [(x + p + u * (w - 2 * p)) / ATLAS, 1 - (y + p + (1 - v) * (h - 2 * p)) / ATLAS];
}
const WHITE_UV = regionUV('white', 0.5, 0.5);
const NUMBERS = { ember: '9', glace: '4', mirage: '22', boulder: '50', wisp: '7', milo: '11' };

const atlasCache = new Map();
function getAtlas(kindId, team) {
  const key = kindId + '|' + team;
  if (atlasCache.has(key)) return atlasCache.get(key);
  const cv = document.createElement('canvas'); cv.width = cv.height = ATLAS;
  const g = cv.getContext('2d');
  const css = (c) => '#' + col(c).getHexString(THREE.SRGBColorSpace);
  const teamC = col(TEAM[team] ?? TEAM.player);
  const dark = shade(teamC, 0.72), light = mix(teamC, 0xffffff, 0.14);
  const accent = col(KIND_BY_ID[kindId].accent);
  let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = '#fff'; g.fillRect(0, 0, ATLAS, ATLAS);

  // jersey: u = around (0 = front, .5 = back), v = bottom → top
  { const [x, y, w, h] = REG.jersey; g.save(); g.translate(x, y);
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, css(light)); gr.addColorStop(1, css(shade(teamC, 0.9)));
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (const cu of [0.25, 0.75]) { // darker side panels with white piping
      g.fillStyle = css(dark); g.fillRect((cu - 0.075) * w, 0, 0.15 * w, h);
      g.fillStyle = '#ffffff'; g.fillRect((cu - 0.078) * w, 0, 3, h); g.fillRect((cu + 0.075) * w - 3, 0, 3, h);
    }
    g.fillStyle = css(accent); g.fillRect(0, 0, w, h * 0.07); // shoulder yoke stripe in the kind's accent
    g.fillStyle = '#ffffff'; g.fillRect(0, h * 0.07, w, 3);
    g.strokeStyle = '#ffffff'; g.lineWidth = 7; // V-neck trim at the front (u = 0 and u = 1)
    for (const ox of [0, w]) { g.beginPath(); g.moveTo(ox - 0.07 * w, 0); g.lineTo(ox, h * 0.22); g.lineTo(ox + 0.07 * w, 0); g.stroke(); }
    g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(0, h - 10, w, 4); // hem line
    const num = NUMBERS[kindId] || '1';
    const drawNum = (cx, cy, px) => {
      g.save(); g.translate(cx, cy); g.scale(1, 1.55);
      g.font = `900 ${px}px "Arial Black", system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineJoin = 'round'; g.lineWidth = px * 0.14; g.strokeStyle = css(shade(teamC, 0.45)); g.strokeText(num, 0, 0);
      g.fillStyle = '#ffffff'; g.fillText(num, 0, 0); g.restore();
    };
    drawNum(0.5 * w, 0.42 * h, 86);   // back
    drawNum(0.08 * w, 0.36 * h, 30);  // small front number, wearer's left chest
    for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},.05)`; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
    g.restore(); }

  // shorts: dark team shade, white side stripes, waistband
  { const [x, y, w, h] = REG.shorts; g.save(); g.translate(x, y);
    g.fillStyle = css(shade(teamC, 0.55)); g.fillRect(0, 0, w, h);
    g.fillStyle = css(shade(teamC, 0.4)); g.fillRect(0, 0, w, h * 0.16);
    g.fillStyle = '#ffffff'; for (const cu of [0.25, 0.75]) g.fillRect((cu - 0.02) * w, 0, 0.04 * w, h);
    g.fillStyle = css(accent); for (const cu of [0.25, 0.75]) g.fillRect((cu - 0.006) * w, 0, 0.012 * w, h);
    for (let i = 0; i < 400; i++) { g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
    g.restore(); }

  // stone: mottled grey with cracks (multiplied by vertex colour)
  { const [x, y, w, h] = REG.stone; g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip();
    g.fillStyle = '#d6d6d6'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) { const v = 170 + rnd() * 85 | 0; g.fillStyle = `rgba(${v},${v},${v},.35)`; g.beginPath(); g.arc(rnd() * w, rnd() * h, 4 + rnd() * 14, 0, TAU); g.fill(); }
    for (let c = 0; c < 7; c++) {
      let px = rnd() * w, py = rnd() * h; const pts = [[px, py]];
      for (let s = 0; s < 6; s++) { px += (rnd() - 0.5) * 34; py += (rnd() - 0.5) * 34; pts.push([px, py]); }
      for (const [lw, st, off] of [[3, 'rgba(255,255,255,.55)', 1.5], [2, 'rgba(40,40,44,.85)', 0]]) {
        g.lineWidth = lw; g.strokeStyle = st; g.beginPath();
        pts.forEach(([a, b], i) => (i ? g.lineTo(a + off, b + off) : g.moveTo(a + off, b + off))); g.stroke();
      }
    }
    g.restore(); }

  // knit: vertical ribs with chevron stitches
  { const [x, y, w, h] = REG.knit; g.save(); g.translate(x, y);
    g.fillStyle = '#e4e4e4'; g.fillRect(0, 0, w, h);
    const ribs = 16, cw = w / ribs;
    for (let i = 0; i < ribs; i++) {
      g.fillStyle = i % 2 ? '#cfcfcf' : '#f2f2f2'; g.fillRect(i * cw, 0, cw, h);
      g.strokeStyle = 'rgba(0,0,0,.12)'; g.lineWidth = 1.2;
      for (let r = 0; r < h; r += 6) { g.beginPath(); g.moveTo(i * cw + 1, r); g.lineTo(i * cw + cw / 2, r + 4); g.lineTo(i * cw + cw - 1, r); g.stroke(); }
    }
    g.restore(); }

  // hair: streaks along the strand
  { const [x, y, w, h] = REG.hair; g.save(); g.translate(x, y);
    g.fillStyle = '#e0e0e0'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) { const v = 150 + rnd() * 105 | 0; g.fillStyle = `rgba(${v},${v},${v},.5)`; g.fillRect(rnd() * w, 0, 1 + rnd() * 2.5, h); }
    const gr = g.createLinearGradient(0, h, 0, 0); gr.addColorStop(0, 'rgba(0,0,0,.18)'); gr.addColorStop(0.4, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(255,255,255,.12)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.restore(); }

  // cloth: soft weave
  { const [x, y, w, h] = REG.cloth; g.save(); g.translate(x, y);
    g.fillStyle = '#ececec'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,.06)'; for (let i = 0; i < w; i += 4) g.fillRect(i, 0, 1, h);
    g.fillStyle = 'rgba(255,255,255,.18)'; for (let j = 0; j < h; j += 4) g.fillRect(0, j, w, 1);
    g.restore(); }

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  atlasCache.set(key, tex);
  return tex;
}

// ───────────────────────────────────────────── geometry builder

// Material channels per vertex: [roughness, metalness, skin-warmth]
const MAT = {
  skin: [0.55, 0, 1], cloth: [0.82, 0, 0], hair: [0.48, 0, 0], stone: [0.92, 0, 0], metal: [0.3, 0.85, 0],
  eye: [0.08, 0, 0], shoe: [0.5, 0, 0], crystal: [0.12, 0.2, 0], gloss: [0.32, 0, 0], leather: [0.6, 0, 0],
};

// Merges primitives into one indexed geometry with colour, atlas uv, material channels and skin
// weights: rigid on `bone`, or blended over a joint with o.skin(p) -> [boneA, boneB, weightB]. build({ ao: true }) bakes ambient occlusion.
// A colour to be multiplied by the team colour later, so that both teams share one baked body.
const teamShade = (k = 1) => Object.assign(new THREE.Color(k, k, k), { team: true });

class Builder {
  constructor() {
    this.team = [];
    this.pos = []; this.nor = []; this.col = []; this.uv = []; this.si = []; this.sw = []; this.mat = []; this.idx = [];
    this.pid = []; this.pieces = []; this.n = 0;
  }
  add(geo, color, bone, mtx, o = {}) {
    let g;
    if (o.facet) { g = geo.index ? geo.toNonIndexed() : geo.clone(); g.deleteAttribute('normal'); g.computeVertexNormals(); }
    else g = geo.clone();
    if (o.warp) o.warp(g);
    const p0 = g.attributes.position;
    // colours / glow may be computed from the local (pre-transform) position
    const lv = new THREE.Vector3(), c = new THREE.Color();
    const fixed = typeof color === 'function' ? null : col(color);
    const cols = new Float32Array(p0.count * 3), glows = new Float32Array(p0.count);
    let team = !!fixed?.team;
    const paint = (v) => { const q = fixed || col(color(v)); team = !!q.team; return c.copy(q); };
    if (o.local) {
      for (let i = 0; i < p0.count; i++) {
        lv.fromBufferAttribute(p0, i);
        paint(lv); cols.set([c.r, c.g, c.b], i * 3);
        glows[i] = o.glowFn ? o.glowFn(lv) : (o.glow || 0);
      }
    }
    if (mtx) g.applyMatrix4(mtx);
    const p1 = this.map ? g.attributes.position.clone() : null; // colour functions see gear space
    if (this.map) g.applyMatrix4(this.map(bone));
    const p = g.attributes.position, nn = g.attributes.normal, uv = g.attributes.uv;
    const base = this.n, id = this.pieces.length;
    const mt = MAT[o.mat || 'cloth'];
    for (let i = 0; i < p.count; i++) {
      lv.fromBufferAttribute(p, i);
      if (p1) lv.fromBufferAttribute(p1, i);
      if (!o.local) { paint(lv); cols.set([c.r, c.g, c.b], i * 3); glows[i] = o.glowFn ? o.glowFn(lv) : (o.glow || 0); }
      let r = cols[i * 3], gg = cols[i * 3 + 1], b = cols[i * 3 + 2];
      if (o.jitter) { const tri = o.facet ? Math.floor(i / 3) : i; const k = 1 - o.jitter + 2 * o.jitter * hash(tri * 1.7 + base); r *= k; gg *= k; b *= k; }
      if (p1) lv.fromBufferAttribute(p, i);
      this.pos.push(lv.x, lv.y, lv.z);
      this.nor.push(nn.getX(i), nn.getY(i), nn.getZ(i));
      this.col.push(r, gg, b); this.team.push(team ? 1 : 0);
      if (o.tex && uv) { const [U, V] = regionUV(o.tex, uv.getX(i), uv.getY(i)); this.uv.push(U, V); }
      else this.uv.push(WHITE_UV[0], WHITE_UV[1]);
      if (o.skin) { const [b0, b1, w] = o.skin(lv); this.si.push(b0, b1, 0, 0); this.sw.push(1 - w, w, 0, 0); }
      else { this.si.push(bone, 0, 0, 0); this.sw.push(1, 0, 0, 0); }
      this.mat.push(glows[i], mt[0], mt[1], mt[2]);
      this.pid.push(id);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.idx.push(base + g.index.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    g.computeBoundingSphere();
    const rad = g.boundingSphere.radius;
    this.pieces.push({ id, start: base, n: p.count, radius: rad, occ: o.occ ?? rad >= 0.035 });
    this.n += p.count;
    g.dispose(); if (g !== geo) geo.dispose();
    return this;
  }
  bakeAO() {
    const P = this.pos, N = this.nor, C = this.col, cell = 0.2, grid = new Map();
    const key = (x, y, z) => (x + 64) * 16384 + (y + 64) * 128 + (z + 64);
    for (const pc of this.pieces) {
      if (!pc.occ) continue;
      const r = Math.min(0.08, Math.max(0.022, pc.radius * 0.4));
      const k = Math.min(pc.n, Math.max(4, Math.round(pc.radius * 110)));
      for (let s = 0; s < k; s++) {
        const i = pc.start + Math.floor(((s + 0.5) * pc.n) / k);
        const o = { x: P[i * 3] - N[i * 3] * r * 0.9, y: P[i * 3 + 1] - N[i * 3 + 1] * r * 0.9, z: P[i * 3 + 2] - N[i * 3 + 2] * r * 0.9, r2: r * r, p: pc.id };
        const kk = key(Math.floor(o.x / cell), Math.floor(o.y / cell), Math.floor(o.z / cell));
        let l = grid.get(kk); if (!l) grid.set(kk, (l = [])); l.push(o);
      }
    }
    const tint = [0.36, 0.33, 0.5], A = new Float32Array(this.n);
    for (let i = 0; i < this.n; i++) {
      const px = P[i * 3], py = P[i * 3 + 1], pz = P[i * 3 + 2], nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2];
      const cx = Math.floor(px / cell), cy = Math.floor(py / cell), cz = Math.floor(pz / cell), pid = this.pid[i];
      let sum = 0;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
        const l = grid.get(key(cx + dx, cy + dy, cz + dz)); if (!l) continue;
        for (const o of l) {
          if (o.p === pid) continue;
          const ox = o.x - px, oy = o.y - py, oz = o.z - pz, d2 = ox * ox + oy * oy + oz * oz;
          if (d2 > 0.04 || d2 > o.r2 * 30) continue;
          const d = Math.sqrt(d2) + 1e-5, cs = (ox * nx + oy * ny + oz * nz) / d;
          if (cs <= 0) continue;
          sum += (o.r2 / Math.max(d2, o.r2 * 0.7)) * cs;
        }
      }
      let ao = 1 - Math.min(0.72, sum * 0.5);
      ao *= 0.72 + 0.28 * smooth(0.0, 0.13, py);          // contact darkening near the ground
      ao *= 0.9 + 0.1 * smooth(-0.6, 0.6, ny);             // undersides a touch darker
      A[i] = ao;
    }
    // occluders are sparse, so smooth the result over the surface
    const I = this.idx, sum = new Float32Array(this.n), cnt = new Float32Array(this.n);
    for (let pass = 0; pass < 4; pass++) {
      sum.set(A); cnt.fill(1);
      for (let k = 0; k < I.length; k += 3) { const a = I[k], b = I[k + 1], c = I[k + 2], m = A[a] + A[b] + A[c]; sum[a] += m; sum[b] += m; sum[c] += m; cnt[a] += 3; cnt[b] += 3; cnt[c] += 3; }
      for (let i = 0; i < this.n; i++) A[i] = sum[i] / cnt[i];
    }
    for (let i = 0; i < this.n; i++) for (let ch = 0; ch < 3; ch++) C[i * 3 + ch] *= tint[ch] + (1 - tint[ch]) * A[i];
  }
  build(opts = {}) {
    if (opts.ao) this.bakeAO();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setAttribute('aMat', new THREE.Float32BufferAttribute(this.mat, 4));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return opts.shadow ? addShadowLod(g, opts.shadow) : g;
  }
}

// ───────────────────────────────────────── character design

// Bones (indices into the skeleton). x1..x4 are per-kind secondary-motion bones.
const B = { root: 0, hips: 1, chest: 2, head: 3, uaL: 4, faL: 5, haL: 6, uaR: 7, faR: 8, haR: 9,
  thL: 10, shL: 11, ftL: 12, thR: 13, shR: 14, ftR: 15, x1: 16, x2: 17, x3: 18, x4: 19 };
// Body joints in metres (scale 1). x is the wearer's left; body width multiplies x.
const J = { hips: 0.96, waist: 1.05, shoulder: 1.36, shX: 0.222, elbow: 1.07, wrist: 0.8, palm: 0.715, neck: 1.475, hip: 0.93, hipX: 0.105, knee: 0.5, ankle: 0.09 };
// Heads and kind-specific gear are modelled in their own compact space (head centre HC, shoulder at
// ARM.shoulder) and moved onto the body by gearMap.
const HC = V3(0, 1.21, 0.0);            // head centre (model space, before kind scale)
const HR = V3(0.265, 0.25, 0.255);       // head radii
const ARM = { shoulder: 0.85 };
const HEAD_S = [0.8, 0.93, 0.87];
const gearCache = new Map();
function gearMap(bw) {
  if (gearCache.has(bw)) return gearCache.get(bw);
  const at = (ox, oy, nx, ny, sx, sy = sx, sz = sx) => mul(M(nx, ny, 0), M(0, 0, 0, 0, 0, 0, sx, sy, sz), M(-ox, -oy, 0));
  const head = at(0, 0.96, 0, J.neck, ...HEAD_S), chest = at(0, 0.9, 0, 1.415, 0.84, 0.95, 0.76);
  const m = { [B.head]: head, [B.chest]: chest };
  for (const [s, ua, ha, ft] of [[1, B.uaL, B.haL, B.ftL], [-1, B.uaR, B.haR, B.ftR]]) {
    m[ua] = at(0.245 * s * bw, 0.85, J.shX * s * bw, J.shoulder, 0.9);
    m[ha] = m[ha - 1] = at(0.257 * s * bw, 0.465, J.shX * s * bw, J.palm, 0.92);
    m[ft] = at(0.1 * s * bw, 0, J.hipX * s * bw, 0, 0.98);
  }
  gearCache.set(bw, m);
  return m;
}

const WHITE = 0xf5f6fa;
const INK = 0x1a1c28;
const MOUTH = 0x5a1d24;

const DEFS = {
  ember: {
    skin: 0xf2b48c, hair: 0xd8421a, iris: 0xd9821f, bw: 1.0, limb: 1.0, eye: 1.0,
    head: { jaw: 0.86, crown: 1.0, chin: 0.035, w: 1.0 },
    lid: 0.95, lidTilt: 0.2, brow: { tilt: 0.34, y: 0.09, thick: 1.15, lift: [0, 0] }, mouth: 'grin',
    shoe: 0xff6a12, sole: 0x2a2a33, sock: WHITE, pad: 0x2d2d36, band: 0xff7a1a, glove: 0x3b2c27,
    extras: [{ name: 'x1', parent: 'head', at: [0, 1.4, -0.02], type: 'flame' }],
  },
  glace: {
    skin: 0xfde3d3, hair: 0xe4eef8, iris: 0x56b4e9, bw: 1.0, limb: 0.97, eye: 0.98,
    head: { jaw: 0.9, crown: 1.02, chin: 0.02, w: 0.98 },
    lid: 1.32, lidTilt: -0.05, brow: { tilt: -0.04, y: 0.1, thick: 0.8, lift: [0, 0] }, mouth: 'smile',
    shoe: 0xeaf6ff, sole: 0x7fd8ff, sock: 0xdff3ff, pad: 0x7fd8ff, band: 0x7fd8ff, glove: null,
    extras: [{ name: 'x1', parent: 'head', at: [0, 1.5, -0.08], type: 'bounce' }],
  },
  mirage: {
    skin: 0xc98d68, hair: 0x5a2bb5, iris: 0x9b5bff, bw: 1.0, limb: 0.97, eye: 1.0,
    head: { jaw: 0.8, crown: 1.03, chin: 0.045, w: 0.97 },
    lid: 1.05, lidTilt: 0.05, brow: { tilt: 0.1, y: 0.095, thick: 0.9, lift: [0.035, -0.01] }, mouth: 'smirk',
    shoe: 0x7a3be6, sole: 0xf5f0ff, sock: WHITE, pad: 0x7a3be6, band: 0xb57bff, glove: null,
    extras: [
      { name: 'x1', parent: 'head', at: [0.2, 1.3, -0.12], type: 'tail', sign: 1 },
      { name: 'x2', parent: 'x1', at: [0.24, 1.13, -0.17], type: 'tail', sign: 1, ph: 0.7 },
      { name: 'x3', parent: 'head', at: [-0.2, 1.3, -0.12], type: 'tail', sign: 1, ph: 1.3 },
      { name: 'x4', parent: 'x3', at: [-0.24, 1.13, -0.17], type: 'tail', sign: 1, ph: 2.0 },
    ],
  },
  boulder: {
    skin: 0x7b4a32, hair: 0x2a1d18, iris: 0x6b4426, bw: 1.22, limb: 1.25, eye: 0.86,
    head: { jaw: 1.06, crown: 0.96, chin: 0.015, w: 1.05 },
    lid: 1.3, lidTilt: 0.3, brow: { tilt: 0.28, y: 0.075, thick: 1.7, lift: [0, 0] }, mouth: 'stern',
    shoe: 0x5a3f2c, sole: 0x3a3f46, sock: 0x6c737c, pad: 0x8f98a2, band: 0x6b737d, glove: 0x8f98a2,
    extras: [],
  },
  wisp: {
    skin: 0xf7dac6, hair: 0x2a8f7a, iris: 0x22c49a, bw: 0.96, limb: 0.95, eye: 1.12, float: 0.09,
    head: { jaw: 0.94, crown: 1.0, chin: 0.02, w: 1.0 },
    lid: 0.55, lidTilt: -0.12, brow: { tilt: -0.22, y: 0.11, thick: 0.75, lift: [0.01, 0.01] }, mouth: 'o',
    shoe: 0x3fd6ad, sole: 0xe8fff8, sock: 0xe8fff8, pad: 0x3fd6ad, band: 0x5ff0c8, glove: 0x5ff0c8,
    extras: [
      { name: 'x1', parent: 'head', at: [0, 1.36, -0.25], type: 'tail', sign: -1 },
      { name: 'x2', parent: 'chest', at: [0, 0.9, -0.15], type: 'tail', sign: 1, ph: 0.4 },
      { name: 'x3', parent: 'x2', at: [0, 0.72, -0.24], type: 'tail', sign: 1, ph: 0.9 },
      { name: 'x4', parent: 'x3', at: [0, 0.54, -0.33], type: 'tail', sign: 1, ph: 1.5 },
    ],
  },
};

DEFS.milo = {
  skin: 0xe2a57c, hair: 0x4a2c1a, iris: 0x6a4a2a, bw: 1.03, limb: 1.03, eye: 0.94,
  head: { jaw: 0.86, crown: 1.0, chin: 0.03, w: 0.99 },
  lid: 0.98, lidTilt: 0.02, brow: { tilt: 0.03, y: 0.098, thick: 1.05, lift: [0.004, 0.004] }, mouth: 'grin',
  shoe: 0xffffff, sole: 0xffc93c, sock: WHITE, pad: 0x1f2638, band: 0xffc93c, glove: null,
  extras: [],
};

// point on the head ellipsoid: theta from the top, phi around (0 = front, +pi/2 = wearer's left)
function surf(theta, phi, grow = 1) {
  const d = V3(Math.sin(theta) * Math.sin(phi), Math.cos(theta), Math.sin(theta) * Math.cos(phi));
  return V3(HC.x + d.x * HR.x * grow, HC.y + d.y * HR.y * grow, HC.z + d.z * HR.z * grow);
}
function surfNormal(theta, phi) {
  return V3(Math.sin(theta) * Math.sin(phi) / HR.x, Math.cos(theta) / HR.y, Math.sin(theta) * Math.cos(phi) / HR.z).normalize();
}
// z of the head's front surface at (x, y)
function faceZ(x, y) {
  const a = 1 - (x / HR.x) ** 2 - ((y - HC.y) / HR.y) ** 2;
  return HC.z + HR.z * Math.sqrt(Math.max(0.02, a));
}

function headWarp(h) {
  return (g) => {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      if (y < 0) { const t = -y; x *= lerp(1, h.jaw - 0.14, Math.pow(t, 1.5)); z *= lerp(1, 0.94, t); y -= h.chin * Math.max(0, z) * t * 2; z += h.chin * t * t * 0.6; }
      else { x *= lerp(1, h.crown, y); }
      x *= h.w;
      p.setXYZ(i, x, y, z);
    }
    g.computeVertexNormals();
  };
}

// ── shared body in metres: legs, shorts, jersey, arms, hands, neck, then the head in gear space
function buildBody(b, d, kind) {
  const bw = d.bw, lw = d.limb;
  const two = kind.id === 'mirage';
  const side = (s, a, bb) => (two && s < 0 ? bb : a);
  const bend = (lo, hi, y, r) => (p) => [hi, lo, 1 - smooth(y - r, y + r, p.y)]; // blend over a joint
  const scaled = (list, k, kz = k) => list.map(([y, rx, rz, zo]) => [y, rx * k, (rz ?? rx) * kz, zo ?? 0]);

  for (const s of [1, -1]) {
    const [th, sh, ft] = s > 0 ? [B.thL, B.shL, B.ftL] : [B.thR, B.shR, B.ftR];
    const x = J.hipX * s * bw, at = M(x, 0, 0), knee = bend(sh, th, J.knee, 0.05);
    const ankle = bend(ft, sh, J.ankle + 0.03, 0.03);
    b.add(tube(rings(scaled([[0.27, 0.048, 0.05, -0.008], [0.36, 0.054, 0.059, -0.014], [0.44, 0.048, 0.05, -0.004], [0.5, 0.05, 0.053, 0.002], [0.58, 0.056, 0.058, 0.002], [0.7, 0.07, 0.072, 0.004], [0.84, 0.084, 0.086]], lw), 12), 12), d.skin, th, at, { mat: 'skin', skin: knee });
    // shorts leg: loose, slightly flared, white hem
    const hip = (p) => [th, B.hips, smooth(0.8, 0.95, p.y) * 0.55];
    b.add(tube(scaled([[0.645, 0.1, 0.104], [0.66, 0.101, 0.106], [0.76, 0.099, 0.105], [0.85, 0.095, 0.106], [0.92, 0.072, 0.095]], Math.min(1.12, lw)), 14, false), 0xffffff, th, at, { tex: 'shorts', mat: 'cloth', skin: hip });
    b.add(G.torus(0.101 * Math.min(1.12, lw), 0.007, 5, 20), WHITE, th, M(x, 0.65, 0, Math.PI / 2, 0, 0, 1, 1.04, 1), { mat: 'cloth', occ: false });
    b.add(tube(scaled([[0.635, 0.075], [0.665, 0.098]], Math.min(1.12, lw)), 12, false), INK, th, at, { mat: 'cloth', occ: false });
    // knee pad
    b.add(tube(scaled([[0.435, 0.053, 0.057, 0.0], [0.445, 0.058, 0.064, 0.004], [0.5, 0.061, 0.072, 0.008], [0.555, 0.063, 0.068, 0.004], [0.565, 0.058, 0.061, 0.002]], lw), 12, false), side(s, d.pad, WHITE), sh, at, { mat: 'cloth', tex: 'cloth', skin: knee });
    b.add(G.sphere(1, 12, 9), mix(side(s, d.pad, WHITE), 0xffffff, 0.12), sh, M(x, 0.495, 0.055 * lw, 0, 0, 0, 0.042 * lw, 0.05, 0.026), { mat: 'gloss', skin: knee });
    // sock with two team stripes
    b.add(tube(rings(scaled([[0.1, 0.041, 0.045], [0.16, 0.041, 0.044], [0.25, 0.05, 0.053, -0.009], [0.315, 0.055, 0.06, -0.012]], lw), 13), 12, false),
      (p) => ((p.y > 0.285 && p.y < 0.302) || (p.y > 0.25 && p.y < 0.267) ? teamShade() : col(d.sock)), sh, at, { tex: 'knit', mat: 'cloth', skin: ankle });
    // court shoe: sole, upper, toe, side stripe, laces, heel
    const shoe = side(s, d.shoe, WHITE), k = kind.id === 'boulder' ? 1.15 : 1, S = (y, z, rx, ry, rz, pitch = 0) => M(x, y * k, z * k, pitch, 0, 0, rx * k, ry * k, rz * k);
    b.add(G.sphere(1, 18, 8), d.sole, ft, S(0.026, 0.042, 0.056, 0.027, 0.142), { mat: 'leather' });
    b.add(G.sphere(1, 18, 12), shoe, ft, S(0.058, 0.034, 0.051, 0.052, 0.126, 0.1), { mat: 'shoe' });
    b.add(tube([[0.05, 0.046, 0.054, -0.014], [0.1, 0.045, 0.05, -0.012], [0.125, 0.047, 0.052, -0.012]].map(([y, a, c, z]) => [y * k, a * k, c * k, z * k]), 12, false), shade(shoe, 0.88), ft, at, { mat: 'shoe' });
    b.add(G.sphere(1, 12, 8), mix(shoe, 0xffffff, 0.35), ft, S(0.045, 0.125, 0.043, 0.034, 0.046), { mat: 'shoe', occ: false });
    for (const e of [1, -1]) b.add(G.sphere(1, 8, 5), mix(d.sole, 0xffffff, 0.2), ft, M(x + 0.047 * e * k, 0.062 * k, 0.03 * k, 0.5, 0, 0, 0.007 * k, 0.034 * k, 0.014 * k), { mat: 'shoe', occ: false });
    for (const zz of [0.058, 0.08, 0.1]) b.add(G.capsule(0.005, 0.042, 2, 6), WHITE, ft, M(x, (0.126 - (zz - 0.04) * 0.45) * k, zz * k, 0, 0, Math.PI / 2), { mat: 'cloth', occ: false });
  }

  // hips (shorts) and waistband
  b.add(tube(scaled([[0.83, 0.05, 0.07], [0.87, 0.15, 0.108], [0.92, 0.18, 0.12], [1.0, 0.172, 0.12], [1.06, 0.15, 0.108]], bw, Math.sqrt(bw)), 20), 0xffffff, B.hips, null, { tex: 'shorts', mat: 'cloth' });
  // jersey: broad shoulders, narrow waist, loose hem. Bends softly between hips and chest.
  const spine = (p) => [B.hips, B.chest, smooth(0.96, 1.16, p.y)];
  b.add(tube(rings(scaled([[0.985, 0.178, 0.13], [1.04, 0.164, 0.122], [1.12, 0.163, 0.12, 0.002], [1.2, 0.178, 0.128, 0.006], [1.28, 0.194, 0.134, 0.006], [1.35, 0.2, 0.12], [1.405, 0.165, 0.098, -0.004], [1.445, 0.078, 0.076, -0.004]], bw, Math.sqrt(bw)), 15), 24, false), 0xffffff, B.chest, null, { tex: 'jersey', mat: 'cloth', skin: spine });
  b.add(tube(scaled([[0.975, 0.14, 0.1], [0.99, 0.176, 0.128]], bw, Math.sqrt(bw)), 18, false), INK, B.hips, null, { mat: 'cloth', occ: false });
  // collar and neck
  b.add(new THREE.TorusGeometry(0.074, 0.012, 7, 28), two ? 0xf5f0ff : WHITE, B.chest, M(0, 1.443, -0.002, Math.PI / 2 + 0.16, 0, 0, Math.min(1.2, bw), 1, 1), { mat: 'cloth', occ: false });
  b.add(tube(scaled([[1.4, 0.062], [1.45, 0.054], [1.53, 0.053]], Math.min(1.25, bw * 1.02)), 12), d.skin, B.chest, M(0, 0, -0.008), { mat: 'skin', skin: (p) => [B.chest, B.head, smooth(1.44, 1.53, p.y) * 0.7] });

  // arms: deltoid to wrist as one skinned tube, sleeve, wristband, then a real hand
  for (const s of [1, -1]) {
    const [ua, fa, ha] = s > 0 ? [B.uaL, B.faL, B.haL] : [B.uaR, B.faR, B.haR];
    const x = J.shX * s * bw, at = M(x, 0, 0), elbow = bend(fa, ua, J.elbow, 0.045);
    b.add(tube(rings(scaled([[0.775, 0.026, 0.031], [0.83, 0.028, 0.033], [0.93, 0.038, 0.041], [1.01, 0.042, 0.044], [1.07, 0.038, 0.04], [1.14, 0.043, 0.046], [1.23, 0.049, 0.053], [1.33, 0.052, 0.056]], lw), 13), 12), d.skin, ua, at, { mat: 'skin', skin: elbow });
    const sleeve = two ? (s > 0 ? 0x7a3be6 : 0xf5f0ff) : null, k = Math.min(1.15, lw);
    b.add(tube(rings(scaled([[1.195, 0.063, 0.068], [1.23, 0.0625, 0.068], [1.29, 0.063, 0.069], [1.345, 0.062, 0.068], [1.385, 0.052, 0.058], [1.415, 0.026, 0.034]], k), 9), 14), sleeve ?? teamShade(), ua, at,
      { mat: 'cloth', skin: (p) => [ua, B.chest, smooth(1.33, 1.42, p.y) * 0.6] });
    b.add(tube(scaled([[1.188, 0.0625, 0.0675], [1.191, 0.0655, 0.0705], [1.207, 0.0655, 0.0705], [1.21, 0.063, 0.068]], k), 14, false), two ? (s > 0 ? 0xf5f0ff : 0x7a3be6) : WHITE, ua, at, { mat: 'cloth', occ: false });
    if (!d.noBand) b.add(tube(scaled([[0.8, 0.032, 0.037], [0.808, 0.036, 0.041], [0.845, 0.037, 0.042], [0.853, 0.034, 0.038]], lw), 12, false), side(s, d.band, WHITE), fa, at, { mat: 'cloth', tex: 'knit' });
    // hand: palm faces the body, fingers down, thumb forward
    const hand = d.glove ?? d.skin, hm = d.glove ? (kind.id === 'boulder' ? 'stone' : 'leather') : 'skin', q = lw * 1.12;
    const H = (dx, y, z, ...r) => M(x + dx * s * q, J.wrist + (y - J.wrist) * q, z * q, ...r);
    b.add(G.sphere(1, 12, 9), hand, ha, H(0, 0.742, 0.002, 0, 0, 0, 0.021 * q, 0.052 * q, 0.043 * q), { mat: hm });
    [[0.031, 0.05], [0.011, 0.058], [-0.01, 0.054], [-0.03, 0.042]].forEach(([z, l], i) =>
      b.add(new THREE.CapsuleGeometry(0.0115 * q, l * q, 3, 7), hand, ha, H(-0.004, 0.695 - l * 0.35, z * 1.1, -0.1 * (z / 0.03), 0, -0.14 * s), { mat: hm, occ: i === 1 }));
    b.add(new THREE.CapsuleGeometry(0.0135 * q, 0.036 * q, 3, 7), hand, ha, H(-0.012, 0.738, 0.05, -0.75, 0, -0.2 * s), { mat: hm });
  }

  // head
  b.map = (bone) => gearMap(bw)[bone];
  b.add(G.sphere(1, 40, 28), d.skin, B.head, M(HC.x, HC.y, HC.z, 0, 0, 0, HR.x, HR.y, HR.z), { mat: 'skin', warp: headWarp(d.head) });
  if (!d.noEars) for (const s of [1, -1]) {
    const ex = HR.x * d.head.w * 0.97 * s;
    b.add(G.sphere(1, 11, 8), d.skin, B.head, M(ex, HC.y - 0.03, -0.01, 0, 0.3 * s, 0, 0.026, 0.056, 0.042), { mat: 'skin' });
    b.add(G.sphere(1, 8, 6), shade(d.skin, 0.8), B.head, M(ex + 0.012 * s, HC.y - 0.03, 0.002, 0, 0.3 * s, 0, 0.014, 0.034, 0.024), { mat: 'skin', occ: false });
  }
  buildFace(b, d, kind);
  b.map = null;
}

function buildFace(b, d, kind) {
  detail = 1.15;
  const e = d.eye, ey = HC.y - 0.015;
  for (const s of [1, -1]) {
    const ex = 0.096 * s * d.head.w;
    const fr = mul(M(ex, ey, faceZ(ex, ey) - 0.02), M(0, 0, 0, 0, 0.36 * s, 0));
    const L = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => mul(fr, M(x, y, z, rx, ry, rz, sx, sy, sz));
    b.add(G.sphere(1, 11, 8), 0xfbfbff, B.head, L(0, 0, 0, 0, 0, 0, 0.05 * e, 0.06 * e, 0.03), { mat: 'eye', occ: false });
    b.add(G.sphere(1, 9, 6), (p) => mix(d.iris, 0x000000, 0.35).lerp(col(d.iris), 0.6), B.head, L(0.003 * s, -0.004, 0.022, 0, 0, 0, 0.033 * e, 0.039 * e, 0.012), { mat: 'eye', occ: false });
    b.add(G.sphere(1, 8, 4), mix(d.iris, 0xffffff, 0.35), B.head, L(0.003 * s, -0.018 * e, 0.028, 0, 0, 0, 0.022 * e, 0.012 * e, 0.007), { mat: 'eye', occ: false });
    b.add(G.sphere(1, 8, 4), INK, B.head, L(0.003 * s, -0.003, 0.031, 0, 0, 0, 0.017 * e, 0.021 * e, 0.006), { mat: 'eye', occ: false });
    b.add(G.sphere(0.0095 * e, 6, 4), 0xffffff, B.head, L(0.013 * e, 0.016 * e, 0.037), { mat: 'eye', glow: 1, occ: false });
    b.add(G.sphere(0.005 * e, 6, 4), 0xffffff, B.head, L(-0.008 * e, -0.017 * e, 0.035), { mat: 'eye', glow: 1, occ: false });
    // upper lash line + lid; lid tilt gives attitude
    const tilt = d.lidTilt * s;
    b.add(G.cap(1, d.lid + 0.22, 14, 6), INK, B.head, L(0, 0, 0, 0, 0, tilt, 0.054 * e, 0.064 * e, 0.034), { mat: 'gloss', occ: false });
    b.add(G.cap(1, d.lid, 14, 6), shade(d.skin, 0.93), B.head, L(0, 0, 0.0, 0, 0, tilt, 0.058 * e, 0.068 * e, 0.038), { mat: 'skin', occ: false });
    // brow
    const br = d.brow, by = ey + br.y * e + (s > 0 ? br.lift[0] : br.lift[1]);
    const bx = 0.1 * s * d.head.w;
    b.add(G.capsule(0.013 * br.thick, 0.05, 3, 8), shade(d.hair, 0.85), B.head,
      mul(M(bx, by, faceZ(bx, by) + 0.004), M(0, 0, 0, 0, 0.4 * s, 0), M(0, 0, 0, 0, 0, Math.PI / 2 + br.tilt * s, 1, 1, 0.55)), { mat: 'hair', occ: false });
  }
  // nose
  const ny = HC.y - 0.06;
  b.add(G.sphere(1, 12, 9), mix(d.skin, 0xff8a70, 0.08), B.head, M(0, ny + 0.004, faceZ(0, ny) - 0.006, -0.25, 0, 0, 0.026, 0.032, 0.026), { mat: 'skin', occ: false });
  // mouth
  const my = HC.y - 0.118, mz = faceZ(0, my) + 0.001;
  switch (d.mouth) {
    case 'grin':
      b.add(new THREE.SphereGeometry(1, 20, 10, 0, TAU, Math.PI / 2, Math.PI / 2), MOUTH, B.head, M(0, my + 0.012, mz - 0.006, -0.15, 0, 0, 0.052, 0.04, 0.016), { mat: 'gloss', occ: false });
      b.add(G.sphere(1, 11, 4), WHITE, B.head, M(0, my + 0.004, mz + 0.004, -0.15, 0, 0, 0.042, 0.01, 0.01), { mat: 'gloss', occ: false });
      b.add(G.sphere(1, 9, 4), 0xe0636e, B.head, M(0, my - 0.016, mz + 0.0, -0.15, 0, 0, 0.026, 0.01, 0.008), { mat: 'gloss', occ: false });
      break;
    case 'smile':
      b.add(G.torus(0.034, 0.0055, 4, 12, 1.9), MOUTH, B.head, M(0, my + 0.03, mz, 0, 0, -Math.PI / 2 - 0.95), { mat: 'gloss', occ: false });
      break;
    case 'smirk':
      b.add(G.torus(0.04, 0.0058, 4, 12, 1.5), MOUTH, B.head, M(0.012, my + 0.034, mz, 0, 0, -Math.PI / 2 - 0.75 + 0.4), { mat: 'gloss', occ: false });
      break;
    case 'stern':
      b.add(G.torus(0.09, 0.0075, 4, 12, 0.6), MOUTH, B.head, M(0, my - 0.084, mz - 0.004, 0, 0, Math.PI / 2 - 0.3), { mat: 'gloss', occ: false });
      break;
    default: // 'o'
      b.add(G.sphere(1, 9, 8), MOUTH, B.head, M(0, my + 0.004, mz - 0.004, 0, 0, 0, 0.016, 0.02, 0.012), { mat: 'gloss', occ: false });
  }
  detail = 0.7;
}

const hairTex = { tex: 'hair', mat: 'hair', local: true };
// gradient along a tuft (local y from 0 to len)
const tuftCol = (base, tip, len) => (p) => mix(base, tip, smooth(0, len, p.y));

const FEATURES = {
  ember(b, d, kind) {
    // hair cap
    b.add(G.cap(1, 1.32, 30, 12), d.hair, B.head, mul(M(HC.x, HC.y + 0.005, HC.z - 0.008, -0.3), M(0, 0, 0, 0, 0, 0, HR.x * 1.07, HR.y * 1.07, HR.z * 1.07)), { tex: 'hair', mat: 'hair' });
    b.add(G.cap(1, 1.25, 24, 8), d.hair, B.head, mul(M(HC.x, HC.y - 0.01, HC.z - 0.02, -1.8), M(0, 0, 0, 0, 0, 0, HR.x * 1.05, HR.y * 1.05, HR.z * 1.06)), { tex: 'hair', mat: 'hair' });
    // flame crest along the midline (on x1 so it flickers), plus side rows
    const flame = (len) => (p) => { const t = smooth(0, len, p.y); return t < 0.5 ? mix(0xc0260c, 0xff6a12, t * 2) : mix(0xff6a12, 0xffd04a, (t - 0.5) * 2); };
    const glow = (len) => (p) => 0.15 + 0.75 * smooth(0.3, 1, p.y / len);
    const mid = [[-0.32, 0.27, 0.065], [0.05, 0.36, 0.075], [0.42, 0.38, 0.075], [0.8, 0.33, 0.07], [1.18, 0.27, 0.062], [1.55, 0.2, 0.055]];
    for (const [a, len, r] of mid) {
      const pos = surf(Math.abs(a), a < 0 ? 0 : Math.PI, 0.98);
      const dir = V3(0, Math.cos(a + 0.55), -Math.sin(a + 0.55));
      b.add(tuftGeo(len, r, 0.45, 10, 0.8), flame(len), B.x1, orient(pos, dir, V3(0, -0.3, -1)), { ...hairTex, glowFn: glow(len) });
    }
    for (const s of [1, -1]) for (const [th, ph, len, r] of [[0.55, 0.62, 0.26, 0.06], [0.95, 0.85, 0.23, 0.055], [1.35, 1.05, 0.18, 0.05], [0.95, 0.4, 0.24, 0.062], [0.5, 1.5, 0.27, 0.066], [0.95, 1.65, 0.24, 0.064], [0.75, 2.3, 0.25, 0.068], [1.2, 2.2, 0.2, 0.064]]) {
      const pos = surf(th, ph * s, 0.98);
      const dir = surfNormal(th, ph * s).add(V3(0.25 * s, 0.6, -0.9)).normalize();
      b.add(tuftGeo(len, r, 0.5, 9, 0.8), flame(len), B.x1, orient(pos, dir, V3(0.3 * s, -0.2, -1)), { ...hairTex, glowFn: glow(len) });
    }
    // sideburns + nape
    for (const s of [1, -1]) b.add(tuftGeo(0.1, 0.035, 0.2, 8), d.hair, B.head, orient(surf(1.45, 1.38 * s, 0.97), V3(0.1 * s, -1, 0.15), V3(0, 0, -1)), hairTex);
    for (const s of [-1, 0, 1]) b.add(tuftGeo(0.13, 0.05, 0.25, 8), d.hair, B.head, orient(surf(1.85, Math.PI + 0.45 * s, 0.95), V3(0.2 * s, -0.9, -0.5), V3(0, 0, 1)), hairTex);
  },

  glace(b, d, kind) {
    const tilt = M(HC.x, HC.y, HC.z, -0.2);
    // hair under the beanie: side locks, back layer, bangs
    for (const s of [1, -1]) {
      for (const [th, ph, len] of [[1.2, 1.25, 0.2], [1.35, 1.6, 0.22], [1.4, 2.1, 0.22]])
        b.add(tuftGeo(len, 0.06, -0.25, 9, 0.75), tuftCol(d.hair, 0xb9d6f0, len), B.head, orient(surf(th, ph * s, 0.97), V3(0.25 * s, -1, -0.15), V3(-0.2 * s, 0, 1)), hairTex);
    }
    for (const ph of [2.6, 3.0, 3.4, 3.8]) b.add(tuftGeo(0.22, 0.075, -0.2, 9, 0.75), tuftCol(d.hair, 0xb9d6f0, 0.22), B.head, orient(surf(1.4, ph, 0.96), V3(0, -1, -0.25), V3(0, 0, 1)), hairTex);
    for (const s of [-1.5, -0.5, 0.5, 1.5]) b.add(tuftGeo(0.11, 0.05, -0.4, 8, 0.7), d.hair, B.head, orient(surf(0.8, 0.28 * s, 0.98), V3(0.15 * s, -0.6, 0.8), V3(0, 1, 0)), hairTex);
    // knit beanie + thick folded cuff + fluffy pompom
    b.add(G.cap(1, 1.15, 40, 12), kind.accent, B.head, mul(tilt, M(0, 0, 0, 0, 0, 0, HR.x * 1.1, HR.y * 1.16, HR.z * 1.1)), { tex: 'knit', mat: 'cloth', occ: false });
    b.add(G.torus(0.27, 0.058, 11, 33), 0xe9f7ff, B.head, mul(tilt, M(0, 0.098, 0, Math.PI / 2, 0, 0, 1.04, 1.0, 1)), { tex: 'knit', mat: 'cloth' });
    b.add(G.ico(0.11, 3), WHITE, B.x1, M(0, 1.53, -0.08), { mat: 'cloth', tex: 'knit', warp: fluff(0.12) });
    // fur collar
    b.add(G.torus(0.13, 0.055, 9, 27), 0xf4f8fc, B.chest, M(0, 0.915, 0.0, Math.PI / 2 + 0.1, 0, 0, 1, 0.88, 1), { mat: 'cloth', tex: 'cloth', warp: fluff(0.18) });
    // crystal clusters on the shoulders, brooch on the collar
    for (const s of [1, -1]) {
      const ua = s > 0 ? B.uaL : B.uaR, x = 0.25 * s;
      for (const [dx, dy, dz, h, rz, rx] of [[0.0, 0.08, -0.01, 0.15, -0.35, 0.1], [0.045, 0.05, 0.03, 0.1, -0.8, 0.3], [0.02, 0.06, -0.05, 0.11, -0.5, -0.4]])
        b.add(G.octa(0.045), (p) => mix(0xbdf0ff, 0xffffff, smooth(ARM.shoulder, ARM.shoulder + 0.15, p.y)), ua, M(x + dx * s, ARM.shoulder + dy, dz, rx, 0.3, rz * s, 1, h / 0.045, 1), { facet: true, mat: 'crystal', glow: 0.35 });
    }
    b.add(G.octa(0.032), 0xd8f6ff, B.chest, M(0, 0.86, 0.17, 0, 0.6, 0, 1, 1.4, 0.6), { facet: true, mat: 'crystal', glow: 0.5, occ: false });
  },

  mirage(b, d, kind) {
    const tip = 0xff7ad9;
    b.add(G.cap(1, 1.45, 30, 12), d.hair, B.head, mul(M(HC.x, HC.y + 0.004, HC.z - 0.012, -0.55), M(0, 0, 0, 0, 0, 0, HR.x * 1.07, HR.y * 1.07, HR.z * 1.07)), { tex: 'hair', mat: 'hair' });
    b.add(G.cap(1, 1.3, 24, 8), d.hair, B.head, mul(M(HC.x, HC.y - 0.01, HC.z - 0.02, -1.8), M(0, 0, 0, 0, 0, 0, HR.x * 1.05, HR.y * 1.05, HR.z * 1.06)), { tex: 'hair', mat: 'hair' });
    // layered side-swept bangs
    for (let i = 0; i < 6; i++) {
      const ph = -0.75 + i * 0.3, len = 0.17 + 0.05 * Math.sin(i * 1.3);
      b.add(tuftGeo(len, 0.06, -0.35, 9, 0.7), tuftCol(d.hair, kind.accent, len), B.head,
        orient(surf(0.62, ph, 0.99), V3(-0.55, -0.5, 0.6), V3(0, 1, 0.2)), hairTex);
    }
    // buns with gold wraps
    for (const s of [1, -1]) {
      const p = surf(0.62, 1.15 * s, 1.02);
      b.add(G.sphere(0.105, 16, 12), kind.accent, B.head, M(p.x, p.y + 0.03, p.z, 0, 0, 0, 1, 0.95, 1), { tex: 'hair', mat: 'hair' });
      b.add(G.torus(0.07, 0.016, 5, 15), 0xffcd4a, B.head, M(p.x * 0.97, p.y - 0.035, p.z, Math.PI / 2 + 0.3, 0, 0.5 * s), { mat: 'metal' });
    }
    // twin braids: 2 bones each, beads alternate tilt, pink tassel tips
    for (const s of [1, -1]) {
      const up = s > 0 ? B.x1 : B.x3, lo = s > 0 ? B.x2 : B.x4;
      const start = V3(0.2 * s, 1.3, -0.12), mid = V3(0.24 * s, 1.13, -0.17), end = V3(0.27 * s, 0.97, -0.21);
      for (const [bone, a, c] of [[up, start, mid], [lo, mid, end]]) {
        for (let k = 0; k < 3; k++) {
          const p = a.clone().lerp(c, (k + 0.5) / 3);
          const tcol = mix(kind.accent, tip, bone === lo ? 0.3 + k * 0.2 : 0);
          b.add(G.sphere(1, 11, 8), tcol, bone, mul(M(p.x, p.y, p.z), M(0, 0, 0, 0.3, 0, (k % 2 ? 0.45 : -0.45) * s, 0.048, 0.062, 0.042)), { tex: 'hair', mat: 'hair' });
        }
      }
      b.add(G.torus(0.03, 0.01, 4, 10), 0xffcd4a, lo, M(end.x, end.y + 0.01, end.z, Math.PI / 2), { mat: 'metal', occ: false });
      b.add(tuftGeo(0.11, 0.045, 0.1, 8), tuftCol(tip, 0xffc2ee, 0.11), lo, orient(end, V3(0.05 * s, -1, -0.15), V3(0, 0, -1)), hairTex);
    }
    // split mask: band + flared tips, half purple / half white
    const split = (p) => (p.x > 0.01 ? col(0x7a3be6) : p.x < -0.01 ? col(0xf7f2ff) : col(0x2a1a4a));
    // front-only domino mask: a slice of a slightly larger head shell, wing tips swept up at the temples
    const maskGeo = new THREE.SphereGeometry(1, 28, 6, Math.PI / 2 - 1.15, 2.3, Math.PI / 2 - 0.3, 0.5);
    b.add(maskGeo, split, B.head, M(0, HC.y - 0.012, HC.z, 0, 0, 0, HR.x * d.head.w * 1.045, HR.y * 1.04, HR.z * 1.05), {
      mat: 'gloss', occ: false,
      warp: (g) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), side = smooth(0.55, 0.95, Math.abs(x)); p.setY(i, p.getY(i) + side * 0.22 * (0.6 + p.getY(i))); } g.computeVertexNormals(); },
    });

    // (two-tone carried by sleeves, cuffs, knee pads, shoes and the split mask)
  },

  boulder(b, d, kind) {
    const stone = 0x8f98a2, dark = 0x6b737d, bronze = 0x9a7440;
    const ST = { tex: 'stone', mat: 'stone', facet: true, jitter: 0.07 };
    // helmet: faceted stone dome, bronze rim with rivets, ridge, cheek guards
    b.add(G.cap(1, 1.42, 12, 7), stone, B.head, mul(M(HC.x, HC.y - 0.005, HC.z - 0.01, -0.12), M(0, 0, 0, 0, 0.2, 0, HR.x * 1.16, HR.y * 1.12, HR.z * 1.14)), { ...ST, occ: true });
    const rimY = HC.y + 0.03;
    b.add(G.cap(1, 1.15, 12, 6), stone, B.head, mul(M(HC.x, HC.y - 0.02, HC.z - 0.03, -1.75), M(0, 0, 0, 0, 0, 0, HR.x * 1.12, HR.y * 1.1, HR.z * 1.12)), ST); // nape guard
    b.add(G.torus(0.3, 0.022, 5, 30), bronze, B.head, M(0, rimY, -0.018, Math.PI / 2 - 0.12, 0, 0, 1.06, 1.04, 1), { mat: 'metal' });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU, rx = 0.322, rz = 0.31;
      b.add(G.sphere(0.013, 6, 4), 0xd6b070, B.head, M(Math.sin(a) * rx, rimY + Math.cos(a) * 0.035 + 0.002, Math.cos(a) * rz - 0.018), { mat: 'metal', occ: false });
    }
    b.add(G.ico(1, 1), dark, B.head, M(0, HC.y + 0.27, -0.03, -0.2, 0, 0, 0.06, 0.07, 0.25), ST);
    for (const s of [1, -1]) b.add(G.ico(1, 1), stone, B.head, M(0.27 * s, HC.y - 0.02, -0.01, 0, 0.2 * s, 0.1 * s, 0.05, 0.12, 0.13), ST);
    // pauldrons: three layered stone plates with bronze edges and rivets, on the upper arms
    for (const s of [1, -1]) {
      const ua = s > 0 ? B.uaL : B.uaR, x = 0.27 * s * d.bw;
      for (let k = 0; k < 3; k++) {
        const y = ARM.shoulder + 0.05 - k * 0.055, sc = 1 - k * 0.14;
        const m = M(x + 0.02 * s * k, y, 0, 0, 0, -0.45 * s - k * 0.12 * s, 0.15 * sc, 0.11 * sc, 0.15 * sc);
        b.add(G.sphere(1, 12, 6), k ? dark : stone, ua, mul(m, M(0, 0.25, 0, 0, 0, 0, 1, 0.55, 1)), ST);
        b.add(G.torus(0.95, 0.06, 4, 18), bronze, ua, mul(m, M(0, 0.2, 0, Math.PI / 2, 0, 0, Math.sin(1.25) * 1.02, Math.sin(1.25) * 1.02, 1)), { mat: 'metal', occ: false });
      }
      for (const a of [-0.6, 0, 0.6]) b.add(G.sphere(0.012, 6, 4), 0xd6b070, ua, M(x + 0.05 * s, ARM.shoulder + 0.12, 0.08 * Math.sin(a) + 0.0, 0, 0, 0), { mat: 'metal', occ: false });
      // stone gauntlet cuffs
      const fa = s > 0 ? B.faL : B.faR;
      b.add(G.cyl(0.075, 0.068, 0.09, 8), dark, fa, M(0.26 * s * d.bw, 0.56, 0.004), ST);
    }
    // chest plate with straps and buckles
    b.add(G.ico(1, 1), 0xa3abb5, B.chest, M(0, 0.79, 0.245, 0.25, 0, 0, 0.2, 0.11, 0.045), ST);
    b.add(G.torus(1, 0.05, 4, 15), bronze, B.chest, M(0, 0.79, 0.25, 0.25, 0, 0, 0.2, 0.11, 0.5), { mat: 'metal', occ: false });
    b.add(G.torus(0.23, 0.014, 4, 22, Math.PI), bronze, B.chest, M(0, 0.76, 0.0, 0, Math.PI / 2, 0, 1, 0.8, 1.05), { mat: 'metal', occ: false });
    for (const s of [1, -1]) b.add(G.box(0.035, 0.03, 0.015), 0xd6b070, B.chest, M(0.17 * s, 0.82, 0.22), { mat: 'metal', occ: false });
    b.add(G.box(0.03, 0.1, 0.025), dark, B.head, M(0, HC.y + 0.02, faceZ(0, HC.y + 0.02) + 0.05, -0.15), ST); // nose guard
    // heavy boots: stone toe caps
    for (const s of [1, -1]) {
      const sh = s > 0 ? B.ftL : B.ftR;
      b.add(G.ico(1, 1), dark, sh, M(0.1 * s * d.bw, 0.065, 0.12, 0, 0, 0, 0.07, 0.05, 0.06), ST);
      b.add(G.cyl(0.085, 0.085, 0.03, 12), bronze, sh, M(0.1 * s * d.bw, 0.11, 0.0), { mat: 'metal', occ: false });
    }
  },

  wisp(b, d, kind) {
    const hood = kind.accent, deep = 0x2fbf98;
    // hair fringe peeking out
    for (const s of [-1, 0, 1]) b.add(tuftGeo(0.12, 0.05, -0.4, 8, 0.7), d.hair, B.head, orient(surf(0.75, 0.3 * s, 0.98), V3(0.2 * s, -0.55, 0.8), V3(0, 1, 0)), hairTex);
    // hood: open-front shell, thick folded rim, droopy tip on x1
    // an egg shell whose opening faces forward
    b.add(G.cap(1, 2.02, 36, 18), hood, B.head, mul(M(0, HC.y + 0.012, HC.z - 0.03, -Math.PI / 2 - 0.06), M(0, 0, 0, 0, 0, 0, HR.x * 1.19, HR.z * 1.2, HR.y * 1.22)), { tex: 'cloth', mat: 'cloth' });
    b.add(G.torus(1, 0.1, 8, 34), shade(hood, 0.9), B.head, M(0, HC.y + 0.004, 0.102, 0.06, 0, 0, 0.287, 0.277, 0.3), { mat: 'cloth' });
    b.add(tuftGeo(0.42, 0.13, 0.5, 12, 0.85), tuftCol(hood, 0xe0fff5, 0.42), B.x1, orient(V3(0, 1.36, -0.25), V3(0, 0.15, -1), V3(0, -1, 0.2)), { tex: 'cloth', mat: 'cloth', local: true, glowFn: (p) => 0.35 * smooth(0.2, 0.42, p.y) });
    // scarf wrap + knot + long trailing tail on a 3-bone chain
    b.add(G.torus(0.13, 0.05, 9, 24), hood, B.chest, M(0, 0.92, 0.0, Math.PI / 2 + 0.1, 0, 0, 1.05, 0.95, 1), { tex: 'knit', mat: 'cloth' });
    b.add(G.sphere(1, 11, 8), deep, B.chest, M(0.08, 0.89, 0.12, 0, 0, 0, 0.05, 0.045, 0.04), { tex: 'knit', mat: 'cloth' });
    const segs = [[B.x2, V3(0, 0.9, -0.15), V3(0, 0.72, -0.24)], [B.x3, V3(0, 0.72, -0.24), V3(0, 0.54, -0.33)], [B.x4, V3(0, 0.54, -0.33), V3(0, 0.36, -0.42)]];
    segs.forEach(([bone, a, c], i) => {
      const mid = a.clone().lerp(c, 0.5), dir = c.clone().sub(a);
      b.add(G.capsule(0.05, dir.length() * 0.9, 4, 10), (p) => mix(hood, 0xe8fff8, smooth(0.95, 0.35, p.y)), bone,
        orient(mid, dir.clone().negate(), V3(0, 0, 1), 1.5, 1, 0.45), { tex: 'knit', mat: 'cloth', glow: 0.08 * i });
    });
    for (const s of [-1, 0, 1]) b.add(G.cone(0.022, 0.08, 6), 0xe8fff8, B.x4, orient(V3(0.04 * s, 0.35, -0.42), V3(0.1 * s, -1, -0.4), V3(0, 0, 1)), { mat: 'cloth', occ: false });
  },
};

// Milo: nothing magic. Short swept hair, a yellow headband, a taped finger and an arm sleeve.
FEATURES.milo = (b, d, kind) => {
  b.add(G.cap(1, 1.3, 30, 12), d.hair, B.head, mul(M(HC.x, HC.y + 0.006, HC.z - 0.006, -0.16), M(0, 0, 0, 0, 0, 0, HR.x * 1.05, HR.y * 1.07, HR.z * 1.07)), { tex: 'hair', mat: 'hair' });
  b.add(G.cap(1, 1.2, 24, 8), d.hair, B.head, mul(M(HC.x, HC.y + 0.005, HC.z - 0.02, -1.75), M(0, 0, 0, 0, 0, 0, HR.x * 1.04, HR.y * 1.04, HR.z * 1.05)), { tex: 'hair', mat: 'hair' });
  const light = 0x7d4c2a;
  // swept top: overlapping locks that rise at the front and fall back
  for (const [th, ph, len, r, lean] of [
    [0.62, -0.5, 0.2, 0.062, 0.5], [0.6, -0.12, 0.23, 0.068, 0.42], [0.6, 0.28, 0.21, 0.064, 0.3], [0.68, 0.66, 0.17, 0.056, 0.15],
    [0.28, -0.9, 0.21, 0.07, 0.35], [0.22, 0.3, 0.22, 0.072, 0.3], [0.3, 1.3, 0.19, 0.066, 0.1],
    [0.4, 2.7, 0.18, 0.068, 0.1], [0.45, -2.6, 0.18, 0.068, 0.2], [0.85, 3.14, 0.16, 0.066, 0]]) {
    const n = surfNormal(th, ph).multiplyScalar(0.55).add(V3(lean, 0.42, ph > -1 && ph < 1 ? -0.1 : -0.75));
    b.add(tuftGeo(len, r, 0.55, 9, 0.7), tuftCol(d.hair, light, len), B.head, orient(surf(th, ph, 0.97), n, V3(lean * 0.8, -0.5, -1)), hairTex);
  }
  for (const s of [1, -1]) b.add(tuftGeo(0.085, 0.03, 0.15, 7), d.hair, B.head, orient(surf(1.4, 1.36 * s, 0.98), V3(0.04 * s, -1, 0.12), V3(0, 0, -1)), hairTex);
  for (const s of [-1, 0, 1]) b.add(tuftGeo(0.1, 0.05, 0.2, 7), d.hair, B.head, orient(surf(1.75, Math.PI + 0.45 * s, 0.97), V3(0.15 * s, -1, -0.25), V3(0, 0, 1)), hairTex);
  // headband with a white line
  const band = mul(M(HC.x, HC.y + 0.085, HC.z - 0.004, -0.16), M(0, 0, 0, 0, 0, 0, HR.x * 1.03, 1, HR.z * 1.05));
  b.add(tube([[-0.027, 0.985], [-0.02, 1.02], [0.02, 1.005], [0.027, 0.965]], 30, false), kind.accent, B.head, band, { tex: 'knit', mat: 'cloth' });
  b.add(tube([[-0.005, 1.026], [0.005, 1.024]], 30, false), WHITE, B.head, band, { mat: 'cloth', occ: false });
  // compression sleeve on the hitting arm (in metres, not gear space)
  b.map = null;
  b.add(tube(rings([[0.86, 0.033, 0.037], [0.93, 0.041, 0.044], [1.01, 0.0455, 0.0475], [1.07, 0.042, 0.044], [1.13, 0.0465, 0.0495]].map(([y, a, c]) => [y, a * 1.03, c * 1.03]), 9), 12, false),
    (p) => (p.y > 1.112 ? col(kind.accent) : col(0x1f2638)), B.faR, M(-J.shX * d.bw, 0, 0), { mat: 'cloth', tex: 'cloth', skin: (p) => [B.uaR, B.faR, 1 - smooth(J.elbow - 0.045, J.elbow + 0.045, p.y)] });
};

function fluff(amount) {
  return (g) => {
    const p = g.attributes.position, v = new THREE.Vector3();
    g.computeBoundingSphere(); const c = g.boundingSphere.center;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).sub(c);
      const n = v.clone().normalize();
      const k = 1 + amount * (Math.sin(n.x * 17) * Math.sin(n.y * 15 + 1) * Math.sin(n.z * 16 + 2) + 0.4 * Math.sin(n.x * 41 + n.z * 37));
      v.multiplyScalar(k).add(c); p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
  };
}

const bodyCache = new Map(), geoCache = new Map();
function getCharGeometry(kindId, team) {
  const key = kindId + '|' + team;
  if (geoCache.has(key)) return geoCache.get(key);
  if (!bodyCache.has(kindId)) {
    const kind = KIND_BY_ID[kindId], d = DEFS[kindId], b = new Builder();
    buildBody(b, { ...d, noEars: kindId === 'wisp' || kindId === 'boulder' }, kind);
    b.map = (bone) => gearMap(d.bw)[bone] || gearMap(d.bw)[kindId === 'wisp' && bone > B.x1 ? B.chest : B.head];
    FEATURES[kindId](b, d, kind);
    bodyCache.set(kindId, { geo: b.build({ ao: true, shadow: 0.06 }), team: b.team });
  }
  // same buffers for both teams, except the vertex colours
  const body = bodyCache.get(kindId), g = new THREE.BufferGeometry(), t = col(TEAM[team]), c = body.geo.attributes.color.array.slice();
  for (const [n, a] of Object.entries(body.geo.attributes)) if (n !== 'color') g.setAttribute(n, a);
  for (let i = 0; i < body.team.length; i++) if (body.team[i]) { c[i * 3] *= t.r; c[i * 3 + 1] *= t.g; c[i * 3 + 2] *= t.b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.setIndex(body.geo.index); g.setDrawRange(0, body.geo.userData.full);
  g.userData = { ...body.geo.userData }; g.boundingSphere = body.geo.boundingSphere;
  geoCache.set(key, g);
  return g;
}

function makeBones(d) {
  const list = [], world = [], byName = {};
  const mk = (name, parentName, x, y, z) => {
    const bone = new THREE.Bone(); bone.name = name;
    const parent = parentName ? byName[parentName] : null;
    const pw = parent ? world[list.indexOf(parent)] : V3();
    bone.position.set(x - pw.x, y - pw.y, z - pw.z);
    if (parent) parent.add(bone);
    list.push(bone); world.push(V3(x, y, z)); byName[name] = bone;
  };
  mk('root', null, 0, 0, 0);
  mk('hips', 'root', 0, J.hips, 0); mk('chest', 'hips', 0, J.waist, 0); mk('head', 'chest', 0, J.neck, 0);
  for (const [c, s] of [['L', 1], ['R', -1]]) {
    const x = J.shX * s * d.bw;
    mk('ua' + c, 'chest', x, J.shoulder, 0); mk('fa' + c, 'ua' + c, x, J.elbow, 0); mk('ha' + c, 'fa' + c, x, J.wrist, 0);
  }
  for (const [c, s] of [['L', 1], ['R', -1]]) {
    const x = J.hipX * s * d.bw;
    mk('th' + c, 'hips', x, J.hip, 0); mk('sh' + c, 'th' + c, x, J.knee, 0); mk('ft' + c, 'sh' + c, x, J.ankle, 0);
  }
  const ex = Object.fromEntries((d.extras || []).map((e) => [e.name, e])), gm = gearMap(d.bw);
  for (const n of ['x1', 'x2', 'x3', 'x4']) {
    const e = ex[n], p = e ? V3(...e.at) : HC.clone();
    const onChest = e && (e.parent === 'chest' || (d.float && n !== 'x1'));
    p.applyMatrix4(gm[onChest ? B.chest : B.head]);
    mk(n, e ? e.parent : 'head', p.x, p.y, p.z);
  }
  return list;
}

// Appends a coarse copy of the triangles (vertices snapped to a grid) to the same index buffer. The
// shadow pass draws only that part, which saves most of its cost and needs no second mesh.
const _sv = new THREE.Vector3();
function addShadowLod(g, cell) {
  if (g.userData.full) return g;
  const p = g.attributes.position, src = g.index.array, first = new Map(), rep = new Uint32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    _sv.fromBufferAttribute(p, i);
    const key = Math.round(_sv.x / cell) + ',' + Math.round(_sv.y / cell) + ',' + Math.round(_sv.z / cell);
    if (!first.has(key)) first.set(key, i);
    rep[i] = first.get(key);
  }
  const out = [], seen = new Set();
  for (let i = 0; i < src.length; i += 3) {
    const a = rep[src[i]], b = rep[src[i + 1]], c = rep[src[i + 2]];
    if (a === b || b === c || a === c) continue;
    const k = [a, b, c].sort((x, y) => x - y).join();
    if (seen.has(k)) continue;
    seen.add(k); out.push(a, b, c);
  }
  const all = new (p.count > 65535 ? Uint32Array : Uint16Array)(src.length + out.length);
  all.set(src); all.set(out, src.length);
  g.setIndex(new THREE.BufferAttribute(all, 1));
  g.userData.full = src.length; g.userData.lod = out.length;
  g.setDrawRange(0, src.length);
  return g;
}
function useShadowLod(mesh) {
  mesh.onBeforeShadow = (r, o, cam, sc, g) => { if (g.userData.full) g.setDrawRange(g.userData.full, g.userData.lod); };
  mesh.onAfterShadow = (r, o, cam, sc, g) => { if (g.userData.full) g.setDrawRange(0, g.userData.full); };
}

// Toon-PBR: smooth light ramp, warm rim, skin warmth, per-vertex roughness/metal/glow, plus
// per-character dim / ice / flash uniforms.
const RAMPED_LIGHTS = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
  'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );',
  'float dotNL = smoothstep( -0.12, 0.62, dot( geometryNormal, directLight.direction ) ) * 0.92 + 0.08 * saturate( dot( geometryNormal, directLight.direction ) );');
function makeCharMaterial(map) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map, roughness: 0.7, metalness: 0 });
  const u = { uDim: { value: 0 }, uIce: { value: 0 }, uGlow: { value: 1 }, uFlash: { value: 0 }, uLit: { value: 0 } };
  mat.userData.u = u;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aMat;\nvarying vec4 vMat;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMat = aMat;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uDim, uIce, uGlow, uFlash, uLit;\nvarying vec4 vMat;')
      .replace('#include <lights_physical_pars_fragment>', RAMPED_LIGHTS)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(vMat.y, 0.25, uIce * 0.6);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMat.z * (1.0 - uDim);')
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 base = diffuseColor.rgb;
          float l = dot(base, vec3(0.2126, 0.7152, 0.0722));
          vec3 ice = mix(base, vec3(l), 0.45) * vec3(0.62, 0.84, 1.05) + vec3(0.03, 0.07, 0.12);
          diffuseColor.rgb = mix(base, ice, uIce * 0.85);
          float l2 = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(l2 * 0.45 + 0.16), uDim * 0.9);
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * vMat.x * uGlow * (1.0 - uDim * 0.85);
        totalEmissiveRadiance += diffuseColor.rgb * vec3(0.2, 0.065, 0.04) * vMat.w * (1.0 - uIce);`)
      .replace('#include <opaque_fragment>', `{
          vec3 vdir = normalize(vViewPosition);
          float fres = 1.0 - saturate(dot(normal, vdir));
          float rim = pow(fres, 2.4) * (0.55 + 0.45 * saturate(normal.y + 0.35));
          vec3 rimCol = mix(vec3(1.0, 0.82, 0.62), vec3(0.85, 0.96, 1.0), uIce);
          outgoingLight += rim * mix(0.32, 0.42, uIce) * mix(diffuseColor.rgb + 0.25, rimCol, 0.55) * (1.0 - uDim * 0.7);
          outgoingLight += uFlash * rim * 0.7 * vec3(1.0, 0.92, 0.75);
          outgoingLight += uLit * (rim * 0.45 + diffuseColor.rgb * 0.05);   // the player on the ball (with the outline)
        }
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'ssq-char-v4';
  return mat;
}

// ───────────────────────────────────────── frozen shards

let SHARD_GEO = null, SHARD_MAT = null;
function shardAssets() {
  if (!SHARD_GEO) {
    const b = new Builder();
    for (let i = 0; i < 9; i++) { // jagged ice climbing the shins, not a ring on the floor
      const a = (i / 9) * TAU + hash(i) * 0.6, r = 0.13 + hash(i + 9) * 0.1, h = 0.2 + hash(i + 3) * 0.3;
      b.add(G.octa(0.085 + hash(i + 5) * 0.035), i % 2 ? 0xd8f6ff : 0xa8e4ff, 0,
        M(Math.sin(a) * r * 1.5, h * 0.5, Math.cos(a) * r, Math.cos(a) * 0.4, 0, -Math.sin(a) * 0.4, 1, h / 0.09, 1), { facet: true });
    }
    for (const [x, y, z, k] of [[0.2, 0.95, 0.1, 1], [-0.19, 1.1, 0.08, 0.8], [0.25, 1.38, 0.0, 0.9], [-0.25, 1.36, -0.03, 1], [0.03, 1.2, 0.14, 0.7]])
      b.add(G.octa(0.055 * k), 0xe6faff, 0, M(x, y, z, 0.4, x * 5, x * 2, 1, 1.9, 1), { facet: true });
    SHARD_GEO = b.build();
    SHARD_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.15, metalness: 0, transparent: true, opacity: 0.85, emissive: 0x3d86b0, emissiveIntensity: 0.45, flatShading: true });
  }
  return { geo: SHARD_GEO, mat: SHARD_MAT };
}

// ───────────────────────────────────────── lit: a thin white outline
// The player on the ball gets a crisp white outline, about 2 px wide on screen at any distance: a back-face copy of
// the body, pushed out along its normals in screen space. It hugs the silhouette, so nothing lands on the ground and
// nothing glows. One material per character (its opacity fades the outline in and out); the copy shares the skeleton.
const OUTLINE_PX = 1.6;                                  // CSS pixels
function outlineMaterial() {
  const u = { uPx: { value: OUTLINE_PX }, uVP: { value: new THREE.Vector2(1, 1) } };
  const m = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.BackSide, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, fog: false });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uPx; uniform vec2 uVP;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 cn = projectionMatrix * vec4(normalize(normalMatrix * objectNormal), 0.0);
          float l = length(cn.xy); if (l > 1e-5) gl_Position.xy += cn.xy / l * uPx * 2.0 / uVP * gl_Position.w; }`);
  };
  m.customProgramCacheKey = () => 'ssq-outline-v1';
  m.userData.u = u;
  return m;
}
const _vp = new THREE.Vector2();
const _fq = new THREE.Quaternion();
function addOutline(skinned, mat) {           // skinned meshes only: objectNormal exists in their basic shader
  if (!skinned.isSkinnedMesh) return null;
  const hull = new THREE.SkinnedMesh(skinned.geometry, mat);
  hull.bind(skinned.skeleton, skinned.bindMatrix);
  hull.castShadow = false; hull.receiveShadow = false; hull.frustumCulled = false; hull.visible = false; hull.renderOrder = 1;
  hull.onBeforeRender = (renderer) => {
    renderer.getDrawingBufferSize(_vp); mat.userData.u.uVP.value.copy(_vp); mat.userData.u.uPx.value = OUTLINE_PX * renderer.getPixelRatio();
  };
  skinned.add(hull);
  return hull;
}

const HIT_GEO = new THREE.CapsuleGeometry(0.55, 1.1, 2, 8);
const HIT_MAT = new THREE.MeshBasicMaterial({ color: 0xff00ff, wireframe: true });

// ───────────────────────────────────────── "best pass" sign: one shared texture and material

let BADGE_MAT = null;
function badgeMaterial() {
  if (BADGE_MAT) return BADGE_MAT;
  const c = document.createElement('canvas'); c.width = 128; c.height = 160;
  const g = c.getContext('2d');
  const pin = () => { // rounded tag with a small pointer at the bottom
    g.beginPath(); g.moveTo(40, 12); g.lineTo(88, 12); g.quadraticCurveTo(116, 12, 116, 40); g.lineTo(116, 82); g.quadraticCurveTo(116, 110, 88, 110);
    g.lineTo(82, 110); g.lineTo(64, 136); g.lineTo(46, 110); g.lineTo(40, 110); g.quadraticCurveTo(12, 110, 12, 82); g.lineTo(12, 40); g.quadraticCurveTo(12, 12, 40, 12); g.closePath();
  };
  g.save(); g.shadowColor = 'rgba(10,20,40,.5)'; g.shadowBlur = 10; g.shadowOffsetY = 4; g.fillStyle = '#fff'; pin(); g.fill(); g.restore();
  g.fillStyle = '#16233f'; // star
  g.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 14.5 : 33; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); }
  g.closePath(); g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = '#16233f'; g.stroke(); g.fill();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  BADGE_MAT = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  return BADGE_MAT;
}

// ───────────────────────────────────────── Rig: one solver for every skeleton
// Poses are numbers in a common body space (2.0 tall, feet at 0, facing +z). A Rig knows the rest pose
// of one skeleton and turns a pose into bone rotations: torso angles are applied as they are, arms are
// solved as two-bone chains toward a hand target. Works for the procedural bones and for Mixamo names.

const POSE = [
  'air', 'hipsX', 'hipsY', 'hipsZ', 'plant', 'hipsRX', 'hipsRY', 'hipsRZ', 'chestRX', 'chestRY', 'chestRZ', 'headRX', 'headRY', 'headRZ', 'shrug',
  'thLX', 'thLZ', 'shLX', 'ftLX', 'thRX', 'thRZ', 'shRX', 'ftRX',
  'uaLX', 'uaLZ', 'faLX', 'uaRX', 'uaRZ', 'faRX', 'extL', 'extR',   // forward-kinematic arms + wrist extension
  'ikL', 'hLx', 'hLy', 'hLz', 'pLx', 'pLy', 'pLz', 'ikR', 'hRx', 'hRy', 'hRz', 'pRx', 'pRy', 'pRz', // hand target + elbow hint
];
const P = Object.fromEntries(POSE.map((k, i) => [k, i]));
const NP = POSE.length;

const MIXAMO = { Hips: 'hips', Spine: 'chest', Spine1: 'chest', Spine2: 'chest', Neck: 'head', Head: 'head' };
for (const [c, n] of [['L', 'Left'], ['R', 'Right']]) Object.assign(MIXAMO, { [n + 'Shoulder']: 'cl' + c, [n + 'Arm']: 'ua' + c, [n + 'ForeArm']: 'fa' + c, [n + 'Hand']: 'ha' + c, [n + 'UpLeg']: 'th' + c, [n + 'Leg']: 'sh' + c, [n + 'Foot']: 'ft' + c, [n + 'ToeBase']: 'ft' + c });
const CUM = { Spine: 0.34, Spine1: 0.67, Spine2: 1, chest: 1, Neck: 0.4, Head: 1, head: 1 };

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), v5 = new THREE.Vector3();
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), qI = new THREE.Quaternion(), e1 = new THREE.Euler(), m1 = new THREE.Matrix4();
const eul = (q, x, y, z) => q.setFromEuler(e1.set(x, y, z, 'YXZ'));
const frameV = new THREE.Vector3(), frameW = new THREE.Vector3();
// rotation whose y axis is d and whose z axis is as close to e as possible
function frameQ(out, d, e) {
  frameW.copy(e).addScaledVector(d, -e.dot(d));
  if (frameW.lengthSq() < 1e-8) frameW.set(0, 0, 1).addScaledVector(d, -d.z);
  frameW.normalize(); frameV.crossVectors(d, frameW);
  return out.setFromRotationMatrix(m1.makeBasis(frameV, d, frameW));
}

class Rig {
  // list: [{ bone, role, key }] parents first; space: model root; unit: body-space metres per model unit
  constructor(list, root, unit, offset) {
    this.unit = unit; this.off = offset;
    root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), idx = new Map(list.map((e, i) => [e.bone, i]));
    this.b = list.map(({ bone, role, key }) => {
      const m = new THREE.Matrix4().multiplyMatrices(inv, bone.matrixWorld), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
      m.decompose(p, q, s);
      p.multiplyScalar(unit).add(offset);
      return { bone, role, pi: idx.has(bone.parent) ? idx.get(bone.parent) : -1, rp: p, rq: q, d: new THREE.Quaternion(), p: new THREE.Vector3(), q: new THREE.Quaternion(),
        rel: new THREE.Vector3(), cum: CUM[key] ?? 1 };
    });
    for (const e of this.b) if (e.pi >= 0) e.rel.subVectors(e.rp, this.b[e.pi].rp); // in model axes, at rest
    const rp = this.b[0].bone.parent; // frame that the hips translation lives in
    const pm = new THREE.Matrix4().multiplyMatrices(inv, rp.matrixWorld), pp = new THREE.Vector3(), ps = new THREE.Vector3();
    this.pq = new THREE.Quaternion(); pm.decompose(pp, this.pq, ps);
    this.pqi = this.pq.clone().invert(); this.pp = pp.multiplyScalar(unit).add(offset); this.ps = ps.x * unit;
    const at = (r) => this.b.find((e) => e.role === r);
    this.arm = {}; this.leg = {};
    for (const c of ['L', 'R']) {
      const ua = at('ua' + c), fa = at('fa' + c), ha = at('ha' + c), sg = c === 'L' ? 1 : -1;
      const d0 = fa.rp.clone().sub(ua.rp), d1 = ha.rp.clone().sub(fa.rp), a = d0.length(), l = d1.length();
      const back = V3(0, 0, -1), palm = l * 0.33;
      this.arm[c] = { sg, a, f: l + palm, u0i: frameQ(new THREE.Quaternion(), d0.normalize(), back).invert(), f0i: frameQ(new THREE.Quaternion(), d1.normalize(), back).invert(),
        S: new THREE.Vector3(), E: new THREE.Vector3(), H: new THREE.Vector3(), ud: new THREE.Vector3(), fd: new THREE.Vector3(), pole: new THREE.Vector3(), qf: new THREE.Quaternion() };
      const th = at('th' + c), sh = at('sh' + c), ft = at('ft' + c);
      this.leg[c] = { t: th.rp.distanceTo(sh.rp), s: sh.rp.distanceTo(ft.rp) };
    }
    this.hips = this.b[0];
    this.shY = this.arm.L ? at('uaL').rp.y : J.shoulder;
    this.reach = this.arm.L.a + this.arm.L.f;
    this.k = this.reach / (J.shoulder - J.palm); // arm length against the reference body
  }
  // a hand position authored on the reference body, moved to this body's shoulder height and arm length
  hand(y) { return this.shY + (y - J.shoulder) * this.k; }

  solveArm(c, A, Qc) {
    const R = this.arm[c], w = A[P['ik' + c]];
    const uX = A[P['ua' + c + 'X']], uZ = A[P['ua' + c + 'Z']], fX = A[P['fa' + c + 'X']];
    // forward kinematics relative to the chest
    q1.copy(Qc).multiply(eul(q2, uX, 0, uZ));
    R.ud.set(0, -1, 0).applyQuaternion(q1); R.pole.set(0, 0, -1).applyQuaternion(q1);
    R.fd.set(0, -Math.cos(fX), -Math.sin(fX)).applyQuaternion(q1);
    if (w > 0.001) {
      const T = v1.set(A[P['h' + c + 'x']], A[P['h' + c + 'y']] + A[P.air], A[P['h' + c + 'z']]).sub(R.S);
      const D = Math.min(T.length(), (R.a + R.f) * 0.998), dir = T.normalize();
      const hint = v2.set(A[P['p' + c + 'x']], A[P['p' + c + 'y']], A[P['p' + c + 'z']]);
      hint.addScaledVector(dir, -hint.dot(dir)); if (hint.lengthSq() < 1e-6) hint.set(0, 0, -1).addScaledVector(dir, dir.z); hint.normalize();
      const ca = Math.max(-1, Math.min(1, (R.a * R.a + D * D - R.f * R.f) / (2 * R.a * Math.max(D, 1e-3))));
      const u = v3.copy(dir).multiplyScalar(ca).addScaledVector(hint, Math.sqrt(1 - ca * ca));
      const f = v4.copy(dir).multiplyScalar(D).addScaledVector(u, -R.a).normalize();
      R.ud.lerp(u, w).normalize(); R.fd.lerp(f, w).normalize(); R.pole.lerp(hint, w);
    }
    R.E.copy(R.S).addScaledVector(R.ud, R.a);
    R.H.copy(R.E).addScaledVector(R.fd, R.f);
  }

  // A: pose array. w: how much of it to apply over the current bone values. dry: only compute points.
  solve(A, w = 1, ground = 0, dry = false) {
    const Qh = this.Qh || (this.Qh = new THREE.Quaternion()), Qc = this.Qc || (this.Qc = new THREE.Quaternion()), Ql = this.Ql || (this.Ql = new THREE.Quaternion());
    eul(Qh, A[P.hipsRX], A[P.hipsRY], A[P.hipsRZ]);
    eul(Qc, A[P.chestRX], A[P.chestRY], A[P.chestRZ]);
    eul(Ql, A[P.headRX], A[P.headRY], A[P.headRZ]);
    // planted feet: lower the hips by what the folded legs lose, raise them on tiptoe
    let low = -9;
    for (const c of ['L', 'R']) {
      const L = this.leg[c], a = A[P['th' + c + 'X']], z = A[P['th' + c + 'Z']];
      low = Math.max(low, Math.cos(z) * (L.t * Math.cos(a) + L.s * Math.cos(a + A[P['sh' + c + 'X']])) - L.t - L.s + 0.11 * Math.sin(Math.max(0, A[P['ft' + c + 'X']])));
    }
    const H = this.hips;
    H.p.copy(H.rp); H.p.x += A[P.hipsX]; H.p.z += A[P.hipsZ];
    H.p.y += A[P.hipsY] * (H.rp.y / J.hips) + low * A[P.plant] + A[P.air] - ground;
    for (let i = 0; i < this.b.length; i++) {
      const e = this.b[i], pa = e.pi >= 0 ? this.b[e.pi] : null;
      if (pa) e.p.copy(e.rel).applyQuaternion(pa.d).add(pa.p);
      const c = e.role[2], R = this.arm[c], D = e.d;
      switch (e.role) {
        case 'hips': D.copy(Qh); break;
        case 'chest': D.copy(Qh).multiply(q1.copy(qI).slerp(Qc, e.cum)); break;
        case 'head': D.copy(Qh).multiply(Qc).multiply(q1.copy(qI).slerp(Ql, e.cum)); break;
        case 'clL': case 'clR': D.copy(pa.d).multiply(eul(q1, 0, 0, R.sg * A[P.shrug] * 0.4)); break;
        case 'uaL': case 'uaR':
          if (!this.hasClavicle) e.p.y += A[P.shrug] * 0.05;
          R.S.copy(e.p); R.S.y += ground;
          q3.copy(Qh).multiply(Qc); this.solveArm(c, A, q3);
          frameQ(D, R.ud, R.pole).multiply(R.u0i); break;
        case 'faL': case 'faR': frameQ(D, R.fd, R.pole).multiply(R.f0i); break;
        case 'haL': case 'haR': // wrist extension, away from the palm
          v5.copy(R.pole).addScaledVector(R.fd, -R.pole.dot(R.fd)).normalize();
          D.setFromAxisAngle(v5, -R.sg * A[P['ext' + c]]).multiply(pa.d); break;
        case 'thL': case 'thR': eul(D, A[P['th' + c + 'X']], A[P.hipsRY] * 0.5, A[P['th' + c + 'Z']]); break;
        case 'shL': case 'shR': eul(D, A[P['th' + c + 'X']] + A[P['sh' + c + 'X']], A[P.hipsRY] * 0.5, A[P['th' + c + 'Z']]); break;
        case 'ftL': case 'ftR': eul(D, A[P['ft' + c + 'X']], A[P.hipsRY] * 0.5 + (c === 'L' ? 0.12 : -0.12), 0); break;
        default: if (pa) D.copy(pa.d); else D.identity();
      }
      if (dry) continue;
      e.q.copy(D).multiply(e.rq);
      const loc = pa ? q1.copy(pa.q).invert().multiply(e.q) : q1.copy(this.pqi).multiply(e.q);
      if (w >= 0.999) e.bone.quaternion.copy(loc); else e.bone.quaternion.slerp(loc, w);
      if (i === 0) {
        v1.copy(e.p).sub(this.pp).applyQuaternion(this.pqi).divideScalar(this.ps);
        if (w >= 0.999) e.bone.position.copy(v1); else e.bone.position.lerp(v1, w);
      }
    }
  }
}

function proceduralRig(bones, mesh) {
  const names = ['hips', 'chest', 'head', 'uaL', 'faL', 'haL', 'uaR', 'faR', 'haR', 'thL', 'shL', 'ftL', 'thR', 'shR', 'ftR'];
  return new Rig(names.map((n) => ({ bone: bones[B[n]], role: n, key: n })), mesh, 1, V3());
}
function modelRig(inst, unit, offset) {
  const list = [], roles = new Set();
  inst.traverse((o) => {
    if (!o.isBone) return;
    const key = o.name.replace(/^mixamorig[:_]?/, ''), role = MIXAMO[key];
    if (role) { list.push({ bone: o, role, key }); roles.add(role); }
  });
  for (const r of ['hips', 'chest', 'uaL', 'faL', 'haL', 'uaR', 'faR', 'haR', 'thL', 'shL', 'ftL', 'thR', 'shR', 'ftR']) if (!roles.has(r)) return null;
  if (list[0].role !== 'hips') return null;
  const rig = new Rig(list, inst, unit, offset);
  rig.hasClavicle = roles.has('clL');
  return rig;
}

// ───────────────────────────────────────── poses
// One-shot modes are key poses over u = 0..1 with the contact (or jump peak) at u = 0.4.

const HIT = 0.4;
// Centre of the ball at the contact: [height, distance in front of the character's origin, side (+ = its left)].
// The distances are the ones match.js uses (T.front, T.serve, holdBall).
const BALL_AT = {
  dig: [0.8, 0.45, 0], set: [2.15, 0.25, 0], spike: [2.9, 0.4, 0], serve: [2.5, 0.35, 0], block: [2.9, 0.5, 0], dive: [0.25, 0.5, 0], serveHold: [1.1, 0.35, -0.25], miss: [0.3, 1.45, 0],
};
const DUR = { dig: 0.5, set: 0.55, spike: 0.8, serve: 0.9, block: 0.8, dive: 1.0, miss: 1.3 };
const LOOPS = ['idle', 'ready', 'run', 'frozen', 'cheer', 'sad', 'serveHold', 'call', 'portrait']; // portrait: renderPortrait only

// builds one pose array from a compact description; hands left unsaid hang from the shoulders
function keyPose(o, rig, dst = new Float32Array(NP)) {
  dst.fill(0);
  const set = (k, v) => { dst[P[k]] = v; };
  set('plant', o.plant ?? 1); set('hipsY', o.hipsY || 0); set('hipsZ', o.hipsZ || 0); set('shrug', o.shrug || 0);
  const tri = (n, a) => { if (a) { set(n + 'RX', a[0]); set(n + 'RY', a[1] || 0); set(n + 'RZ', a[2] || 0); } };
  tri('hips', o.hips); tri('chest', o.chest); tri('head', o.head);
  const wide = o.wide ?? 0.1;
  for (const [c, s, i] of [['L', 1, 0], ['R', -1, 1]]) {
    const leg = o['leg' + c]; // [thigh swing (- forward), knee bend, foot pitch]
    const k = o.knees || 0;
    set('th' + c + 'X', leg ? leg[0] : -k * 0.5); set('sh' + c + 'X', leg ? leg[1] : k); set('ft' + c + 'X', leg ? leg[2] || 0 : o.toes || 0);
    set('th' + c + 'Z', s * wide);
    set('ext' + c, (o.ext || [0, 0])[i]);
    const h = o['h' + c] || (o.both && [o.both[0] * s, o.both[1], o.both[2], o.both[3]]);
    const p = o['p' + c] || (o.pole && [o.pole[0] * s, o.pole[1], o.pole[2]]) || [0.6 * s, -0.7, -0.4];
    if (h) {
      set('ik' + c, 1); set('h' + c + 'x', h[0]); set('h' + c + 'z', h[2]);
      set('h' + c + 'y', h[3] === 'abs' ? h[1] : rig.hand(h[1]));
      set('p' + c + 'x', p[0]); set('p' + c + 'y', p[1]); set('p' + c + 'z', p[2]);
    } else { set('ua' + c + 'Z', 0.14 * s); set('fa' + c + 'X', -0.3); }
  }
  return dst;
}

const STANCE = { knees: 0.95, wide: 0.2, hips: [0.26, 0, 0], chest: [0.24, 0, 0], head: [-0.42, 0, 0], hipsZ: -0.07, both: [0.2, 1.04, 0.44], pole: [0.75, -0.6, -0.3], ext: [0.25, 0.25] };

// key poses per mode: (y, z) = ball centre on this body, air = jump height at the contact
const KEYS = {
  // every hit: anticipation (load), contact at u = 0.4, follow-through, then back to the stance
  dig: (y, z) => [
    [0, STANCE],
    [0.16, { knees: 1.7, wide: 0.28, hips: [0.45, 0, 0], chest: [0.3, 0, 0], head: [-0.6, 0, 0], hipsZ: -0.16, both: [0.05, 0.62, 0.55], pole: [0.6, -0.7, -0.2], ext: [0, 0] }],
    [0.28, { knees: 2.15, wide: 0.3, hips: [0.55, 0, 0], chest: [0.4, 0, 0], head: [-0.68, 0, 0], hipsZ: -0.22, both: [0.045, y - 0.52, z + 0.06, 'abs'], pole: [0.5, -0.9, 0], ext: [-0.25, -0.25] }],
    [HIT, { knees: 1.6, wide: 0.27, hips: [0.4, 0, 0], chest: [0.3, 0, 0], head: [-0.55, 0, 0], hipsZ: -0.16, both: [0.045, y - 0.37, z + 0.11, 'abs'], pole: [0.5, -0.9, 0], ext: [-0.3, -0.3] }],
    [0.56, { knees: 0.55, toes: 0.35, wide: 0.22, hips: [0.12, 0, 0], chest: [0.02, 0, 0], head: [-0.3, 0, 0], hipsZ: 0.02, both: [0.05, y + 0.32, z + 0.16, 'abs'], pole: [0.5, -0.9, 0], ext: [-0.3, -0.3] }],   // legs drive up, the platform follows the ball
    [0.76, { knees: 0.9, wide: 0.22, hips: [0.2, 0, 0], chest: [0.12, 0, 0], head: [-0.35, 0, 0], both: [0.12, 1.15, 0.42], pole: [0.6, -0.7, -0.2] }],
    [1, STANCE]],
  set: (y, z) => [
    [0, STANCE],
    [0.2, { knees: 1.4, wide: 0.15, hips: [0.28, 0, 0], chest: [0.06, 0, 0], head: [-0.6, 0, 0], hipsZ: -0.1, both: [0.15, 1.52, 0.3], pole: [1, -0.15, 0.25], ext: [0.9, 0.9], shrug: 0.4 }],   // sits under the ball, hands at the forehead
    [HIT, { knees: 0.08, toes: 0.6, wide: 0.1, hips: [0, 0, 0], chest: [-0.12, 0, 0], head: [-0.5, 0, 0], both: [0.16, y - 0.15, z - 0.12, 'abs'], pole: [1, 0.05, 0.2], ext: [0.5, 0.5], shrug: 1 }],
    [0.52, { knees: 0, toes: 0.9, wide: 0.1, chest: [-0.18, 0, 0], head: [-0.6, 0, 0], both: [0.2, y + 0.12, z + 0.08, 'abs'], pole: [1, 0.05, 0.2], ext: [-0.6, -0.6], shrug: 1 }],   // all the way up, wrists flick
    [0.72, { knees: 0.75, wide: 0.15, hips: [0.12, 0, 0], chest: [0.08, 0, 0], head: [-0.35, 0, 0], both: [0.24, 1.4, 0.42], pole: [0.8, -0.5, 0], ext: [0, 0] }],
    [1, STANCE]],
  spike: (y, z) => [
    [0, { legL: [-0.95, 0.55, 0], legR: [0.55, 0.95, 0.7], hips: [0.4, 0.12, 0], chest: [0.3, 0.1, 0], head: [-0.55, 0, 0], hL: [0.3, 0.95, 0.45], hR: [-0.3, 0.95, -0.25], pL: [0.6, -0.6, -0.3], pR: [-0.6, -0.6, -0.3] }],   // run-up step
    [0.1, { legL: [-0.55, 0.85, 0.1], legR: [0.65, 0.7, 0.9], hips: [0.55, 0, 0], chest: [0.42, 0, 0], head: [-0.65, 0, 0], hL: [0.33, 1.0, -0.55], hR: [-0.33, 1.0, -0.55], pole: [0.2, 0.3, -1] }],   // last step, both arms swing back
    [0.17, { knees: 1.75, wide: 0.14, hips: [0.72, 0, 0], chest: [0.52, 0, 0], head: [-0.85, 0, 0], hipsZ: -0.2, hL: [0.32, 1.18, -0.72], hR: [-0.32, 1.18, -0.72], pole: [0.2, 0.5, -1] }],   // deep load
    [0.24, { knees: 0.12, toes: 1.05, hips: [-0.02, -0.2, 0], chest: [-0.18, -0.2, 0], head: [-0.45, 0.2, 0], hL: [0.22, 1.88, 0.45], hR: [-0.3, 1.78, 0.35], pL: [1, -0.2, 0], pR: [-1, 0.2, -0.4], shrug: 0.8 }],   // take-off, arms throw up
    [0.33, { legL: [0.45, 1.45, 1.1], legR: [0.7, 1.75, 1.3], hips: [-0.2, -0.6, 0], chest: [-0.55, -0.55, 0.1], head: [-0.12, 0.9, 0], hL: [0.14, 2.02, 0.4], hR: [-0.44, 1.66, -0.38], pL: [1, -0.2, 0.2], pR: [-1, 0.45, -0.4], ext: [0, 0.85], shrug: 1 }],   // bow: arched, arm cocked
    [HIT, { legL: [0.05, 0.6, 0.9], legR: [0.2, 0.9, 1.0], hips: [0.05, 0.12, 0], chest: [0.12, 0.28, 0.12], head: [-0.3, -0.2, 0], hL: [0.3, 1.22, 0.25], hR: [-0.06, y + 0.06, z - 0.25, 'abs'], pL: [0.7, -0.6, -0.3], pR: [-1, 0.1, -0.3], ext: [0, 0.1], shrug: 1 }],
    [0.5, { legL: [-0.6, 0.5, 0.7], legR: [-0.45, 0.6, 0.7], hips: [0.32, 0.38, 0], chest: [0.8, 0.42, 0], head: [-0.5, -0.45, 0], hL: [0.36, 1.0, 0.05], hR: [0.24, 0.92, 0.56], pR: [-0.8, 0.4, 0], ext: [0, -0.6] }],   // whip through, folded
    [0.62, { legL: [-0.45, 0.4, 0.4], legR: [-0.25, 0.5, 0.4], hips: [0.3, 0.15, 0], chest: [0.45, 0.1, 0], head: [-0.5, 0, 0], hL: [0.4, 1.0, 0.25], hR: [-0.2, 0.9, 0.4] }],   // reaching for the floor
    [0.74, { knees: 1.65, wide: 0.22, hips: [0.52, 0.05, 0], chest: [0.44, 0, 0], head: [-0.62, 0, 0], hipsZ: -0.12, hL: [0.4, 0.95, 0.3], hR: [-0.32, 0.9, 0.42] }],   // landing, absorbed
    [1, STANCE]],
  serve: (y, z) => [
    [0, SERVE_HOLD],
    [0.13, { legL: [-0.35, 0.5, 0], legR: [0.2, 0.55, 0.3], hips: [0.1, -0.2, 0], chest: [-0.02, -0.15, 0], head: [-0.4, 0.2, 0], hL: [0.1, 1.6, 0.48], hR: [-0.3, 1.18, 0.2], pL: [0.3, -1, 0], ext: [0.4, 0] }],
    [0.25, { legL: [-0.3, 0.35, 0.2], legR: [0.25, 0.5, 0.6], hips: [-0.05, -0.35, 0], chest: [-0.22, -0.3, 0.05], head: [-0.4, 0.5, 0], hL: [0.14, 1.98, 0.32], hR: [-0.42, 1.55, -0.08], pL: [1, -0.4, 0], pR: [-1, 0.2, -0.4], ext: [0.2, 0.4], shrug: 0.5 }],
    [0.33, { legL: [-0.05, 0.3, 0.7], legR: [0.4, 0.8, 0.9], hips: [-0.08, -0.4, 0], chest: [-0.3, -0.36, 0.08], head: [-0.3, 0.65, 0], hL: [0.18, 1.9, 0.36], hR: [-0.4, 1.6, -0.22], pL: [1, -0.3, 0], pR: [-1, 0.35, -0.35], ext: [0, 0.7], shrug: 0.8 }],
    [HIT, { legL: [0.0, 0.2, 0.7], legR: [0.3, 0.6, 0.9], hips: [0.02, 0.05, 0], chest: [0.06, 0.2, 0.12], head: [-0.25, -0.15, 0], hL: [0.24, 1.3, 0.32], hR: [-0.06, y + 0.04, z - 0.26, 'abs'], pR: [-1, 0.1, -0.3], ext: [0, 0.1], shrug: 1 }],
    [0.5, { legL: [-0.4, 0.4, 0.2], legR: [0.2, 0.4, 0.6], hips: [0.12, 0.25, 0], chest: [0.38, 0.3, 0], head: [-0.42, -0.35, 0], hL: [0.3, 1.0, 0.12], hR: [0.04, 1.14, 0.62], pR: [-0.8, 0.4, 0], ext: [0, -0.5] }],
    [0.7, { legL: [-0.6, 0.8, 0], legR: [0.1, 0.6, 0.3], hips: [0.26, 0.1, 0], chest: [0.26, 0.1, 0], head: [-0.45, -0.1, 0], hL: [0.32, 1.0, 0.25], hR: [-0.12, 0.95, 0.42] }],
    [1, STANCE]],
  block: (y, z) => [
    [0, { knees: 0.8, wide: 0.15, hips: [0.12, 0, 0], chest: [0.08, 0, 0], head: [-0.3, 0, 0], both: [0.25, 1.42, 0.34], pole: [0.9, -0.6, 0], ext: [0.4, 0.4] }],
    [0.16, { knees: 1.8, wide: 0.18, hips: [0.42, 0, 0], chest: [0.12, 0, 0], head: [-0.62, 0, 0], hipsZ: -0.15, both: [0.27, 1.38, 0.32], pole: [0.9, -0.6, 0], ext: [0.45, 0.45] }],   // hands ready, deep load
    [0.27, { knees: 0.05, toes: 1.0, wide: 0.09, both: [0.2, 1.95, 0.22], head: [-0.32, 0, 0], pole: [1, 0, 0.1], ext: [0.1, 0.1], shrug: 0.9 }],
    [HIT, { legL: [0.06, 0.3, 0.9], legR: [0.06, 0.3, 0.9], wide: 0.08, hips: [0.04, 0, 0], chest: [0.06, 0, 0], head: [-0.2, 0, 0], both: [0.15, y, z - 0.26, 'abs'], pole: [1, 0, 0.1], ext: [-0.2, -0.2], shrug: 1 }],
    [0.52, { legL: [-0.12, 0.3, 0.8], legR: [-0.12, 0.3, 0.8], wide: 0.09, hips: [0.12, 0, 0], chest: [0.3, 0, 0], head: [-0.25, 0, 0], both: [0.14, y - 0.12, z + 0.18, 'abs'], pole: [1, 0, 0.1], ext: [-0.75, -0.75], shrug: 1 }],   // both hands press over the net
    [0.76, { knees: 1.5, wide: 0.18, hips: [0.36, 0, 0], chest: [0.16, 0, 0], head: [-0.45, 0, 0], hipsZ: -0.1, both: [0.26, 1.4, 0.4], pole: [0.9, -0.6, 0] }],
    [1, STANCE]],
  dive: (y, z, rig) => {
    const hz = z - 0.22 - rig.reach * 0.95 - (rig.shY - rig.hips.rp.y); // the body lies behind the stretched arms
    return [
      [0, STANCE],
      [0.15, { legL: [-1.15, 1.45, 0.1], legR: [0.75, 0.5, 0.9], hips: [0.8, 0, 0], chest: [0.12, 0, 0], head: [-0.7, 0, 0], hipsZ: hz * 0.4, both: [0.14, 0.95, 0.5 + hz * 0.3], pole: [0.7, -0.4, 0] }],
      [0.28, { plant: 0, hipsY: -0.6, hipsZ: hz * 0.85, legL: [1.1, 0.75, 1.5], legR: [1.5, 0.35, 1.7], hips: [1.4, 0, 0], chest: [-0.18, 0, 0], head: [-0.85, 0, 0], both: [0.1, 0.36, z - 0.2, 'abs'], pole: [1, 0.2, 0] }],
      [HIT, { plant: 0, hipsY: -0.81, hipsZ: hz, legL: [1.5, 0.35, 1.9], legR: [1.62, 0.12, 2.0], wide: 0.14, hips: [1.5, 0, 0], chest: [-0.32, 0, 0], head: [-0.85, 0, 0], both: [0.06, y - 0.12, z - 0.22, 'abs'], pole: [1, 0.1, 0], ext: [0.2, 0.2] }],
      [0.55, { plant: 0, hipsY: -0.83, hipsZ: hz + 0.04, legL: [1.6, 0.25, 2.1], legR: [1.56, 0.5, 2.0], wide: 0.16, hips: [1.52, 0, 0], chest: [-0.42, 0, 0], head: [-0.8, 0, 0], both: [0.12, 0.36, z - 0.08, 'abs'], pole: [1, 0.1, 0], ext: [0.4, 0.4] }],
      [0.8, { plant: 0, hipsY: -0.5, hipsZ: hz * 0.6 - 0.12, legL: [-0.55, 1.95, 0.7], legR: [0.2, 1.75, 1.3], hips: [1.0, 0, 0], chest: [0.05, 0, 0], head: [-0.7, 0, 0], both: [0.26, 0.1, 0.42 + hz * 0.6, 'abs'], pole: [1, 0, -0.5], ext: [0.9, 0.9] }],
      [1, STANCE]];
  },
};
// a drop: lunges for the ball, too late, and the hands come up empty
KEYS.miss = (y, z) => [
  [0, STANCE],
  [0.18, { legL: [-1.05, 1.4, 0], legR: [0.6, 0.4, 0.7], wide: 0.16, hips: [0.7, 0.12, 0], chest: [0.35, 0, 0], head: [-0.6, 0, 0], hipsZ: 0.18, both: [0.12, 0.55, z - 0.5, 'abs'], pole: [0.8, -0.5, -0.2], ext: [-0.3, -0.3] }],
  [0.36, { legL: [-1.3, 1.95, 0.1], legR: [0.95, 0.5, 1.0], wide: 0.18, hips: [0.95, 0.15, 0], chest: [0.3, 0.05, 0], head: [-0.75, 0, 0], hipsZ: 0.3, both: [0.1, 0.22, z - 0.3, 'abs'], pole: [0.8, -0.3, 0], ext: [-0.6, -0.6] }],   // full stretch, the ball is already past
  [0.56, { legL: [-1.2, 2.15, 0.15], legR: [0.95, 2.0, 1.0], wide: 0.17, hips: [0.95, 0.3, 0.1], chest: [0.62, 0.32, 0.15], head: [0.55, 0.45, 0], hipsZ: 0.26, hL: [0.3, 0.06, z * 0.42, 'abs'], hR: [-0.24, 0.38, z * 0.36, 'abs'], pole: [0.8, -0.8, 0] }],   // down on one knee, a hand on the floor, head down
  [0.8, { legL: [-1.1, 2.0, 0.15], legR: [0.85, 1.9, 0.9], wide: 0.17, hips: [0.85, -0.2, 0.05], chest: [0.55, -0.2, 0.1], head: [0.5, -0.4, 0], hipsZ: 0.2, hL: [0.3, 0.08, z * 0.4, 'abs'], hR: [-0.24, 0.5, z * 0.3, 'abs'], pole: [0.8, -0.8, 0] }],   // shakes the head
  [1, STANCE]];

const SERVE_HOLD = { legL: [-0.2, 0.22, 0], legR: [0.14, 0.12, 0.05], wide: 0.09, hips: [0.02, -0.15, 0], chest: [0.06, -0.06, 0], head: [-0.06, 0.2, 0],
  hL: [-0.2, 0.79, 0.37, 'abs'], hR: [-0.5, 1.14, 0.3, 'abs'], pL: [0.6, -0.8, -0.2], pR: [-1, -0.5, -0.4], ext: [0.6, 0.1] };

// jump window [leaves the floor, lands] and the smallest jump that still looks like one
const JUMP = { set: [0.3, 0.6, 0.06], spike: [0.22, 0.66, 0.38], serve: [0.24, 0.62, 0.12], block: [0.24, 0.7, 0.3] };
const hop = (m, u) => {
  const j = JUMP[m]; if (!j || u <= j[0] || u >= j[1]) return 0;
  const x = u < HIT ? (HIT - u) / (HIT - j[0]) : (u - HIT) / (j[1] - HIT);
  return 1 - x * x;
};

// Key poses fitted to one body: contact hands at the world height, jump just high enough to reach it.
const _dry = new Float32Array(NP);
function compileMode(mode, rig, scale) {
  const [by, bz] = BALL_AT[mode], y = by / scale, z = bz / scale;
  const desc = KEYS[mode](y, z, rig);
  let air = 0;
  if (JUMP[mode]) {
    const c = desc.find((k) => k[0] === HIT)[1];
    keyPose(c, rig, _dry); rig.solve(_dry, 1, 0, true);
    const S = rig.arm.R.S, reach = rig.reach * 0.985, dx = _dry[P.hRx] - S.x, dz = _dry[P.hRz] - S.z;
    air = Math.max(JUMP[mode][2], _dry[P.hRy] - S.y - Math.sqrt(Math.max(0.01, reach * reach - dx * dx - dz * dz)));
  }
  const us = desc.map((k) => k[0]), ks = desc.map((k) => keyPose(k[1], rig));
  // "abs" heights are world heights; hands ride on the jump, so take the jump off again
  desc.forEach(([u, o], i) => { const a = air * hop(mode, u); for (const c of ['L', 'R']) { const h = o['h' + c] || o.both; if (h && h[3] === 'abs') ks[i][P['h' + c + 'y']] -= a; } });
  return { mode, air, us, ks };
}
// Hermite interpolation: passes through every key, keeps speed through the contact
function samplePose(C, u, out) {
  const { us, ks } = C, n = us.length;
  let i = 0; while (i < n - 2 && u > us[i + 1]) i++;
  const h = us[i + 1] - us[i], t = Math.min(1, Math.max(0, (u - us[i]) / h)), t2 = t * t, t3 = t2 * t;
  const a = ks[i], b = ks[i + 1], p = i > 0 ? ks[i - 1] : null, q = i < n - 2 ? ks[i + 2] : null;
  const k0 = p ? h / (us[i + 1] - us[i - 1]) : 0, k1 = q ? h / (us[i + 2] - us[i]) : 0;
  const h0 = 2 * t3 - 3 * t2 + 1, h1 = t3 - 2 * t2 + t, h2 = -2 * t3 + 3 * t2, h3 = t3 - t2;
  for (let j = 0; j < NP; j++) {
    const lo = Math.min(a[j], b[j]), hi = Math.max(a[j], b[j]), m = (hi - lo) * 0.2;
    const v = h0 * a[j] + h1 * (p ? (b[j] - p[j]) * k0 : 0) + h2 * b[j] + h3 * (q ? (q[j] - a[j]) * k1 : 0);
    out[j] = Math.min(hi + m, Math.max(lo - m, v));
  }
  out[P.air] = C.air * hop(C.mode, u);
  return out;
}

// ───────────────────────────────────────── GLB models
// createCharacter() always returns the procedural figure at once. If models/<kindId>.glb exists it is
// loaded in the background (once per kind) and swapped in under the same group. A mode plays its own
// clip; without one, the model's bones are posed like the procedural figure; without a known skeleton
// the `hit` clip or a whole-body motion stands in.

let MODEL_BASE = 'models/';
try { MODEL_BASE = new URL('../models/', import.meta.url).href; } catch (e) { /* non-hierarchical module URL */ }
export const MODEL_OPTIONS = {
  enabled: true,     // set false before creating characters to skip GLB loading entirely
  base: MODEL_BASE,  // folder holding <kindId>.glb
  urls: {},          // per-kind URL overrides, e.g. { milo: 'https://…/milo.glb' }
  yaw: {},           // per-kind extra rotation (radians) for a model that does not face +z
  height: 2.0,       // metres at scale 1
  teamTint: 0.78,    // how strongly jersey and shorts of a textured model take the team colour (0 = off)
  clips: true,       // false: ignore clips and pose the bones (for comparing)
  hitClips: false,   // true: hits and cheer play the files' clips instead of the posed versions
  status: {},        // per-kind 'loading' | 'ok' | 'missing' (read-only, for debugging)
  // resolves when every model asked for so far has loaded or failed: render the portraits again then
  ready: () => Promise.all([...modelCache.values()].map((e) => e.promise)).then(() => new Promise((r) => setTimeout(r, 0))),
};

const CLIP_WORDS = {
  idle: ['idle', 'breath', 'stand', 'rest'], ready: ['ready', 'guard', 'stance'],
  run: ['run', 'sprint', 'jog', 'walk'], cheer: ['cheer', 'victory', 'celebrat', 'dance', 'happy'],
  sad: ['sad', 'defeat', 'lose', 'lost', 'cry', 'disappoint'],
  dig: ['dig', 'bump', 'receive'], set: ['volleyset', 'overhead'], spike: ['spike', 'smash'], serveHold: ['servehold'],
  serve: ['serve'], block: ['block'], dive: ['dive', 'sprawl'], hit: ['hit', 'jump', 'attack', 'strike', 'swing'],
};
const clipName = (c) => c.name.toLowerCase().split(/[|:]/).pop().trim();
const CLIP_IDS = new Set(Object.keys(CLIP_WORDS).map((m) => m.toLowerCase()));
function pickClip(clips, mode) {
  return clips.find((c) => clipName(c) === mode.toLowerCase())
    || CLIP_WORDS[mode].map((w) => clips.find((c) => !CLIP_IDS.has(clipName(c)) && clipName(c).includes(w))).find(Boolean) || null;
}

// Keep clips in place: zero the horizontal motion of the root bone (Mixamo-style root motion).
function stripRootMotion(gltf) {
  let root = null;
  gltf.scene.traverse((o) => { if (!root && o.isBone && !(o.parent && o.parent.isBone)) root = o; });
  if (!root) return;
  for (const clip of gltf.animations) {
    if (clipName(clip) !== 'run') continue; // the other clips lean and lunge around the origin on purpose
    for (const tr of clip.tracks) {
      const [node, prop] = tr.name.split('.');
      if (prop !== 'position' || node !== root.name) continue;
      const v = tr.values, x0 = v[0], z0 = v[2];
      for (let i = 0; i < v.length; i += 3) { v[i] = x0; v[i + 2] = z0; }
    }
  }
}

let loaderP = null;
const getLoader = () => (loaderP ||= Promise.all([
  import('../vendor/jsm/loaders/GLTFLoader.js'), import('../vendor/jsm/utils/SkeletonUtils.js'),
]).then(([L, SU]) => ({ loader: new L.GLTFLoader(), SU })));

// A .json model is the same .glb stored as base64 text, for hosts that serve no .glb files.
function loadGltf(loader, url) {
  if (!url.endsWith('.json')) return loader.loadAsync(url);
  return fetch(url).then((r) => r.json()).then((j) => {
    const bin = atob(j.glb), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return loader.parseAsync(bytes.buffer, '');
  });
}

const modelCache = new Map(); // by URL, so kinds sharing a file share one load
function requestModel(kindId) {
  if (!MODEL_OPTIONS.enabled || (MODEL_OPTIONS.skip || []).includes(kindId)) return null;
  const url = MODEL_OPTIONS.urls[kindId] || MODEL_OPTIONS.base + kindId + '.glb';
  let e = modelCache.get(url);
  if (!e) {
    e = { gltf: null, SU: null, fit: null, contact: {} };
    e.promise = getLoader()
      .then(({ loader, SU }) => loadGltf(loader, url).then((gltf) => { stripRootMotion(gltf); prepareModel(gltf); e.gltf = gltf; e.SU = SU; return e; }))
      .catch(() => null);
    modelCache.set(url, e);
  }
  if (!e.gltf) {
    MODEL_OPTIONS.status[kindId] = 'loading';
    e.promise.then((r) => { MODEL_OPTIONS.status[kindId] = r ? 'ok' : 'missing'; });
  } else MODEL_OPTIONS.status[kindId] = 'ok';
  return e;
}

// Once per file: coarse shadow triangles and a "jersey" mask taken from the skin weights.
function prepareModel(gltf) {
  const box = new THREE.Box3().setFromObject(gltf.scene, true), h = box.max.y - box.min.y;
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry, n = g.attributes.position.count, mask = new Float32Array(n);
    if (o.isSkinnedMesh) {
      const w = o.skeleton.bones.map((b) => (/Spine|Shoulder/.test(b.name) ? 1 : /Hips/.test(b.name) ? 0.9 : /UpLeg/.test(b.name) ? 0.35 : 0));
      const si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
      for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) mask[i] += w[si.getComponent(i, k)] * sw.getComponent(i, k);
    }
    g.setAttribute('aTeam', new THREE.BufferAttribute(mask, 1));
    if (g.index) { g.computeBoundingBox(); addShadowLod(g, (h / 2) * 0.06); }
  });
}

// Rest-pose bounds of a model, computed once per kind (skinned vertices included).
function modelFit(e) {
  if (!e.fit) {
    e.gltf.scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(e.gltf.scene, true);
    if (box.isEmpty()) box.set(V3(-0.5, 0, -0.5), V3(0.5, 1, 0.5));
    e.fit = { box, h: Math.max(1e-4, box.max.y - box.min.y) };
  }
  return e.fit;
}

// Clone a model material and inject dim / ice / flash, the team colour on the clothes and a warm rim.
function patchModelMaterial(src, mu) {
  const m = src.clone();
  m.userData.emissive0 = m.emissiveIntensity ?? 1;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, mu);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aTeam;\nvarying float vTeam;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTeam = aTeam;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uDim, uIce, uFlash, uTint, uLit;\nuniform vec3 uTeam;\nvarying float vTeam;')
      .replace('#include <lights_physical_pars_fragment>', RAMPED_LIGHTS)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 base = diffuseColor.rgb;
          float l = dot(base, vec3(0.2126, 0.7152, 0.0722));
          // clothes take the team colour and keep their light and dark parts; skin (warm, mid) stays
          float warm = smoothstep(1.25, 1.7, base.r / max(base.b, 0.004)) * smoothstep(0.03, 0.1, l) * (1.0 - smoothstep(0.75, 0.95, (base.r - base.b) / max(base.r, 0.004)));
          float cloth = smoothstep(0.45, 0.85, vTeam) * (1.0 - warm) * uTint;
          vec3 dyed = uTeam * (0.3 + 1.15 * sqrt(l));
          base = mix(base, dyed, cloth);
          l = dot(base, vec3(0.2126, 0.7152, 0.0722));
          vec3 ice = mix(base, vec3(l), 0.45) * vec3(0.62, 0.84, 1.05) + vec3(0.03, 0.07, 0.12);
          diffuseColor.rgb = mix(base, ice, uIce * 0.85);
          float l2 = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(l2 * 0.45 + 0.16), uDim * 0.9);
        }`)
      .replace('#include <opaque_fragment>', `{
          float fres = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
          float rim = pow(fres, 2.6) * (0.5 + 0.5 * saturate(normal.y + 0.35));
          outgoingLight += rim * 0.34 * mix(mix(diffuseColor.rgb + 0.2, uTeam + 0.15, 0.45), vec3(0.85, 0.96, 1.0), uIce) * (1.0 - uDim * 0.7);
          outgoingLight += uFlash * rim * 0.7 * vec3(1.0, 0.92, 0.75);
          outgoingLight += uLit * (rim * 0.45 + diffuseColor.rgb * 0.05);
        }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'ssq-glb-v4';
  return m;
}

// Where the palms should be at the contact [height, in front, side]: behind the ball or under it.
const palmAt = (m) => { const [y, z] = BALL_AT[m]; return { set: [2.0, z - 0.12, 0], spike: [2.9, z - 0.24, -0.05], serve: [2.5, z - 0.24, -0.05], block: [2.9, z - 0.26, 0], dive: [0.12, z - 0.23, 0] }[m]; };
const reachIn = (u) => smooth(0.04, 0.34, u) * (1 - smooth(0.46, 0.85, u));

// Builds the swapped-in model for one character.
function attachModel(e, kind, team, group, outline) {
  const s = kind.scale, fit = modelFit(e);
  const inst = e.SU.clone(e.gltf.scene);
  const k = (MODEL_OPTIONS.height * s) / fit.h;
  const fitG = new THREE.Group();
  fitG.scale.setScalar(k);
  fitG.position.set(0, -fit.box.min.y * k, 0);
  fitG.add(inst);
  const holder = new THREE.Group();
  holder.name = 'glb-' + kind.id;
  holder.rotation.y = MODEL_OPTIONS.yaw[kind.id] || 0;
  holder.add(fitG);

  const rig = modelRig(inst, k / s, V3(0, -fit.box.min.y * (k / s), 0));
  const mu = { uDim: { value: 0 }, uIce: { value: 0 }, uFlash: { value: 0 }, uLit: { value: 0 }, uTint: { value: MODEL_OPTIONS.teamTint }, uTeam: { value: col(TEAM[team]) } };
  const mats = [], hulls = [], meshes = [];
  inst.traverse((o) => { if (o.isMesh) meshes.push(o); });   // listed first: the outline copies are added as children
  meshes.forEach((o) => {
    o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false;
    useShadowLod(o);
    const hull = addOutline(o, outline.mat); if (hull) hulls.push(hull);
    const list = (Array.isArray(o.material) ? o.material : [o.material]).map((m) => patchModelMaterial(m, mu));
    o.material = Array.isArray(o.material) ? list : list[0];
    mats.push(...list);
  });

  const clips = MODEL_OPTIONS.clips ? e.gltf.animations || [] : [];
  const mixer = clips.length ? new THREE.AnimationMixer(inst) : null;
  const clipFor = {};
  for (const m of Object.keys(CLIP_WORDS)) clipFor[m] = pickClip(clips, m);
  if (!rig) for (const m of ['spike', 'serve', 'block', 'set', 'dig', 'dive']) clipFor[m] ||= clipFor.hit;

  // How far each contact clip misses the ball on this body, measured once per file. The whole body is
  // nudged by that much around the contact. Bodies too tall for a clip (Boulder) would have to sink into
  // the floor, so they use the posed bones, which bend the arm instead.
  if (mixer && rig) for (const m of Object.keys(KEYS)) {
    const clip = clipFor[m], id = m + s;
    if (!clip || m === 'dig') continue;
    if (!e.contact[id]) {
      const a = mixer.clipAction(clip); a.play(); a.time = clip.duration * HIT; mixer.update(0);
      holder.updateMatrixWorld(true);
      const palm = (c) => { const at = (r) => rig.b.find((b) => b.role === r + c).bone.getWorldPosition(new THREE.Vector3()); const h = at('ha'); return h.addScaledVector(at('fa').sub(h), -0.33); };
      const p = palm('R'); if (m !== 'spike' && m !== 'serve' && m !== 'dive') p.add(palm('L')).multiplyScalar(0.5);
      const [y, z, x] = palmAt(m);
      e.contact[id] = { x: x - p.x, y: y - p.y, z: z - p.z };
      mixer.stopAllAction();
    }
    const dy = e.contact[id].y;
    if (dy < -0.08 || (!JUMP[m] && dy > 0.08)) clipFor[m] = null;
  }
  // Two modes are always posed on a known skeleton: the held ball sits right of the body, and the dig
  // platform has to lie under the ball along the whole forearm, which one offset cannot fix.
  if (rig) clipFor.serveHold = clipFor.dig = null;
  // hits and the celebration are posed here on every rigged body: the same big anticipation and follow-through for all six
  if (rig && !MODEL_OPTIONS.hitClips) for (const m of ['set', 'spike', 'serve', 'block', 'dive', 'miss', 'cheer']) clipFor[m] = null;

  group.add(holder);

  let cur = null, w = 0, lastSeq = -1, firstPose = true;   // first frame: straight into the pose, never through the bind (T) pose
  const saved = rig ? rig.b.map((b) => ({ q: b.bone.quaternion.clone(), p: b.bone.position.clone() })) : [];
  // Clip changes blend from the pose on screen, never through the mixer's crossFadeTo: when two fades overlap
  // (ready, run, ready within 0.16 s) its weights add up to less than 1 and the mixer fills the gap with the
  // bind pose, which is a T-pose. Here exactly one action plays at weight 1, and the bones ease from a snapshot.
  const allBones = [];
  inst.traverse((o) => { if (o.isBone) allBones.push(o); });
  const fade = { t: 1, dur: 0.16, q: allBones.map(() => new THREE.Quaternion()), p: allBones.map(() => new THREE.Vector3()) };
  const play = (clip, dur) => {
    const a = mixer.clipAction(clip);
    if (a === cur && !dur) return;
    if (cur) { allBones.forEach((b, i) => { fade.q[i].copy(b.quaternion); fade.p[i].copy(b.position); }); fade.t = 0; fade.dur = dur ? Math.min(0.1, dur * 0.2) : 0.16; }
    mixer.stopAllAction();
    a.reset();
    a.setLoop(dur ? THREE.LoopOnce : THREE.LoopRepeat, dur ? 1 : Infinity);
    a.clampWhenFinished = !!dur;
    a.timeScale = dur ? clip.duration / dur : 1;
    a.setEffectiveWeight(1).play();
    cur = a;
  };

  const yaw0 = holder.rotation.y;
  return {
    holder, rig, mixer, yaw0, hulls,
    has: (m) => !!clipFor[m],
    update(dt, t, st) {
      const own = clipFor[st.mode], posed = !!rig && (!own || st.mode === 'frozen');
      if (mixer && st.seq !== lastSeq) {
        lastSeq = st.seq;
        if (own) play(own, st.once ? st.dur : 0); else if (!posed && clipFor.idle) play(clipFor.idle, 0);
      }
      w = rig ? (firstPose ? (posed ? 1 : 0) : Math.min(1, Math.max(0, w + (posed ? 1 : -1) * dt / (st.once ? 0.08 : 0.16)))) : 0;
      firstPose = false;
      if (!mixer && rig) w = 1;
      if (mixer && w < 0.999) {
        if (rig) rig.b.forEach((b, i) => { b.bone.quaternion.copy(saved[i].q); if (i === 0) b.bone.position.copy(saved[i].p); });
        if (cur && st.mode === 'run') cur.timeScale = st.stride;
        mixer.update(dt);
        if (rig) rig.b.forEach((b, i) => { saved[i].q.copy(b.bone.quaternion); if (i === 0) saved[i].p.copy(b.bone.position); });
        if (fade.t < 1) {                              // ease from the snapshot taken at the clip change
          fade.t = Math.min(1, fade.t + dt / fade.dur);
          const k = smooth(0, 1, fade.t);
          allBones.forEach((b, i) => { _fq.copy(b.quaternion); b.quaternion.copy(fade.q[i]).slerp(_fq, k); b.position.lerpVectors(fade.p[i], b.position, k); });
        }
      }
      if (rig && w > 0.001) rig.solve(st.pose, smooth(0, 1, w), st.ground / s);
      const miss = st.once && own ? e.contact[st.mode + s] : null, k = miss ? reachIn(st.u) : 0;
      const y = st.once ? (miss && JUMP[st.mode] ? hop(st.mode, st.u) * miss.y : 0) - st.ground : st.float;
      holder.position.set(miss ? miss.x * k : 0, y * (1 - w), miss ? miss.z * k : 0);
      if (!rig && !own) { // unknown skeleton and no clip: move the whole body
        const A = st.pose;
        holder.position.y = st.once ? hop(st.mode, st.u) * 0.7 - st.ground : st.float + Math.abs(Math.sin(t * 6)) * (st.mode === 'run' || st.mode === 'cheer' ? 0.1 : 0.01);
        holder.rotation.x = (A[P.hipsRX] + A[P.chestRX]) * 0.5;
      }
      mu.uDim.value = st.dim; mu.uIce.value = st.ice; mu.uFlash.value = st.flash; mu.uLit.value = st.lit; mu.uTint.value = MODEL_OPTIONS.teamTint;
      for (const m of mats) if (m.emissiveIntensity !== undefined) m.emissiveIntensity = m.userData.emissive0 * (1 - st.dim * 0.8);
    },
    dispose() { mats.forEach((m) => m.dispose()); mixer?.stopAllAction(); },
  };
}

// Wind-up while the person drags, added on top of any pose or clip: the chest leans back, the hitting arm
// goes up behind the head, the other arm points ahead. Works on any skeleton: the turns are about the body's own
// left-right axis, taken into each bone's parent frame.
const _wq = new THREE.Quaternion(), _wq2 = new THREE.Quaternion(), _wa = new THREE.Vector3();
function turnBones(rig, root, list) {
  root.updateWorldMatrix(true, true);
  root.getWorldQuaternion(_wq);
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(_wq);
  for (const [role, ang, last] of list) {
    if (Math.abs(ang) < 1e-3) continue;
    const all = rig.b.filter((e) => e.role === role), e = last ? all[all.length - 1] : all[0];
    if (!e || !e.bone.parent) continue;
    e.bone.parent.getWorldQuaternion(_wq2).invert();
    _wa.copy(right).applyQuaternion(_wq2).normalize();
    e.bone.quaternion.premultiply(_wq2.setFromAxisAngle(_wa, ang));
  }
}
function windUp(rig, root, k) {
  turnBones(rig, root, [['chest', -0.3 * k, true], ['head', -0.16 * k, true], ['uaR', 1.75 * k], ['faR', -1.1 * k], ['uaL', -0.45 * k]]);
}

// The hit itself, louder: extra swing at the contact (u = 0.4) on top of any clip or pose, plus squash and stretch
// of the whole body. Angles turn about the body's left-right axis: positive = forward/down for the chest, back/up for an arm.
const bump = (u, a, b, c) => (u < b ? smooth(a, b, u) : 1 - smooth(b, c, u));
function accent(mode, u, t) {
  const A = { chest: 0, uaR: 0, faR: 0, uaL: 0, st: 0 };
  switch (mode) {
    case 'spike': case 'serve': {                      // arch back, then the whip through the ball
      const back = bump(u, 0.18, 0.34, 0.42), through = bump(u, 0.36, 0.47, 0.72);
      A.chest = -0.15 * back + 0.25 * through; A.uaR = 0.3 * back - 0.45 * through; A.faR = -0.3 * back + 0.2 * through;
      A.st = 0.08 * bump(u, 0.2, 0.36, 0.5) - 0.07 * bump(u, 0.62, 0.72, 0.9);
      break;
    }
    case 'set': {                                      // dip, then everything extends through the ball
      const push = bump(u, 0.32, 0.46, 0.68);
      A.uaR = A.uaL = -0.15 * push;
      A.st = -0.06 * bump(u, 0.08, 0.22, 0.34) + 0.08 * push;
      break;
    }
    case 'dig': {                                      // drop low, then the platform lifts the ball
      const lift = bump(u, 0.34, 0.46, 0.7);
      A.uaR = A.uaL = -0.2 * lift;
      A.st = -0.07 * bump(u, 0.1, 0.28, 0.4) + 0.05 * lift;
      break;
    }
    case 'block': {                                    // both hands press over the net
      const press = bump(u, 0.34, 0.46, 0.68);
      A.uaR = A.uaL = -0.2 * press;
      A.st = 0.07 * bump(u, 0.22, 0.38, 0.55) - 0.05 * bump(u, 0.62, 0.74, 0.92);
      break;
    }
    case 'cheer': A.st = 0.05 * Math.abs(Math.sin(t * 6.2)); break;   // the celebrations themselves are in loopPose
  }
  return A;
}

// ───────────────────────────────────────── createCharacter

export function createCharacter(kindId, team = 'player') {
  const kind = KIND_BY_ID[kindId] || KINDS[0];
  const d = DEFS[kind.id], id = kind.id, s = kind.scale;
  if (!TEAM[team]) team = 'player';

  const group = new THREE.Group();
  group.name = 'char-' + id + '-' + team;
  const body = new THREE.Group();
  body.scale.setScalar(s);
  group.add(body);

  const mat = makeCharMaterial(getAtlas(id, team));
  const u = mat.userData.u;
  const bones = makeBones(d);
  const mesh = new THREE.SkinnedMesh(getCharGeometry(id, team), mat);
  mesh.add(bones[0]);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  const rig = proceduralRig(bones, mesh);
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  useShadowLod(mesh);
  body.add(mesh);

  const ice0 = shardAssets();
  const shards = new THREE.Mesh(ice0.geo, ice0.mat);
  shards.visible = false;
  body.add(shards);

  // tap target
  const hitMesh = new THREE.Mesh(HIT_GEO, HIT_MAT);
  hitMesh.visible = false;
  hitMesh.scale.setScalar(s);
  hitMesh.position.y = 1.05 * s;
  group.add(hitMesh);

  // lit: a thin white outline (see addOutline); the procedural body gets its copy now, a model when it arrives
  const outline = { mat: outlineMaterial(), hulls: [] };
  outline.hulls.push(addOutline(mesh, outline.mat));
  const badge = new THREE.Sprite(badgeMaterial());
  badge.center.set(0.5, 0.1); badge.renderOrder = 10; badge.visible = false;
  group.add(badge);
  let badgeOn = false, badgeK = 0, badgeY = 0;
  let cheerV = 0, cheers = 0;
  let litT = 0, litPop = 0, litV = 0, aimYaw = null, aimPull = 0, aimW = 0, aimOff = 0, pullK = 0;

  let model = null, disposed = false, lastT = 0;
  let mode = 'idle', seq = 0, once = false, u01 = 0, dur = 0.5, key = null;
  let runPh = Math.random() * 6, vx = 0, vz = 0, speed = kind.speed, seen = false;
  let dimTarget = 0, ice = 0, first = true, prevY = 0, blend = 1, blendDur = 0.2;
  const last = new THREE.Vector3(), seed = Math.random() * 10;
  const cur = new Float32Array(NP), tgt = new Float32Array(NP), from = new Float32Array(NP);
  const extras = (d.extras || []).map((e, i) => { const bone = bones[B[e.name]]; return { bone, cfg: e, y0: bone.position.y, a: 0, v: 0, ph: (e.ph || 0) + i }; });
  const fl = d.float || 0;
  const tempo = { ember: 1.35, boulder: 0.75, glace: 0.85 }[id] || 1;

  const S = (k, v) => { tgt[P[k]] = v; };
  const add = (k, v) => { tgt[P[k]] += v; };
  const both = (k, v) => { S(k.replace('#', 'L'), v); S(k.replace('#', 'R'), v); };
  const out = (k, v) => { S(k.replace('#', 'L'), v); S(k.replace('#', 'R'), -v); };
  const legs = (kl, kr) => { S('thLX', -kl * 0.5); S('shLX', kl); S('thRX', -kr * 0.5); S('shRX', kr); };

  function loopPose(t, dt, R) {
    tgt.fill(0); S('plant', 1);
    out('ua#Z', 0.12); both('fa#X', -0.28); out('th#Z', 0.06);
    switch (mode) {
      case 'idle': {
        const w = t * 0.95 * tempo + seed, b = Math.sin(t * 2.3 * tempo + seed);
        legs(0.14 + b * 0.035, 0.14 + b * 0.035);
        S('hipsX', Math.sin(w) * 0.02); S('hipsRZ', Math.sin(w) * 0.03); S('chestRZ', -Math.sin(w) * 0.03); S('shrug', 0.1 + b * 0.1);
        S('chestRY', Math.sin(w * 0.6) * 0.07); S('chestRX', 0.03 + b * 0.012);
        S('headRZ', Math.sin(w + 0.8) * 0.04); S('headRY', Math.sin(w * 0.5 + 1) * 0.16); S('headRX', Math.sin(w * 0.7 + 2) * 0.04);
        const sw = Math.sin(t * 2.3 * tempo + seed + 1) * 0.05;
        S('uaLX', sw); S('uaRX', -sw);
        if (id === 'boulder') { out('th#Z', 0.12); out('ua#Z', 0.26); both('fa#X', -0.5); }
        if (id === 'mirage') { add('hipsRZ', 0.08); add('chestRZ', -0.1); S('uaRZ', -0.55); S('faRX', -1.5); S('uaRX', 0.35); S('headRZ', 0.1); S('thRZ', -0.16); } // hand on the hip
        if (id === 'glace') { both('ua#X', -0.2); both('fa#X', -1.15); out('ua#Z', -0.12); }
        if (id === 'ember') { out('ua#Z', 0.22); both('fa#X', -1.5); add('uaLX', -0.25); add('uaRX', -0.25); legs(0.3 + Math.abs(b) * 0.12, 0.3 + Math.abs(b) * 0.12); }
        if (id === 'milo') { legs(0.22 + b * 0.05, 0.22 + b * 0.05); out('ua#Z', 0.16); both('fa#X', -0.55); both('ext#', 0.1); }
        if (fl) { legs(0.35 + Math.sin(t * 1.3) * 0.12, 0.45 - Math.sin(t * 1.3) * 0.12); S('plant', 0); both('ft#X', 0.5); }
        break;
      }
      case 'ready': { // low, wide, on the toes, never still
        const b = Math.sin(t * 5.2 * tempo + seed), w = Math.sin(t * 2.6 * tempo + seed);
        keyPose(STANCE, R, tgt);
        legs(0.95 + b * 0.1 + w * 0.1, 0.95 + b * 0.1 - w * 0.1);
        both('ft#X', 0.06); S('hipsX', w * 0.035); S('hipsRZ', w * 0.035); S('chestRZ', -w * 0.05);
        add('hLy', b * 0.02); add('hRy', b * 0.02); S('headRY', Math.sin(t * 0.9 + seed) * 0.08);
        break;
      }
      case 'run': {
        const k = Math.min(1.15, speed / 3.2), side = Math.atan2(vx, Math.abs(vz) + 0.01), back = vz < -0.35 ? -1 : 1;
        runPh += dt * Math.max(6, (speed / 1.25) * Math.PI) * back;
        const sn = Math.sin(runPh), cs = Math.cos(runPh), turn = Math.max(-0.9, Math.min(0.9, side * back)) * (Math.abs(vx) > 0.3 ? 1 : 0);
        S('hipsRX', (back > 0 ? 0.14 : 0.06) * k); S('chestRX', back > 0 ? 0.2 * k : 0.04); S('headRX', -0.28 * k);
        S('hipsRY', -sn * 0.14 + turn); S('chestRY', sn * 0.3 - turn * 0.8); S('headRY', -sn * 0.14 - turn * 0.15);
        S('hipsRZ', cs * 0.04); S('hipsY', Math.abs(cs) * 0.05 - 0.02);
        S('thLX', -sn * 0.8 * k - 0.18); S('thRX', sn * 0.8 * k - 0.18);
        S('shLX', 0.3 + 1.35 * k * Math.max(0, cs)); S('shRX', 0.3 + 1.35 * k * Math.max(0, -cs));
        S('ftLX', sn < 0 ? 0.5 * -sn : -0.2 * sn); S('ftRX', sn > 0 ? 0.5 * sn : 0.2 * sn);
        S('uaLX', sn * 0.85 * k + 0.1); S('uaRX', -sn * 0.85 * k + 0.1); out('ua#Z', 0.2);
        S('faLX', -1.45 + sn * 0.25); S('faRX', -1.45 - sn * 0.25);
        out('th#Z', 0.03);
        if (fl) { S('shLX', tgt[P.shLX] * 0.5 + 0.3); S('shRX', tgt[P.shRX] * 0.5 + 0.3); both('ft#X', 0.6); }
        break;
      }
      case 'serveHold': {
        const b = Math.sin(t * 2.1 + seed);
        keyPose(SERVE_HOLD, R, tgt);
        add('shLX', b * 0.04); add('shRX', b * 0.04); add('chestRX', b * 0.012); S('headRX', -0.06 + Math.sin(t * 0.8) * 0.04);
        break;
      }
      case 'frozen': {
        legs(0.35, 0.3); S('chestRX', 0.14); out('ua#Z', 0.28); both('ua#X', -0.45); both('fa#X', -1.25); S('headRX', -0.05); S('shrug', 0.9);
        S('chestRZ', Math.sin(t * 47) * 0.006);
        break;
      }
      case 'portrait': { S('chestRX', 0.02); S('headRX', 0.02); out('ua#Z', 0.2); both('fa#X', -0.5); break; }
      case 'call': {   // "give it to me": both arms up and wide in a V, waving, bouncing on the toes. The V reads from above.
        const w = Math.sin(t * 6.5 + seed), b = Math.sin(t * 9 + seed), hopY = Math.max(0, b) * 0.09;
        keyPose({ knees: 0.22 + Math.max(0, -b) * 0.25, toes: 0.5, wide: 0.13, hips: [0.0, 0, 0], chest: [-0.14, 0, w * 0.05], head: [-0.55, 0, w * 0.06],
          both: [0.62, 2.12, 0.12], pole: [1, -0.1, -0.3], ext: [0.7, 0.7], shrug: 0.9 }, R, tgt);
        add('hLx', w * 0.13); add('hRx', w * 0.13); add('hLy', Math.max(0, w) * 0.06); add('hRy', Math.max(0, -w) * 0.06); add('air', hopY);
        break;
      }
      case 'cheer': {                                // three celebrations; a new one each time
        const ph = t * 6.2 + seed;
        if (cheerV === 0) {                          // jump with both fists up
          const air = Math.abs(Math.sin(ph)), land = Math.max(0, 0.35 - air) * 2.2;
          add('air', air * 0.32);
          legs(0.15 + land, 0.15 + land); both('ft#X', air * 0.8);
          out('ua#Z', 2.6 + Math.sin(ph * 2) * 0.14); both('fa#X', -0.45 + Math.sin(ph * 2) * 0.3); S('shrug', 1);
          S('headRX', -0.3); S('headRZ', Math.sin(ph) * 0.08); S('chestRX', -0.15);
        } else if (cheerV === 1) {                   // "yes!": knees bend, one fist pulls down hard, twice a second
          const pull = Math.max(0, Math.sin(t * 8 + seed)), k = pull * pull;
          keyPose({ knees: 0.6 + 0.6 * k, wide: 0.22, hips: [0.18 + 0.15 * k, 0, 0], chest: [0.15 + 0.3 * k, -0.25, 0], head: [-0.2 + 0.25 * k, -0.3, 0],
            hR: [-0.3, 1.9 - 0.75 * k, 0.32], hL: [0.32, 1.0, 0.1], pR: [-1, -0.2, 0], ext: [0, 0.3], shrug: 0.5 }, R, tgt);
        } else {                                     // points to the sky, leaning back, bouncing on the toes
          const w = Math.sin(t * 3 + seed), hop = Math.abs(Math.sin(t * 6 + seed));
          keyPose({ knees: 0.3 + 0.2 * (1 - hop), toes: 0.4, wide: 0.16, hips: [-0.06, w * 0.15, 0], chest: [-0.28, w * 0.2, 0.06], head: [-0.65, 0.15, 0],
            hR: [-0.12, 2.18, 0.12], hL: [0.24, 1.25, 0.3], pR: [-1, 0, 0], pL: [1, -0.7, -0.3], ext: [0, -0.3], shrug: 0.8 }, R, tgt);
          add('air', hop * 0.05);
        }
        break;
      }
      case 'sad': {
        legs(0.22, 0.18);
        S('hipsRX', 0.05); S('chestRX', 0.34); S('headRX', 0.42); S('headRZ', Math.sin(t * 0.7 + seed) * 0.06); S('headRY', Math.sin(t * 0.9 + seed) * 0.14);
        both('ua#X', -0.3); out('ua#Z', 0.03); both('fa#X', -0.15); S('shrug', -0.5 + Math.sin(t * 1.4 + seed) * 0.15);
        break;
      }
    }
  }

  function start(m, length) {
    const isOnce = m in KEYS;
    if (!isOnce && m === mode && !once) return;
    from.set(cur); blend = 0;
    if (m === 'cheer' && mode !== 'cheer') cheerV = (cheers++ + Math.floor(seed * 3)) % 3;
    mode = m; once = isOnce; u01 = 0; seq++;
    dur = isOnce ? Math.max(0.15, length || DUR[m]) : 0;
    blendDur = isOnce ? Math.min(0.1, dur * 0.22) : 0.2;
    key = null; // compiled on the next update, for whichever body is shown
  }

  function updateExtras(dt, t) {
    const y = rig.hips.p.y, vy = dt > 0 ? Math.max(-6, Math.min(6, (y - prevY) / dt)) : 0;
    prevY = y;
    const still = mode === 'frozen';
    for (const e of extras) {
      const c = e.cfg;
      if (c.type === 'flame') {
        const f = Math.sin(t * 14 + e.ph) * 0.5 + Math.sin(t * 23 + e.ph * 2) * 0.5;
        e.bone.scale.set(1 - f * 0.025, 1 + f * 0.06 * (1 - ice), 1);
        e.bone.rotation.x = mode === 'run' ? -0.12 : 0;
        continue;
      }
      const target = (mode === 'run' ? 0.45 : 0) + (still ? 0 : Math.sin(t * 2.1 + e.ph + seed) * 0.08) + vy * 0.1 + (cur[P.chestRX] + cur[P.hipsRX]) * 0.5;
      if (still) { e.v = 0; e.a = lerp(e.a, 0.03, damp(10, dt)); }
      else { e.v += ((target - e.a) * 60 - e.v * 6.5) * dt; e.a = Math.max(-1, Math.min(1, e.a + e.v * dt)); }
      if (c.type === 'bounce') { e.bone.position.y = e.y0 + Math.max(-0.03, Math.min(0.03, -e.a * 0.05)); e.bone.rotation.x = -e.a * 0.45; }
      else e.bone.rotation.x = e.a * (c.sign || 1) * (c.parent && c.parent.startsWith('x') ? 0.8 : 1);
    }
  }

  const api = {
    kind, group, hitMesh,
    get mode() { return mode; },
    setMode(m, length) {
      if (m === 'hit') m = 'spike';
      if (m in KEYS || LOOPS.includes(m)) start(m, length);
    },
    setDim(v) { dimTarget = Math.max(0, Math.min(1, v)); },
    setBadge(v) { badgeOn = !!v; },
    setLit(v) { const on = v ? 1 : 0; if (on && !litT) litV = 5; litT = on; },
    // yaw: where the line points, in the same terms as the match's yaw (atan2 of x and z); pull 0..1 = how far the drag goes
    setAim(yaw, pull = 0) { aimYaw = yaw == null || !Number.isFinite(yaw) ? null : yaw; aimPull = Math.max(0, Math.min(1, pull || 0)); },
    update(dt, t) {
      dt = Math.min(dt, 0.1); lastT = t;
      const R = model?.rig || rig;
      // own ground speed, in the direction the character faces: drives stride, lean and backpedalling
      const gp = group.position;
      if (seen && dt > 0) {
        const dx = (gp.x - last.x) / dt, dz = (gp.z - last.z) / dt, c = Math.cos(group.rotation.y), sn = Math.sin(group.rotation.y), k = damp(14, dt);
        const jump = dx * dx + dz * dz > 400; // teleport
        if (!jump) { vx += (c * dx - sn * dz - vx) * k; vz += (sn * dx + c * dz - vz) * k; }
        const v = Math.hypot(vx, vz);
        speed += ((v > 0.4 ? v : kind.speed) - speed) * k;
      }
      last.copy(gp); seen = true;

      if (once) { u01 += dt / dur; if (u01 >= 1) start('ready'); }
      const ground = Math.max(0, gp.y); // match.js may move the character up in a jump: the pose owns the height
      const hover = fl && !once && mode !== 'frozen' && mode !== 'serveHold' && mode !== 'portrait' ? fl + Math.sin(t * 2.4 + seed) * 0.03 : 0;
      if (once) { if (!key || key.rig !== R) { key = compileMode(mode, R, s); key.rig = R; } samplePose(key, u01, tgt); }
      else { loopPose(t, dt, R); tgt[P.air] += ground / s + hover; }

      blend = first ? 1 : Math.min(1, blend + dt / blendDur); first = false;
      if (blend < 1) {
        const k = smooth(0, 1, blend);
        for (const c of ['L', 'R']) { // a hand target only counts where it is in use
          const i = P['ik' + c];
          if (from[i] < 0.01) for (let j = 1; j <= 6; j++) from[i + j] = tgt[i + j];
          else if (tgt[i] < 0.01) for (let j = 1; j <= 6; j++) tgt[i + j] = from[i + j];
        }
        for (let i = 0; i < NP; i++) cur[i] = from[i] + (tgt[i] - from[i]) * k;
      } else cur.set(tgt);

      u.uDim.value += (dimTarget - u.uDim.value) * damp(7, dt);
      ice += ((mode === 'frozen' ? 1 : 0) - ice) * damp(mode === 'frozen' ? 9 : 4, dt);
      u.uIce.value = ice;
      u.uGlow.value = 1 - ice * 0.8;
      u.uFlash.value = once && (mode === 'spike' || mode === 'serve') ? smooth(0.32, HIT, u01) * (1 - smooth(HIT, 0.55, u01)) * 0.8 : 0;
      shards.visible = ice > 0.02;
      if (shards.visible) shards.scale.set(lerp(0.4, 1, ice), ice, lerp(0.4, 1, ice));

      // lit: brighter body, warm rim, and a small hop in scale when it switches on
      u.uLit.value += (litT - u.uLit.value) * damp(12, dt);
      litV += (-litPop * 320 - litV * 16) * dt; litPop += litV * dt;
      // the hit, louder (see accent): squash and stretch on top of the lit hop
      const acc = accent(mode, once ? u01 : 0, t);
      const stretch = acc.st * (1 - ice);
      group.scale.set(1 + litPop * 0.08 - stretch * 0.5, 1 + litPop * 0.08 + stretch, 1 + litPop * 0.08 - stretch * 0.5);
      outline.mat.opacity = smooth(0, 1, u.uLit.value);
      for (const h of model ? model.hulls : outline.hulls) h.visible = u.uLit.value > 0.02;
      // aim: turn toward the line and wind up, over whatever mode plays
      aimW += ((aimYaw == null ? 0 : 1) - aimW) * damp(14, dt);
      if (aimYaw != null) aimOff = Math.atan2(Math.sin(aimYaw - group.rotation.y), Math.cos(aimYaw - group.rotation.y));
      pullK += ((aimYaw == null ? 0 : aimPull) - pullK) * damp(16, dt);
      body.rotation.y = aimOff * aimW;
      if (model) {
        model.update(dt, t, { mode, seq, once, dur, u: u01, pose: cur, ground, float: hover * s, stride: Math.max(0.6, speed / 3.4), dim: u.uDim.value, ice, flash: u.uFlash.value, lit: u.uLit.value });
      } else {
        rig.solve(cur, 1, ground / s);
        updateExtras(dt, t);
      }
      if (model) model.holder.rotation.y = model.yaw0 + aimOff * aimW;
      if (pullK > 0.01) windUp(R, model ? model.holder : body, pullK);
      if (mode !== 'frozen' && (once || mode === 'cheer')) turnBones(R, model ? model.holder : body, [['chest', acc.chest, true], ['uaR', acc.uaR], ['faR', acc.faR], ['uaL', acc.uaL]]);

      badgeK += ((badgeOn ? 1 : 0) - badgeK) * damp(badgeOn ? 12 : 18, dt);
      badge.visible = badgeK > 0.03;
      if (badge.visible) {
        badge.scale.set(0.5 * badgeK, 0.625 * badgeK, 1);
        badgeY += ((mode === 'ready' ? -0.2 : mode === 'dig' ? -0.3 : 0) - badgeY) * damp(8, dt); // stays close to a crouching head
        badge.position.y = (MODEL_OPTIONS.height + badgeY) * s + 0.06 + cur[P.air] * s - ground + Math.sin(t * 4) * 0.035;
      }
    },
    get usingModel() { return !!model; },
    get rig() { return model?.rig || rig; }, // debug: solved hands are rig.arm.L.H / rig.arm.R.H
    dispose() { disposed = true; mat.dispose(); outline.mat.dispose(); model?.dispose(); },
  };
  hitMesh.userData.character = api;

  // GLB swap: synchronous if the model is already loaded, otherwise when it arrives
  const swap = (e) => {
    if (!e || model || disposed) return;
    model = attachModel(e, kind, team, group, outline);
    mesh.visible = false;
    api.update(0, lastT);                              // posed before it is ever drawn: a model never shows its T-pose
  };
  const req = requestModel(id);
  if (req) { if (req.gltf) swap(req); else req.promise.then(swap); }
  group.userData.character = api;
  return api;
}
createCharacter.ballAt = BALL_AT; // for previews and tests

// ───────────────────────────────────────── portraits

let PORT = null;
export function renderPortrait(renderer, kindId, team = 'player', size = 160) {
  if (!PORT) {
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xeef6ff, 0x6a6070, 1.2));
    const key = new THREE.DirectionalLight(0xfff4e6, 2.6); key.position.set(1.8, 2.6, 3); scene.add(key);
    const rim = new THREE.DirectionalLight(0xbfe0ff, 2.2); rim.position.set(-2.5, 2.2, -2.5); scene.add(rim);
    const cam = new THREE.PerspectiveCamera(26, 1, 0.1, 30);
    PORT = { scene, cam, chars: new Map(), rts: new Map() };
  }
  const key = kindId + '|' + team;
  let ch = PORT.chars.get(key);
  if (!ch) { ch = createCharacter(kindId, team); PORT.chars.set(key, ch); }
  for (const c of PORT.chars.values()) c.group.visible = false;
  if (!ch.group.parent) PORT.scene.add(ch.group);
  ch.group.visible = true;
  ch.group.rotation.y = 0.42;
  ch.setMode('portrait'); ch.setDim(0); ch.setBadge(false);
  for (let i = 0; i < 12; i++) ch.update(1 / 30, 0.6 + i / 30); // let a GLB idle clip blend in

  const s = ch.kind.scale;
  const cam = PORT.cam;
  // frame from just under the collar to the top of the hair, whatever the head size
  const neck = ch.rig.b.filter((e) => e.role === 'head').pop().p.y, view = Math.max(0.42, (2.38 - neck) / 2), mid = 2.07 - view;
  const dist = (view / Math.tan(THREE.MathUtils.degToRad(13))) * 1.02;
  cam.position.set(0.12 * dist * s, (mid + 0.04) * s, dist * s);
  cam.lookAt(0, mid * s, 0);
  cam.updateProjectionMatrix();

  const W = size * 2;
  const half = renderer.capabilities.textureTypeReadable?.(THREE.HalfFloatType);
  const type = half ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const rkey = W + '|' + type;
  let rt = PORT.rts.get(rkey);
  if (!rt) { rt = new THREE.WebGLRenderTarget(W, W, { type, samples: 4 }); PORT.rts.set(rkey, rt); }

  const prevTarget = renderer.getRenderTarget();
  const prevClear = renderer.getClearColor(new THREE.Color());
  const prevAlpha = renderer.getClearAlpha();
  const prevAuto = renderer.autoClear;
  const prevShadowNeeds = renderer.shadowMap.needsUpdate;
  try {
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x000000, 0);
    renderer.autoClear = true;
    renderer.clear();
    renderer.render(PORT.scene, cam);
    var buf = half ? new Uint16Array(W * W * 4) : new Uint8Array(W * W * 4);
    renderer.readRenderTargetPixels(rt, 0, 0, W, W, buf);
  } finally {
    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(prevClear, prevAlpha);
    renderer.autoClear = prevAuto;
    renderer.shadowMap.needsUpdate = prevShadowNeeds;
  }

  // linear → sRGB, unpremultiply MSAA edges, flip Y
  const big = document.createElement('canvas'); big.width = big.height = W;
  const bctx = big.getContext('2d');
  const img = bctx.createImageData(W, W);
  const toS = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
  const rd = half ? (v) => THREE.DataUtils.fromHalfFloat(v) : (v) => v / 255;
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      const si = ((W - 1 - y) * W + x) * 4, di = (y * W + x) * 4;
      const a = Math.min(1, Math.max(0, rd(buf[si + 3])));
      const ia = a > 0.001 ? 1 / a : 0;
      for (let c = 0; c < 3; c++) img.data[di + c] = Math.round(Math.min(1, Math.max(0, toS(rd(buf[si + c]) * ia))) * 255);
      img.data[di + 3] = Math.round(a * 255);
    }
  }
  bctx.putImageData(img, 0, 0);
  const out = document.createElement('canvas'); out.width = out.height = size;
  const octx = out.getContext('2d');
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(big, 0, 0, size, size);
  return out.toDataURL('image/png');
}

// ───────────────────────────────────────── ball

const BALL_R = 0.28;
// a / b: panel colours, em/ei: emissive, crack: glowing lava cracks, swirl: moving veil, glow: halo colour and size,
// trail: [head, tail, width, seconds, strength]
const BALL_STYLES = {
  plain:   { a: 0xfdfcf6, b: 0xffc93a, c: 0x2f6fe0, seam: 0x4a5470, rough: 0.48, trail: [0xffffff, 0xdfeaff, 0.17, 0.13, 0.5] },
  clean:   { a: 0xffffff, b: 0xffc93c, c: 0xff9f1c, seam: 0x7a5a10, rough: 0.34, em: 0xffc93c, ei: 0.22, glow: [0xffe08a, 1.5], trail: [0xfff6d8, 0xffc02e, 0.24, 0.2, 0.95] },
  fire:    { a: 0xff5a1f, b: 0xffb52e, c: 0xd92c08, seam: 0x6a1400, rough: 0.5, em: 0xff5a00, ei: 0.8, glow: [0xff7a1a, 1.9], trail: [0xffe08a, 0xff3c00, 0.27, 0.24, 0.95] },
  ice:     { a: 0xeefaff, b: 0x8fdcff, c: 0x5cb8ee, seam: 0x3a7aa2, rough: 0.16, em: 0x7fd8ff, ei: 0.2, frost: 0.95, glow: [0xbfeeff, 1.4], trail: [0xffffff, 0x7fd0ff, 0.22, 0.24, 0.75] },
  twin:    { a: 0xf3e8ff, b: 0xb57bff, c: 0xff7ad9, seam: 0x4a2380, rough: 0.35, em: 0xa060ff, ei: 0.35, frost: 0.3, glow: [0xb57bff, 1.5], trail: [0xffd2f6, 0x9a4dff, 0.22, 0.22, 0.85] },
  heavy:   { a: 0x9aa1aa, b: 0x7b838d, c: 0x6a727c, seam: 0x2b2f35, rough: 0.95, noise: 1, seamW: 0.034, trail: [0xb9a98e, 0x7c6f5c, 0.28, 0.2, 0.6] },
  ghost:   { a: 0xeafff8, b: 0x7ff5d6, c: 0x3fd6ad, seam: 0x1f8a6e, rough: 0.4, em: 0x5ff0c8, ei: 0.35, frost: 0.5, opacity: 0.84, glow: [0x5ff0c8, 1.5], trail: [0xd6fff2, 0x3fe0b4, 0.2, 0.26, 0.6] },
  steam:   { a: 0xfff4ec, b: 0xffb28a, c: 0x9fdcff, seam: 0xa86b52, rough: 0.3, em: 0xff8a50, ei: 0.35, frost: 0.6, swirl: 0.75, glow: [0xffe2d2, 2.1], trail: [0xffffff, 0xffc4a6, 0.36, 0.28, 0.7] },
  meteor:  { a: 0x4a3a36, b: 0x3a2d2b, c: 0x55423c, seam: 0x1a1210, rough: 0.95, noise: 0.8, crack: 1, seamW: 0.0, glow: [0xff5a14, 2.2], trail: [0xffc04a, 0xd62a00, 0.36, 0.3, 1] },
  phantom: { a: 0xcfc0ff, b: 0x7be8d2, c: 0x8a5cff, seam: 0x35206e, rough: 0.3, em: 0x7a5cff, ei: 0.5, frost: 0.8, swirl: 1, opacity: 0.8, glow: [0x9a8cff, 1.8], trail: [0x9ffff0, 0x7a3cff, 0.28, 0.3, 0.85] },
};
// Charge, from the touches that built the hit: 0 plain, 1 faint, 2 glow, 3 hot, 4 perfect set.
// One idea, turned up step by step: the ribbon gets longer and wider and the ball a little brighter, going from white
// to a warm white. No sparks, no flicker, no red or yellow: a hot ball reads by length and light, not by colour.
// glow: [colour, size, opacity], trail: [head, tail, width, seconds, strength]
const CHARGE = [
  null,
  { glow: [0xffffff, 1.15, 0.16], trail: [0xffffff, 0xeef3ff, 0.18, 0.15, 0.75] },
  { glow: [0xfff8ea, 1.3, 0.26], trail: [0xffffff, 0xfff3df, 0.21, 0.21, 0.85], em: 0xfff2dc, ei: 0.06 },
  { glow: [0xfff0d6, 1.5, 0.36], trail: [0xfffcf4, 0xffdcae, 0.25, 0.28, 0.95], em: 0xffe2bc, ei: 0.14 },
  { glow: [0xffffff, 1.75, 0.5], trail: [0xffffff, 0xffe7c2, 0.3, 0.38, 1], em: 0xfff6e8, ei: 0.26, pulse: true },
];
const SPARK_N = 28;
let BALL_GEO = null, GLOW_TEX = null;
function glowTexture() {
  if (!GLOW_TEX) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    GLOW_TEX = new THREE.CanvasTexture(c);
    GLOW_TEX.colorSpace = THREE.SRGBColorSpace;
  }
  return GLOW_TEX;
}

// Ribbon that follows the ball: a strip turned to the camera in the vertex shader, 1 draw call.
const TRAIL_N = 14;
function makeTrail() {
  const g = new THREE.BufferGeometry(), n = TRAIL_N * 2;
  const pos = new Float32Array(n * 3), dir = new Float32Array(n * 3), sk = new Float32Array(n * 2), idx = [];
  for (let i = 0; i < TRAIL_N; i++) {
    sk.set([-1, i / (TRAIL_N - 1), 1, i / (TRAIL_N - 1)], i * 4);
    if (i < TRAIL_N - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aDir', new THREE.BufferAttribute(dir, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aSK', new THREE.BufferAttribute(sk, 2));
  g.setIndex(idx);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uW: { value: 0.2 }, uO: { value: 0 } },
    vertexShader: `attribute vec3 aDir; attribute vec2 aSK; uniform float uW; varying vec2 vSK;
      void main(){
        vec4 p = modelViewMatrix * vec4(position, 1.0); vec3 d = (modelViewMatrix * vec4(aDir, 0.0)).xyz;
        vec3 n = cross(d, p.xyz); n = length(n) > 1e-5 ? normalize(n) : vec3(0.0);
        p.xyz += n * aSK.x * uW * (1.0 - aSK.y * 0.9); p.z -= 0.05;
        vSK = aSK; gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `uniform vec3 uA, uB; uniform float uO; varying vec2 vSK;
      void main(){
        float k = 1.0 - vSK.y, e = 1.0 - smoothstep(0.35, 1.0, abs(vSK.x));
        gl_FragColor = vec4(mix(uB, uA, k * k * (1.0 - 0.5 * abs(vSK.x))), e * k * uO);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false; mesh.renderOrder = 2; mesh.visible = false;
  return { mesh, g, m, pos, dir, hist: [] };
}

export function createBall() {
  if (!BALL_GEO) BALL_GEO = new THREE.SphereGeometry(BALL_R, 28, 20);
  const group = new THREE.Group();
  group.name = 'ball';
  const u = {
    uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uC: { value: new THREE.Color() }, uSeamC: { value: new THREE.Color() },
    uSeamW: { value: 0.02 }, uNoise: { value: 0 }, uFrost: { value: 0 }, uCrack: { value: 0 }, uSwirl: { value: 0 }, uT: { value: 0 },
  };
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0, transparent: true });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObjN;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvObjN = objectNormal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vObjN; uniform vec3 uA, uB, uC, uSeamC; uniform float uSeamW, uNoise, uFrost, uCrack, uSwirl, uT; float gCrack;
        float wav(vec3 n){ return sin(n.x * 4.1 + sin(n.y * 5.3 + uT) * 1.3 + uT * 1.7) * sin(n.y * 4.7 + sin(n.z * 3.9 - uT * 0.8) * 1.5) + 0.5 * sin(n.z * 7.3 + n.x * 3.0 + uT * 2.1); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 n = normalize(vObjN); vec3 a = abs(n);
          // volleyball: six groups of three strips; s runs across the strips, e to the group edge
          float s, e, id;
          if (a.x >= a.y && a.x >= a.z) { s = n.y / a.x; e = max(a.y, a.z) / a.x; id = 0.0; }
          else if (a.y >= a.z) { s = n.z / a.y; e = max(a.x, a.z) / a.y; id = 1.0; }
          else { s = n.x / a.z; e = max(a.x, a.y) / a.z; id = 2.0; }
          float fs = fwidth(s) + 1e-4, fe = fwidth(e) + 1e-4;
          float mid = 1.0 - smoothstep(0.34 - fs, 0.34 + fs, abs(s));
          vec3 c = mix(uA, id < 1.5 ? uB : uC, mid);
          float seam1 = 1.0 - smoothstep(uSeamW, uSeamW + fs * 1.5, abs(abs(s) - 0.34));
          float seam2 = smoothstep(1.0 - uSeamW * 1.6 - fe * 1.5, 1.0 - uSeamW * 1.6, e);
          float seam = max(seam1, seam2) * step(0.001, uSeamW);
          c = mix(c, uSeamC, seam * 0.8);
          float nz = sin(n.x * 11.0 + 1.0) * sin(n.y * 13.0 + 2.0) * sin(n.z * 9.0) + 0.5 * sin(n.x * 29.0) * sin(n.z * 27.0 + n.y * 5.0);
          c *= 1.0 - uNoise * (0.2 + 0.2 * nz);
          float ck = abs(sin(n.x * 5.0 + sin(n.y * 6.0) * 1.4) * sin(n.y * 5.5 + sin(n.z * 7.0) * 1.3) + 0.35 * sin(n.z * 9.0 + n.x * 4.0));
          gCrack = uCrack * (1.0 - smoothstep(0.02, 0.2, ck));
          float sw = smoothstep(-0.2, 1.1, wav(n));
          c = mix(c, mix(vec3(1.0), uC, 0.25), uSwirl * sw * 0.7);
          diffuseColor.rgb = c;
          diffuseColor.a *= 1.0 - uSwirl * 0.18 * (1.0 - sw);
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += mix(vec3(1.0, 0.16, 0.0), vec3(1.0, 0.75, 0.2), gCrack) * gCrack * (2.2 + 0.6 * sin(uT * 9.0));`)
      .replace('#include <opaque_fragment>', `{
          float fr = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.0);
          outgoingLight = mix(outgoingLight, vec3(0.92, 0.98, 1.0), uFrost * fr * 0.85);
          outgoingLight += fr * 0.12 * diffuseColor.rgb + uCrack * fr * vec3(0.9, 0.22, 0.02);
        }
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'ssq-ball-v2';
  const skew = new THREE.Group(); // squash axis; the ball spins inside it
  const mesh = new THREE.Mesh(BALL_GEO, mat);
  mesh.castShadow = true;
  mesh.renderOrder = 25;                               // after floor marks and particles
  skew.add(mesh); group.add(skew);

  const glowMat = new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.8 });
  const glow = new THREE.Sprite(glowMat);
  glow.visible = false; glow.renderOrder = 3;
  group.add(glow);
  const tr = makeTrail();
  group.add(tr.mesh);
  // sparks for charge 3 and 4: world positions, drawn around the ball
  const spG = new THREE.BufferGeometry(), spP = new Float32Array(SPARK_N * 3), spC = new Float32Array(SPARK_N * 3);
  spG.setAttribute('position', new THREE.BufferAttribute(spP, 3).setUsage(THREE.DynamicDrawUsage));
  spG.setAttribute('color', new THREE.BufferAttribute(spC, 3).setUsage(THREE.DynamicDrawUsage));
  const spM = new THREE.PointsMaterial({ size: 0.2, map: glowTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
  const sparks = new THREE.Points(spG, spM); sparks.frustumCulled = false; sparks.renderOrder = 4; sparks.visible = false;
  group.add(sparks);
  const spark = Array.from({ length: SPARK_N }, () => ({ x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, life: 0, c: 0 }));
  let spI = 0, spAcc = 0, charge = 0, chargeK = 0;
  const sc = [new THREE.Color(), new THREE.Color()];

  let style = 'plain', opacity = 1, st = BALL_STYLES.plain, sq = 0, sqT = 1, fast = 0;
  const tmp = new THREE.Color();
  const spin = new THREE.Quaternion(), axis = new THREE.Vector3(), V = new THREE.Vector3(), lastP = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), dq = new THREE.Quaternion(), dirV = new THREE.Vector3(0, 1, 0);
  let seen = false;
  function applyOpacity() {
    const o = opacity * (st.opacity ?? 1);
    mat.opacity = o; mat.depthWrite = o > 0.5;
    mesh.castShadow = o > 0.5; mesh.visible = o > 0.01;
    glowMat.opacity = (look.glow && look.glow[2] != null ? look.glow[2] : 0.7) * opacity; glow.visible = !!look.glow && opacity > 0.01;
  }
  // the trail and halo the ball shows now: its power style, made bigger by charge; a plain ball takes the charge's colours
  const look = { trail: null, glow: null };
  function setLook() {
    const c = CHARGE[charge];
    if (!c) { look.trail = st.trail; look.glow = st.glow || null; }
    else if (style === 'plain') { look.trail = c.trail; look.glow = c.glow; }
    else { const [a, b, w, secs, pw] = st.trail; look.trail = [a, b, w * (1 + 0.14 * charge), secs * (1 + 0.16 * charge), pw]; look.glow = st.glow ? [st.glow[0], st.glow[1] * (1 + 0.1 * charge)] : c.glow; }
    tr.m.uniforms.uA.value.set(look.trail[0]); tr.m.uniforms.uB.value.set(look.trail[1]);
    if (look.glow) { glowMat.color.set(look.glow[0]); glow.scale.setScalar(BALL_R * 2 * look.glow[1]); }
    mat.emissive.set(c && style === 'plain' ? c.em || 0 : st.em || 0);
    mat.emissiveIntensity = c && style === 'plain' ? c.ei || 0 : st.ei || 0;
    if (c && c.sparks) { sc[0].set(c.sparks[0]); sc[1].set(c.sparks[1]); }
    applyOpacity();
  }
  function updateSparks(dt) {
    const c = CHARGE[charge], p = group.position;
    if (c && c.sparks && fast > 2 && opacity > 0.3) {
      spAcc += dt * (charge === 4 ? 90 : 60);
      while (spAcc >= 1) {
        spAcc--;
        const q = spark[spI++ % SPARK_N], a = Math.random() * TAU, r = BALL_R * 0.8;
        Object.assign(q, { x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r, z: p.z + (Math.random() - 0.5) * r, vx: -V.x * 0.12 + (Math.random() - 0.5), vy: -V.y * 0.12 + Math.random() * 0.8, vz: -V.z * 0.12 + (Math.random() - 0.5), life: 0.32 + Math.random() * 0.2, c: Math.random() });
      }
    }
    let any = false;
    for (let i = 0; i < SPARK_N; i++) {
      const q = spark[i];
      if (q.life > 0) { q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.vy -= 3 * dt; any = true; }
      const k = Math.max(0, q.life / 0.5);
      spP[i * 3] = q.x - p.x; spP[i * 3 + 1] = q.life > 0 ? q.y - p.y : -99; spP[i * 3 + 2] = q.z - p.z;
      tmp.copy(sc[0]).lerp(sc[1], q.c).multiplyScalar(k); spC[i * 3] = tmp.r; spC[i * 3 + 1] = tmp.g; spC[i * 3 + 2] = tmp.b;
    }
    sparks.visible = any;
    if (any) { spG.attributes.position.needsUpdate = true; spG.attributes.color.needsUpdate = true; }
  }
  function updateTrail(dt, t) {
    const h = tr.hist, p = group.position, [, , width, secs, power] = look.trail;
    if (h.length && h[0].distanceToSquared(p) > 6) h.length = 0; // teleported
    if (dt > 0) { const v = h.length > 40 ? h.pop() : new THREE.Vector3(); v.copy(p); v.t = t; h.unshift(v); }
    while (h.length > 2 && t - h[h.length - 1].t > secs + 0.1) h.pop();
    const on = smooth(2.5, 8, fast) * opacity * power;
    tr.mesh.visible = h.length > 2 && on > 0.02;
    if (!tr.mesh.visible) return;
    let j = 0;
    for (let i = 0; i < TRAIL_N; i++) { // resample the path evenly in time, so it looks the same at 30 and 120 fps
      const want = t - (i / (TRAIL_N - 1)) * secs;
      while (j < h.length - 2 && h[j + 1].t > want) j++;
      const a = h[j], b = h[j + 1], k = Math.max(0, Math.min(1, (a.t - want) / Math.max(1e-4, a.t - b.t)));
      for (const o of [i * 6, i * 6 + 3]) {
        tr.pos[o] = a.x + (b.x - a.x) * k - p.x; tr.pos[o + 1] = a.y + (b.y - a.y) * k - p.y; tr.pos[o + 2] = a.z + (b.z - a.z) * k - p.z;
        tr.dir[o] = a.x - b.x; tr.dir[o + 1] = a.y - b.y; tr.dir[o + 2] = a.z - b.z;
      }
    }
    tr.g.attributes.position.needsUpdate = true; tr.g.attributes.aDir.needsUpdate = true;
    tr.m.uniforms.uO.value = on; tr.m.uniforms.uW.value = width;
  }
  const api = {
    group,
    get style() { return style; },
    setStyle(s) {
      style = BALL_STYLES[s] ? s : 'plain';
      st = BALL_STYLES[style];
      u.uA.value.set(st.a); u.uB.value.set(st.b); u.uC.value.set(st.c); u.uSeamC.value.set(st.seam);
      u.uSeamW.value = st.seamW ?? 0.014; u.uNoise.value = st.noise || 0; u.uFrost.value = st.frost || 0; u.uCrack.value = st.crack || 0; u.uSwirl.value = st.swirl || 0;
      mat.roughness = st.rough;
      mat.emissive.set(st.em || 0); mat.emissiveIntensity = st.ei || 0;
      setLook();
    },
    get charge() { return charge; },
    setCharge(n) { const c = Math.max(0, Math.min(4, Math.round(n) || 0)); if (c !== charge) { charge = c; setLook(); } },
    setOpacity(a) { opacity = Math.max(0, Math.min(1, a)); applyOpacity(); },
    squash(amount = 1) { sq = Math.max(0, Math.min(1, amount)); sqT = 0; }, // flattens at once, then rings out
    update(dt, t, vel) {
      const p = group.position;
      if (vel) V.set(vel.x || 0, vel.y || 0, vel.z || 0);
      else if (seen && dt > 0) V.subVectors(p, lastP).divideScalar(dt); else V.set(0, 0, 0);
      if (V.lengthSq() > 2500) V.set(0, 0, 0);
      lastP.copy(p); seen = true;
      fast = V.length();
      // topspin: roll forward around the axis square to the flight, a little slower for heavy balls
      axis.set(V.z, 0, -V.x);
      const flat = axis.length();
      if (flat > 0.05) spin.premultiply(dq.setFromAxisAngle(axis.divideScalar(flat), dt * Math.min(26, (flat / BALL_R) * (style === 'heavy' || style === 'meteor' ? 0.3 : 0.5))));
      sqT += dt;
      const k = sq * Math.exp(-sqT * 13) * Math.cos(sqT * 34) * 0.28, stretch = smooth(7, 18, fast) * 0.13, y = 1 - k + stretch;
      if (fast > 0.5) dirV.copy(V).divideScalar(fast);
      skew.quaternion.setFromUnitVectors(Y, dirV);
      skew.scale.set(1 / Math.sqrt(y), y, 1 / Math.sqrt(y));
      mesh.quaternion.copy(skew.quaternion).invert().multiply(spin);
      u.uT.value = t % 600;
      if (style === 'twin') {
        const w = 0.5 + 0.5 * Math.sin(t * 6);
        glowMat.color.copy(tmp.set(0xb57bff).lerp(col(0xff7ad9), w)); mat.emissiveIntensity = 0.25 + 0.25 * w;
      } else if (look.glow && (style === 'fire' || style === 'meteor')) {
        glow.scale.setScalar(BALL_R * 2 * look.glow[1] * (0.95 + 0.08 * Math.sin(t * 17)));
      } else if (charge === 4 && style === 'plain') {                 // a perfect set breathes, slowly
        const b = 0.5 + 0.5 * Math.sin(t * 7);
        glow.scale.setScalar(BALL_R * 2 * look.glow[1] * (0.96 + 0.06 * b)); mat.emissiveIntensity = CHARGE[4].ei * (0.85 + 0.3 * b);
      } else if (style === 'ghost' || style === 'phantom') glowMat.opacity = (0.5 + 0.22 * Math.sin(t * 4)) * opacity;
      updateTrail(dt, t);
      updateSparks(dt);
    },
    dispose() { mat.dispose(); glowMat.dispose(); tr.g.dispose(); tr.m.dispose(); spG.dispose(); spM.dispose(); },
  };
  api.setStyle('plain');
  return api;
}

// ───────────────────────────────────────── landing circle (controls v2)
// The only mark on the floor: one small, thin, white circle. It says "the ball lands here" (or, while the person
// drags a spike, "it will land here"). About 0.5 m across, it tightens a little as the ball comes down, and it is
// dashed when the ball will land out. A soft dark edge keeps it readable on bright grass and on the white lines.
const FLOOR_PLANE = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const LAND = { span: 0.8, r0: 0.27, r1: 0.215, line: 0.055, edge: 0.05, dashes: 12 };
function createLandingCircle(scene) {
  const u = { uR: { value: LAND.r0 }, uOut: { value: 0 }, uA: { value: 1 } };
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, uniforms: u,
    vertexShader: `varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform float uR, uOut, uA; varying vec2 vP;
      void main(){
        float r = length(vP) * ${LAND.span.toFixed(3)}, aa = fwidth(r) * 0.75 + 1e-5, d = abs(r - uR), hw = ${(LAND.line / 2).toFixed(4)};
        float line = 1.0 - smoothstep(hw - aa, hw + aa, d);
        float edge = 1.0 - smoothstep(hw, hw + ${LAND.edge.toFixed(3)}, d);           // soft dark edge, not an outline
        float a = atan(vP.y, vP.x) / 6.2831853 * ${LAND.dashes.toFixed(1)}, fa = fwidth(a) + 1e-5;
        float dash = mix(1.0, 1.0 - smoothstep(0.3 - fa, 0.3 + fa, abs(fract(a) - 0.5)), uOut);   // 60 % drawn
        gl_FragColor = vec4(mix(vec3(0.02, 0.05, 0.03), vec3(1.0), line), max(line, edge * edge * 0.34) * dash * uA);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(FLOOR_PLANE, m);
  mesh.position.y = 0.02; mesh.renderOrder = 2; mesh.scale.setScalar(LAND.span);
  const group = new THREE.Group(); group.name = 'landing'; group.add(mesh); scene.add(group);
  let born = 0, p = 0, covered = false, cov = 0, lastT = 0;
  // a short settle when it appears (0.14 s): it arrives, it does not blink on. `covered` fades it out (0.12 s):
  // once a player stands on the spot the circle has done its job, and it must never sit under a character.
  mesh.onBeforeRender = () => {
    const now = performance.now() / 1000, dt = Math.min(0.1, Math.max(0, now - lastT)); lastT = now;
    cov = Math.max(0, Math.min(1, cov + (covered ? dt : -dt) / 0.12));
    const k = Math.min(1, (now - born) / 0.14), e = 1 - (1 - k) * (1 - k);
    u.uA.value = e * (1 - cov); u.uR.value = lerp(LAND.r0, LAND.r1, smooth(0, 1, p)) * (1 + 0.12 * (1 - e));
  };
  const api = {
    group,
    // set(progress, { out, covered }). covered: a player is on the spot, so the circle fades away.
    // An older call with a colour second is accepted; the circle is always white.
    set(progress, opts = {}, legacy) {
      if (typeof opts !== 'object' || opts === null) opts = legacy || {};
      p = Math.max(0, Math.min(1, progress || 0)); u.uOut.value = opts.out ? 1 : 0; covered = !!opts.covered;
    },
    setVisible(v) { if (v && !group.visible) { born = performance.now() / 1000; cov = covered ? 1 : 0; } group.visible = !!v; },
  };
  group.visible = false;
  return api;
}

// ───────────────────────────────────────── effects

const MAX_P = 700;
function makePointLayer(additive) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(MAX_P * 3), color = new Float32Array(MAX_P * 3), size = new Float32Array(MAX_P), alpha = new Float32Array(MAX_P);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aColor', new THREE.BufferAttribute(color, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage));
  const uniforms = { uScale: { value: 400 } };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    // glow layer: half add, half cover. Pure additive turns white on a bright sunny court.
    ...(additive ? { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, premultipliedAlpha: true } : {}),
    vertexShader: `
      attribute vec3 aColor; attribute float aSize; attribute float aAlpha;
      uniform float uScale; varying vec3 vC; varying float vA;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aAlpha > 0.001 ? aSize * uScale / max(0.1, -mv.z) : 0.0;
        vC = aColor; vA = aAlpha;
      }`,
    fragmentShader: `
      varying vec3 vC; varying float vA;
      void main(){
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = (1.0 - smoothstep(${additive ? '0.0' : '0.35'}, 1.0, d)) * vA;
        gl_FragColor = vec4(vC, a);
        #include <colorspace_fragment>${additive ? '\n        gl_FragColor = vec4(gl_FragColor.rgb * a * 1.1, a * 0.82);' : ''}
      }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 4;
  const vp = new THREE.Vector2();
  pts.onBeforeRender = (renderer, scene, camera) => {
    renderer.getDrawingBufferSize(vp);
    uniforms.uScale.value = vp.y * (camera.projectionMatrix.elements[5] || 1) * 0.5;
  };
  // simulation state (struct-of-arrays, no per-frame allocation)
  const S = {
    pts, geo, pos, color, size, alpha, n: 0,
    vel: new Float32Array(MAX_P * 3), life: new Float32Array(MAX_P), max: new Float32Array(MAX_P),
    s0: new Float32Array(MAX_P), s1: new Float32Array(MAX_P), a0: new Float32Array(MAX_P),
    grav: new Float32Array(MAX_P), drag: new Float32Array(MAX_P), alive: 0,
  };
  return S;
}

function spawn(L, x, y, z, vx, vy, vz, c, life, s0, s1, a0, grav = 0, drag = 0) {
  const i = L.n; L.n = (L.n + 1) % MAX_P;
  L.pos[i * 3] = x; L.pos[i * 3 + 1] = y; L.pos[i * 3 + 2] = z;
  L.vel[i * 3] = vx; L.vel[i * 3 + 1] = vy; L.vel[i * 3 + 2] = vz;
  L.color[i * 3] = c.r; L.color[i * 3 + 1] = c.g; L.color[i * 3 + 2] = c.b;
  L.life[i] = life; L.max[i] = life; L.s0[i] = s0; L.s1[i] = s1; L.a0[i] = a0; L.grav[i] = grav; L.drag[i] = drag;
  L.size[i] = s0; L.alpha[i] = a0;
}

function stepLayer(L, dt) {
  for (let i = 0; i < MAX_P; i++) {
    if (L.life[i] <= 0) { if (L.alpha[i] !== 0) L.alpha[i] = 0; continue; }
    L.life[i] -= dt;
    if (L.life[i] <= 0) { L.alpha[i] = 0; continue; }
    const k = 1 - L.life[i] / L.max[i];
    const dr = Math.max(0, 1 - L.drag[i] * dt);
    const j = i * 3;
    L.vel[j] *= dr; L.vel[j + 1] = L.vel[j + 1] * dr + L.grav[i] * dt; L.vel[j + 2] *= dr;
    L.pos[j] += L.vel[j] * dt; L.pos[j + 1] += L.vel[j + 1] * dt; L.pos[j + 2] += L.vel[j + 2] * dt;
    if (L.pos[j + 1] < 0.03) { L.pos[j + 1] = 0.03; L.vel[j + 1] *= -0.3; }
    L.size[i] = L.s0[i] + (L.s1[i] - L.s0[i]) * k;
    L.alpha[i] = L.a0[i] * (k < 0.15 ? k / 0.15 : 1 - smooth(0.4, 1, k));
  }
  const g = L.geo.attributes;
  g.position.needsUpdate = true; g.aColor.needsUpdate = true; g.aSize.needsUpdate = true; g.aAlpha.needsUpdate = true;
}

const FX_PLANE_GEO = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);

export function createFx(scene) {
  const add = makePointLayer(true);
  const norm = makePointLayer(false);
  scene.add(norm.pts, add.pts);
  const C = (h) => new THREE.Color(h);
  const PAL = {
    white: C(0xffffff), fireA: C(0xff6a10), fireB: C(0xffd24a), smoke: C(0x5a4a44),
    iceA: C(0xbfeeff), iceB: C(0xffffff), twinA: C(0xb57bff), twinB: C(0xff86e0),
    dust: C(0x9a8f80), chip: C(0x5d646d), mint: C(0x5ff0c8), mintB: C(0xd6fff2), gold: C(0xffd66b), warm: C(0xffc9ae), violet: C(0x7a4dff), puff: C(0xd9cbb0),
  };
  const tc = new THREE.Color();
  const r = (a = 1) => (Math.random() - 0.5) * 2 * a;

  // shockwaves (pooled)
  const waves = [];
  for (let i = 0; i < 4; i++) {
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      uniforms: { uColor: { value: new THREE.Color() }, uA: { value: 0 }, uW: { value: 0.2 } },
      vertexShader: `varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 uColor; uniform float uA, uW; varying vec2 vP;
        void main(){ float r = length(vP);
          float a = atan(vP.y, vP.x);                       // a ragged front, so it reads as a shock in the ground
          float n = 0.5 + 0.25 * sin(a * 9.0 + sin(a * 4.0) * 2.0) + 0.25 * sin(a * 23.0 + 1.7);
          float edge = 0.8 + 0.18 * n;
          float band = smoothstep(edge - uW * 1.4, edge - uW * 0.2, r) * (1.0 - smoothstep(edge - 0.04, edge, r));
          gl_FragColor = vec4(mix(uColor, vec3(1.0), 0.25), band * (0.35 + 0.65 * n) * uA * 0.8);
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(FX_PLANE_GEO, m);
    mesh.visible = false; mesh.renderOrder = 1;
    scene.add(mesh);
    waves.push({ mesh, m, t: 1, dur: 0.4, radius: 1 });
  }
  let waveI = 0;

  function burst(pos, color = 0xffffff, count = 12) {
    const c = col(color);
    for (let i = 0; i < count; i++) {
      const th = Math.random() * TAU, ph = Math.random() * Math.PI * 0.5, sp = 1.8 + Math.random() * 2.4;
      const vx = Math.cos(th) * Math.cos(ph) * sp, vz = Math.sin(th) * Math.cos(ph) * sp, vy = Math.sin(ph) * sp + 0.8;
      tc.copy(c).lerp(PAL.white, Math.random() * 0.35);
      spawn(norm, pos.x, pos.y, pos.z, vx, vy, vz, tc, 0.45 + Math.random() * 0.25, 0.26, 0.02, 0.95, -6, 2.5);
      if (i % 2 === 0) spawn(add, pos.x, pos.y, pos.z, vx * 1.3, vy * 1.3, vz * 1.3, tc, 0.3 + Math.random() * 0.15, 0.14, 0.0, 0.9, -3, 3);
    }
  }

  function trail(pos, style = 'plain') {
    const x = pos.x, y = pos.y, z = pos.z;
    switch (style) {
      case 'fire':
        for (let i = 0; i < 2; i++) spawn(add, x + r(0.08), y + r(0.08), z + r(0.08), r(0.3), 0.6 + Math.random() * 0.5, r(0.3),
          tc.copy(PAL.fireA).lerp(PAL.fireB, Math.random()), 0.32, 0.5, 0.05, 0.9, 0.5, 1.5);
        if (Math.random() < 0.5) spawn(norm, x, y, z, r(0.2), 0.5, r(0.2), PAL.smoke, 0.55, 0.22, 0.5, 0.28, 0.6, 1);
        break;
      case 'ice':
        spawn(add, x + r(0.12), y + r(0.12), z + r(0.12), r(0.5), r(0.5), r(0.5), PAL.iceA, 0.5, 0.14, 0.02, 0.9, -0.5, 1);
        spawn(norm, x, y, z, r(0.15), 0.05, r(0.15), PAL.iceB, 0.35, 0.32, 0.06, 0.45, 0, 2);
        break;
      case 'twin':
        for (let i = 0; i < 2; i++) spawn(add, x + r(0.1), y + r(0.1), z + r(0.1), r(0.6), r(0.6), r(0.6),
          tc.copy(PAL.twinA).lerp(PAL.twinB, Math.random()), 0.4, 0.24, 0.02, 0.85, 0, 2);
        break;
      case 'heavy':
        spawn(norm, x + r(0.1), y + r(0.1), z + r(0.1), r(0.3), -0.2, r(0.3), PAL.dust, 0.5, 0.3, 0.55, 0.35, 0, 1.5);
        if (Math.random() < 0.35) spawn(norm, x, y, z, r(0.8), 0.3, r(0.8), PAL.chip, 0.6, 0.09, 0.07, 1, -7, 0.2);
        break;
      case 'ghost':
        spawn(add, x + r(0.1), y + r(0.1), z + r(0.1), r(0.25), 0.2, r(0.25), tc.copy(PAL.mint).lerp(PAL.mintB, Math.random() * 0.5), 0.5, 0.42, 0.04, 0.38, 0.2, 1.5);
        break;
      case 'clean': // a few crisp sparks, no magic
        if (Math.random() < 0.6) spawn(add, x + r(0.16), y + r(0.16), z + r(0.16), r(0.3), r(0.3), r(0.3), PAL.gold, 0.28, 0.13, 0.0, 0.9, 0, 1);
        break;
      case 'steam': // fire meets ice: thick white cloud with a warm heart
        spawn(norm, x + r(0.14), y + r(0.14), z + r(0.14), r(0.5), 0.5 + Math.random() * 0.5, r(0.5), tc.copy(PAL.white).lerp(PAL.warm, Math.random() * 0.4), 0.7, 0.34, 0.95, 0.42, 0.5, 1.6);
        if (Math.random() < 0.6) spawn(add, x + r(0.1), y + r(0.1), z + r(0.1), r(0.5), 0.4, r(0.5), PAL.fireA, 0.3, 0.3, 0.05, 0.6, 0, 1);
        if (Math.random() < 0.5) spawn(add, x + r(0.2), y + r(0.2), z + r(0.2), r(0.9), r(0.9), r(0.9), PAL.iceA, 0.4, 0.1, 0.0, 0.9, -1, 1);
        break;
      case 'meteor': // burning rock: flames, dark smoke, falling chips
        for (let i = 0; i < 3; i++) spawn(add, x + r(0.14), y + r(0.14), z + r(0.14), r(0.5), 0.7 + Math.random() * 0.8, r(0.5), tc.copy(PAL.fireA).lerp(PAL.fireB, Math.random() * 0.8), 0.4, 0.6, 0.06, 0.85, 0.6, 1.4);
        spawn(norm, x + r(0.1), y + 0.1, z + r(0.1), r(0.3), 0.7, r(0.3), PAL.smoke, 0.75, 0.32, 0.85, 0.36, 0.7, 1);
        if (Math.random() < 0.5) spawn(norm, x, y, z, r(1.4), 0.6, r(1.4), PAL.chip, 0.6, 0.12, 0.07, 1, -8, 0.2);
        break;
      case 'phantom': // two colours orbit the ball and fade slowly
        for (let i = 0; i < 2; i++) {
          const a = performance.now() * 0.012 + i * Math.PI, cx = Math.cos(a) * 0.3, cy = Math.sin(a) * 0.3;
          spawn(add, x + cx, y + cy, z + r(0.06), -cx * 0.6, -cy * 0.6, 0, i ? PAL.mint : PAL.twinA, 0.55, 0.3, 0.04, 0.7, 0, 0.6);
        }
        spawn(add, x + r(0.1), y + r(0.1), z + r(0.1), r(0.2), 0.1, r(0.2), PAL.violet, 0.5, 0.5, 0.1, 0.2, 0, 1);
        break;
      default: break; // plain: the ball's own ribbon is enough
    }
  }

  // sand / court dust kicked up by a landing, a dive or a quick stop
  function dust(pos, amount = 1) {
    const n = Math.round(9 * amount), y = 0.06;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, sp = 0.7 + Math.random() * 1.1;
      tc.copy(PAL.puff).lerp(PAL.white, Math.random() * 0.35);
      spawn(norm, pos.x + Math.cos(a) * 0.12, y, pos.z + Math.sin(a) * 0.12, Math.cos(a) * sp, 0.25 + Math.random() * 0.5, Math.sin(a) * sp, tc, 0.5 + Math.random() * 0.3, 0.16, 0.55, 0.4, -0.3, 3.2);
    }
  }

  function shockwave(pos, color = 0xffffff, radius = 2) {
    const wc = col(color);
    for (let i = 0; i < 16; i++) { // rubble and dust ride the wave
      const a = (i / 16) * TAU + r(0.2), sp = radius * (2.2 + Math.random());
      spawn(norm, pos.x, 0.08, pos.z, Math.cos(a) * sp, 0.6 + Math.random(), Math.sin(a) * sp, tc.copy(PAL.puff).lerp(wc, 0.4), 0.6, 0.25, 0.8, 0.45, -1, 2.6);
      if (i % 2) spawn(norm, pos.x, 0.1, pos.z, Math.cos(a) * sp * 0.8, 2.2 + Math.random() * 1.6, Math.sin(a) * sp * 0.8, PAL.chip, 0.7, 0.13, 0.08, 1, -9, 0.4);
    }
    const w = waves[waveI]; waveI = (waveI + 1) % waves.length;
    w.t = 0; w.radius = radius;
    w.m.uniforms.uColor.value.copy(col(color));
    w.mesh.position.set(pos.x, 0.025, pos.z);
    w.mesh.visible = true;
  }

  // the one floor mark (createLandingCircle above)
  const createLanding = () => createLandingCircle(scene);

  function createShadow() {
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      uniforms: { uA: { value: 0.5 } },
      vertexShader: `varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform float uA; varying vec2 vP;
        void main(){ float r = length(vP); float a = (1.0 - smoothstep(0.0, 1.0, r)); a = a * a * (0.6 + 0.4 * a);
          gl_FragColor = vec4(0.04, 0.06, 0.05, a * uA); }`,
    });
    const mesh = new THREE.Mesh(FX_PLANE_GEO, m);
    mesh.renderOrder = 0;
    const group = new THREE.Group();
    group.add(mesh);
    group.position.y = 0.014;
    scene.add(group);
    return {
      group,
      set(x, z, height) {
        const h = Math.max(0, height);
        const k = Math.max(0.35, 1 - h * 0.11);
        group.position.set(x, 0.014, z);
        mesh.scale.setScalar(0.46 * k);
        m.uniforms.uA.value = 0.55 * Math.max(0.15, 1 - h * 0.13);
      },
    };
  }

  return {
    burst, trail, shockwave, dust, createLanding, createShadow,
    update(dt) {
      dt = Math.min(dt, 0.1);
      stepLayer(add, dt); stepLayer(norm, dt);
      for (const w of waves) {
        if (!w.mesh.visible) continue;
        w.t += dt;
        const p = Math.min(1, w.t / w.dur);
        const e = 1 - Math.pow(1 - p, 3);
        w.mesh.scale.setScalar(Math.max(0.05, w.radius * e));
        w.m.uniforms.uA.value = (1 - p * p) * 0.95;
        w.m.uniforms.uW.value = lerp(0.35, 0.12, e);
        if (p >= 1) w.mesh.visible = false;
      }
    },
  };
}
