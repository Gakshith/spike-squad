// Spike Squad — characters, ball and effects.
// Everything is procedural. Each character is ONE rigid-skinned mesh (16 bones: hips, chest, head,
// upper/fore arms, thighs/shins, 4 cloth/hair bones). Per-vertex colour, material channels
// (glow, roughness, metal, skin) and baked ambient occlusion feed one toon-PBR material, so a fully
// jointed figure costs one draw call plus one shadow call.
import * as THREE from '../vendor/three.module.js';

export const KINDS = [
  { id: 'ember',   name: 'Ember',   power: 'Fireball',   accent: 0xff7a1a, speed: 3.4, reach: 0.65, cd: 1, scale: 1.0,
    desc: 'A fast, flat shot. Only someone close can stop it.' },
  { id: 'glace',   name: 'Glace',   power: 'Ice Ball',   accent: 0x7fd8ff, speed: 2.9, reach: 0.65, cd: 1, scale: 1.0,
    desc: 'A slow lob. Whoever returns it is frozen for 3 turns.' },
  { id: 'mirage',  name: 'Mirage',  power: 'Split',      accent: 0xb57bff, speed: 3.1, reach: 0.65, cd: 1, scale: 1.0,
    desc: 'Two balls fly over. Only one is real.' },
  { id: 'boulder', name: 'Boulder', power: 'Quake Slam', accent: 0x9aa3ad, speed: 2.3, reach: 1.15, cd: 2, scale: 1.28,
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

const G = {
  sphere: (r, w = 13, h = 9) => new THREE.SphereGeometry(r, w, h),
  cap: (r, thetaLen, w = 26, h = 10) => new THREE.SphereGeometry(r, w, h, 0, TAU, 0, thetaLen),
  capsule: (r, len, cs = 3, rs = 9) => new THREE.CapsuleGeometry(r, len, cs, rs),
  cyl: (rt, rb, h, s = 16, open = false) => new THREE.CylinderGeometry(rt, rb, h, s, 1, open),
  cone: (r, h, s = 12) => new THREE.ConeGeometry(r, h, s, 1),
  torus: (R, t, rs = 5, ts = 18, arc = TAU) => new THREE.TorusGeometry(R, t, rs, ts, arc),
  lathe: (pts, s = 22) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), s),
  ico: (r, d) => new THREE.IcosahedronGeometry(r, d),
  octa: (r) => new THREE.OctahedronGeometry(r, 0),
  box: (w, h, d) => new THREE.BoxGeometry(w, h, d, 2, 2, 2),
};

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

// Smooth lathe profile from control points [[r, y], ...], resampled evenly in y so textures map evenly.
function profile(ctrl, n = 16) {
  const y0 = ctrl[0][1], y1 = ctrl[ctrl.length - 1][1];
  const out = [[0, y0 - 0.004]];
  for (let i = 0; i <= n; i++) {
    const y = y0 + ((y1 - y0) * i) / n;
    let k = 0; while (k < ctrl.length - 2 && ctrl[k + 1][1] < y) k++;
    const [ra, ya] = ctrl[k], [rb, yb] = ctrl[k + 1];
    const t = Math.min(1, Math.max(0, (y - ya) / (yb - ya)));
    out.push([lerp(ra, rb, t * t * (3 - 2 * t)), y]);
  }
  out.push([0, y1 + 0.004]);
  return out;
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
const NUMBERS = { ember: '9', glace: '4', mirage: '22', boulder: '50', wisp: '7' };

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
  { const [x, y, w, h] = REG.stone; g.save(); g.translate(x, y);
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

// Merges primitives into one indexed geometry with colour, atlas uv, material channels and a rigid
// skin binding (every vertex 100% on one bone). build({ ao: true }) bakes ambient occlusion.
class Builder {
  constructor() {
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
    if (o.local) {
      for (let i = 0; i < p0.count; i++) {
        lv.fromBufferAttribute(p0, i);
        c.copy(fixed || col(color(lv))); cols.set([c.r, c.g, c.b], i * 3);
        glows[i] = o.glowFn ? o.glowFn(lv) : (o.glow || 0);
      }
    }
    if (mtx) g.applyMatrix4(mtx);
    const p = g.attributes.position, nn = g.attributes.normal, uv = g.attributes.uv;
    const base = this.n, id = this.pieces.length;
    const mt = MAT[o.mat || 'cloth'];
    for (let i = 0; i < p.count; i++) {
      lv.fromBufferAttribute(p, i);
      if (!o.local) { c.copy(fixed || col(color(lv))); cols.set([c.r, c.g, c.b], i * 3); glows[i] = o.glowFn ? o.glowFn(lv) : (o.glow || 0); }
      let r = cols[i * 3], gg = cols[i * 3 + 1], b = cols[i * 3 + 2];
      if (o.jitter) { const tri = o.facet ? Math.floor(i / 3) : i; const k = 1 - o.jitter + 2 * o.jitter * hash(tri * 1.7 + base); r *= k; gg *= k; b *= k; }
      this.pos.push(lv.x, lv.y, lv.z);
      this.nor.push(nn.getX(i), nn.getY(i), nn.getZ(i));
      this.col.push(r, gg, b);
      if (o.tex && uv) { const [U, V] = regionUV(o.tex, uv.getX(i), uv.getY(i)); this.uv.push(U, V); }
      else this.uv.push(WHITE_UV[0], WHITE_UV[1]);
      this.si.push(bone, 0, 0, 0); this.sw.push(1, 0, 0, 0);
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
    const tint = [0.36, 0.33, 0.5];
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
      for (let ch = 0; ch < 3; ch++) C[i * 3 + ch] *= tint[ch] + (1 - tint[ch]) * ao;
    }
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
    return g;
  }
}

// ───────────────────────────────────────── character design

// Bones (indices into the skeleton). x1..x4 are per-kind secondary-motion bones.
const B = { root: 0, hips: 1, chest: 2, head: 3, uaL: 4, faL: 5, uaR: 6, faR: 7, thL: 8, shL: 9, thR: 10, shR: 11, x1: 12, x2: 13, x3: 14, x4: 15 };
const HC = V3(0, 1.21, 0.0);            // head centre (model space, before kind scale)
const HR = V3(0.265, 0.25, 0.255);       // head radii
const LEG = { hip: 0.38, knee: 0.22, ankle: 0.07 };
const ARM = { shoulder: 0.85, elbow: 0.67, wrist: 0.52 };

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
      if (y < 0) { const t = -y; x *= lerp(1, h.jaw, t * t); z *= lerp(1, 0.94, t); y -= h.chin * Math.max(0, z) * t * 2; z += h.chin * t * t * 0.6; }
      else { x *= lerp(1, h.crown, y); }
      x *= h.w;
      p.setXYZ(i, x, y, z);
    }
    g.computeVertexNormals();
  };
}

