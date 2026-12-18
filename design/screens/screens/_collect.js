// Collect lane shared pieces (team, character, balls): ball art on canvas, trails and landing puffs,
// little synthesized sounds, the power demos, and the locked silhouette. Not a screen (no default export).
import { reduced } from '../fx.js';

export const INK = '#14203d';
export const ballArt = (id) => `assets/balls/${id}.svg`;
export const ballSkin = (id) => `assets/balls/skin/${id}.svg`;
export const BALL_SHADE = 'assets/balls/shade.svg';

// Spinning ball for HTML: a turning skin under a still shading layer, so the light stays put.
export function ballHTML(id, { spin = 0, cls = '' } = {}) {
  return `<span class="cb-ball ${cls}" style="--spin:${spin}s"><img class="cb-ball-skin" src="${ballSkin(id)}" alt="" draggable="false"><img class="cb-ball-shade" src="${BALL_SHADE}" alt="" draggable="false"></span>`;
}

const cache = new Map();
export function img(src) {
  if (!cache.has(src)) { const i = new Image(); i.decoding = 'async'; i.src = src; cache.set(src, i); }
  return cache.get(src);
}

// ─────────────────────────────── sound: tiny synth, no files. Quiet unless the player has sound on.
let ac = null;
function audio() {
  if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
  if (ac.state === 'suspended') ac.resume();
  return ac;
}
let soundOn = () => true;
export function setSoundSource(fn) { soundOn = fn; }
function tone({ f = 200, f2 = f, dur = 0.12, type = 'sine', vol = 0.18, noise = 0, delay = 0, q = 1 }) {
  const a = audio(); if (!a || !soundOn()) return;
  const t = a.currentTime + delay, g = a.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(a.destination);
  if (noise) {
    const len = Math.ceil(a.sampleRate * dur), buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = a.createBufferSource(); src.buffer = buf;
    const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(f, t); bp.frequency.exponentialRampToValueAtTime(f2, t + dur); bp.Q.value = q;
    src.connect(bp); bp.connect(g); src.start(t); src.stop(t + dur);
  } else {
    const o = a.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
    o.connect(g); o.start(t); o.stop(t + dur);
  }
}
// Each ball bounces with its own voice.
const BOUNCE = {
  classic:    () => { tone({ f: 190, f2: 80, dur: 0.14, vol: 0.28 }); tone({ f: 900, f2: 300, dur: 0.05, noise: 1, vol: 0.12 }); },
  beach:      () => { tone({ f: 260, f2: 140, dur: 0.22, vol: 0.22, type: 'triangle' }); tone({ f: 600, f2: 1200, dur: 0.16, noise: 1, vol: 0.06, q: 3 }); },
  watermelon: () => { tone({ f: 130, f2: 60, dur: 0.18, vol: 0.32 }); tone({ f: 1800, f2: 600, dur: 0.09, noise: 1, vol: 0.1, q: 2 }); },
  fire:       () => { tone({ f: 160, f2: 60, dur: 0.16, vol: 0.28 }); tone({ f: 400, f2: 2400, dur: 0.32, noise: 1, vol: 0.14, q: 0.7 }); },
  ice:        () => { tone({ f: 1760, f2: 1500, dur: 0.22, vol: 0.08, type: 'triangle' }); tone({ f: 2640, f2: 2400, dur: 0.18, vol: 0.05, type: 'sine', delay: 0.03 }); tone({ f: 200, f2: 90, dur: 0.1, vol: 0.2 }); },
  galaxy:     () => { tone({ f: 440, f2: 880, dur: 0.3, vol: 0.08, type: 'sine' }); tone({ f: 660, f2: 1320, dur: 0.3, vol: 0.05, type: 'sine', delay: 0.05 }); tone({ f: 170, f2: 80, dur: 0.12, vol: 0.2 }); },
  gold:       () => { tone({ f: 1320, f2: 1300, dur: 0.35, vol: 0.07, type: 'triangle' }); tone({ f: 1980, f2: 1960, dur: 0.3, vol: 0.05, delay: 0.04 }); tone({ f: 180, f2: 80, dur: 0.12, vol: 0.22 }); },
};
export const sfx = {
  bounce: (id) => (BOUNCE[id] || BOUNCE.classic)(),
  pick: () => tone({ f: 520, f2: 880, dur: 0.12, vol: 0.12, type: 'triangle' }),
  swap: () => { tone({ f: 300, f2: 700, dur: 0.18, vol: 0.1, type: 'triangle' }); tone({ f: 500, f2: 1000, dur: 0.14, vol: 0.06, delay: 0.08, type: 'triangle' }); },
  land: () => { tone({ f: 150, f2: 70, dur: 0.12, vol: 0.22 }); tone({ f: 700, f2: 300, dur: 0.08, noise: 1, vol: 0.08 }); },
  equip: () => { [523, 659, 784, 1047].forEach((f, i) => tone({ f, f2: f, dur: 0.22, vol: 0.09, type: 'triangle', delay: i * 0.07 })); },
  nope: () => { tone({ f: 220, f2: 160, dur: 0.16, vol: 0.12, type: 'square' }); },
};

