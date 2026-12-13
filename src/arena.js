// Spike Squad — volleyball arena (v2: materials, soft light, atmosphere).
//
// Performance shape:
// - Static scenery is merged into two vertex-coloured meshes (near: casts/receives the one shadow
//   map; far: neither). Per-vertex attributes carry a material id and a sway weight. A shared
//   shader patch turns the id into world-projected surface detail (stone grain, wood grain,
//   fabric weave, chipped paint) plus per-surface roughness/metalness, so many "materials" cost
//   one draw call.
// - Animated: instanced crowd (bodies, heads, arms), one merged cloth mesh (flags + banners, waved
//   on the GPU), instanced grass tufts and fliers, slow cloud shadows in the shared patch.
// - No post pass (main.js owns the render call): the vignette and warm light leak are a quad
//   parented to the camera.

import * as THREE from '../vendor/three.module.js';

export const COURT = { halfW: 4.5, halfL: 8, netTop: 2.0 };

const BLUE = 0x3b82f6;
const CORAL = 0xff5a5f;
const FIELD = { hw: 5.1, hl: 8.6 };          // grass incl. run-off; court lines at 4.5 / 8
const PLINTH_H = 0.12;
const KERB_W = 0.6, KERB_STONE = 0.3, KERB_CAP = 0.15;
const KERB_TOP = PLINTH_H + KERB_STONE + KERB_CAP;
const KX = FIELD.hw + KERB_W / 2;           // kerb centre line x = 5.4
const KZ = FIELD.hl + KERB_W / 2;           // kerb centre line z = 8.9
const APRON = { hw: 9.6, hl: 12.4 };
const ELEVATION = THREE.MathUtils.degToRad(62);
const FOV = 44;

// Material ids (vertex attribute aMat), interpreted in the shared shader patch.
const M = { plain: 0, stone: 1, wood: 2, fabric: 3, metal: 4, leaf: 5, paint: 6, woodV: 7, gloss: 8 };

const C = {
  stone: 0xd8cfbf, stoneLight: 0xe6dece, stoneDark: 0xb8ad9a, wood: 0xb57a45, woodDark: 0x8a5a33,
  white: 0xf4f1ea, yellow: 0xffc53d, navy: 0x2a3b5e, iron: 0x3a4660, trunk: 0x7a5236,
  leaf: [0x3d8a36, 0x4a9a3c, 0x57a845, 0x68b44e], hedge: 0x3f8f39,
  blueLight: 0x5d97f7, coralLight: 0xff7a7c, blueDark: 0x2c66cc, coralDark: 0xdd474c,
};

// ---------------------------------------------------------------- helpers
function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const jitter = (hex, R, amt = 0.05) => {
  const c = new THREE.Color(hex), k = 1 + (R() - 0.5) * 2 * amt;
  return c.multiplyScalar(k);
};

// Periodic value noise (tileable textures).
function hash2(x, y, s) {
  const h = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453;
  return h - Math.floor(h);
}
function vnoise(x, y, px, py, s) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const w = (a, p) => ((a % p) + p) % p;
  const a = hash2(w(ix, px), w(iy, py), s), b = hash2(w(ix + 1, px), w(iy, py), s);
  const c = hash2(w(ix, px), w(iy + 1, py), s), d = hash2(w(ix + 1, px), w(iy + 1, py), s);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
function fbm(x, y, px, py, oct, s) {
  let v = 0, amp = 0.5, tot = 0;
  for (let i = 0; i < oct; i++) {
    v += amp * vnoise(x, y, px, py, s + i * 13);
    tot += amp; x *= 2; y *= 2; px *= 2; py *= 2; amp *= 0.5;
  }
  return v / tot;
}

const geoCache = new Map();
// Box with rounded edges and smooth normals (normal = direction from the inner core box).
function roundedBox(w, h, d, r = 0.1, m = 1) {
  const key = [w, h, d, r, m].map((v) => v.toFixed(3)).join(',');
  if (geoCache.has(key)) return geoCache.get(key);
  r = Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3);
  const n = 2 * m + 1;
  const g = new THREE.BoxGeometry(1, 1, 1, n, n, n);
  const pos = g.attributes.position, nor = g.attributes.normal;
  const half = [w / 2, h / 2, d / 2];
  const p = [0, 0, 0], q = [0, 0, 0];
  for (let i = 0; i < pos.count; i++) {
    for (let a = 0; a < 3; a++) {
      const idx = Math.round((pos.getComponent(i, a) + 0.5) * n);
      const hi = half[a], inner = hi - r;
      let v;
      if (idx <= m) v = -hi + (r * idx) / m;
      else if (idx >= n - m) v = hi - (r * (n - idx)) / m;
      else v = -inner + (2 * inner * (idx - m)) / (n - 2 * m);
      p[a] = v;
      q[a] = Math.max(-inner, Math.min(inner, v));
    }
    let dx = p[0] - q[0], dy = p[1] - q[1], dz = p[2] - q[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    dx /= len; dy /= len; dz /= len;
    pos.setXYZ(i, q[0] + dx * r, q[1] + dy * r, q[2] + dz * r);
    nor.setXYZ(i, dx, dy, dz);
  }
  geoCache.set(key, g);
  return g;
}

const SPH = new THREE.SphereGeometry(1, 14, 9);
const SPH_MID = new THREE.SphereGeometry(1, 11, 8);
const SPH_LO = new THREE.SphereGeometry(1, 6, 4);
const cyl = (rt, rb, h, seg = 12) => new THREE.CylinderGeometry(rt, rb, h, seg);

// Merges many transformed parts into one vertex-coloured geometry with aMat / aSway / aWave.
class Batch {
  constructor() { this.parts = []; }
  add(geo, color, pos, o = {}) {
    const rot = o.rot || [0, 0, 0], scl = o.scl || [1, 1, 1];
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...pos),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2])),
      new THREE.Vector3(...scl));
    this.parts.push({
      geo, m, color: color.isColor ? color : new THREE.Color(color),
      ao: o.ao ?? 0.25, mat: o.mat ?? M.plain, sway: o.sway ?? 0, wave: o.wave || null,
    });
  }
  build() {
    let nv = 0, ni = 0;
    for (const p of this.parts) {
      nv += p.geo.attributes.position.count;
      ni += p.geo.index ? p.geo.index.count : p.geo.attributes.position.count;
    }
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), Cc = new Float32Array(nv * 3);
    const A = new Float32Array(nv), S = new Float32Array(nv), W = new Float32Array(nv);
    const I = new Uint32Array(ni);
    const v = new THREE.Vector3(), nm = new THREE.Matrix3();
    let vo = 0, io = 0;
    for (const p of this.parts) {
      const g = p.geo;
      if (!g.boundingBox) g.computeBoundingBox();
      const bb = g.boundingBox, hy = bb.max.y - bb.min.y || 1;
      nm.getNormalMatrix(p.m);
      const pa = g.attributes.position, na = g.attributes.normal;
      for (let i = 0; i < pa.count; i++) {
        const k = vo + i;
        v.fromBufferAttribute(pa, i);
        const ty = (v.y - bb.min.y) / hy;
        W[k] = p.wave ? p.wave(v) : 0;
        S[k] = p.sway * ty;
        A[k] = p.mat;
        v.applyMatrix4(p.m);
        P[k * 3] = v.x; P[k * 3 + 1] = v.y; P[k * 3 + 2] = v.z;
        v.fromBufferAttribute(na, i).applyMatrix3(nm).normalize();
        N[k * 3] = v.x; N[k * 3 + 1] = v.y; N[k * 3 + 2] = v.z;
        const f = 1 - p.ao * (1 - ty) * (1 - ty);
        Cc[k * 3] = p.color.r * f; Cc[k * 3 + 1] = p.color.g * f; Cc[k * 3 + 2] = p.color.b * f;
      }
      if (g.index) for (let j = 0; j < g.index.count; j++) I[io++] = g.index.getX(j) + vo;
      else for (let j = 0; j < pa.count; j++) I[io++] = vo + j;
      vo += pa.count;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(P, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    out.setAttribute('color', new THREE.BufferAttribute(Cc, 3));
    out.setAttribute('aMat', new THREE.BufferAttribute(A, 1));
    out.setAttribute('aSway', new THREE.BufferAttribute(S, 1));
    out.setAttribute('aWave', new THREE.BufferAttribute(W, 1));
    out.setIndex(new THREE.BufferAttribute(I, 1));
    out.computeBoundingSphere();
    return out;
  }
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
function tex(c, aniso, { srgb = true, repeat = null } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = aniso;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
function rrect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
// Soft blurred shape via canvas shadow (portable stand-in for ctx.filter blur).
function softShape(g, draw, color, blur) {
  g.save();
  g.shadowColor = color; g.shadowBlur = blur; g.shadowOffsetX = 10000;
  g.translate(-10000, 0);
  g.fillStyle = '#000';
  draw();
  g.restore();
}
function fillData(size, fn) {
  const c = canvas(size, size), g = c.getContext('2d'), img = g.createImageData(size, size);
  const d = img.data, px = [0, 0, 0, 255];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    fn(x, y, px);
    const i = (y * size + x) * 4;
    d[i] = px[0]; d[i + 1] = px[1]; d[i + 2] = px[2]; d[i + 3] = px[3];
  }
  g.putImageData(img, 0, 0);
  return c;
}
const clamp255 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));