// ── shared body: legs, shorts, jersey, arms, neck, head, face
function buildBody(b, d, kind, team) {
  const bw = d.bw, lw = d.limb;
  const teamC = col(TEAM[team] ?? TEAM.player);
  const accent = col(kind.accent);
  const two = kind.id === 'mirage';
  const sideCol = (s, a, bb) => (two ? (s > 0 ? a : bb) : a);

  for (const s of [1, -1]) {
    const x = 0.1 * s * bw, th = s > 0 ? B.thL : B.thR, sh = s > 0 ? B.shL : B.shR;
    // thigh: skin + shorts leg with hem
    b.add(G.capsule(0.074 * lw, 0.1), d.skin, th, M(x, 0.3, 0), { mat: 'skin' });
    b.add(G.cyl(0.098 * lw, 0.094 * lw, 0.11, 18), 0xffffff, th, M(x, 0.345, 0), { tex: 'shorts', mat: 'cloth' });
    b.add(G.torus(0.093 * lw, 0.012, 5, 16), WHITE, th, M(x, 0.29, 0, Math.PI / 2), { mat: 'cloth' });
    // shin, sock with stripes, knee pad
    b.add(G.capsule(0.062 * lw, 0.11), d.skin, sh, M(x, 0.155, 0), { mat: 'skin' });
    b.add(G.cyl(0.066 * lw, 0.063 * lw, 0.1, 16), d.sock, sh, M(x, 0.12, 0), { tex: 'knit', mat: 'cloth' });
    for (const yy of [0.155, 0.137]) b.add(G.torus(0.067 * lw, 0.006, 4, 15), sideCol(s, teamC, teamC), sh, M(x, yy, 0, Math.PI / 2), { mat: 'cloth', occ: false });
    b.add(G.sphere(1, 12, 9), sideCol(s, d.pad, WHITE), sh, M(x, 0.225, 0.045, -0.15, 0, 0, 0.068 * lw, 0.062, 0.045), { mat: 'gloss' });
    b.add(G.torus(0.066 * lw, 0.01, 4, 15), shade(d.pad, 0.6), sh, M(x, 0.225, 0, Math.PI / 2), { mat: 'cloth', occ: false });
    // shoe: upper, toe cap, sole, laces, heel tab
    const shoe = sideCol(s, d.shoe, WHITE);
    const sc = kind.id === 'boulder' ? 1.18 : 1;
    b.add(G.sphere(1, 16, 10), shoe, sh, M(x, 0.068, 0.028, 0, 0, 0, 0.072 * sc, 0.058 * sc, 0.118 * sc), { mat: 'shoe' });
    b.add(G.sphere(1, 12, 8), mix(shoe, 0xffffff, 0.25), sh, M(x, 0.05, 0.1 * sc, 0, 0, 0, 0.06 * sc, 0.04 * sc, 0.055 * sc), { mat: 'shoe' });
    b.add(G.sphere(1, 16, 6), d.sole, sh, M(x, 0.02, 0.03, 0, 0, 0, 0.078 * sc, 0.022, 0.126 * sc), { mat: 'leather' });
    for (const zz of [0.06, 0.09]) b.add(G.capsule(0.007, 0.06, 2, 6), WHITE, sh, M(x, 0.112 * sc - (zz - 0.06) * 0.6, zz * sc, 0, 0, Math.PI / 2), { mat: 'cloth', occ: false });
    b.add(G.sphere(1, 8, 6), mix(shoe, 0x000000, 0.25), sh, M(x, 0.09, -0.085 * sc, 0, 0, 0, 0.03, 0.03, 0.015), { mat: 'shoe', occ: false });
  }

  // shorts (pelvis)
  const shortsProf = profile([[0.12, 0.31], [0.18, 0.34], [0.2, 0.42], [0.198, 0.5], [0.192, 0.58]], 12);
  b.add(G.lathe(shortsProf, 26), 0xffffff, B.hips, M(0, 0, 0, 0, 0, 0, bw, 1, bw * 0.84), { tex: 'shorts', mat: 'cloth' });
  // belt + buckle (Mirage: sash instead)
  b.add(G.torus(0.2, 0.016, 5, 27), two ? 0xf5f0ff : shade(d.band, 0.8), B.hips, M(0, 0.555, 0, Math.PI / 2, 0, 0, bw, bw * 0.86, 1), { mat: 'leather', occ: false });
  b.add(G.box(0.06, 0.04, 0.02), 0xd9b25a, B.hips, M(0, 0.555, 0.172 * bw), { mat: 'metal', occ: false });

  // jersey torso: waist → chest → shoulders, with chest bulge at the front
  const torsoProf = profile([[0.212, 0.48], [0.204, 0.53], [0.192, 0.6], [0.212, 0.7], [0.236, 0.79], [0.226, 0.86], [0.17, 0.915], [0.09, 0.945]], 14);
  b.add(G.lathe(torsoProf, 28), 0xffffff, B.chest, M(0, 0, 0, 0, 0, 0, bw, 1, bw * 0.8), {
    tex: 'jersey', mat: 'cloth',
    warp: (g) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), z = p.getZ(i); if (z > 0) p.setZ(i, z * (1 + 0.1 * smooth(0.66, 0.78, y) * (1 - smooth(0.82, 0.9, y)))); } g.computeVertexNormals(); },
  });
  // collar (ribbed) + neck
  b.add(G.torus(0.092, 0.03, 7, 20), two ? 0xf5f0ff : WHITE, B.chest, M(0, 0.93, 0.005, Math.PI / 2 + 0.12, 0, 0, bw, 1, 1), { tex: 'knit', mat: 'cloth' });
  b.add(G.capsule(0.07, 0.08), d.skin, B.chest, M(0, 0.97, -0.005), { mat: 'skin' });

  // arms: shoulder sleeve with cuff, upper arm, elbow, forearm, wristband, mitten with thumb
  for (const s of [1, -1]) {
    const ua = s > 0 ? B.uaL : B.uaR, fa = s > 0 ? B.faL : B.faR;
    const x = 0.245 * s * bw;
    const sleeve = two ? (s > 0 ? 0x7a3be6 : 0xf5f0ff) : teamC;
    b.add(G.sphere(0.088 * lw, 14, 10), sleeve, ua, M(x, ARM.shoulder, 0), { mat: 'cloth' });
    b.add(G.cyl(0.085 * lw, 0.08 * lw, 0.1, 18), sleeve, ua, M(x + 0.004 * s, ARM.shoulder - 0.06, 0), { tex: 'cloth', mat: 'cloth' });
    b.add(G.torus(0.079 * lw, 0.014, 5, 16), two ? (s > 0 ? 0xf5f0ff : 0x7a3be6) : WHITE, ua, M(x + 0.005 * s, ARM.shoulder - 0.11, 0, Math.PI / 2), { mat: 'cloth', occ: false });
    b.add(G.capsule(0.058 * lw, 0.12), d.skin, ua, M(x + 0.006 * s, 0.74, 0), { mat: 'skin' });
    b.add(G.sphere(0.057 * lw, 11, 8), d.skin, fa, M(x + 0.008 * s, ARM.elbow, 0), { mat: 'skin' });
    b.add(G.capsule(0.055 * lw, 0.1), d.skin, fa, M(x + 0.009 * s, 0.6, 0.004), { mat: 'skin' });
    if (!d.noBand) b.add(G.torus(0.058 * lw, 0.016, 5, 15), sideCol(s, d.band, WHITE), fa, M(x + 0.01 * s, 0.535, 0.004, Math.PI / 2), { mat: 'cloth', tex: 'knit' });
    // mitten hand
    const hand = d.glove ?? d.skin, hm = d.glove ? (kind.id === 'boulder' ? 'stone' : 'leather') : 'skin';
    const hx = x + 0.012 * s;
    b.add(G.sphere(1, 14, 10), hand, fa, M(hx, 0.465, 0.008, 0, 0, 0, 0.048 * lw, 0.07 * lw, 0.062 * lw), { mat: hm, tex: hm === 'stone' ? 'stone' : undefined, facet: kind.id === 'boulder', jitter: kind.id === 'boulder' ? 0.06 : 0 });
    b.add(G.capsule(0.022 * lw, 0.035, 3, 8), hand, fa, M(hx - 0.022 * s * lw, 0.49, 0.05 * lw, 0.6, 0, -0.35 * s), { mat: hm });
    b.add(G.torus(0.04 * lw, 0.004, 4, 12, Math.PI), shade(hand, 0.7), fa, M(hx, 0.44, 0.01, Math.PI / 2, 0, 0, 1.1, 1.4, 1), { mat: hm, occ: false }); // finger crease
  }

  // head
  b.add(G.sphere(1, 23, 16), d.skin, B.head, M(HC.x, HC.y, HC.z, 0, 0, 0, HR.x, HR.y, HR.z), { mat: 'skin', warp: headWarp(d.head) });
  if (!d.noEars) for (const s of [1, -1]) {
    const ex = HR.x * d.head.w * 0.97 * s;
    b.add(G.sphere(1, 11, 8), d.skin, B.head, M(ex, HC.y - 0.02, -0.01, 0, 0.2 * s, 0, 0.032, 0.056, 0.044), { mat: 'skin' });
    b.add(G.sphere(1, 8, 6), shade(d.skin, 0.8), B.head, M(ex + 0.014 * s, HC.y - 0.02, 0.0, 0, 0.2 * s, 0, 0.016, 0.034, 0.026), { mat: 'skin', occ: false });
  }
  buildFace(b, d, kind);
}

function buildFace(b, d, kind) {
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
    // blush
    b.add(G.sphere(1, 9, 6), mix(d.skin, 0xff6f6a, 0.45), B.head, mul(M(0.15 * s, ey - 0.07, faceZ(0.15, ey - 0.07) - 0.008), M(0, 0, 0, 0, 0.6 * s, 0, 0.04, 0.022, 0.012)), { mat: 'skin', occ: false });
  }
  // nose
  const ny = HC.y - 0.06;
  b.add(G.sphere(1, 11, 8), mix(d.skin, 0xff8a70, 0.12), B.head, M(0, ny, faceZ(0, ny) - 0.004, 0, 0, 0, 0.028, 0.024, 0.024), { mat: 'skin', occ: false });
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
}

const hairTex = { tex: 'hair', mat: 'hair', local: true };
// gradient along a tuft (local y from 0 to len)
const tuftCol = (base, tip, len) => (p) => mix(base, tip, smooth(0, len, p.y));