// ─────────────────────────────── particles on a canvas
const rnd = (a, b) => a + Math.random() * (b - a);
function star4(c, x, y, r) {
  c.beginPath(); c.moveTo(x, y - r); c.quadraticCurveTo(x, y, x + r, y); c.quadraticCurveTo(x, y, x, y + r);
  c.quadraticCurveTo(x, y, x - r, y); c.quadraticCurveTo(x, y, x, y - r); c.fill();
}
function seed(c, x, y, r, rot) {
  c.save(); c.translate(x, y); c.rotate(rot); c.beginPath(); c.ellipse(0, 0, r * 0.55, r, 0, 0, Math.PI * 2); c.fill(); c.restore();
}
function shard(c, x, y, r, rot) {
  c.save(); c.translate(x, y); c.rotate(rot); c.beginPath(); c.moveTo(0, -r); c.lineTo(r * 0.45, 0); c.lineTo(0, r); c.lineTo(-r * 0.45, 0); c.closePath(); c.fill(); c.restore();
}
// shape, colours, and how particles of each ball move: trail = emitted along the flight, puff = on landing
const STYLE = {
  classic:    { trail: { shape: 'dot', cols: ['#ffffff'], n: 0.5, r: [2, 3.5], life: 0.28, a: 0.55 }, puff: { shape: 'dust', cols: ['#f3dfb2', '#e8cc8e', '#fff6dc'], n: 12, r: [5, 10], v: [60, 150], life: 0.5, g: 120 } },
  beach:      { trail: { shape: 'dust', cols: ['#f3dfb2', '#e8cc8e'], n: 1.2, r: [2, 5], life: 0.45, a: 0.8, g: 60 }, puff: { shape: 'dust', cols: ['#f3dfb2', '#e8cc8e', '#d9b46a'], n: 22, r: [5, 12], v: [80, 210], life: 0.7, g: 220 } },
  watermelon: { trail: { shape: 'seed', cols: ['#1b1b1b', '#3a2a1a'], n: 0.8, r: [2.4, 3.4], life: 0.6, a: 1, g: 260 }, puff: { shape: 'seed', cols: ['#1b1b1b', '#ff5d6c', '#ff8a95', '#5fcf5a'], n: 20, r: [3, 5], v: [120, 260], life: 0.8, g: 520 } },
  fire:       { trail: { shape: 'flame', cols: ['#ffcf33', '#ff9a2e', '#ff5a1a'], n: 3, r: [6, 12], life: 0.42, a: 0.9, g: -70, add: true }, puff: { shape: 'flame', cols: ['#ffcf33', '#ff7a1a', '#e5484d'], n: 26, r: [6, 14], v: [80, 230], life: 0.6, g: -120, add: true, ring: '#ff7a1a' } },
  ice:        { trail: { shape: 'shard', cols: ['#ffffff', '#bdeeff', '#7fd8ff'], n: 1.4, r: [2.5, 5], life: 0.55, a: 0.95, g: 40 }, puff: { shape: 'shard', cols: ['#ffffff', '#bdeeff', '#7fd8ff', '#2a9fd8'], n: 20, r: [4, 9], v: [90, 220], life: 0.75, g: 300, ring: '#bdeeff' } },
  galaxy:     { trail: { shape: 'star', cols: ['#ffffff', '#c9b8ff', '#5ff0c8', '#e05ac0'], n: 1.6, r: [2.5, 5], life: 0.7, a: 1, g: 0, add: true }, puff: { shape: 'star', cols: ['#ffffff', '#c9b8ff', '#5ff0c8', '#8f7bff'], n: 26, r: [3, 7], v: [60, 200], life: 0.9, g: 0, add: true, ring: '#8f7bff' } },
  gold:       { trail: { shape: 'star', cols: ['#fff6c9', '#ffcf33', '#ffe789'], n: 1.6, r: [2, 4.5], life: 0.6, a: 1, g: 40, add: true }, puff: { shape: 'star', cols: ['#fff6c9', '#ffcf33', '#ffffff', '#d99a00'], n: 24, r: [3, 7], v: [90, 230], life: 0.8, g: 260, ring: '#ffcf33' } },
};
export const TRAIL_NAME = { classic: 'Clean', beach: 'Sand puff', watermelon: 'Seeds', fire: 'Flames', ice: 'Frost', galaxy: 'Stardust', gold: 'Glitter' };