// ---------------------------------------------------------------- procedural textures
// RGBA detail: R stone grain + pits, G wood grain, B fabric/leaf weave, A paint-chip field.
function detailCanvas() {
  const S = 256, R = rng(5);
  const pits = [];
  for (let i = 0; i < 160; i++) pits.push([R() * S, R() * S, 0.6 + R() * 1.4]);
  return fillData(S, (x, y, o) => {
    const u = x / S, v = y / S;
    let stone = 0.45 + 0.45 * fbm(u * 6, v * 6, 6, 6, 4, 1) + 0.18 * (fbm(u * 48, v * 48, 48, 48, 2, 2) - 0.5);
    for (const [px, py, r] of pits) {
      let dx = Math.abs(x - px), dy = Math.abs(y - py);
      dx = Math.min(dx, S - dx); dy = Math.min(dy, S - dy);
      if (dx * dx + dy * dy < r * r) stone -= 0.22;
    }
    const warp = fbm(u * 3, v * 6, 3, 6, 3, 3);
    const rings = Math.sin(2 * Math.PI * (9 * v + 1.4 * warp));
    const wood = 0.6 + 0.2 * rings + 0.25 * (fbm(u * 24, v * 96, 24, 96, 2, 4) - 0.5);
    const weave = 0.62 + 0.12 * Math.sin(2 * Math.PI * u * 64) * Math.sin(2 * Math.PI * v * 64) + 0.3 * (fbm(u * 12, v * 12, 12, 12, 3, 5) - 0.5);
    const chips = fbm(u * 14, v * 14, 14, 14, 3, 6);
    o[0] = clamp255(stone); o[1] = clamp255(wood); o[2] = clamp255(weave); o[3] = clamp255(chips);
  });
}

function cloudCanvas() {
  return fillData(128, (x, y, o) => {
    const n = fbm(x / 128 * 3, y / 128 * 3, 3, 3, 4, 9);
    const c = Math.min(1, Math.max(0, (n - 0.47) / 0.18));
    o[0] = o[1] = o[2] = clamp255(c * c * (3 - 2 * c));
  });
}

// Tileable grass normal map: blade streaks running along v plus soft clumps.
function grassNormalCanvas() {
  const S = 256, H = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S;
    H[y * S + x] = 0.2 * fbm(u * 48, v * 12, 48, 12, 2, 11) + 0.8 * fbm(u * 8, v * 8, 8, 8, 3, 12);
  }
  const k = 5.5;
  return fillData(S, (x, y, o) => {
    const h = (xx, yy) => H[((yy + S) % S) * S + ((xx + S) % S)];
    let nx = (h(x - 1, y) - h(x + 1, y)) * k, ny = (h(x, y - 1) - h(x, y + 1)) * k, nz = 1;
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    o[0] = clamp255(nx * 0.5 + 0.5); o[1] = clamp255(ny * 0.5 + 0.5); o[2] = clamp255(nz * 0.5 + 0.5);
  });
}

function courtCanvas() {
  const W = 1024, H = 2048, c = canvas(W, H), g = c.getContext('2d');
  const sx = W / (2 * FIELD.hw), sz = H / (2 * FIELD.hl);
  const X = (x) => (x + FIELD.hw) * sx, Z = (z) => (z + FIELD.hl) * sz;
  const R = rng(7);
  g.fillStyle = '#43982e';
  g.fillRect(0, 0, W, H);
  // Large soft colour patches.
  for (let i = 0; i < 46; i++) {
    const x = R() * W, y = R() * H, rad = 120 + R() * 320;
    const cols = ['92,150,45', '45,112,40', '108,158,58', '55,128,52'];
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    const a = 0.08 + R() * 0.08, col = cols[Math.floor(R() * cols.length)];
    gr.addColorStop(0, `rgba(${col},${a})`); gr.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = gr; g.fillRect(x - rad, y - rad, 2 * rad, 2 * rad);
  }
  // Mowing bands: value shifts with the mowing direction; blade streaks lean opposite ways.
  const band = 1.6;
  for (let k = -6; k < 6; k++) {
    const light = k % 2 !== 0;
    const y0 = Z(k * band), y1 = Z((k + 1) * band);
    const gr = g.createLinearGradient(0, y0, 0, y1);
    const tint = light ? '205,240,140' : '10,50,20';
    const a = light ? 0.14 : 0.1;
    gr.addColorStop(0, `rgba(${tint},0)`); gr.addColorStop(0.06, `rgba(${tint},${a})`);
    gr.addColorStop(0.94, `rgba(${tint},${a})`); gr.addColorStop(1, `rgba(${tint},0)`);
    g.fillStyle = gr; g.fillRect(0, y0, W, y1 - y0);
    const pal = light ? ['rgba(150,200,95,0.17)', 'rgba(120,180,80,0.17)', 'rgba(95,155,60,0.15)']
      : ['rgba(45,105,35,0.17)', 'rgba(70,130,48,0.16)', 'rgba(100,160,70,0.13)'];
    const lean = light ? -0.32 : 0.32;
    g.lineWidth = 1.3; g.lineCap = 'round';
    for (const col of pal) {
      g.strokeStyle = col; g.beginPath();
      for (let i = 0; i < 1100; i++) {
        const x = R() * W, y = y0 + R() * (y1 - y0), len = 5 + R() * 8, a2 = lean + (R() - 0.5) * 0.5;
        g.moveTo(x, y); g.lineTo(x + Math.sin(a2) * len, y + Math.cos(a2) * len);
      }
      g.stroke();
    }
  }
  // Wear: pale patches where players stand and serve.
  const wear = [[0, -1.1, 3.2, 0.9], [0, 1.1, 3.2, 0.9], [-2.2, -6.2, 1.4, 1.1], [2.2, -6.2, 1.4, 1.1],
    [-2.2, 6.2, 1.4, 1.1], [2.2, 6.2, 1.4, 1.1], [1.5, -8.35, 1.2, 0.35], [-1.5, 8.35, 1.2, 0.35]];
  for (const [cx, cz, rx, rz] of wear) {
    for (let i = 0; i < 26; i++) {
      const x = X(cx + (R() + R() - 1) * rx), y = Z(cz + (R() + R() - 1) * rz), rad = 18 + R() * 40;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, `rgba(170,170,100,${0.025 + R() * 0.035})`); gr.addColorStop(1, 'rgba(170,170,100,0)');
      g.fillStyle = gr; g.fillRect(x - rad, y - rad, 2 * rad, 2 * rad);
    }
  }
  // Brighter centre, darker run-off and a soft occlusion band along the kerb.
  g.save(); g.translate(W / 2, H / 2); g.scale(1, H / W * 0.8);
  const cg = g.createRadialGradient(0, 0, 0, 0, 0, W * 0.62);
  cg.addColorStop(0, 'rgba(255,250,190,0.10)'); cg.addColorStop(0.7, 'rgba(255,250,190,0.02)'); cg.addColorStop(1, 'rgba(0,40,0,0.10)');
  g.fillStyle = cg; g.fillRect(-W, -W, 2 * W, 2 * W);
  g.restore();
  const e = 0.55 * sx;
  for (const [x0, y0, x1, y1, rx, ry, rw, rh] of [
    [0, 0, e, 0, 0, 0, e, H], [W, 0, W - e, 0, W - e, 0, e, H], [0, 0, 0, e, 0, 0, W, e], [0, H, 0, H - e, 0, H - e, W, e]]) {
    const gr = g.createLinearGradient(x0, y0, x1, y1);
    gr.addColorStop(0, 'rgba(15,45,25,0.45)'); gr.addColorStop(0.35, 'rgba(15,45,25,0.18)'); gr.addColorStop(1, 'rgba(15,45,25,0)');
    g.fillStyle = gr; g.fillRect(rx, ry, rw, rh);
  }
  // Painted lines: soft, slightly uneven edges, grass showing through in places.
  const L = 0.12, hw = COURT.halfW, hl = COURT.halfL;
  const lines = [
    [-hw - L / 2, -hl - L / 2, L, 2 * hl + L], [hw - L / 2, -hl - L / 2, L, 2 * hl + L],
    [-hw - L / 2, -hl - L / 2, 2 * hw + L, L], [-hw - L / 2, hl - L / 2, 2 * hw + L, L],
    [-hw, -L / 2, 2 * hw, L], [-hw, -2.7 - L / 2, 2 * hw, L], [-hw, 2.7 - L / 2, 2 * hw, L],
  ];
  for (const s of [-1, 1]) for (const zz of [-2.7, 2.7]) for (const d0 of [0.12, 0.42]) {
    lines.push([s > 0 ? hw + d0 : -hw - d0 - 0.18, zz - L / 2, 0.18, L]);
  }
  const paint = (alpha, grow) => {
    for (const [x, z, w, h] of lines) {
      const px = X(x), py = Z(z), pw = w * sx, ph = h * sz;
      const along = pw > ph, n = Math.ceil((along ? pw : ph) / 5);
      for (let i = 0; i < n; i++) {
        const j1 = (R() - 0.5) * 1.6 - grow, j2 = (R() - 0.5) * 1.6 - grow;
        g.fillStyle = `rgba(247,246,236,${alpha * (0.88 + R() * 0.12)})`;
        if (along) g.fillRect(px + i * 5, py + j1, 5.5, ph - j1 + j2);
        else g.fillRect(px + j1, py + i * 5, pw - j1 + j2, 5.5);
      }
    }
  };
  paint(0.22, 1.8);
  paint(0.93, 0);
  g.lineWidth = 1.1; g.strokeStyle = 'rgba(80,140,55,0.35)'; g.beginPath();
  for (const [x, z, w, h] of lines) {
    for (let i = 0; i < (w * h) * 900; i++) {
      const px = X(x + R() * w), py = Z(z + R() * h), a2 = (R() - 0.5) * 0.6, len = 4 + R() * 6;
      g.moveTo(px, py); g.lineTo(px + Math.sin(a2) * len, py + Math.cos(a2) * len);
    }
  }
  g.stroke();
  return c;
}