const FEATURES = {
  ember(b, d, kind) {
    // hair cap
    b.add(G.cap(1, 1.32, 30, 12), d.hair, B.head, mul(M(HC.x, HC.y + 0.005, HC.z - 0.012, -0.5), M(0, 0, 0, 0, 0, 0, HR.x * 1.07, HR.y * 1.07, HR.z * 1.07)), { tex: 'hair', mat: 'hair' });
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
    for (const s of [1, -1]) for (const [th, ph, len, r] of [[0.55, 0.62, 0.26, 0.06], [0.95, 0.85, 0.23, 0.055], [1.35, 1.05, 0.18, 0.05], [0.95, 0.4, 0.24, 0.058]]) {
      const pos = surf(th, ph * s, 0.98);
      const dir = surfNormal(th, ph * s).add(V3(0.25 * s, 0.6, -0.9)).normalize();
      b.add(tuftGeo(len, r, 0.5, 9, 0.8), flame(len), B.x1, orient(pos, dir, V3(0.3 * s, -0.2, -1)), { ...hairTex, glowFn: glow(len) });
    }
    // sideburns + nape
    for (const s of [1, -1]) b.add(tuftGeo(0.1, 0.035, 0.2, 8), d.hair, B.head, orient(surf(1.45, 1.38 * s, 0.97), V3(0.1 * s, -1, 0.15), V3(0, 0, -1)), hairTex);
    for (const s of [-1, 0, 1]) b.add(tuftGeo(0.13, 0.05, 0.25, 8), d.hair, B.head, orient(surf(1.85, Math.PI + 0.45 * s, 0.95), V3(0.2 * s, -0.9, -0.5), V3(0, 0, 1)), hairTex);
    // scorched glove knuckle glow + ember wrist cuffs
    for (const s of [1, -1]) {
      const fa = s > 0 ? B.faL : B.faR, hx = 0.257 * s;
      b.add(G.torus(0.042, 0.006, 4, 14, Math.PI * 1.1), 0xff7a1a, fa, M(hx, 0.445, 0.02, Math.PI / 2 + 0.3, 0, -0.1, 1.05, 1.35, 1), { mat: 'gloss', glow: 1.2, occ: false });
      b.add(G.sphere(1, 8, 6), 0x1d1512, fa, M(hx + 0.02 * s, 0.43, 0.04, 0, 0, 0, 0.018, 0.012, 0.008), { mat: 'leather', occ: false });
    }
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
      const sh = s > 0 ? B.shL : B.shR;
      b.add(G.ico(1, 1), dark, sh, M(0.1 * s * d.bw, 0.065, 0.12, 0, 0, 0, 0.07, 0.05, 0.06), ST);
      b.add(G.cyl(0.085, 0.085, 0.03, 12), bronze, sh, M(0.1 * s * d.bw, 0.11, 0.0), { mat: 'metal', occ: false });
    }
  },

  wisp(b, d, kind) {
    const hood = kind.accent, deep = 0x2fbf98;
    // hair fringe peeking out
    for (const s of [-1, 0, 1]) b.add(tuftGeo(0.12, 0.05, -0.4, 8, 0.7), d.hair, B.head, orient(surf(0.75, 0.3 * s, 0.98), V3(0.2 * s, -0.55, 0.8), V3(0, 1, 0)), hairTex);
    // hood: open-front shell, thick folded rim, droopy tip on x1
    const open = 0.78;
    b.add(new THREE.SphereGeometry(1, 34, 20, Math.PI / 2 + open, TAU - 2 * open, 0, 2.3), hood, B.head,
      M(0, HC.y + 0.02, HC.z - 0.03, 0, 0, 0, HR.x * 1.2, HR.y * 1.2, HR.z * 1.2), { tex: 'cloth', mat: 'cloth', occ: true });
    b.add(G.torus(0.245, 0.03, 7, 26), shade(hood, 0.88), B.head, M(0, HC.y + 0.015, 0.19, 0.1, 0, 0, 0.92, 1.1, 0.55), { tex: 'cloth', mat: 'cloth' });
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

const geoCache = new Map();
function getCharGeometry(kindId, team) {
  const key = kindId + '|' + team;
  if (!geoCache.has(key)) {
    const kind = KIND_BY_ID[kindId], d = DEFS[kindId];
    const b = new Builder();
    buildBody(b, { ...d, noEars: kindId === 'wisp' || kindId === 'boulder' }, kind, team);
    FEATURES[kindId](b, d, kind);
    geoCache.set(key, b.build({ ao: true }));
  }
  return geoCache.get(key);
}

function makeBones(d) {
  const list = [], world = [], byName = {};
  const mk = (name, parentName, wx, wy, wz) => {
    const bone = new THREE.Bone(); bone.name = name;
    const parent = parentName ? byName[parentName] : null;
    const pw = parent ? world[list.indexOf(parent)] : V3();
    bone.position.set(wx - pw.x, wy - pw.y, wz - pw.z);
    if (parent) parent.add(bone);
    list.push(bone); world.push(V3(wx, wy, wz)); byName[name] = bone;
    return bone;
  };
  const bw = d.bw;
  mk('root', null, 0, 0, 0);
  mk('hips', 'root', 0, 0.42, 0);
  mk('chest', 'hips', 0, 0.56, 0);
  mk('head', 'chest', 0, 0.96, 0);
  mk('uaL', 'chest', 0.245 * bw, ARM.shoulder, 0); mk('faL', 'uaL', 0.255 * bw, ARM.elbow, 0);
  mk('uaR', 'chest', -0.245 * bw, ARM.shoulder, 0); mk('faR', 'uaR', -0.255 * bw, ARM.elbow, 0);
  mk('thL', 'hips', 0.1 * bw, LEG.hip, 0); mk('shL', 'thL', 0.1 * bw, LEG.knee, 0);
  mk('thR', 'hips', -0.1 * bw, LEG.hip, 0); mk('shR', 'thR', -0.1 * bw, LEG.knee, 0);
  const ex = Object.fromEntries((d.extras || []).map((e) => [e.name, e]));
  for (const n of ['x1', 'x2', 'x3', 'x4']) { const e = ex[n]; if (e) mk(n, e.parent, ...e.at); else mk(n, 'head', HC.x, HC.y, HC.z); }
  return list;
}

// Toon-PBR: smooth light ramp, warm rim, skin warmth, per-vertex roughness/metal/glow, plus
// per-character dim / ice / flash uniforms.
const RAMPED_LIGHTS = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
  'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );',
  'float dotNL = smoothstep( -0.12, 0.62, dot( geometryNormal, directLight.direction ) ) * 0.92 + 0.08 * saturate( dot( geometryNormal, directLight.direction ) );');
function makeCharMaterial(map) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map, roughness: 0.7, metalness: 0 });
  const u = { uDim: { value: 0 }, uIce: { value: 0 }, uGlow: { value: 1 }, uFlash: { value: 0 } };
  mat.userData.u = u;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aMat;\nvarying vec4 vMat;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMat = aMat;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uDim, uIce, uGlow, uFlash;\nvarying vec4 vMat;')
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
          outgoingLight += uFlash * (0.05 + rim * 1.2) * vec3(1.0, 0.92, 0.75);
        }
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'ssq-char-v2';
  return mat;
}

// ───────────────────────────────────────── ground ring

const RING_GEO = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
const RING_STATES = {
  none:    { color: 0xffffff, alpha: 0,    fill: 0,    width: 0.16, pulse: 0, dash: 0 },
  ready:   { color: 0x2bff52, alpha: 1.0,  fill: 0.3,  width: 0.19, pulse: 1, dash: 0 },
  blocked: { color: 0xc8474a, alpha: 0.5,  fill: 0.1,  width: 0.13, pulse: 0, dash: 0 },
  rest:    { color: 0xa4a8ae, alpha: 0.55, fill: 0.06, width: 0.12, pulse: 0, dash: 1 },
  chosen:  { color: 0xffd34d, alpha: 1.0,  fill: 0.55, width: 0.24, pulse: 0.4, dash: 0 },
};
function makeRingMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: { uColor: { value: new THREE.Color() }, uAlpha: { value: 0 }, uFill: { value: 0 }, uWidth: { value: 0.16 }, uDash: { value: 0 }, uTime: { value: 0 } },
    vertexShader: `varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uAlpha, uFill, uWidth, uDash, uTime; varying vec2 vP;
      void main(){
        float r = length(vP) / 0.92;
        float aa = fwidth(r) * 1.5;
        float inner = 1.0 - uWidth;
        float band = smoothstep(inner - aa, inner + aa, r) * (1.0 - smoothstep(1.0 - aa, 1.0 + aa, r));
        float core = 1.0 - smoothstep(0.0, uWidth * 0.5, abs(r - (inner + uWidth * 0.5)));
        if (uDash > 0.5) { float a = atan(vP.y, vP.x); band *= smoothstep(-0.25, 0.25, sin(a * 10.0 + uTime * 1.5)); }
        float fill = smoothstep(0.15, inner, r) * (1.0 - smoothstep(inner - aa, inner + aa, r)) * uFill;
        float halo = smoothstep(1.0, 1.02, r) * (1.0 - smoothstep(1.02, 1.08, r)) * 0.35;  // dark edge for contrast on grass
        vec3 c = mix(uColor, vec3(1.0), core * 0.3);
        float a = max(band, fill);
        vec3 outC = mix(vec3(0.02, 0.05, 0.03), c, a / max(a + halo * (1.0 - a), 1e-4));
        gl_FragColor = vec4(outC, (a + halo * (1.0 - a)) * uAlpha);
        #include <colorspace_fragment>
      }`,
  });
}