export function particles() {
  const list = [], rings = [];
  function add(spec, x, y, { vx = 0, vy = 0, burst = false, up = false } = {}) {
    const ang = burst ? (up ? rnd(Math.PI * 1.05, Math.PI * 1.95) : rnd(0, Math.PI * 2)) : rnd(0, Math.PI * 2);
    const sp = burst ? rnd(spec.v[0], spec.v[1]) : rnd(4, 20);
    list.push({ s: spec, x: x + rnd(-4, 4), y: y + rnd(-4, 4), vx: vx * 0.15 + Math.cos(ang) * sp, vy: vy * 0.15 + Math.sin(ang) * sp,
      r: rnd(spec.r[0], spec.r[1]), col: spec.cols[(Math.random() * spec.cols.length) | 0], t: 0, life: spec.life * rnd(0.7, 1.2), rot: rnd(0, 6.28), vr: rnd(-6, 6) });
  }
  return {
    trail(id, x, y, vx, vy, dt) {
      const s = STYLE[id]?.trail; if (!s) return;
      s._acc = (s._acc || 0) + s.n * dt * 60;
      while (s._acc >= 1) { s._acc -= 1; add(s, x, y, { vx: -vx, vy: -vy }); }
    },
    puff(id, x, y, scale = 1) {
      const s = STYLE[id]?.puff; if (!s) return;
      for (let i = 0; i < s.n * scale; i++) add(s, x, y, { burst: true, up: true });
      if (s.ring) rings.push({ x, y, t: 0, col: s.ring, max: 70 * scale });
    },
    ring(x, y, col, max = 90) { rings.push({ x, y, t: 0, col, max }); },
    step(dt) {
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i]; p.t += dt; if (p.t > p.life) { list.splice(i, 1); continue; }
        p.vy += (p.s.g || 0) * dt; p.vx *= 1 - 2.2 * dt; p.vy *= 1 - (p.s.g ? 0.6 : 2.2) * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      }
      for (let i = rings.length - 1; i >= 0; i--) { rings[i].t += dt; if (rings[i].t > 0.55) rings.splice(i, 1); }
    },
    draw(c) {
      for (const r of rings) {
        const k = r.t / 0.55, e = 1 - Math.pow(1 - k, 3);
        c.save(); c.globalAlpha = 1 - k; c.strokeStyle = r.col; c.lineWidth = 5 * (1 - k) + 1;
        c.beginPath(); c.ellipse(r.x, r.y, r.max * e, r.max * e * 0.32, 0, 0, Math.PI * 2); c.stroke(); c.restore();
      }
      for (const p of list) {
        const k = p.t / p.life, a = (p.s.a ?? 1) * (1 - k * k);
        c.globalAlpha = a; c.fillStyle = p.col;
        c.globalCompositeOperation = p.s.add ? 'lighter' : 'source-over';
        const r = p.r * (p.s.shape === 'flame' ? 1 - k * 0.7 : p.s.shape === 'dust' ? 1 + k * 0.8 : 1);
        switch (p.s.shape) {
          case 'star': star4(c, p.x, p.y, r * (0.7 + 0.3 * Math.sin(p.t * 20))); break;
          case 'seed': seed(c, p.x, p.y, r, p.rot); break;
          case 'shard': shard(c, p.x, p.y, r, p.rot); break;
          default: c.beginPath(); c.arc(p.x, p.y, r, 0, Math.PI * 2); c.fill();
        }
      }
      c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    },
    get count() { return list.length; },
  };
}