function apronCanvas() {
  const W = 1024, H = 1320, c = canvas(W, H), g = c.getContext('2d');
  const sx = W / (2 * APRON.hw), sz = H / (2 * APRON.hl);
  const X = (x) => (x + APRON.hw) * sx, Z = (z) => (z + APRON.hl) * sz;
  const R = rng(21);
  g.fillStyle = '#9a8669';
  g.fillRect(0, 0, W, H);
  // Flagstones: rows of varied width, soft joints, mottled faces, worn light edges.
  const tones = [[226, 207, 172], [218, 198, 160], [232, 216, 184], [210, 190, 152], [222, 204, 176]];
  for (let z = -APRON.hl; z < APRON.hl;) {
    const rowH = 0.9 + R() * 0.5;
    for (let x = -APRON.hw - R() * 0.8; x < APRON.hw;) {
      const w = 0.8 + R() * 0.9, gap = 0.05 + R() * 0.03;
      const [r, gg, b] = tones[Math.floor(R() * tones.length)];
      const px = X(x + gap), py = Z(z + gap), pw = (w - 2 * gap) * sx, ph = (rowH - 2 * gap) * sz;
      g.fillStyle = `rgb(${r},${gg},${b})`; rrect(g, px, py, pw, ph, 7); g.fill();
      g.save(); rrect(g, px, py, pw, ph, 7); g.clip();
      for (let i = 0; i < 4; i++) {
        const mx = px + R() * pw, my = py + R() * ph, rad = 12 + R() * 30;
        const gr = g.createRadialGradient(mx, my, 0, mx, my, rad);
        const dark = R() < 0.5;
        gr.addColorStop(0, dark ? 'rgba(120,100,70,0.13)' : 'rgba(255,248,225,0.16)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr; g.fillRect(mx - rad, my - rad, 2 * rad, 2 * rad);
      }
      const hg = g.createLinearGradient(px, py, px, py + ph);
      hg.addColorStop(0, 'rgba(255,250,232,0.32)'); hg.addColorStop(0.18, 'rgba(255,250,232,0)');
      hg.addColorStop(0.82, 'rgba(90,70,45,0)'); hg.addColorStop(1, 'rgba(90,70,45,0.2)');
      g.fillStyle = hg; g.fillRect(px, py, pw, ph);
      g.restore();
      x += w;
    }
    z += rowH;
  }
  // Baked occlusion around everything standing on the apron.
  const ao = (x0, z0, x1, z1, blur, alpha = 0.55) => softShape(g,
    () => g.fillRect(X(x0), Z(z0), (x1 - x0) * sx, (z1 - z0) * sz), `rgba(40,30,20,${alpha})`, blur);
  ao(-5.85, -9.35, 5.85, 9.35, 22, 0.6);                                  // kerb
  for (const s of [-1, 1]) {
    ao(s > 0 ? 5.9 : -8.85, -8.85, s > 0 ? 8.85 : -5.9, 8.85, 18, 0.5); // stands
    ao(s * 7.25 - 1.45, -0.55, s * 7.25 + 1.45, 0.55, 14, 0.4);          // centre pillars
    for (const hs of [-1, 1]) ao(s * 6.55 - 0.3, hs * 9.75 - 0.3, s * 6.55 + 0.3, hs * 9.75 + 0.3, 12, 0.45);
  }
  ao(-6.8, -14, 6.8, -10.35, 26, 0.5);                                     // far pavilion
  for (const s of [-1, 1]) ao(s * 7.7 - 1, -13.3, s * 7.7 + 1, -11.3, 22, 0.55);
  ao(-4.1, 10.7, 4.1, 11.3, 14, 0.45);                                     // team bench
  for (const x of [-6.6, -2.2, 2.2, 6.6]) ao(x - 0.75, 11.15, x + 0.75, 12.65, 16, 0.45);
  ao(-7.2, 12.35, 7.2, 13.2, 18, 0.5);                                     // low hedge
  // Fallen leaves.
  const leafCols = ['#d98c3a', '#e8b04a', '#b8663a', '#9aa64a', '#c9772f'];
  for (let i = 0; i < 160; i++) {
    let x, z;
    do { x = (R() - 0.5) * 2 * APRON.hw; z = (R() - 0.5) * 2 * APRON.hl; } while (Math.abs(x) < 5.9 && Math.abs(z) < 9.4);
    g.save(); g.translate(X(x), Z(z)); g.rotate(R() * 6.28);
    g.fillStyle = leafCols[Math.floor(R() * leafCols.length)];
    g.beginPath(); g.ellipse(0, 0, 3.5 + R() * 2.5, 1.8 + R(), 0, 0, Math.PI * 2); g.fill();
    g.restore();
  }
  return c;
}

function meadowCanvas(size) {
  const W = 1024, c = canvas(W, W), g = c.getContext('2d');
  const k = W / size, X = (x) => W / 2 + x * k;
  g.fillStyle = '#4a8d33';
  g.fillRect(0, 0, W, W);
  const R = rng(3);
  for (let i = 0; i < 220; i++) {
    const x = R() * W, y = R() * W, rad = 18 + R() * 70;
    const col = R() < 0.5 ? '62,125,45' : '128,175,72';
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, `rgba(${col},0.32)`); gr.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = gr; g.fillRect(x - rad, y - rad, 2 * rad, 2 * rad);
  }
  // Occlusion where the apron and pavilion meet the lawn.
  softShape(g, () => g.fillRect(X(-APRON.hw), X(-APRON.hl), 2 * APRON.hw * k, 2 * APRON.hl * k), 'rgba(25,45,20,0.6)', 10);
  softShape(g, () => g.fillRect(X(-6.8), X(-14.2), 13.6 * k, 4 * k), 'rgba(25,45,20,0.6)', 12);
  softShape(g, () => g.fillRect(X(-8.9), X(14.2), 17.8 * k, 1.2 * k), 'rgba(25,45,20,0.5)', 10);
  softShape(g, () => g.fillRect(X(-8.9), X(-15.4), 17.8 * k, 1.2 * k), 'rgba(25,45,20,0.5)', 10);
  return c;
}

function netCanvas() {
  const c = canvas(64, 64), g = c.getContext('2d');
  g.clearRect(0, 0, 64, 64);
  g.fillStyle = 'rgba(22,28,40,0.95)';
  g.fillRect(0, 0, 64, 8); g.fillRect(0, 0, 8, 64);
  g.fillStyle = 'rgba(255,255,255,0.25)';
  g.fillRect(0, 1, 64, 2); g.fillRect(1, 0, 2, 64);
  return c;
}

function emblemCanvas(team) {
  const W = 512, H = 200, c = canvas(W, H), g = c.getContext('2d');
  const col = team === 'player' ? '#3b82f6' : '#ff5a5f';
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#2b3d68'); bg.addColorStop(1, '#17223f');
  g.fillStyle = bg; rrect(g, 0, 0, W, H, 26); g.fill();
  const cx = W / 2, cy = H / 2, r = 70;
  g.fillStyle = '#ffffff'; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
  g.save(); g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.clip();
  g.strokeStyle = col; g.lineWidth = 22;
  for (let k = 0; k < 3; k++) {
    const a = (k * Math.PI * 2) / 3 + 0.4;
    g.beginPath(); g.arc(cx + Math.cos(a) * r * 1.05, cy + Math.sin(a) * r * 1.05, r * 0.95, 0, Math.PI * 2); g.stroke();
  }
  const sh = g.createRadialGradient(cx - 25, cy - 25, 5, cx, cy, r);
  sh.addColorStop(0, 'rgba(255,255,255,0.25)'); sh.addColorStop(1, 'rgba(0,0,40,0.3)');
  g.fillStyle = sh; g.fillRect(cx - r, cy - r, 2 * r, 2 * r);
  g.restore();
  const star = (x, y, s) => {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? s * 0.45 : s;
      g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    g.closePath(); g.fill();
  };
  g.fillStyle = '#ffc53d'; star(110, 100, 34); star(402, 100, 34);
  g.fillStyle = col; star(52, 100, 20); star(460, 100, 20);
  return c;
}

// Awning cloth: stripes with fold shading baked in, scalloped valance via alpha.
function awningCanvas(team) {
  const W = 1024, H = 256, c = canvas(W, H), g = c.getContext('2d');
  const n = 16, sw = W / n, val = H * 0.86;
  for (let i = 0; i < n; i++) {
    g.fillStyle = i % 2 ? '#f3eee3' : team;
    g.fillRect(i * sw, 0, sw + 1, val);
    const fg = g.createLinearGradient(i * sw, 0, (i + 1) * sw, 0);
    fg.addColorStop(0, 'rgba(60,30,40,0.16)'); fg.addColorStop(0.5, 'rgba(255,255,255,0.08)'); fg.addColorStop(1, 'rgba(60,30,40,0.16)');
    g.fillStyle = fg; g.fillRect(i * sw, 0, sw + 1, val);
    g.fillStyle = i % 2 ? team : '#f3eee3';
    g.beginPath();
    g.moveTo(i * sw, val - 1); g.lineTo((i + 1) * sw, val - 1);
    g.arc((i + 0.5) * sw, val - 1, sw / 2, 0, Math.PI);
    g.fill();
  }
  const vg = g.createLinearGradient(0, 0, 0, H);
  vg.addColorStop(0, 'rgba(40,20,30,0.18)'); vg.addColorStop(0.35, 'rgba(0,0,0,0)');
  vg.addColorStop(0.84, 'rgba(0,0,0,0)'); vg.addColorStop(0.87, 'rgba(40,20,30,0.2)'); vg.addColorStop(1, 'rgba(40,20,30,0.05)');
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = vg; g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(0,0,0,0.05)';
  for (let y = 0; y < H; y += 3) g.fillRect(0, y, W, 1);
  return c;
}

function vignetteCanvas() {
  const W = 256, H = 512, c = canvas(W, H), g = c.getContext('2d');
  g.save(); g.scale(1, H / W);
  const v = g.createRadialGradient(W / 2, W / 2, W * 0.32, W / 2, W / 2, W * 0.78);
  v.addColorStop(0, 'rgba(20,24,48,0)'); v.addColorStop(0.65, 'rgba(20,24,48,0.12)'); v.addColorStop(1, 'rgba(20,24,48,0.42)');
  g.fillStyle = v; g.fillRect(0, 0, W, W);
  g.restore();
  // Warm light leak on the sun side (baked stand-in for bloom).
  const l = g.createRadialGradient(0, 0, 0, 0, 0, W * 0.9);
  l.addColorStop(0, 'rgba(255,214,150,0.30)'); l.addColorStop(0.5, 'rgba(255,214,150,0.08)'); l.addColorStop(1, 'rgba(255,214,150,0)');
  g.fillStyle = l; g.fillRect(0, 0, W, H);
  return c;
}