// ───────────────────────────────────────── frozen shards

let SHARD_GEO = null, SHARD_MAT = null;
function shardAssets() {
  if (!SHARD_GEO) {
    const b = new Builder();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + hash(i) * 0.5, r = 0.27 + hash(i + 9) * 0.06, h = 0.16 + hash(i + 3) * 0.2;
      b.add(G.octa(0.07 + hash(i + 5) * 0.03), i % 2 ? 0xd8f6ff : 0xa8e4ff, 0,
        M(Math.sin(a) * r, h * 0.55, Math.cos(a) * r, Math.cos(a) * 0.5, 0, -Math.sin(a) * 0.5, 1, h / 0.08, 1), { facet: true });
    }
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + 0.6;
      b.add(G.octa(0.05), 0xe6faff, 0, M(Math.sin(a) * 0.3, 0.62 + hash(i) * 0.2, Math.cos(a) * 0.2, 0.3, a, 0.4, 1, 1.8, 1), { facet: true });
    }
    SHARD_GEO = b.build();
    SHARD_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.15, metalness: 0, transparent: true, opacity: 0.88, emissive: 0x3d86b0, emissiveIntensity: 0.45, flatShading: true });
  }
  return { geo: SHARD_GEO, mat: SHARD_MAT };
}

const HIT_GEO = new THREE.CapsuleGeometry(0.5, 0.72, 4, 10);
const HIT_MAT = new THREE.MeshBasicMaterial({ color: 0xff00ff, wireframe: true });

// ───────────────────────────────────────── GLB model swap
// createCharacter() always returns the procedural figure at once. If models/<kindId>.glb exists it is
// loaded in the background (once per kind) and swapped in under the same group. Rings, hitMesh, dim,
// frozen and portraits keep working. The procedural body stays as the fallback.

let MODEL_BASE = 'models/';
try { MODEL_BASE = new URL('../models/', import.meta.url).href; } catch (e) { /* non-hierarchical module URL */ }
export const MODEL_OPTIONS = {
  enabled: true,     // set false before creating characters to skip GLB loading entirely
  base: MODEL_BASE,  // folder holding <kindId>.glb
  urls: {},          // per-kind URL overrides, e.g. { ember: 'https://…/ember_v3.glb' }
  yaw: {},           // per-kind extra rotation (radians) for a model that does not face +z
  height: 1.5,       // contract height at scale 1
  status: {},        // per-kind 'loading' | 'ok' | 'missing' (read-only, for debugging)
};

const CLIP_WORDS = {
  idle: ['idle', 'breath', 'stand', 'rest'],
  run: ['run', 'sprint', 'jog', 'walk'],
  hit: ['hit', 'spike', 'jump', 'attack', 'strike', 'smash', 'swing'],
  cheer: ['cheer', 'victory', 'celebrat', 'win', 'dance', 'happy'],
  sad: ['sad', 'defeat', 'lose', 'lost', 'cry', 'disappoint'],
};
const HIT_CLIP_MAX = 0.4; // seconds; the contract allows 0.42 at most

function pickClip(clips, mode) {
  const words = CLIP_WORDS[mode];
  if (!words || !clips.length) return null;
  const norm = (n) => n.toLowerCase().split(/[|:]/).pop().trim();
  return clips.find((c) => norm(c.name) === mode)
    || words.map((w) => clips.find((c) => norm(c.name).includes(w))).find(Boolean)
    || null;
}

// Keep clips in place: zero the horizontal motion of the root bone (Mixamo-style root motion).
function stripRootMotion(gltf) {
  let root = null;
  gltf.scene.traverse((o) => { if (!root && o.isBone && !(o.parent && o.parent.isBone)) root = o; });
  if (!root) return;
  for (const clip of gltf.animations) for (const tr of clip.tracks) {
    const [node, prop] = tr.name.split('.');
    if (prop !== 'position' || node !== root.name) continue;
    const v = tr.values, x0 = v[0], z0 = v[2];
    for (let i = 0; i < v.length; i += 3) { v[i] = x0; v[i + 2] = z0; }
  }
}

let loaderP = null;
const getLoader = () => (loaderP ||= Promise.all([
  import('../vendor/jsm/loaders/GLTFLoader.js'), import('../vendor/jsm/utils/SkeletonUtils.js'),
]).then(([L, SU]) => ({ loader: new L.GLTFLoader(), SU })));

const modelCache = new Map(); // by URL, so kinds sharing a file share one load
function requestModel(kindId) {
  if (!MODEL_OPTIONS.enabled) return null;
  const url = MODEL_OPTIONS.urls[kindId] || MODEL_OPTIONS.base + kindId + '.glb';
  let e = modelCache.get(url);
  if (!e) {
    e = { gltf: null, SU: null, fit: null };
    e.promise = getLoader()
      .then(({ loader, SU }) => loader.loadAsync(url).then((gltf) => { stripRootMotion(gltf); e.gltf = gltf; e.SU = SU; return e; }))
      .catch(() => null);
    modelCache.set(url, e);
  }
  if (!e.gltf) {
    MODEL_OPTIONS.status[kindId] = 'loading';
    e.promise.then((r) => { MODEL_OPTIONS.status[kindId] = r ? 'ok' : 'missing'; });
  } else MODEL_OPTIONS.status[kindId] = 'ok';
  return e;
}

// Rest-pose bounds of a model, computed once per kind (skinned vertices included).
function modelFit(e) {
  if (!e.fit) {
    e.gltf.scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(e.gltf.scene, true);
    if (box.isEmpty()) box.set(V3(-0.5, 0, -0.5), V3(0.5, 1, 0.5));
    e.fit = { box, h: Math.max(1e-4, box.max.y - box.min.y), c: box.getCenter(V3()) };
  }
  return e.fit;
}