// Draw a ball: spinning skin, still shading. size = diameter of the drawn image (ball itself is 88% of it).
export function drawBall(c, id, x, y, size, rot = 0, sx = 1, sy = 1, alpha = 1) {
  const sk = img(ballSkin(id)), sh = img(BALL_SHADE);
  c.save(); c.globalAlpha = alpha; c.translate(x, y); c.scale(sx, sy);
  if (sk.complete && sk.naturalWidth) { c.save(); c.rotate(rot); c.drawImage(sk, -size / 2, -size / 2, size, size); c.restore(); }
  if (sh.complete && sh.naturalWidth) c.drawImage(sh, -size / 2, -size / 2, size, size);
  c.restore();
}

// A canvas that keeps its backing store at device pixels and redraws through a loop that pauses when hidden.
export function canvasLoop(canvas, frame) {
  const c = canvas.getContext('2d');
  let raf = 0, last = 0, on = false, w = 0, h = 0;
  const fit = () => {
    const r = canvas.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1);
    w = canvas.clientWidth || r.width; h = canvas.clientHeight || r.height;
    if (canvas.width !== Math.round(w * d)) { canvas.width = Math.round(w * d); canvas.height = Math.round(h * d); }
    c.setTransform(d, 0, 0, d, 0, 0);
  };
  const tick = (t) => {
    if (!on) return;
    const dt = Math.min(0.05, last ? (t - last) / 1000 : 0.016); last = t;
    fit(); c.clearRect(0, 0, w, h); frame(c, dt, w, h);
    raf = requestAnimationFrame(tick);
  };
  return {
    start() { if (on) return; on = true; last = 0; raf = requestAnimationFrame(tick); },
    stop() { on = false; cancelAnimationFrame(raf); },
  };
}

// ─────────────────────────────── the ball stage on the Balls page: a lazy rally back and forth
export function ballStage(canvas, { ball = 'classic', onBounce } = {}) {
  let id = ball, ph = 'rally', t = 0, dir = 1, rot = 0, squash = 0, drop = null;
  const P = particles();
  const still = reduced();
  const loop = canvasLoop(canvas, (c, dt, w, h) => {
    const floor = h - 34, size = Math.min(104, h * 0.33), L = w * 0.16 + size / 2, Rr = w * 0.84 - size / 2, hop = h * 0.36;
    // a little net in the middle, so the rally reads as volleyball
    const nx = w / 2, nt = floor - h * 0.21;
    c.fillStyle = INK; c.fillRect(nx - 3, nt, 6, floor - nt);
    c.fillStyle = 'rgba(20,32,61,.28)'; c.fillRect(nx - 2, nt + 6, 4, 22);
    c.fillStyle = '#fffaf0'; c.strokeStyle = INK; c.lineWidth = 2.5;
    c.beginPath(); c.roundRect(nx - 6, nt - 4, 12, 9, 3); c.fill(); c.stroke();
    let x, y, vx = 0, vy = 0;
    if (still) { x = L; y = floor - size * 0.44; }
    else if (drop) {
      drop.t += dt; const k = Math.min(1, drop.t / 0.55);
      x = L; y = -size + (floor - size * 0.44 + size) * (k * k); vy = 600;
      rot += dt * 2;
      if (k >= 1) { drop = null; squash = 1; P.puff(id, x, floor, 1.6); onBounce && onBounce(id, true); ph = 'rally'; t = 0; dir = 1; }
    } else {
      const D = 1.25; t += dt;
      if (t >= D) { t -= D; dir = -dir; squash = 1; P.puff(id, dir > 0 ? L : Rr, floor, 1); onBounce && onBounce(id, false); }
      const k = t / D, from = dir > 0 ? L : Rr, to = dir > 0 ? Rr : L;
      x = from + (to - from) * k; y = floor - size * 0.44 - Math.sin(Math.PI * k) * hop;
      vx = (to - from) / D; vy = -Math.cos(Math.PI * k) * hop * Math.PI / D;
      rot += dir * dt * 5.5;
    }
    squash = Math.max(0, squash - dt * 6);
    const s = Math.sin(squash * Math.PI) * 0.22;
    // shadow on the sand, smaller when the ball is high
    const hgt = Math.max(0, floor - size * 0.44 - y), sk = 1 - Math.min(0.6, hgt / (hop * 1.6));
    c.fillStyle = 'rgba(20,32,61,.18)'; c.beginPath(); c.ellipse(x, floor + 2, size * 0.42 * sk, size * 0.09 * sk, 0, 0, Math.PI * 2); c.fill();
    if (!still) P.trail(id, x, y, vx, vy, dt);
    P.step(dt); P.draw(c);
    drawBall(c, id, x, y + s * size * 0.3, size, rot, 1 + s, 1 - s);
  });
  return {
    start: loop.start, stop: loop.stop,
    set(next) { id = next; },
    drop(next) { if (next) id = next; drop = { t: 0 }; },
  };
}