function envCanvas() {
  const c = canvas(256, 128), g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, '#5f9fe8'); gr.addColorStop(0.42, '#a9d0f5'); gr.addColorStop(0.5, '#e4eef2');
  gr.addColorStop(0.53, '#8fae6a'); gr.addColorStop(1, '#3f6a32');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 128);
  const s = g.createRadialGradient(150, 26, 0, 150, 26, 40);
  s.addColorStop(0, 'rgba(255,240,205,1)'); s.addColorStop(1, 'rgba(255,240,205,0)');
  g.fillStyle = s; g.fillRect(100, 0, 100, 70);
  return c;
}

function skyCanvas() {
  const c = canvas(4, 256), g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#6aaee8'); gr.addColorStop(0.7, '#bcdcf2'); gr.addColorStop(1, '#e2eef0');
  g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
  return c;
}

// ---------------------------------------------------------------- shared shader patch
const U = { uTime: { value: 0 }, uDetail: { value: null }, uCloud: { value: null } };

function patch(mat, { detail = false, sway = false, instSway = false, cloud = true, wave = false } = {}) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime; sh.uniforms.uDetail = U.uDetail; sh.uniforms.uCloud = U.uCloud;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime;
        varying vec3 vWPos;
        varying vec3 vWNrm;
        ${detail ? 'attribute float aMat; varying float vMat;' : ''}
        ${sway ? 'attribute float aSway;' : ''}
        ${wave ? 'attribute float aWave;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${sway ? `transformed.x += sin(uTime * 1.5 + position.x * 0.45 + position.z * 0.3) * 0.06 * aSway;
                  transformed.z += sin(uTime * 1.2 + position.x * 0.25 - position.z * 0.4) * 0.04 * aSway;` : ''}
        ${instSway ? `{ vec3 ip = instanceMatrix[3].xyz; float w = transformed.y * 5.0;
                  transformed.x += sin(uTime * 2.2 + ip.x * 1.3 + ip.z * 0.7) * 0.035 * w;
                  transformed.z += sin(uTime * 1.7 + ip.z * 1.1) * 0.025 * w; }` : ''}
        ${wave ? `{ float ph = uTime * 5.5 - aWave * 5.0 + position.z * 0.35 + position.x * 0.15;
                  transformed.z += sin(ph) * 0.15 * aWave;
                  transformed.x += sin(ph * 0.7 + 1.3) * 0.05 * aWave;
                  transformed.y += sin(ph * 0.5 + 1.0) * 0.04 * aWave; }` : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 wp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
          #endif
          wp = modelMatrix * wp; vWPos = wp.xyz;
          vWNrm = normalize(mat3(modelMatrix) * objectNormal); }
        ${detail ? 'vMat = aMat;' : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime;
        uniform sampler2D uDetail;
        uniform sampler2D uCloud;
        varying vec3 vWPos;
        varying vec3 vWNrm;
        ${detail ? 'varying float vMat;' : ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${detail ? `
        float mid = floor(vMat + 0.5);
        vec3 an = abs(normalize(vWNrm));
        vec2 duv = an.y > max(an.x, an.z) ? vWPos.xz : (an.x > an.z ? vWPos.zy : vWPos.xy);
        if (mid == 7.0) duv = duv.yx;
        vec4 dt = texture2D(uDetail, duv * (mid == 3.0 ? 0.9 : 0.42));
        float dk = 1.0;
        if (mid == 1.0) dk = mix(0.8, 1.1, dt.r);
        else if (mid == 2.0 || mid == 7.0) dk = mix(0.74, 1.1, dt.g);
        else if (mid == 3.0) dk = mix(0.9, 1.05, dt.b);
        else if (mid == 5.0) dk = mix(0.78, 1.12, dt.b);
        else if (mid == 6.0) {
          float chip = smoothstep(0.75, 0.78, dt.a);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.58, 0.5) * mix(0.85, 1.1, dt.r), chip);
          dk = mix(0.92, 1.05, dt.r);
        }
        diffuseColor.rgb *= dk;` : ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        ${detail ? `
        if (mid == 1.0) roughnessFactor = 0.9;
        else if (mid == 2.0 || mid == 7.0) roughnessFactor = 0.72;
        else if (mid == 3.0) roughnessFactor = 0.95;
        else if (mid == 4.0) roughnessFactor = 0.32;
        else if (mid == 5.0) roughnessFactor = 0.82;
        else if (mid == 6.0) roughnessFactor = mix(0.5, 0.9, smoothstep(0.75, 0.78, dt.a));
        else if (mid == 8.0) roughnessFactor = 0.3;` : ''}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        ${detail ? 'if (mid == 4.0) metalnessFactor = 0.85;' : ''}`)
      .replace('#include <opaque_fragment>', `
        ${cloud ? `{ float cl = texture2D(uCloud, vWPos.xz / 42.0 + vec2(uTime * 0.011, uTime * 0.004)).r;
                    outgoingLight *= 1.0 - 0.2 * cl; }` : ''}
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `arena-${detail}-${sway}-${instSway}-${cloud}-${wave}`;
  return mat;
}

// ---------------------------------------------------------------- scene parts
function buildKerb(B, R) {
  const plinth = (w, d, x, z) => B.add(roundedBox(w, PLINTH_H, d, 0.05), jitter(C.stoneDark, R, 0.03), [x, PLINTH_H / 2, z], { mat: M.stone, ao: 0.15 });
  plinth(0.86, 2 * KZ + 0.86, -KX, 0); plinth(0.86, 2 * KZ + 0.86, KX, 0);
  plinth(2 * KX - 0.86, 0.86, 0, -KZ); plinth(2 * KX - 0.86, 0.86, 0, KZ);
  const yS = PLINTH_H + KERB_STONE / 2, yC = PLINTH_H + KERB_STONE + KERB_CAP / 2, gap = 0.07;
  const block = (w, d, x, z, team) => {
    B.add(roundedBox(w, KERB_STONE, d, 0.07), jitter(C.stone, R, 0.06), [x, yS, z], { mat: M.stone, ao: 0.35 });
    B.add(roundedBox(w + 0.02, KERB_CAP, d + 0.02, 0.06), jitter(team, R, 0.05), [x, yC, z], { mat: M.paint, ao: 0.1 });
  };
  for (const hs of [-1, 1]) {
    const team = hs > 0 ? BLUE : CORAL;
    const n = 6, z0 = 0.5, seg = (FIELD.hl - z0) / n;
    for (const sx of [-1, 1]) for (let i = 0; i < n; i++) block(KERB_W, seg - gap, sx * KX, hs * (z0 + seg * (i + 0.5)), team);
    const m = 8, s2 = (2 * FIELD.hw) / m;
    for (let i = 0; i < m; i++) block(s2 - gap, KERB_W, -FIELD.hw + s2 * (i + 0.5), hs * KZ, team);
    for (const sx of [-1, 1]) {
      B.add(roundedBox(0.8, 0.66, 0.8, 0.12), C.stoneLight, [sx * KX, PLINTH_H + 0.33, hs * KZ], { mat: M.stone, ao: 0.35 });
      B.add(roundedBox(0.9, 0.16, 0.9, 0.07), team, [sx * KX, PLINTH_H + 0.74, hs * KZ], { mat: M.paint, ao: 0.05 });
      B.add(SPH, C.white, [sx * KX, PLINTH_H + 0.92, hs * KZ], { scl: [0.17, 0.17, 0.17], mat: M.gloss, ao: 0 });
    }
  }
  for (const sx of [-1, 1]) B.add(roundedBox(0.82, 0.6, 0.86, 0.12), C.stoneLight, [sx * KX, PLINTH_H + 0.3, 0], { mat: M.stone, ao: 0.35 });
}

function buildNet(B, scene, aniso) {
  const postTop = COURT.netTop + 0.4, base = PLINTH_H + 0.6;
  for (const sx of [-1, 1]) {
    const x = sx * KX;
    B.add(cyl(0.24, 0.28, 0.14, 20), C.iron, [x, base + 0.07, 0], { mat: M.metal, ao: 0 });
    B.add(cyl(0.11, 0.11, postTop - base, 16), C.white, [x, (postTop + base) / 2, 0], { mat: M.gloss, ao: 0.05 });
    B.add(cyl(0.13, 0.13, 0.55, 16), C.navy, [x, base + 0.42, 0], { mat: M.fabric, ao: 0 });   // padding
    B.add(SPH, C.yellow, [x, postTop + 0.05, 0], { scl: [0.17, 0.17, 0.17], mat: M.gloss, ao: 0 });
    const ax = sx * COURT.halfW, seg = 0.1;
    for (let i = 0; i < 16; i++) {
      B.add(cyl(0.026, 0.026, seg, 6), i % 2 ? C.white : 0xe8383d, [ax, 1.05 + seg * (i + 0.5), 0.03], { mat: M.gloss, ao: 0 });
    }
  }
  const w = 2 * KX - 0.22;
  B.add(roundedBox(w, 0.1, 0.05, 0.02, 1), C.white, [0, COURT.netTop - 0.05, 0], { mat: M.fabric, ao: 0.05 });
  B.add(roundedBox(w, 0.05, 0.035, 0.015, 1), C.white, [0, 1.07, 0], { mat: M.fabric, ao: 0.05 });
  const t = tex(netCanvas(), aniso, { repeat: [w / 0.14, 0.86 / 0.14] });
  const net = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.86),
    new THREE.MeshStandardMaterial({ map: t, transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: 0.9 }));
  net.position.set(0, 1.52, 0);
  net.renderOrder = 2;
  scene.add(net);
}

function buildStands(B, seats, R) {
  const back = 8.3, z0 = 0.62, z1 = 8.75, len = z1 - z0;
  for (const sx of [-1, 1]) for (const hs of [-1, 1]) {
    const team = hs > 0 ? BLUE : CORAL;
    const zc = hs * (z0 + len / 2);
    for (let i = 0; i < 3; i++) {
      const front = 5.95 + 0.72 * i, h = 0.36 + 0.36 * i, dep = back - front;
      B.add(roundedBox(dep, h, len, 0.08), jitter(C.stone, R, 0.03), [sx * (front + dep / 2), h / 2, zc], { mat: M.stone, ao: 0.3 });
      // Riser paint band (faces the court) and a wooden bench plank with end caps.
      B.add(roundedBox(0.03, 0.12, len - 0.1, 0.01, 1), team, [sx * (front - 0.005), h - 0.1, zc], { mat: M.paint, ao: 0 });
      B.add(roundedBox(0.34, 0.08, len - 0.3, 0.03, 1), jitter(C.wood, R, 0.06), [sx * (front + 0.26), h + 0.04, zc], { mat: M.woodV, ao: 0.1 });
      for (const e of [-1, 1]) {
        B.add(roundedBox(0.36, 0.1, 0.06, 0.02, 1), C.woodDark, [sx * (front + 0.26), h + 0.045, zc + e * (len - 0.3) / 2], { mat: M.wood, ao: 0 });
      }
      for (let z = z0 + 0.32; z < z1 - 0.2; z += 0.58) {
        seats.push({ x: sx * (front + 0.5), y: h + 0.02, z: hs * z, team: hs > 0 ? 'player' : 'rival', axis: 'x' });
      }
    }
    B.add(roundedBox(0.5, 1.9, len + 0.2, 0.1), team, [sx * (back + 0.25), 0.95, zc], { mat: M.paint, ao: 0.3 });
    B.add(roundedBox(0.68, 0.18, len + 0.36, 0.06), C.stoneLight, [sx * (back + 0.25), 1.99, zc], { mat: M.stone, ao: 0 });
    for (const ez of [z0 - 0.12, z1 + 0.12]) {
      B.add(roundedBox(back + 0.5 - 5.9, 0.6, 0.22, 0.06), C.stoneLight, [sx * ((5.9 + back + 0.5) / 2), 0.3, hs * ez], { mat: M.stone, ao: 0.3 });
    }
  }
  for (const sx of [-1, 1]) {
    B.add(roundedBox(2.7, 1.5, 0.95, 0.14), C.stoneLight, [sx * 7.25, 0.75, 0], { mat: M.stone, ao: 0.35 });
    B.add(roundedBox(2.86, 0.2, 1.1, 0.07), C.navy, [sx * 7.25, 1.6, 0], { mat: M.paint, ao: 0 });
    B.add(SPH, C.white, [sx * 7.25, 2.2, 0], { rot: [0.4, 0.3, 0], scl: [0.5, 0.5, 0.5], mat: M.gloss, ao: 0.15 });
    B.add(SPH, C.yellow, [sx * 7.25, 2.2, 0], { rot: [0.4, 0.3, 0.2], scl: [0.512, 0.2, 0.512], mat: M.gloss, ao: 0 });
  }
}

function buildRivalPavilion(B, cloth, scene, aniso) {
  const team = CORAL, light = C.coralLight;
  B.add(roundedBox(13.6, 0.22, 0.6, 0.06), C.stoneDark, [0, 0.11, -10.6], { mat: M.stone, ao: 0.2 });
  B.add(roundedBox(13.4, 0.46, 3.6, 0.1), C.stone, [0, 0.23, -12.3], { mat: M.stone, ao: 0.3 });
  B.add(roundedBox(12.6, 2.6, 0.55, 0.1), team, [0, 0.46 + 1.3, -13.75], { mat: M.paint, ao: 0.35 });
  B.add(roundedBox(13.0, 0.26, 0.82, 0.08), C.stoneLight, [0, 3.2, -13.75], { mat: M.stone, ao: 0 });
  B.add(roundedBox(4.7, 2.1, 0.42, 0.14), C.stoneLight, [0, 4.35, -13.7], { mat: M.stone, ao: 0.2 });
  B.add(roundedBox(4.95, 0.28, 0.6, 0.08), team, [0, 5.45, -13.7], { mat: M.paint, ao: 0 });
  B.add(roundedBox(11, 0.09, 0.5, 0.03, 1), C.wood, [0, 0.95, -13.1], { mat: M.wood, ao: 0.1 });
  for (const x of [-5, -1.7, 1.7, 5]) B.add(roundedBox(0.3, 0.42, 0.45, 0.05), C.stoneDark, [x, 0.67, -13.1], { mat: M.stone });
  for (const x of [-6.1, -2.05, 2.05, 6.1]) B.add(cyl(0.09, 0.11, 1.75, 10), C.wood, [x, 0.46 + 0.86, -11.15], { mat: M.woodV, ao: 0.2 });
  for (const sx of [-1, 1]) {
    const x = sx * 7.7, z = -12.3;
    B.add(roundedBox(1.8, 3.5, 1.8, 0.16), C.stone, [x, 1.75, z], { mat: M.stone, ao: 0.4 });
    B.add(roundedBox(1.92, 0.5, 1.92, 0.1), team, [x, 2.75, z], { mat: M.paint, ao: 0 });
    B.add(roundedBox(2.12, 0.3, 2.12, 0.1), C.stoneLight, [x, 3.6, z], { mat: M.stone, ao: 0 });
    B.add(SPH, light, [x, 3.78, z], { scl: [0.8, 0.6, 0.8], mat: M.paint, ao: 0.1 });
    B.add(SPH, C.yellow, [x, 4.46, z], { scl: [0.18, 0.18, 0.18], mat: M.gloss, ao: 0 });
    B.add(cyl(0.045, 0.045, 1.7, 8), C.iron, [x, 5.3, z], { mat: M.metal, ao: 0 });
    cloth.push({ kind: 'flag', x, y: 5.85, z, color: team });
  }
  const zb = -11.35, y0 = 4.0, sag = 0.7, N = 24;
  for (let i = 0; i < N; i++) {
    const u = (i + 0.5) / N, x = -7.7 + 15.4 * u, y = y0 - sag * 4 * u * (1 - u);
    B.add(cyl(0.2, 0.2, 0.03, 3), [team, C.yellow, C.white][i % 3], [x, y - 0.2, zb], { rot: [Math.PI / 2, 0, Math.PI], scl: [1, 1, 1.6], mat: M.fabric, ao: 0 });
  }
  for (let i = 0; i < 30; i++) {
    const u0 = i / 30, u1 = (i + 1) / 30;
    const xa = -7.7 + 15.4 * u0, ya = y0 - sag * 4 * u0 * (1 - u0), xb = -7.7 + 15.4 * u1, yb = y0 - sag * 4 * u1 * (1 - u1);
    B.add(cyl(0.018, 0.018, Math.hypot(xb - xa, yb - ya), 4), C.white, [(xa + xb) / 2, (ya + yb) / 2, zb], { rot: [0, 0, Math.atan2(yb - ya, xb - xa) - Math.PI / 2], ao: 0 });
  }
  // Fabric awning: folded cloth with a scalloped valance.
  const nx = 64, nv = 10, L1 = Math.hypot(0.8, 2.3), L2 = 0.4, L = L1 + L2;
  const pos = [], uv = [], idx = [];
  const posts = [-6.4, -6.1, -2.05, 2.05, 6.1, 6.4];
  for (let j = 0; j <= nv; j++) {
    const s = (j / nv) * L;
    for (let i = 0; i <= nx; i++) {
      const x = -6.4 + 12.8 * (i / nx);
      let k = 0; while (k < posts.length - 2 && x > posts[k + 1]) k++;
      const tt = (x - posts[k]) / (posts[k + 1] - posts[k]);
      const sagAmt = 0.09 * Math.sin(Math.PI * tt) * (posts[k + 1] - posts[k] > 1 ? 1 : 0);
      const fold = 0.04 * Math.sin((x + 6.4) / 0.8 * Math.PI * 2);
      let y, z;
      if (s <= L1) {
        const f = s / L1;
        y = 2.95 - 0.8 * f - sagAmt * f * f + fold * (0.3 + 0.7 * f);
        z = -13.35 + 2.3 * f;
      } else {
        const f = (s - L1) / L2;
        y = 2.15 - sagAmt - 0.4 * f;
        z = -11.05 + fold * 0.8;
      }
      pos.push(x, y, z); uv.push(i / nx, 1 - s / L);
    }
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + 1, c2 = a + nx + 1, d = c2 + 1;
    idx.push(a, c2, b, b, c2, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  const t = tex(awningCanvas('#ff5a5f'), aniso);
  const mat = patch(new THREE.MeshStandardMaterial({
    map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.05,
    alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.95,
  }));
  const aw = new THREE.Mesh(geo, mat);
  aw.castShadow = aw.receiveShadow = true;
  scene.add(aw);
  const et = tex(emblemCanvas('rival'), aniso);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(4.1, 1.6),
    new THREE.MeshStandardMaterial({ map: et, emissiveMap: et, emissive: 0xffffff, emissiveIntensity: 0.45, roughness: 0.35 }));
  face.position.set(0, 4.35, -13.7 + 0.215);
  scene.add(face);
}

// Player side: reads well from behind — team bench, planters, banners, a low hedge.
function buildPlayerTerrace(B, F, seats, cloth, R) {
  const z = 10.95;
  B.add(roundedBox(8.2, 0.09, 0.5, 0.03, 1), jitter(C.wood, R, 0.04), [0, 0.5, z], { mat: M.wood, ao: 0.1 });
  B.add(roundedBox(8.2, 0.42, 0.08, 0.03, 1), BLUE, [0, 0.86, z + 0.24], { rot: [-0.12, 0, 0], mat: M.paint, ao: 0.15 });
  for (const e of [-1, 1]) B.add(roundedBox(0.07, 0.48, 0.52, 0.02, 1), C.woodDark, [e * 4.12, 0.72, z + 0.02], { mat: M.wood, ao: 0 });
  for (const x of [-3.7, 0, 3.7]) B.add(roundedBox(0.34, 0.46, 0.5, 0.06), C.stoneDark, [x, 0.23, z], { mat: M.stone, ao: 0.3 });
  for (let i = 0; i < 7; i++) seats.push({ x: -3.3 + i * 1.1 + (R() - 0.5) * 0.15, y: 0.55, z: z - 0.02, team: 'player', axis: 'z' });
  const fc = [0xff7eb6, 0xfff3df, 0xffd24a, 0xc8a2ff, 0xff9a5a];
  for (const x of [-6.6, -2.2, 2.2, 6.6]) {
    B.add(roundedBox(1.3, 0.62, 1.3, 0.12), C.stone, [x, 0.31, 11.9], { mat: M.stone, ao: 0.35 });
    B.add(roundedBox(1.42, 0.12, 1.42, 0.05), C.stoneLight, [x, 0.64, 11.9], { mat: M.stone, ao: 0 });
    B.add(roundedBox(1.12, 0.06, 1.12, 0.03, 1), 0x6b4a30, [x, 0.68, 11.9], { ao: 0 });
    B.add(SPH, C.leaf[2], [x, 1.25, 11.9], { scl: [0.52, 0.56, 0.52], mat: M.leaf, sway: 0.6, ao: 0.35 });
    B.add(cyl(0.05, 0.06, 0.3, 6), C.trunk, [x, 0.8, 11.9], { mat: M.woodV, ao: 0 });
    const col = fc[Math.floor(R() * fc.length)];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + R() * 0.3, r = 0.42 + R() * 0.1;
      B.add(SPH_LO, C.leaf[1], [x + Math.cos(a) * r, 0.74, 11.9 + Math.sin(a) * r], { scl: [0.11, 0.08, 0.11], mat: M.leaf, ao: 0.2 });
      B.add(SPH_LO, col, [x + Math.cos(a) * r, 0.81, 11.9 + Math.sin(a) * r], { scl: [0.07, 0.06, 0.07], ao: 0 });
    }
  }
  // Striped team parasols: they read from above, where vertical banners go edge-on.
  for (const x of [-4.4, 4.4]) {
    const y = 2.35, r = 1.15, n = 10;
    B.add(roundedBox(0.4, 0.2, 0.4, 0.06), C.stoneDark, [x, 0.1, 12.05], { mat: M.stone });
    B.add(cyl(0.04, 0.05, y, 8), C.white, [x, y / 2, 12.05], { mat: M.gloss, ao: 0 });
    for (let i = 0; i < n; i++) {
      const g = new THREE.ConeGeometry(r, 0.5, 3, 1, true, (i / n) * Math.PI * 2, Math.PI * 2 / n);
      B.add(g, i % 2 ? C.white : BLUE, [x, y + 0.2, 12.05], { mat: M.fabric, ao: 0 });
    }
    B.add(SPH, C.yellow, [x, y + 0.47, 12.05], { scl: [0.07, 0.07, 0.07], mat: M.gloss, ao: 0 });
  }
  F.add(roundedBox(14.4, 0.6, 0.8, 0.25), C.hedge, [0, 0.3, 12.8], { mat: M.leaf, ao: 0.4 });
  for (let x = -6.9; x <= 6.9; x += 0.62) {
    F.add(SPH_MID, jitter(C.leaf[1], R, 0.07), [x + (R() - 0.5) * 0.1, 0.62, 12.8], { scl: [0.4, 0.28 + R() * 0.08, 0.44], mat: M.leaf, ao: 0.1, sway: 0.15 });
  }
}

function addTree(B, x, z, s, R, smooth = true) {
  const h = 1.5 * s;
  B.add(cyl(0.15 * s, 0.24 * s, h, 9), C.trunk, [x, h / 2, z], { mat: M.woodV, ao: 0.5 });
  const top = h + 0.7 * s;
  const blobs = [[0, 0, 0, 1.15], [0.55, -0.25, 0.2, 0.82], [-0.5, -0.3, -0.15, 0.84], [0.05, 0.55, -0.1, 0.72]];
  blobs.forEach(([dx, dy, dz, r], i) => {
    const c = jitter(C.leaf[Math.min(3, i + Math.floor(R() * 2))], R, 0.06);
    B.add(smooth ? SPH : SPH_MID, c, [x + dx * s, top + dy * s, z + dz * s], { rot: [0, R() * 6, 0], scl: [r * s, r * s * 0.92, r * s], ao: 0.45, mat: M.leaf, sway: 1.0 * s });
  });
}

function addBush(B, x, z, r, R, flowers = 6) {
  B.add(SPH, jitter(C.leaf[1 + Math.floor(R() * 2)], R, 0.05), [x, r * 0.55, z], { scl: [r, r * 0.8, r], ao: 0.5, mat: M.leaf, sway: 0.35 });
  const fc = [0xff7eb6, 0xfff3df, 0xffd24a, 0xc8a2ff, 0xff9a5a];
  const col = fc[Math.floor(R() * fc.length)];
  for (let i = 0; i < flowers; i++) {
    const a = R() * Math.PI * 2, e = 0.25 + R() * 1.0;
    const dx = Math.cos(a) * Math.cos(e), dy = Math.sin(e), dz = Math.sin(a) * Math.cos(e);
    B.add(SPH_LO, col, [x + dx * r, r * 0.55 + dy * r * 0.8, z + dz * r], { scl: [0.08, 0.08, 0.08], ao: 0, sway: 0.35 });
  }
}

function addLamp(B, x, z) {
  B.add(roundedBox(0.46, 0.34, 0.46, 0.08), C.stoneDark, [x, 0.17, z], { mat: M.stone, ao: 0.3 });
  B.add(cyl(0.07, 0.1, 3.0, 10), C.iron, [x, 1.8, z], { mat: M.metal, ao: 0 });
  B.add(cyl(0.11, 0.11, 0.12, 10), C.iron, [x, 0.42, z], { mat: M.metal, ao: 0 });
  B.add(SPH, 0xfff0c0, [x, 3.45, z], { scl: [0.26, 0.3, 0.26], mat: M.gloss, ao: 0 });
  B.add(cyl(0.12, 0.34, 0.2, 14), C.iron, [x, 3.78, z], { mat: M.metal, ao: 0 });
  B.add(SPH, C.yellow, [x, 3.93, z], { scl: [0.08, 0.08, 0.08], mat: M.gloss, ao: 0 });
}

function addBallCrate(B, x, z, R) {
  B.add(roundedBox(1.0, 0.5, 0.7, 0.05), C.wood, [x, 0.25, z], { mat: M.wood, ao: 0.35 });
  for (const e of [-1, 1]) B.add(roundedBox(0.06, 0.54, 0.74, 0.02, 1), C.woodDark, [x + e * 0.47, 0.27, z], { mat: M.woodV, ao: 0 });
  for (let i = 0; i < 5; i++) {
    const bx = x + (i - 2) * 0.19 + (R() - 0.5) * 0.04, bz = z + (i % 2 ? 0.12 : -0.1);
    B.add(SPH, i % 2 ? C.white : C.yellow, [bx, 0.6, bz], { rot: [R() * 3, R() * 3, 0], scl: [0.14, 0.14, 0.14], mat: M.gloss, ao: 0.2 });
  }
}

function buildGrounds(B, F, blobs, R) {
  for (const sx of [-1, 1]) B.add(roundedBox(0.9, 1.0, 20.6, 0.35), C.hedge, [sx * 9.3, 0.5, 0], { mat: M.leaf, ao: 0.45 });
  for (const sx of [-1, 1]) for (const hs of [-1, 1]) addLamp(B, sx * 6.55, hs * 9.75);
  addBallCrate(B, -7.7, 10.25, R);
  addBallCrate(B, 8.2, -9.95, R);
  B.add(cyl(0.3, 0.3, 0.6, 16), BLUE, [7.75, 0.3, 10.2], { mat: M.gloss, ao: 0.3 });
  B.add(cyl(0.32, 0.32, 0.1, 16), C.white, [7.75, 0.64, 10.2], { mat: M.gloss, ao: 0 });
  const bushSpots = [];
  for (const sx of [-1, 1]) {
    bushSpots.push([sx * 8.7, 9.9, 0.6], [sx * 9.2, 11.2, 0.72], [sx * 8.4, 12.4, 0.62],
      [sx * 7.6, -9.65, 0.55], [sx * 8.9, -10.4, 0.68], [sx * 9.3, -13.6, 0.8], [sx * 9.6, -12.0, 0.7]);
  }
  for (const [x, z, r] of bushSpots) addBush(B, x, z, r, R, 7);

  const tree = (x, z, sc) => { addTree(F, x, z, sc, R, z > -4); blobs.push([x + 0.55 * sc, z - 0.4 * sc, 1.6 * sc, 1.35 * sc]); };
  const bush = (x, z, r) => { addBush(F, x, z, r, R, 6); blobs.push([x + 0.25, z - 0.15, r * 1.4, r * 1.2]); };
  F.add(roundedBox(17.6, 0.95, 1.0, 0.38), C.hedge, [0, 0.48, -14.75], { mat: M.leaf, ao: 0.45 });
  for (let row = 0; row < 2; row++) for (let x = -11 + row * 1.3; x <= 11; x += 2.6) {
    tree(x + (R() - 0.5) * 0.8, -(16.2 + row * 2.0 + (R() - 0.5) * 0.6), 0.95 + R() * 0.4);
  }
  for (const sx of [-1, 1]) {
    const bx = sx * 4.4, bz = 14.2;
    F.add(roundedBox(3.4, 0.34, 1.4, 0.1), C.stone, [bx, 0.17, bz], { mat: M.stone, ao: 0.3 });
    F.add(roundedBox(3.1, 0.1, 1.1, 0.04, 1), 0x6b4a30, [bx, 0.34, bz], { ao: 0 });
    const cols = [0xff7eb6, 0xfff3df, 0xffd24a, 0xc8a2ff, 0xff9a5a, 0xff5a7a];
    for (let i = 0; i < 40; i++) {
      const fx = bx + (R() - 0.5) * 2.9, fz = bz + (R() - 0.5) * 0.95;
      F.add(SPH_LO, C.leaf[2], [fx, 0.42, fz], { scl: [0.13, 0.1, 0.13], mat: M.leaf, ao: 0.2, sway: 0.3 });
      F.add(SPH_LO, cols[i % cols.length], [fx, 0.53, fz], { scl: [0.08, 0.065, 0.08], ao: 0, sway: 0.3 });
    }
    bush(sx * 7.3, 14.0, 0.75);
    bush(sx * 1.7, 13.9, 0.45);
  }
  for (let i = 0, z = 13.4; z < 21; i++, z += 0.82) {
    for (const sx of [-1, 1]) {
      F.add(roundedBox(0.9, 0.1, 0.66, 0.08), jitter(i % 3 ? C.stone : C.stoneDark, R, 0.05),
        [sx * 0.5 + (i % 2 ? 0.12 : -0.12), 0.03, z], { rot: [0, (R() - 0.5) * 0.2, 0], mat: M.stone, ao: 0.1 });
    }
  }
  for (let row = 0; row < 2; row++) for (let x = -11 + row * 1.3; x <= 11; x += 2.4) {
    if (Math.abs(x) < 1.6) continue;
    const tz = 15.7 + row * 1.9 + (R() - 0.5) * 0.5, sc = 0.95 + R() * 0.4;
    addTree(F, x + (R() - 0.5) * 0.7, tz, sc, R, row === 0);
    blobs.push([x + 0.55 * sc, tz - 0.4 * sc, 1.6 * sc, 1.35 * sc]);
  }
  for (const sx of [-1, 1]) for (const z of [-13, -10.5, 10.5, 13]) tree(sx * (10.9 + (R() - 0.5) * 0.5), z, 1.0 + R() * 0.3);
}

// Soft contact shadows for scenery outside the shadow map: one merged, transparent mesh.
function buildBlobShadows(blobs) {
  const c = canvas(128, 128), g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(20,40,30,0.55)'); gr.addColorStop(0.55, 'rgba(20,40,30,0.28)'); gr.addColorStop(1, 'rgba(20,40,30,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  const B = new Batch();
  const plane = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  for (const [x, z, rx, rz] of blobs) B.add(plane, 0xffffff, [x, 0.02, z], { scl: [rx, 1, rz], ao: 0 });
  const geo = B.build();
  const uv = new Float32Array(geo.attributes.position.count * 2);
  for (let i = 0; i < geo.attributes.position.count; i++) {
    const k = i % 4; uv[i * 2] = k % 2; uv[i * 2 + 1] = 1 - Math.floor(k / 2);
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
  mesh.renderOrder = 1;
  return mesh;
}

// Instanced grass tufts hugging the kerb and the edges of the apron.
function buildTufts(scene, R) {
  const pos = [], col = [], nor = [];
  const base = new THREE.Color(0x356f28), tip = new THREE.Color(0x9cc75e);
  for (let b = 0; b < 6; b++) {
    const a = (b / 6) * Math.PI * 2 + R() * 0.5, h = 0.13 + R() * 0.09, w = 0.018;
    const cx = Math.cos(a), cz = Math.sin(a), lean = 0.05 + R() * 0.04;
    const px = -cz * w, pz = cx * w;
    pos.push(px, 0, pz, -px, 0, -pz, cx * lean, h, cz * lean);
    for (let k = 0; k < 3; k++) nor.push(cx * 0.3, 1, cz * 0.3);
    col.push(base.r, base.g, base.b, base.r, base.g, base.b, tip.r, tip.g, tip.b);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const spots = [];
  const edge = (x0, z0, x1, z1, n, nx, nz, depth) => {
    for (let i = 0; i < n; i++) {
      const u = R(), d = R() * depth;
      spots.push([x0 + (x1 - x0) * u + nx * d, z0 + (z1 - z0) * u + nz * d, 0.7 + R() * 0.6]);
    }
  };
  const ix = FIELD.hw - 0.02, iz = FIELD.hl - 0.02;
  edge(-ix, -iz, -ix, iz, 260, 1, 0, 0.16); edge(ix, -iz, ix, iz, 260, -1, 0, 0.16);
  edge(-ix, -iz, ix, -iz, 160, 0, 1, 0.16); edge(-ix, iz, ix, iz, 160, 0, -1, 0.16);
  edge(-9.0, 12.45, 9.0, 12.45, 120, 0, 1, 0.25);
  edge(-6.8, -10.4, 6.8, -10.4, 70, 0, 1, 0.12);
  for (const sx of [-1, 1]) for (const hs of [-1, 1]) {
    for (let i = 0; i < 14; i++) {
      const a = R() * Math.PI * 2;
      spots.push([sx * 6.55 + Math.cos(a) * 0.3, hs * 9.75 + Math.sin(a) * 0.3, 0.6 + R() * 0.4]);
    }
  }
  const mat = patch(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.85 }), { instSway: true });
  const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  spots.forEach(([x, z, s], i) => {
    q.setFromEuler(e.set(0, R() * 6.28, 0));
    m.compose(new THREE.Vector3(x, 0.01, z), q, new THREE.Vector3(s, s, s));
    mesh.setMatrixAt(i, m);
  });
  mesh.receiveShadow = true;
  scene.add(mesh);
}

// ---------------------------------------------------------------- crowd (bodies, heads, arms)
function buildCrowd(seats, scene) {
  const R = rng(99);
  const kept = seats.filter((s) => s.axis === 'z' || R() > 0.1);
  const n = kept.length;
  const mat = patch(new THREE.MeshStandardMaterial({ roughness: 0.6 }));
  const bodies = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.19, 0.2, 3, 10), mat, n);
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.155, 9, 6), mat, n);
  const arms = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.055, 0.2, 2, 6), mat, n * 2);
  bodies.receiveShadow = heads.receiveShadow = true;   // no casting: VSM would draw them twice
  const skins = [0xf3cba4, 0xe2a877, 0xc27f4f, 0x8a5634, 0xfbd6b8];
  const shirtsP = [BLUE, C.blueLight, BLUE, 0xf2f2f2, C.yellow, C.blueDark];
  const shirtsR = [CORAL, C.coralLight, CORAL, 0xf2f2f2, C.yellow, C.coralDark];
  const col = new THREE.Color();
  const people = kept.map((s, i) => {
    const sh = s.team === 'player' ? shirtsP : shirtsR;
    const shirt = sh[Math.floor(R() * sh.length)];
    const skin = skins[Math.floor(R() * skins.length)];
    bodies.setColorAt(i, col.setHex(shirt));
    heads.setColorAt(i, col.setHex(skin));
    arms.setColorAt(2 * i, col.setHex(R() < 0.6 ? skin : shirt));
    arms.setColorAt(2 * i + 1, col.setHex(R() < 0.6 ? skin : shirt));
    return { ...s, x: s.x + (R() - 0.5) * 0.08, z: s.z + (R() - 0.5) * 0.12, ph: R() * 6.28, sp: 2.6 + R() * 2.6, amp: 0.025 + R() * 0.04, sc: 0.9 + R() * 0.16, fan: R() < 0.18 };
  });
  for (const im of [bodies, heads, arms]) im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(bodies, heads, arms);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), e = new THREE.Euler();
  function update(t) {
    for (let i = 0; i < n; i++) {
      const a = people[i];
      const wave = a.axis === 'z' ? 0 : Math.max(0, Math.sin(t * 0.9 - a.z * 0.45 + (a.x > 0 ? 0 : 2))) ** 6;
      const bob = Math.abs(Math.sin(t * a.sp + a.ph)) * a.amp + wave * 0.26;
      const squash = 1 + Math.sin(t * a.sp * 2 + a.ph) * 0.035;
      const s = a.sc;
      p.set(a.x, a.y + 0.29 * s + bob, a.z); sc.set(s, s * squash, s); q.identity();
      m.compose(p, q, sc); bodies.setMatrixAt(i, m);
      p.y = a.y + 0.66 * s * squash + bob; sc.setScalar(s);
      m.compose(p, q, sc); heads.setMatrixAt(i, m);
      // Arms: hang at the sides, rise overhead on the wave (and for the keen fans).
      const lift = Math.min(1, wave * 1.4 + (a.fan ? 0.55 + 0.45 * Math.sin(t * 3 + a.ph) : 0.08));
      const th = 0.25 + lift * 2.6, shY = a.y + 0.48 * s * squash + bob;
      for (const side of [-1, 1]) {
        const off = 0.2 * s, hl = 0.15 * s;
        const dy = -Math.cos(th) * hl, dl = side * Math.sin(th) * hl;
        if (a.axis === 'x') {
          p.set(a.x, shY + dy, a.z + side * off + dl);
          q.setFromEuler(e.set(side * (Math.PI - th), 0, 0));
        } else {
          p.set(a.x + side * off + dl, shY + dy, a.z);
          q.setFromEuler(e.set(0, 0, -side * (Math.PI - th)));
        }
        sc.setScalar(s);
        m.compose(p, q, sc); arms.setMatrixAt(2 * i + (side > 0 ? 1 : 0), m);
      }
    }
    bodies.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = arms.instanceMatrix.needsUpdate = true;
  }
  update(0);
  return update;
}

// ---------------------------------------------------------------- cloth (flags + banners, one mesh)
function buildCloth(items, scene) {
  const B = new Batch();
  const flagGeo = new THREE.PlaneGeometry(1.15, 0.7, 12, 3).translate(0.575, 0, 0);
  const bannerGeo = new THREE.PlaneGeometry(0.78, 1.25, 3, 10).translate(0, -0.625, 0);
  const stripeGeo = new THREE.PlaneGeometry(0.78, 0.22, 3, 2).translate(0, -1.36, 0);
  const tailGeo = new THREE.PlaneGeometry(0.78, 0.2, 3, 2).translate(0, -1.57, 0);
  for (const f of items) {
    if (f.kind === 'flag') {
      B.add(flagGeo, f.color, [f.x + 0.05, f.y, f.z], { ao: 0, mat: M.fabric, wave: (v) => v.x / 1.15 });
    } else {
      const w = (v) => Math.min(1, -v.y / 1.7);
      B.add(bannerGeo, f.color, [f.x, f.y, f.z], { ao: 0, mat: M.fabric, wave: w });
      B.add(stripeGeo, C.white, [f.x, f.y, f.z + 0.001], { ao: 0, mat: M.fabric, wave: w });
      B.add(tailGeo, f.color, [f.x, f.y, f.z], { ao: 0, mat: M.fabric, wave: w });
    }
  }
  const mat = patch(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 }), { wave: true, detail: true });
  scene.add(new THREE.Mesh(B.build(), mat));
}

// ---------------------------------------------------------------- fliers (butterflies + drifting leaves)
function buildFliers(scene) {
  const R = rng(77);
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, -0.04, 0.09, 0, -0.06, 0.08, 0, 0.05, 0, 0, -0.04, 0.08, 0, 0.05, 0, 0, 0.04,
    0, 0, -0.04, 0, 0, 0.04, -0.08, 0, 0.05, 0, 0, -0.04, -0.08, 0, 0.05, -0.09, 0, -0.06], 3));
  shape.computeVertexNormals();
  const items = [];
  const homes = [[-4.4, 14.2], [4.4, 14.2], [-6.6, 11.9], [6.6, 11.9], [8.6, 10.6], [-8.8, -10.2], [8.9, -10.5], [-2.2, 11.9]];
  const bcol = [0xffd24a, 0xffffff, 0xff8fc8, 0x8fd0ff, 0xffa24a];
  for (const [x, z] of homes) items.push({ kind: 'b', x, z, ph: R() * 6.28, r: 0.4 + R() * 0.5, c: bcol[Math.floor(R() * bcol.length)] });
  for (let i = 0; i < 7; i++) items.push({ kind: 'l', z: (i % 2 ? 1 : -1) * (9.5 + R() * 0.9), off: R() * 20, ph: R() * 6.28, sp: 0.35 + R() * 0.3, c: [0xd98c3a, 0xe8b04a, 0xb8663a][i % 3] });
  const mat = patch(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.7 }), { cloud: false });
  const mesh = new THREE.InstancedMesh(shape, mat, items.length);
  const col = new THREE.Color();
  items.forEach((it, i) => mesh.setColorAt(i, col.setHex(it.c)));
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  scene.add(mesh);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), e = new THREE.Euler();
  return (t) => {
    items.forEach((it, i) => {
      if (it.kind === 'b') {
        const a = t * 0.7 + it.ph;
        p.set(it.x + Math.sin(a) * it.r, 0.8 + 0.35 * Math.sin(t * 1.3 + it.ph) + 0.1 * Math.sin(t * 7 + it.ph), it.z + Math.sin(a * 1.6) * it.r * 0.6);
        const flap = 0.25 + 0.75 * Math.abs(Math.sin(t * 16 + it.ph));
        q.setFromEuler(e.set(0, a + Math.PI / 2, 0.3));
        s.set(flap * 1.3, 1, 1.3);
      } else {
        const span = 19, x = ((t * it.sp + it.off) % span) - span / 2;
        p.set(x, 0.1 + 0.45 * Math.abs(Math.sin(t * 0.8 + it.ph)), it.z + Math.sin(t * 0.6 + it.ph) * 0.3);
        q.setFromEuler(e.set(t * 2 + it.ph, t * 1.3, t * 1.7));
        s.set(0.8, 1, 1.4);
      }
      m.compose(p, q, s); mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
}

// ---------------------------------------------------------------- main
export function createArena(renderer) {
  // Pixel ratio is set by the caller (main.js / the preview).
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const R = rng(42);

  U.uDetail.value = tex(detailCanvas(), aniso, { srgb: false, repeat: [1, 1] });
  U.uCloud.value = tex(cloudCanvas(), 1, { srgb: false, repeat: [1, 1] });

  const scene = new THREE.Scene();
  scene.background = tex(skyCanvas(), 1);
  scene.fog = new THREE.Fog(0xc9dfe6, 42, 140);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = tex(envCanvas(), 1);
  envTex.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = pmrem.fromEquirectangular(envTex).texture;
  scene.environmentIntensity = 0.55;
  pmrem.dispose(); envTex.dispose();

  const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 300);
  scene.add(camera);

  // Light: warm key sun (the one shadow map, soft VSM), cool sky + grass bounce from the
  // environment, a little hemisphere bounce, warm rim from behind.
  scene.add(new THREE.HemisphereLight(0xbcd4ff, 0x7d9a4c, 0.35));
  const sun = new THREE.DirectionalLight(0xffd9a6, 3.3);
  sun.position.set(-12, 17, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -15; sc.right = 15; sc.top = 17; sc.bottom = -17; sc.near = 2; sc.far = 60;
  sun.shadow.bias = -0.0006;
  sun.shadow.radius = 9;
  sun.shadow.blurSamples = 12;
  scene.add(sun, sun.target);
  const rim = new THREE.DirectionalLight(0xffb070, 0.9);
  rim.position.set(7, 6, -14);
  scene.add(rim);

  // Ground layers.
  const grassN = tex(grassNormalCanvas(), aniso, { srgb: false, repeat: [2 * FIELD.hw / 2.2, 2 * FIELD.hl / 2.2] });
  const meadowSize = 160;
  const meadowN = grassN.clone(); meadowN.repeat.set(meadowSize / 2.2, meadowSize / 2.2);
  const meadow = new THREE.Mesh(new THREE.PlaneGeometry(meadowSize, meadowSize),
    patch(new THREE.MeshStandardMaterial({ map: tex(meadowCanvas(meadowSize), aniso), normalMap: meadowN, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.95 })));
  meadow.rotation.x = -Math.PI / 2;
  meadow.receiveShadow = true;
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(2 * APRON.hw, 2 * APRON.hl),
    patch(new THREE.MeshStandardMaterial({ map: tex(apronCanvas(), aniso), roughness: 0.88 })));
  apron.rotation.x = -Math.PI / 2; apron.position.y = 0.006;
  apron.receiveShadow = true;
  const field = new THREE.Mesh(new THREE.PlaneGeometry(2 * FIELD.hw, 2 * FIELD.hl),
    patch(new THREE.MeshStandardMaterial({ map: tex(courtCanvas(), aniso), normalMap: grassN, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.9 })));
  field.rotation.x = -Math.PI / 2; field.position.y = 0.012;
  field.receiveShadow = true;
  scene.add(meadow, apron, field);

  // Static scenery, merged.
  const B = new Batch(), F = new Batch(), seats = [], cloth = [], blobs = [];
  buildKerb(B, R);
  buildNet(B, scene, aniso);
  buildStands(B, seats, R);
  buildRivalPavilion(B, cloth, scene, aniso);
  buildPlayerTerrace(B, F, seats, cloth, R);
  buildGrounds(B, F, blobs, R);
  const staticMat = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0 }), { detail: true, sway: true });
  const near = new THREE.Mesh(B.build(), staticMat);          // inside the shadow box: casts + receives
  near.castShadow = near.receiveShadow = true;
  const far = new THREE.Mesh(F.build(), staticMat);           // outside: neither (VSM would draw receivers too)
  scene.add(near, far, buildBlobShadows(blobs));
  buildTufts(scene, R);
  buildCloth(cloth, scene);

  const updateCrowd = buildCrowd(seats, scene);
  const updateFliers = buildFliers(scene);

  // Vignette + warm light leak, parented to the camera (main.js owns the render call, so no post pass).
  const vig = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
    map: tex(vignetteCanvas(), 1), transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false,
  }));
  vig.renderOrder = 9999; vig.frustumCulled = false;
  vig.raycast = () => {};
  camera.add(vig);

  // ---- camera fit
  const target = new THREE.Vector3(0, 0, 0);
  const dir = new THREE.Vector3(0, Math.sin(ELEVATION), Math.cos(ELEVATION));
  const kx = FIELD.hw + KERB_W, kz = FIELD.hl + KERB_W;
  const fitPts = [];
  for (const x of [-kx, kx]) for (const z of [-kz, kz]) for (const y of [0, KERB_TOP]) fitPts.push(new THREE.Vector3(x, y, z));
  for (const x of [-KX, KX]) fitPts.push(new THREE.Vector3(x, COURT.netTop + 0.5, 0));
  const basePos = new THREE.Vector3(), v = new THREE.Vector3(), v2 = new THREE.Vector3();
  const place = (d) => { camera.position.copy(target).addScaledVector(dir, d); camera.lookAt(target); camera.updateMatrixWorld(true); };
  const measure = () => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of fitPts) {
      v.copy(p).project(camera);
      x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
    }
    return { x0, x1, y0, y1 };
  };

  function resize(w, h, pads = { top: 0, bottom: 0 }) {
    const top = pads.top || 0, bottom = pads.bottom || 0;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.clearViewOffset();
    camera.updateProjectionMatrix();
    const availW = w - 8, availH = Math.max(60, h - top - bottom - 8);
    let lo = 4, hi = 400;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      place(mid);
      const b = measure();
      if ((b.x1 - b.x0) * w / 2 <= availW && (b.y1 - b.y0) * h / 2 <= availH) hi = mid; else lo = mid;
    }
    place(hi);
    const b = measure();
    const pyC = (1 - (b.y0 + b.y1) / 2) * h / 2;
    const want = top + (h - top - bottom) / 2;
    camera.setViewOffset(w, h, 0, pyC - want, w, h);
    basePos.copy(camera.position);
    // Stretch the vignette quad over the (offset) frustum, just past the near plane.
    const dz = -1.2;
    v.set(-1, -1, 0.5).applyMatrix4(camera.projectionMatrixInverse); v.multiplyScalar(dz / v.z);
    v2.set(1, 1, 0.5).applyMatrix4(camera.projectionMatrixInverse); v2.multiplyScalar(dz / v2.z);
    vig.position.set((v.x + v2.x) / 2, (v.y + v2.y) / 2, dz);
    vig.scale.set(v2.x - v.x, v2.y - v.y, 1);
  }

  let shakeAmt = 0;
  function shake(amount = 0.5) { shakeAmt = Math.min(1, Math.max(shakeAmt, amount)); }

  function update(dt, t) {
    U.uTime.value = t;
    updateCrowd(t);
    updateFliers(t);
    if (shakeAmt > 0) {
      shakeAmt = Math.max(0, shakeAmt - dt / 0.4);
      const k = shakeAmt * shakeAmt * 0.32;
      camera.position.set(
        basePos.x + Math.sin(t * 61.0) * k,
        basePos.y + Math.sin(t * 53.0 + 1.3) * k * 0.6,
        basePos.z + Math.sin(t * 47.0 + 2.1) * k * 0.6);
    } else if (!camera.position.equals(basePos)) {
      camera.position.copy(basePos);
    }
  }

  resize(window.innerWidth, window.innerHeight, { top: 0, bottom: 0 });
  return { scene, camera, resize, update, shake };
}