// Clone a model material and inject the same dim / ice / flash look the procedural figure uses.
function patchModelMaterial(src, mu) {
  const m = src.clone();
  m.userData.emissive0 = m.emissiveIntensity ?? 1;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, mu);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uDim, uIce, uFlash;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 base = diffuseColor.rgb;
          float l = dot(base, vec3(0.2126, 0.7152, 0.0722));
          vec3 ice = mix(base, vec3(l), 0.45) * vec3(0.62, 0.84, 1.05) + vec3(0.03, 0.07, 0.12);
          diffuseColor.rgb = mix(base, ice, uIce * 0.85);
          float l2 = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(l2 * 0.45 + 0.16), uDim * 0.9);
          diffuseColor.rgb += uFlash * 0.2;
        }`);
  };
  m.customProgramCacheKey = () => 'ssq-glb-v1';
  return m;
}

const MARKER_GEO = new THREE.OctahedronGeometry(0.095, 0).scale(1, 1.5, 1);

// Builds the swapped-in model rig for one character. Returns { update(dt, t, state), setVisible }.
function attachModel(e, kind, team, group) {
  const s = kind.scale;
  const fit = modelFit(e);
  const inst = e.SU.clone(e.gltf.scene);
  const k = (MODEL_OPTIONS.height * s) / fit.h;
  const fitG = new THREE.Group();
  fitG.scale.setScalar(k);
  fitG.position.set(-fit.c.x * k, -fit.box.min.y * k, -fit.c.z * k);
  fitG.add(inst);
  const yawG = new THREE.Group();
  yawG.rotation.y = MODEL_OPTIONS.yaw[kind.id] || 0;
  yawG.add(fitG);
  const holder = new THREE.Group(); // whole-model procedural motion lives here
  holder.add(yawG);
  holder.name = 'glb-' + kind.id;
  group.add(holder);

  const mu = { uDim: { value: 0 }, uIce: { value: 0 }, uFlash: { value: 0 } };
  const mats = [];
  inst.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false;
    o.material = Array.isArray(o.material) ? o.material.map((m) => patchModelMaterial(m, mu)) : patchModelMaterial(o.material, mu);
    (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => mats.push(m));
  });

  // team read for textured models: a team-coloured base disc and a marker over the head
  const teamC = col(TEAM[team] ?? TEAM.player);
  const baseMat = makeRingMaterial();
  Object.assign(baseMat.uniforms, {});
  baseMat.uniforms.uColor.value.copy(teamC);
  baseMat.uniforms.uAlpha.value = 0.75; baseMat.uniforms.uFill.value = 0.4; baseMat.uniforms.uWidth.value = 0.12;
  const base = new THREE.Mesh(RING_GEO, baseMat);
  base.position.y = 0.012; base.scale.setScalar(0.52 * s); base.renderOrder = -2;
  group.add(base);
  const markMat = new THREE.MeshBasicMaterial({ color: teamC, toneMapped: false });
  const mark = new THREE.Mesh(MARKER_GEO, markMat);
  mark.position.y = MODEL_OPTIONS.height * s + 0.28;
  group.add(mark);

  // animation
  const clips = e.gltf.animations || [];
  const mixer = clips.length ? new THREE.AnimationMixer(inst) : null;
  const clipFor = {};
  for (const m of Object.keys(CLIP_WORDS)) clipFor[m] = pickClip(clips, m);
  let curAction = null, lastMode = null, lastHit = -1, w = 1;
  const play = (clip, once) => {
    if (!mixer || !clip) return;
    const a = mixer.clipAction(clip);
    if (a === curAction && !once) return;
    a.reset();
    a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    a.clampWhenFinished = !!once;
    a.timeScale = once ? Math.max(1, clip.duration / HIT_CLIP_MAX) : 1;
    a.setEffectiveWeight(1).play();
    if (curAction && curAction !== a) curAction.crossFadeTo(a, 0.15, false); else if (!curAction) a.fadeIn(0.15);
    curAction = a;
  };
  const fl = DEFS[kind.id].float || 0;
  const seed = Math.random() * 10;
  const pv = { y: 0, rx: 0, rz: 0, sq: 0 };

  return {
    holder, base, mark, mats, mixer,
    setPortrait(p) { base.visible = !p; mark.visible = !p; },
    update(dt, t, st) {
      // mode → clip (crossfade); hit plays once, sped up to fit HIT_CLIP_MAX
      if (st.mode !== lastMode || (st.mode === 'hit' && st.hitSerial !== lastHit)) {
        if (st.mode === 'hit') play(clipFor.hit || clipFor.idle, !!clipFor.hit);
        else if (st.mode !== 'frozen') play(clipFor[st.mode] || clipFor.idle, false);
        lastMode = st.mode; lastHit = st.hitSerial;
      }
      if (mixer) mixer.update(st.mode === 'frozen' ? 0 : dt);
      // whole-model fallback motion, faded out when the mode has its own clip
      const own = st.mode !== 'frozen' && !!clipFor[st.mode];
      w += ((own ? 0 : 1) - w) * damp(10, dt);
      let y = 0, rx = 0, rz = 0, sq = 0;
      switch (st.mode) {
        case 'idle': y = Math.sin(t * 2.3 + seed) * 0.012 * s; rz = Math.sin(t * 0.95 + seed) * 0.03; sq = Math.sin(t * 2.3 + seed) * 0.012; break;
        case 'run': { const ph = t * 12 * (kind.speed / 3); y = Math.abs(Math.sin(ph)) * 0.07 * s; rx = 0.2; rz = Math.sin(ph) * 0.06; break; }
        case 'hit': {
          const h = st.hitT, crouch = smooth(0, 0.07, h) * (1 - smooth(0.07, 0.13, h));
          const air = h > 0.07 ? Math.sin(Math.PI * Math.min(1, (h - 0.07) / 0.33)) : 0;
          y = air * 0.5 * s; sq = -crouch * 0.12 + air * 0.04;
          rx = lerp(lerp(0.15 * crouch, -0.25, smooth(0.03, 0.15, h)), 0.3, smooth(0.16, 0.25, h));
          break;
        }
        case 'cheer': { const a = Math.abs(Math.sin(t * 6.5 + seed)); y = a * 0.2 * s; sq = (1 - a) * -0.05; rz = Math.sin(t * 6.5 + seed) * 0.08; break; }
        case 'sad': rx = 0.2; y = -0.02 * s; sq = -0.04; break;
        default: break;
      }
      const kk = damp(st.mode === 'hit' ? 40 : 12, dt);
      pv.y += (y * w - pv.y) * kk; pv.rx += (rx * w - pv.rx) * kk; pv.rz += (rz * w - pv.rz) * kk; pv.sq += (sq * w - pv.sq) * kk;
      holder.position.y = pv.y + (fl ? fl + Math.sin(t * 2.4 + seed) * 0.03 : 0);
      holder.rotation.set(pv.rx, 0, pv.rz);
      holder.scale.set(1 - pv.sq * 0.5, 1 + pv.sq, 1 - pv.sq * 0.5);
      // look
      mu.uDim.value = st.dim; mu.uIce.value = st.ice; mu.uFlash.value = st.flash;
      for (const m of mats) if (m.emissiveIntensity !== undefined) m.emissiveIntensity = m.userData.emissive0 * (1 - st.dim * 0.8);
      markMat.color.copy(teamC).lerp(col(0x9a9a9a), st.dim * 0.8);
      mark.position.y = MODEL_OPTIONS.height * s + 0.28 + holder.position.y + Math.sin(t * 3 + seed) * 0.03;
      mark.rotation.y = t * 1.5;
      baseMat.uniforms.uAlpha.value = 0.75 * (1 - st.dim * 0.5);
    },
    dispose() { mats.forEach((m) => m.dispose()); baseMat.dispose(); markMat.dispose(); mixer?.stopAllAction(); },
  };
}

// ───────────────────────────────────────── createCharacter

const POSE_KEYS = [
  'rootY', 'hipsY', 'hipsRX', 'hipsRY', 'hipsRZ', 'chestRX', 'chestRY', 'chestRZ', 'sq', 'headRX', 'headRY', 'headRZ',
  'uaLX', 'uaLZ', 'faLX', 'uaRX', 'uaRZ', 'faRX', 'thLX', 'thLZ', 'shLX', 'thRX', 'thRZ', 'shRX', 'aLs', 'aRs',
];
const HIT_TIME = 0.4;
const THIGH = LEG.hip - LEG.knee, SHIN = LEG.knee - LEG.ankle;

export function createCharacter(kindId, team = 'player') {
  const kind = KIND_BY_ID[kindId] || KINDS[0];
  const d = DEFS[kind.id];
  const s = kind.scale;
  if (!TEAM[team]) team = 'player';

  const group = new THREE.Group();
  group.name = 'char-' + kind.id + '-' + team;
  const rig = new THREE.Group();
  rig.scale.setScalar(s);
  group.add(rig);

  const mat = makeCharMaterial(getAtlas(kind.id, team));
  const u = mat.userData.u;
  const bones = makeBones(d);
  const mesh = new THREE.SkinnedMesh(getCharGeometry(kind.id, team), mat);
  mesh.add(bones[0]);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  rig.add(mesh);
  const bn = Object.fromEntries(Object.entries(B).map(([k, i]) => [k, bones[i]]));

  // frozen shards
  const sh = shardAssets();
  const shards = new THREE.Mesh(sh.geo, sh.mat);
  shards.visible = false;
  rig.add(shards);

  // ring
  const ringMat = makeRingMaterial();
  const ring = new THREE.Mesh(RING_GEO, ringMat);
  ring.position.y = 0.018;
  ring.scale.setScalar(0.7 * s);
  ring.renderOrder = -1;
  ring.visible = false;
  group.add(ring);
  const ringCur = { color: new THREE.Color(0xffffff), alpha: 0, fill: 0, width: 0.16 };
  let ringState = 'none';

  // tap target
  const hitMesh = new THREE.Mesh(HIT_GEO, HIT_MAT);
  hitMesh.visible = false;
  hitMesh.scale.setScalar(s);
  hitMesh.position.y = 0.86 * s;
  group.add(hitMesh);

  let model = null, portrait = false, disposed = false, hitSerial = 0;
  let mode = 'idle', hitT = 0, runPh = 0, dimTarget = 0, ice = 0, first = true, prevY = 0;
  const seed = Math.random() * 10;
  const cur = Object.fromEntries(POSE_KEYS.map((k) => [k, 0]));
  const tgt = Object.fromEntries(POSE_KEYS.map((k) => [k, 0]));
  const extras = (d.extras || []).map((e, i) => ({ bone: bn[e.name], cfg: e, base: bn[e.name].position.clone(), a: 0, v: 0, ph: (e.ph || 0) + i }));
  const fl = d.float || 0;

  // knee bend helper: thigh forward by k/2, shin back by k keeps the foot under the hip
  const legs = (kl, kr) => { tgt.thLX = -kl * 0.5; tgt.shLX = kl; tgt.thRX = -kr * 0.5; tgt.shRX = kr; };

  function pose(t, dt) {
    for (const k of POSE_KEYS) tgt[k] = 0;
    tgt.rootY = fl ? fl + Math.sin(t * 2.4 + seed) * 0.03 : 0;
    tgt.uaLZ = 0.14; tgt.uaRZ = -0.14; tgt.faLX = -0.28; tgt.faRX = -0.28;
    const id = kind.id;
    const tempo = id === 'ember' ? 1.35 : id === 'boulder' ? 0.75 : id === 'glace' ? 0.85 : 1;
    switch (mode) {
      case 'idle': {
        const w = t * 0.95 * tempo + seed, b = Math.sin(t * 2.3 * tempo + seed);
        legs(0.16 + b * 0.05 * tempo, 0.16 + b * 0.05 * tempo);
        tgt.sq = b * 0.012;
        tgt.hipsRZ = Math.sin(w) * 0.04; tgt.chestRZ = -Math.sin(w) * 0.03;
        tgt.chestRY = Math.sin(w * 0.6) * 0.07; tgt.chestRX = 0.04;
        tgt.headRZ = Math.sin(w + 0.8) * 0.06; tgt.headRY = Math.sin(w * 0.5 + 1) * 0.15; tgt.headRX = Math.sin(w * 0.7 + 2) * 0.04;
        tgt.uaLX = Math.sin(t * 2.3 * tempo + seed + 1) * 0.06; tgt.uaRX = -tgt.uaLX;
        tgt.uaLZ += Math.sin(w) * 0.04; tgt.uaRZ += Math.sin(w) * 0.04;
        if (id === 'boulder') { tgt.thLZ = 0.09; tgt.thRZ = -0.09; tgt.uaLZ = 0.3; tgt.uaRZ = -0.3; tgt.faLX = -0.5; tgt.faRX = -0.5; }
        if (id === 'mirage') { tgt.hipsRZ += 0.07; tgt.chestRZ -= 0.06; tgt.uaRZ = -0.32; tgt.faRX = -0.6; tgt.uaLX = -0.15; tgt.headRZ += 0.1; } // hip pop, head tilt
        if (id === 'glace') { tgt.uaLX = -0.25; tgt.uaRX = -0.25; tgt.faLX = -1.3; tgt.faRX = -1.3; tgt.uaLZ = 0.05; tgt.uaRZ = -0.05; } // calm, hands together
        if (id === 'ember') { tgt.uaLZ = 0.25; tgt.uaRZ = -0.25; tgt.faLX = -1.2; tgt.faRX = -1.2; tgt.uaLX -= 0.2; tgt.uaRX -= 0.2; } // fists up, ready
        if (fl) legs(0.35 + Math.sin(t * 1.3) * 0.12, 0.45 - Math.sin(t * 1.3) * 0.12);
        break;
      }
      case 'run': {
        runPh += dt * 12 * (kind.speed / 3);
        const sn = Math.sin(runPh), cs = Math.cos(runPh);
        tgt.chestRX = 0.22; tgt.hipsRX = 0.08; tgt.hipsY = Math.abs(cs) * 0.035;
        tgt.chestRY = sn * 0.16; tgt.hipsRY = -sn * 0.1; tgt.headRX = -0.2; tgt.headRY = -sn * 0.08;
        tgt.thLX = -sn * 0.75; tgt.thRX = sn * 0.75;
        tgt.shLX = 0.25 + 1.05 * Math.max(0, cs); tgt.shRX = 0.25 + 1.05 * Math.max(0, -cs);
        tgt.uaLX = sn * 0.85; tgt.uaRX = -sn * 0.85; tgt.uaLZ = 0.2; tgt.uaRZ = -0.2;
        tgt.faLX = -1.35; tgt.faRX = -1.35;
        if (fl) { tgt.shLX = tgt.shLX * 0.5 + 0.3; tgt.shRX = tgt.shRX * 0.5 + 0.3; tgt.thLX *= 0.5; tgt.thRX *= 0.5; }
        break;
      }
      case 'hit': {
        const h = hitT;
        const crouch = smooth(0, 0.07, h) * (1 - smooth(0.07, 0.13, h));
        const air = h > 0.07 ? Math.sin(Math.PI * Math.min(1, (h - 0.07) / 0.33)) : 0;
        const up = smooth(0.03, 0.15, h), strike = smooth(0.16, 0.25, h);
        tgt.rootY += air * 0.5;
        legs(crouch * 1.2 + air * 1.0, crouch * 1.2 + air * 0.5);
        tgt.thLX -= air * 0.25;
        tgt.sq = -crouch * 0.08 + air * 0.03;
        // right arm: wind up behind the head (elbow folded), then whip forward (elbow straightens)
        tgt.uaRX = lerp(lerp(0.4 * crouch, -3.25, up), -1.25, strike);
        tgt.faRX = lerp(lerp(-0.3, -1.75, up), -0.08, strike);
        tgt.uaRZ = -0.3; tgt.aRs = 0.12 * up * (1 - strike);
        tgt.uaLX = lerp(0.4 * crouch, -2.6, smooth(0.05, 0.17, h)) * (1 - strike * 0.55);
        tgt.faLX = -0.25; tgt.uaLZ = 0.4;
        tgt.chestRX = lerp(lerp(0.25 * crouch, -0.3, up), 0.32, strike);
        tgt.chestRY = lerp(0, 0.35, up) * (1 - strike) - 0.28 * strike;
        tgt.headRX = -0.3 * up * (1 - strike);
        u.uFlash.value = smooth(0.16, 0.2, h) * (1 - smooth(0.23, 0.33, h));
        break;
      }
      case 'frozen': {
        legs(0.08, 0.08);
        tgt.uaLZ = 0.45; tgt.uaRZ = -0.45; tgt.uaLX = -0.35; tgt.uaRX = -0.35; tgt.faLX = -0.55; tgt.faRX = -0.55;
        tgt.chestRZ = Math.sin(t * 47) * 0.006; tgt.headRX = -0.1;
        tgt.rootY = fl;
        break;
      }
      case 'cheer': {
        const ph = t * 6.5 + seed, air = Math.abs(Math.sin(ph));
        tgt.rootY += air * 0.18;
        const land = (1 - air) * 0.6;
        legs(land + air * 0.3, land + air * 0.3);
        tgt.sq = -land * 0.06;
        tgt.uaLZ = 2.65 + Math.sin(ph * 2) * 0.2; tgt.uaRZ = -(2.65 + Math.sin(ph * 2 + 1.2) * 0.2);
        tgt.faLX = -0.35 + Math.sin(ph * 2) * 0.25; tgt.faRX = -0.35 + Math.sin(ph * 2 + 1.2) * 0.25;
        tgt.headRX = -0.2; tgt.headRZ = Math.sin(ph) * 0.1; tgt.chestRX = -0.1;
        break;
      }
      case 'sad': {
        legs(0.2, 0.2);
        tgt.chestRX = 0.32; tgt.hipsRX = 0.05; tgt.sq = -0.03;
        tgt.headRX = 0.42; tgt.headRZ = Math.sin(t * 0.7 + seed) * 0.05;
        tgt.uaLX = -0.1; tgt.uaRX = -0.1; tgt.uaLZ = 0.04; tgt.uaRZ = -0.04; tgt.faLX = -0.12; tgt.faRX = -0.12;
        tgt.hipsY = Math.sin(t * 1.1 + seed) * 0.006;
        break;
      }
    }
  }

  function apply() {
    const b = bn;
    b.root.position.y = cur.rootY;
    // keep the planted foot on the ground: lower the hips by however much the legs are folded
    const vL = THIGH * Math.cos(cur.thLX) + SHIN * Math.cos(cur.thLX + cur.shLX);
    const vR = THIGH * Math.cos(cur.thRX) + SHIN * Math.cos(cur.thRX + cur.shRX);
    const drop = THIGH + SHIN - Math.max(vL, vR);
    b.hips.position.y = 0.42 + cur.hipsY - drop;
    b.hips.rotation.set(cur.hipsRX, cur.hipsRY, cur.hipsRZ);
    b.chest.rotation.set(cur.chestRX, cur.chestRY, cur.chestRZ);
    b.chest.scale.set(1 - cur.sq * 0.5, 1 + cur.sq, 1 - cur.sq * 0.5);
    b.head.rotation.set(cur.headRX, cur.headRY, cur.headRZ);
    b.uaL.rotation.set(cur.uaLX, 0, cur.uaLZ); b.faL.rotation.set(cur.faLX, 0, 0);
    b.uaR.rotation.set(cur.uaRX, 0, cur.uaRZ); b.faR.rotation.set(cur.faRX, 0, 0);
    b.uaL.scale.set(1, 1 + cur.aLs, 1); b.uaR.scale.set(1, 1 + cur.aRs, 1);
    // thighs are posed in world terms: cancel the hips' own rotation
    b.thL.rotation.set(cur.thLX - cur.hipsRX, -cur.hipsRY, cur.thLZ - cur.hipsRZ); b.shL.rotation.set(cur.shLX, 0, 0);
    b.thR.rotation.set(cur.thRX - cur.hipsRX, -cur.hipsRY, cur.thRZ - cur.hipsRZ); b.shR.rotation.set(cur.shRX, 0, 0);
  }

  function updateExtras(dt, t) {
    const y = cur.rootY + bn.hips.position.y;
    const vy = dt > 0 ? (y - prevY) / dt : 0;
    prevY = y;
    for (const e of extras) {
      const c = e.cfg;
      if (c.type === 'flame') {
        const f = Math.sin(t * 14 + e.ph) * 0.5 + Math.sin(t * 23 + e.ph * 2) * 0.5;
        e.bone.scale.set(1 - f * 0.025, 1 + f * 0.06 * (1 - ice), 1);
        e.bone.rotation.x = mode === 'run' ? -0.12 : 0;
        continue;
      }
      const target = (mode === 'run' ? 0.55 : 0) + (mode === 'frozen' ? 0 : Math.sin(t * 2.1 + e.ph + seed) * 0.08) + vy * 0.14 + cur.chestRX * 0.4;
      if (mode === 'frozen') { e.v = 0; e.a = lerp(e.a, 0.03, damp(10, dt)); }
      else {
        e.v += ((target - e.a) * 60 - e.v * 6.5) * dt;
        e.a += e.v * dt;
        e.a = Math.max(-1.1, Math.min(1.1, e.a));
      }
      if (c.type === 'bounce') {
        e.bone.position.y = e.base.y + Math.max(-0.035, Math.min(0.035, -e.a * 0.05));
        e.bone.rotation.x = -e.a * 0.45;
      } else {
        e.bone.rotation.x = e.a * (c.sign || 1) * (c.parent && c.parent.startsWith('x') ? 0.8 : 1);
      }
    }
  }

  const api = {
    kind, group, hitMesh,
    get mode() { return mode; },
    setRing(state) {
      ringState = RING_STATES[state] ? state : 'none';
      if (ringState !== 'none') ring.visible = true;
    },
    setMode(m) {
      if (m === 'hit') { mode = 'hit'; hitT = 0; hitSerial++; return; }
      if (['idle', 'run', 'frozen', 'cheer', 'sad'].includes(m)) mode = m;
    },
    setDim(v) { dimTarget = Math.max(0, Math.min(1, v)); },
    update(dt, t) {
      dt = Math.min(dt, 0.1);
      if (mode === 'hit') { hitT += dt; if (hitT >= HIT_TIME) { mode = 'idle'; u.uFlash.value = 0; } }
      pose(t, dt);
      const k = first ? 1 : damp(mode === 'hit' ? 40 : mode === 'frozen' ? 18 : 11, dt);
      for (const key of POSE_KEYS) cur[key] += (tgt[key] - cur[key]) * k;
      first = false;
      apply();
      u.uDim.value += (dimTarget - u.uDim.value) * damp(7, dt);
      ice += ((mode === 'frozen' ? 1 : 0) - ice) * damp(mode === 'frozen' ? 9 : 4, dt);
      u.uIce.value = ice;
      u.uGlow.value = 1 - ice * 0.8;
      shards.visible = ice > 0.02;
      if (shards.visible) shards.scale.set(lerp(0.4, 1, ice), ice, lerp(0.4, 1, ice));
      updateExtras(dt, t);
      if (model) model.update(dt, t, { mode, hitT, hitSerial, dim: u.uDim.value, ice, flash: u.uFlash.value });
      const st = RING_STATES[ringState];
      const kk = damp(10, dt);
      ringCur.color.lerp(col(st.color), kk);
      ringCur.alpha += (st.alpha - ringCur.alpha) * kk;
      ringCur.fill += (st.fill - ringCur.fill) * kk;
      ringCur.width += (st.width - ringCur.width) * kk;
      const pulse = st.pulse ? 0.5 + 0.5 * Math.sin(t * 7) : 0;
      const ru = ringMat.uniforms;
      ru.uColor.value.copy(ringCur.color);
      ru.uAlpha.value = ringCur.alpha * (1 - pulse * 0.25 * st.pulse);
      ru.uFill.value = ringCur.fill;
      ru.uWidth.value = ringCur.width;
      ru.uDash.value = st.dash;
      ru.uTime.value = t;
      ring.scale.setScalar(0.7 * s * (1 + pulse * 0.06 * st.pulse + (ringState === 'chosen' ? 0.05 : 0)));
      ring.visible = ringCur.alpha > 0.01;
    },
    get usingModel() { return !!model; },
    _setPortrait(p) { portrait = p; model?.setPortrait(p); },
    dispose() { disposed = true; mat.dispose(); ringMat.dispose(); model?.dispose(); },
  };
  hitMesh.userData.character = api;

  // GLB swap: synchronous if the model is already loaded, otherwise when it arrives
  const swap = (e) => {
    if (!e || model || disposed) return;
    model = attachModel(e, kind, team, group);
    model.setPortrait(portrait);
    mesh.visible = false;
  };
  const req = requestModel(kind.id);
  if (req) { if (req.gltf) swap(req); else req.promise.then(swap); }
  group.userData.character = api;
  return api;
}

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
  ch.setMode('idle'); ch.setRing('none'); ch.setDim(0);
  ch._setPortrait(true);
  for (let i = 0; i < 12; i++) ch.update(1 / 30, 0.6 + i / 30); // let a GLB idle clip blend in

  const s = ch.kind.scale;
  const cam = PORT.cam;
  cam.position.set(0.3 * s, 1.33 * s, 1.98 * s);
  cam.lookAt(0, 1.16 * s, 0);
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
const BALL_STYLES = {
  plain: { a: 0xfbfaf4, b: 0xffc21a, seam: 0x27304d, em: 0x000000, ei: 0,    rough: 0.42, seamW: 0.022, noise: 0, frost: 0,   glow: null,     glowS: 0,   opacity: 1 },
  fire:  { a: 0xff5a1f, b: 0xffd34a, seam: 0x8a1c00, em: 0xff5a00, ei: 0.95, rough: 0.5,  seamW: 0.022, noise: 0, frost: 0,   glow: 0xff7a1a, glowS: 1.9, opacity: 1 },
  ice:   { a: 0xeefaff, b: 0x7fd8ff, seam: 0x3a7aa2, em: 0x7fd8ff, ei: 0.28, rough: 0.22, seamW: 0.02,  noise: 0, frost: 0.9, glow: 0xbfeeff, glowS: 1.35, opacity: 1 },
  twin:  { a: 0xf3e8ff, b: 0xb57bff, seam: 0x4a2380, em: 0xa060ff, ei: 0.4,  rough: 0.35, seamW: 0.022, noise: 0, frost: 0.3, glow: 0xb57bff, glowS: 1.45, opacity: 1 },
  heavy: { a: 0xa2a9b2, b: 0x6c737c, seam: 0x2e3238, em: 0x000000, ei: 0,    rough: 0.95, seamW: 0.034, noise: 1, frost: 0,   glow: null,     glowS: 0,   opacity: 1 },
  ghost: { a: 0xeafff8, b: 0x5ff0c8, seam: 0x1f8a6e, em: 0x5ff0c8, ei: 0.4,  rough: 0.4,  seamW: 0.02,  noise: 0, frost: 0.5, glow: 0x5ff0c8, glowS: 1.4, opacity: 0.82 },
};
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

export function createBall() {
  if (!BALL_GEO) BALL_GEO = new THREE.SphereGeometry(BALL_R, 36, 24);
  const group = new THREE.Group();
  group.name = 'ball';
  const u = {
    uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uSeamC: { value: new THREE.Color() },
    uSeamW: { value: 0.02 }, uNoise: { value: 0 }, uFrost: { value: 0 },
  };
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0, transparent: true });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObjN;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvObjN = objectNormal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObjN;\nuniform vec3 uA, uB, uSeamC;\nuniform float uSeamW, uNoise, uFrost;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 n = normalize(vObjN); vec3 a = abs(n);
          float s, e;
          if (a.x >= a.y && a.x >= a.z) { s = n.y / a.x; e = max(a.y, a.z) / a.x; }
          else if (a.y >= a.z) { s = n.z / a.y; e = max(a.x, a.z) / a.y; }
          else { s = n.x / a.z; e = max(a.x, a.y) / a.z; }
          float fs = fwidth(s) + 1e-4, fe = fwidth(e) + 1e-4;
          float mid = 1.0 - smoothstep(0.34 - fs, 0.34 + fs, abs(s));
          vec3 c = mix(uA, uB, mid);
          float seam1 = 1.0 - smoothstep(uSeamW, uSeamW + fs * 1.5, abs(abs(s) - 0.34));
          float seam2 = smoothstep(1.0 - uSeamW * 1.6 - fe * 1.5, 1.0 - uSeamW * 1.6, e);
          c = mix(c, uSeamC, max(seam1, seam2) * 0.9);
          float nz = sin(n.x * 11.0 + 1.0) * sin(n.y * 13.0 + 2.0) * sin(n.z * 9.0) + 0.5 * sin(n.x * 29.0) * sin(n.z * 27.0 + n.y * 5.0);
          c *= 1.0 - uNoise * (0.16 + 0.14 * nz);
          diffuseColor.rgb = c;
        }`)
      .replace('#include <opaque_fragment>', `{
          float fr = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.0);
          outgoingLight = mix(outgoingLight, vec3(0.92, 0.98, 1.0), uFrost * fr * 0.85);
          outgoingLight += fr * 0.12 * diffuseColor.rgb;
        }
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'ssq-ball-v1';
  const mesh = new THREE.Mesh(BALL_GEO, mat);
  mesh.castShadow = true;
  group.add(mesh);

  const glowMat = new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.8 });
  const glow = new THREE.Sprite(glowMat);
  glow.visible = false;
  glow.renderOrder = 3;
  group.add(glow);

  let style = 'plain', opacity = 1, st = BALL_STYLES.plain;
  const tmp = new THREE.Color();
  function applyOpacity() {
    const o = opacity * st.opacity;
    mat.opacity = o;
    mat.depthWrite = o > 0.97;
    mesh.castShadow = o > 0.5;
    mesh.visible = o > 0.01;
    glowMat.opacity = 0.75 * opacity;
    glow.visible = !!st.glow && opacity > 0.01;
  }
  const api = {
    group,
    get style() { return style; },
    setStyle(s) {
      style = BALL_STYLES[s] ? s : 'plain';
      st = BALL_STYLES[style];
      u.uA.value.set(st.a); u.uB.value.set(st.b); u.uSeamC.value.set(st.seam);
      u.uSeamW.value = st.seamW; u.uNoise.value = st.noise; u.uFrost.value = st.frost;
      mat.roughness = st.rough;
      mat.emissive.set(st.em); mat.emissiveIntensity = st.ei;
      if (st.glow) { glowMat.color.set(st.glow); glow.scale.setScalar(BALL_R * 2 * st.glowS); }
      applyOpacity();
    },
    setOpacity(a) { opacity = Math.max(0, Math.min(1, a)); applyOpacity(); },
    update(dt, t) {
      const spin = style === 'heavy' ? 3 : 7;
      mesh.rotation.x += dt * spin;
      mesh.rotation.z += dt * spin * 0.35;
      if (style === 'twin') {
        const k = 0.5 + 0.5 * Math.sin(t * 6);
        u.uB.value.copy(tmp.set(0xb57bff).lerp(col(0xff7ad9), k));
        mat.emissiveIntensity = 0.3 + 0.3 * k;
        glowMat.color.copy(u.uB.value);
      } else if (style === 'fire') {
        mat.emissiveIntensity = st.ei * (0.85 + 0.15 * Math.sin(t * 19) * Math.sin(t * 7));
        glow.scale.setScalar(BALL_R * 2 * st.glowS * (0.95 + 0.07 * Math.sin(t * 17)));
      } else if (style === 'ghost') {
        glowMat.opacity = (0.5 + 0.25 * Math.sin(t * 4)) * opacity;
      }
    },
  };
  api.setStyle('plain');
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
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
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
        float a = 1.0 - smoothstep(0.35, 1.0, d);
        gl_FragColor = vec4(vC, a * vA);
        #include <colorspace_fragment>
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

const FX_RING_GEO = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);

export function createFx(scene) {
  const add = makePointLayer(true);
  const norm = makePointLayer(false);
  scene.add(norm.pts, add.pts);
  const C = (h) => new THREE.Color(h);
  const PAL = {
    white: C(0xffffff), fireA: C(0xff6a10), fireB: C(0xffd24a), smoke: C(0x5a4a44),
    iceA: C(0xbfeeff), iceB: C(0xffffff), twinA: C(0xb57bff), twinB: C(0xff86e0),
    dust: C(0x9a8f80), chip: C(0x5d646d), mint: C(0x5ff0c8), mintB: C(0xd6fff2),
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
          float band = smoothstep(1.0 - uW, 1.0 - uW * 0.35, r) * (1.0 - smoothstep(0.97, 1.0, r));
          float inner = smoothstep(0.2, 1.0 - uW, r) * (1.0 - step(1.0 - uW, r)) * 0.25;
          vec3 c = mix(uColor, vec3(1.0), band * 0.35);
          gl_FragColor = vec4(c, max(band, inner) * uA);
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(FX_RING_GEO, m);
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
      default:
        spawn(norm, x + r(0.04), y + r(0.04), z + r(0.04), 0, 0, 0, PAL.white, 0.28, 0.22, 0.03, 0.4, 0, 0);
    }
  }

  function shockwave(pos, color = 0xffffff, radius = 2) {
    const w = waves[waveI]; waveI = (waveI + 1) % waves.length;
    w.t = 0; w.radius = radius;
    w.m.uniforms.uColor.value.copy(col(color));
    w.mesh.position.set(pos.x, 0.025, pos.z);
    w.mesh.visible = true;
  }

  function createMarker() {
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      uniforms: { uColor: { value: new THREE.Color(0xffffff) }, uP: { value: 0 } },
      vertexShader: `varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 uColor; uniform float uP; varying vec2 vP;
        void main(){
          float r = length(vP) / 0.9; float aa = fwidth(r) * 1.5;
          float ring = smoothstep(0.82 - aa, 0.82 + aa, r) * (1.0 - smoothstep(1.0 - aa, 1.0 + aa, r));
          float edge = smoothstep(1.0, 1.02, r) * (1.0 - smoothstep(1.02, 1.09, r));   // dark outline
          float edgeIn = smoothstep(0.74, 0.79, r) * (1.0 - smoothstep(0.79, 0.82, r));
          float ir = mix(0.14, 0.8, uP);
          float disc = 1.0 - smoothstep(ir - aa, ir + aa, r);
          float discEdge = smoothstep(ir - 0.08, ir, r) * disc;
          float back = (1.0 - smoothstep(0.82 - aa, 0.82 + aa, r)) * 0.22;
          vec3 c = vec3(0.0); float a = 0.0;
          a = back; c = vec3(0.02, 0.04, 0.03);
          c = mix(c, uColor * 0.85, disc); a = max(a, disc * (0.5 + 0.25 * uP));
          c = mix(c, mix(uColor, vec3(1.0), 0.5), discEdge); a = max(a, discEdge * 0.9);
          c = mix(c, uColor, ring); a = max(a, ring * 0.97);
          float dk = max(edge, edgeIn) * (1.0 - ring);
          c = mix(c, vec3(0.03, 0.05, 0.04), dk); a = max(a, dk * 0.45);
          gl_FragColor = vec4(c, a);
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(FX_RING_GEO, m);
    mesh.position.y = 0.022;
    mesh.scale.setScalar(0.55);
    mesh.renderOrder = 1;
    const group = new THREE.Group();
    group.add(mesh);
    scene.add(group);
    return {
      group,
      set(progress, color = 0xffffff) { m.uniforms.uP.value = Math.max(0, Math.min(1, progress)); m.uniforms.uColor.value.copy(col(color)); },
      setVisible(v) { group.visible = !!v; },
    };
  }

  function createShadow() {
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      uniforms: { uA: { value: 0.5 } },
      vertexShader: `varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform float uA; varying vec2 vP;
        void main(){ float r = length(vP); float a = (1.0 - smoothstep(0.0, 1.0, r)); a = a * a * (0.6 + 0.4 * a);
          gl_FragColor = vec4(0.04, 0.06, 0.05, a * uA); }`,
    });
    const mesh = new THREE.Mesh(FX_RING_GEO, m);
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
        mesh.scale.setScalar(0.4 * k);
        m.uniforms.uA.value = 0.55 * Math.max(0.15, 1 - h * 0.13);
      },
    };
  }

  return {
    burst, trail, shockwave, createMarker, createShadow,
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