// ─────────────────────────────── the power demo on the Character page: side view, our side left, net, theirs right.
// Faithful to the rules in src/match.js: fire = fast and flat, ice = slow high lob that freezes who returns it,
// twin = two balls, only one real, heavy = shockwave shoves rivals, ghost = vanishes in flight, shows up late.
export function powerDemo(canvas, style, accent = '#ff7a1a', face = null) {
  const faceImg = face ? img(face) : null;
  const P = particles();
  let t = 0;
  const pawn = (c, x, y, col, frozen = 0, lean = 0, head = null) => {
    c.save(); c.translate(x, y); c.rotate(lean);
    c.fillStyle = 'rgba(20,32,61,.16)'; c.beginPath(); c.ellipse(0, 2, 13, 3.5, 0, 0, 7); c.fill();
    c.fillStyle = col; c.strokeStyle = INK; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(-10, 0); c.quadraticCurveTo(-11, -22, 0, -24); c.quadraticCurveTo(11, -22, 10, 0); c.closePath(); c.fill(); c.stroke();
    if (head && head.complete && head.naturalWidth) {     // the hitter wears this character's face
      c.save(); c.beginPath(); c.arc(0, -36, 14, 0, 7); c.fillStyle = accent; c.fill(); c.clip();
      c.drawImage(head, -17, -52, 34, 34); c.restore();
      c.beginPath(); c.arc(0, -36, 14, 0, 7); c.stroke();
    } else { c.beginPath(); c.arc(0, -31, 8, 0, 7); c.fill(); c.stroke(); }
    if (frozen > 0) {
      c.globalAlpha = Math.min(1, frozen * 3); c.fillStyle = 'rgba(191,238,255,.75)'; c.strokeStyle = '#2a9fd8'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(-14, 2); c.lineTo(-15, -30); c.lineTo(-6, -44); c.lineTo(8, -42); c.lineTo(15, -28); c.lineTo(14, 2); c.closePath(); c.fill(); c.stroke();
      c.globalAlpha = 1;
    }
    c.restore();
  };
  const D = { fire: 2.0, ice: 3.2, twin: 2.8, heavy: 2.6, ghost: 2.6 }[style] || 2.4;
  const ballId = { fire: 'fire', ice: 'ice', twin: 'classic', heavy: 'classic', ghost: 'classic' }[style] || 'classic';
  let landed = false, shove = 0, frozen = 0;
  const loop = canvasLoop(canvas, (c, dt, w, h) => {
    t += dt; if (t > D + 0.9) { t = 0; landed = false; shove = 0; frozen = 0; }
    const floor = h - 16, netX = w / 2;
    // court floor, net
    c.fillStyle = '#f3dfb2'; c.fillRect(0, floor, w, h - floor);
    c.fillStyle = '#e8cc8e'; c.fillRect(0, floor, w, 3);
    c.strokeStyle = INK; c.lineWidth = 3; c.beginPath(); c.moveTo(netX, floor); c.lineTo(netX, floor - 62); c.stroke();
    c.fillStyle = '#fffaf0'; c.fillRect(netX - 3, floor - 62, 6, 26); c.strokeRect(netX - 3, floor - 62, 6, 26);
    c.strokeStyle = 'rgba(20,32,61,.35)'; c.lineWidth = 1;
    for (let yy = floor - 58; yy < floor - 38; yy += 5) { c.beginPath(); c.moveTo(netX - 3, yy); c.lineTo(netX + 3, yy); c.stroke(); }
    // hitter on our side, two rivals on theirs
    const fl = Math.min(1, t / D), k = Math.max(0, Math.min(1, (t - 0.25) / (D - 0.25)));
    const hx = w * 0.16, sx = hx + 14, sy = floor - 64;
    const lx = style === 'fire' ? w * 0.86 : style === 'ice' ? w * 0.72 : w * 0.78, ly = floor - 9;
    const r1 = { x: w * 0.68, y: floor }, r2 = { x: w * 0.9, y: floor };
    const apex = { fire: 18, ice: 92, twin: 50, heavy: 46, ghost: 46 }[style] || 46;
    pawn(c, hx, floor, '#2f6fe0', 0, t < 0.25 ? -0.25 : 0, faceImg);
    if (landed && style === 'heavy') shove = Math.min(1, shove + dt * 4);
    if (landed && style === 'ice') frozen = Math.min(1.2, frozen + dt);
    const push = (style === 'heavy' ? shove : 0) * 26;
    pawn(c, r1.x - push, r1.y, '#e5484d', style === 'ice' ? frozen : 0, -push / 120);
    pawn(c, Math.min(w - 12, r2.x + push), r2.y, '#e5484d', 0, push / 120);
    if (t < 0.25) { drawBall(c, ballId, sx, sy - 6, 26, 0); return P.step(dt), P.draw(c); }
    const path = (u, dx = 0) => ({ x: sx + (lx + dx - sx) * u, y: sy + (ly - sy) * u - Math.sin(Math.PI * u) * apex });
    if (k >= 1 && !landed) {
      landed = true;
      if (style === 'fire') P.puff('fire', lx, floor, 1);
      else if (style === 'ice') P.puff('ice', lx, floor, 1);
      else if (style === 'heavy') { P.puff('beach', lx, floor, 1.4); P.ring(lx, floor, accent, 110); P.ring(lx, floor, '#ffffff', 70); }
      else if (style === 'twin') { P.puff('galaxy', path(1, 40).x, floor, 0.6); P.puff('classic', lx, floor, 1); }
      else P.puff('classic', lx, floor, 1);
    }
    const u = Math.min(1, k), p = path(u);
    const prev = path(Math.max(0, u - 0.02));
    if (!landed) {
      if (style === 'fire') P.trail('fire', p.x, p.y, (p.x - prev.x) * 60, (p.y - prev.y) * 60, dt);
      if (style === 'ice') P.trail('ice', p.x, p.y, 0, 0, dt);
    }
    P.step(dt); P.draw(c);
    if (landed) {
      drawBall(c, ballId, lx, floor - 11, 24, 0, 1.15, 0.85);
      return;
    }
    const rot = t * 9;
    if (style === 'twin') {
      const split = Math.max(0, (u - 0.5) * 2), q = path(u, 40 * split);
      drawBall(c, ballId, p.x, p.y + split * 6, 26, rot);
      if (split > 0) drawBall(c, ballId, q.x, q.y - split * 10, 26, -rot, 1, 1, 0.55 + 0.45 * Math.sin(t * 30) * 0.2);
    } else if (style === 'ghost') {
      const a = u > 0.15 && u < 0.6 ? Math.max(0, 1 - Math.min(u - 0.15, 0.6 - u) * 16) : 1;
      if (a < 1 && a > 0) P.trail('galaxy', p.x, p.y, 0, 0, dt * 0.3);
      drawBall(c, ballId, p.x, p.y, 26, rot, 1, 1, a);
      if (a < 0.05) { c.strokeStyle = 'rgba(20,32,61,.35)'; c.setLineDash([3, 5]); c.lineWidth = 2; c.beginPath(); c.arc(p.x, p.y, 12, 0, 7); c.stroke(); c.setLineDash([]); }
    } else drawBall(c, ballId, p.x, p.y, style === 'heavy' ? 30 : 26, rot);
    void fl;
  });
  return loop;
}

// A locked character with no art yet: a hooded silhouette, the same for every placeholder.
export const SILHOUETTE = `<svg class="cb-sil" viewBox="0 0 100 100" aria-hidden="true"><path d="M50 12c-15 0-25 11-25 26 0 9 3 16 8 21-13 5-22 15-24 41h82c-2-26-11-36-24-41 5-5 8-12 8-21 0-15-10-26-25-26z" fill="currentColor"/><text x="50" y="49" text-anchor="middle" font-family="Lilita One, sans-serif" font-size="26" fill="rgba(255,255,255,.28)">?</text></svg>`;

// Little character portraits used in chips: bust in a coloured circle.
export function chip(id, accent) {
  return `<span class="cb-chip" style="--a:${accent}"><img src="assets/chars/${id}_bust.png" alt="" draggable="false"></span>`;
}
