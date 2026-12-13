// Spike Squad: match rules, bots, input, HUD and sound. Game-lane file.
// Builds against docs/module-contract.md. Loads src/stubs/* with ?stub=1, the real modules otherwise.
import * as THREE from '../vendor/three.module.js';

// ---------------------------------------------------------------- URL flags
const Q = new URLSearchParams(location.search);
const flag = (k) => Q.has(k) && Q.get(k) !== '0' && Q.get(k) !== 'false';
const STUB = flag('stub');
const AUTO = flag('auto');                                     // a bot plays your side too
const SPEED = Math.max(1, Math.min(120, Math.round(Number(Q.get('speed')) || 1))); // sim steps per frame (testing)
const MATCHES = Math.max(0, Number(Q.get('matches')) || 0);    // auto: stop after N matches (0 = forever)
const SKILL = ['good', 'bad', 'pro'].includes(Q.get('skill')) ? Q.get('skill') : 'good';
const NOAUDIO = flag('mute');

// ---------------------------------------------------------------- debug log (read by headless tests)
const logLines = [];
function dlog(s) {
  logLines.push(s);
  const el = document.getElementById('debuglog');
  if (el) el.textContent = logLines.join('\n');
}
window.addEventListener('error', (e) => dlog('ERROR ' + (e.message || e)));
window.addEventListener('unhandledrejection', (e) => dlog('ERROR ' + ((e.reason && e.reason.message) || e.reason)));
const origError = console.error.bind(console);
console.error = (...a) => { dlog('CONSOLE.ERROR ' + a.map(String).join(' ')); origError(...a); };

// ---------------------------------------------------------------- tuning (all numbers in one place)
const T = {
  firstTo: 7,
  contactLead: 0.14,        // s before landing when the chosen hero strikes the ball
  netClear: 2.0 + 0.28 + 0.3, // ball centre must pass this high over the net
  ballR: 0.28,
  serveY: 2.3,
  walkFactor: 0.75,         // walking home / idle moves at this fraction of top speed
  hitStop: 0.07, slamStop: 0.13,
  hitLock: 0.42,            // hit animation length
  shoveTime: 0.28,
  servePause: [0.9, 1.4],   // bot serve delay
  pointPause: 1.9,
  endPause: 2.4,            // auto mode: time on end screen before the next match
  iceRest: 3,
  powers: {
    ember:   { style: 'fire',  dur: 1.0,  arc: 0.25 },
    glace:   { style: 'ice',   dur: 2.4,  arc: 5.0 },
    mirage:  { style: 'twin',  dur: 1.9,  arc: 2.6, splitMin: 3.5, popAt: 0.7 },
    boulder: { style: 'heavy', dur: 1.35, arc: 3.2, shove: 3.2 },
    wisp:    { style: 'ghost', dur: 1.75, arc: 2.4, hideFrom: 0.15, hideTo: 0.6 },
  },
  // Aim: the hitter looks for spots where the receivers' decision window is smallest but still
  // at least wMin seconds. window = flight - contactLead - (time the fastest free receiver needs).
  aim: {
    xMax: 3.9, zMin: 1.0, zMax: 7.3, nx: 13, nz: 10, noise: 0.16,
    atPlayer: { wMin: [0.62, 1.15], ace: 0.04 },  // rival bot aiming at the human
    atRival:  { wMin: [0.5, 1.05], ace: 0.05 },   // the player's (auto-aimed) shots
  },
  bots: {
    // react = seconds from the hit until the bot taps; fail = chance it never reacts;
    // failFast applies to Fireball and Vanish; pickBest = chance it picks the hero with most slack.
    rival: { react: [0.37, 0.64], fail: 0.04, failFast: 0.14, vanishExtra: 0.15, pickBest: 0.75, repick: [0.25, 0.45], twoOnSplit: false, retry: 0.35 },
    // test profiles for the player side in ?auto=1 (&skill=good|bad|pro)
    good:  { react: [0.6, 0.95], fail: 0.03, failFast: 0.08, vanishExtra: 0.1, pickBest: 1, repick: [0.2, 0.35], twoOnSplit: true, retry: 0.3 },
    pro:   { react: [0.3, 0.45], fail: 0.0, failFast: 0.02, vanishExtra: 0.05, pickBest: 1, repick: [0.15, 0.25], twoOnSplit: true, retry: 0.2 },
    bad:   { react: [0.8, 1.3], fail: 0.1, failFast: 0.25, vanishExtra: 0.2, pickBest: 0, randomTap: true, repick: [0.5, 0.8], twoOnSplit: false, retry: 0.5 },
  },
};

const HOME = { boulder: [-2.5, 2.4], ember: [2.5, 2.4], mirage: [0, 4.4], glace: [-3, 6.3], wisp: [3, 6.3] };
const TEAM_COL = { player: 0x3b82f6, rival: 0xff5a5f };
const other = (team) => (team === 'player' ? 'rival' : 'player');
const rand = (a, b) => a + Math.random() * (b - a);
const randIn = ([a, b]) => rand(a, b);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
function randn() { return (Math.random() + Math.random() + Math.random() - 1.5) / 0.5; }

// ---------------------------------------------------------------- modules
async function loadModules() {
  const load = (dir) => Promise.all([import(dir + 'arena.js'), import(dir + 'characters.js')]);
  if (STUB) return { mods: await load('./stubs/'), stub: true };
  try {
    return { mods: await load('./'), stub: false };
  } catch (err) {
    console.warn('Real arena/characters modules failed to load, using stubs:', err && err.message);
    return { mods: await load('./stubs/'), stub: true };
  }
}

const { mods: [arenaMod, charMod] } = await loadModules();
const { createArena } = arenaMod;
const { KINDS, createCharacter, renderPortrait, createBall, createFx } = charMod;
// A hosted copy may serve the models from other URLs: window.SPIKE_MODEL_URLS = { ember: '…', … }
if (charMod.MODEL_OPTIONS && window.SPIKE_MODEL_URLS) Object.assign(charMod.MODEL_OPTIONS.urls, window.SPIKE_MODEL_URLS);

// ---------------------------------------------------------------- renderer + world
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
const arena = createArena(renderer);
const { scene, camera } = arena;
const fx = createFx(scene);

// ---------------------------------------------------------------- DOM
const $ = (id) => document.getElementById(id);
const el = {
  hud: $('hud'), topbar: $('topbar'), tray: $('tray'), toast: $('toast'), tip: $('tip'),
  sYou: $('sYou'), sRiv: $('sRiv'), serveTag: $('serveTag'), mute: $('mute'),
  start: $('start'), roster: $('roster'), play: $('play'),
  end: $('end'), endTitle: $('endTitle'), endKicker: $('endKicker'), endYou: $('endYou'), endRiv: $('endRiv'),
  loading: $('loading'), debug: $('debuglog'),
};
if (AUTO) el.debug.hidden = true; // stays in the DOM for --dump-dom

// ---------------------------------------------------------------- characters
const chars = [];
const hitToChar = new Map();
for (const team of ['player', 'rival']) {
  for (const kind of KINDS) {
    const o = createCharacter(kind.id, team);
    o.group.scale.setScalar(1.35); // readability at phone size
    const h = HOME[kind.id] || [0, 4];
    const home = { x: h[0], z: team === 'player' ? h[1] : -h[1] };
    const c = {
      o, kind, team, home, x: home.x, z: home.z, goal: { ...home }, yaw: team === 'player' ? Math.PI : 0,
      rest: 0, frozen: false, shot: null, lock: 0, lockMode: '', mode: '', ring: '', dim: -1, shove: null,
      card: null, cardState: '',
    };
    o.group.position.set(c.x, 0, c.z);
    o.group.rotation.y = c.yaw;
    scene.add(o.group);
    hitToChar.set(o.hitMesh, c);
    chars.push(c);
  }
}
const teamChars = (team) => chars.filter((c) => c.team === team);
const playerHit = teamChars('player').map((c) => c.o.hitMesh);

// ---------------------------------------------------------------- balls (pooled: split needs two at once)
const slots = [0, 1, 2].map(() => {
  const b = createBall();
  b.group.visible = false;
  scene.add(b.group);
  const m = fx.createMarker(); m.setVisible(false);
  const s = fx.createShadow(); s.group.visible = false;
  return { b, m, s, busy: false };
});
function takeSlot() {
  const s = slots.find((q) => !q.busy) || slots[0];
  s.busy = true;
  return s;
}
function freeSlot(s) {
  s.busy = false; s.b.group.visible = false; s.m.setVisible(false); s.s.group.visible = false;
}

// ---------------------------------------------------------------- game state
const G = {
  phase: 'loading', score: { player: 0, rival: 0 }, server: 'player',
  time: 0, real: 0, phaseT: 0, hitStop: 0, shots: [], nextShotId: 1, touches: 0,
  matchNo: 0, stats: null,
};
function newStats() { return { points: 0, touches: 0, longest: 0, byPower: {}, noPick: 0, missed: 0, causes: {} }; }

// ---------------------------------------------------------------- sound (WebAudio, created on first tap)
const Sound = {
  ctx: null, master: null, muted: false,
  init() {
    if (NOAUDIO) return;
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.55;
        this.master.connect(this.ctx.destination);
        const len = this.ctx.sampleRate * 0.5;
        this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch (e) { this.ctx = null; }
  },
  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.55, this.ctx.currentTime, 0.02);
  },
  ok() { return this.ctx && !this.muted && this.ctx.state === 'running'; },
  tone(f0, f1, dur, type = 'sine', vol = 0.3, delay = 0) {
    if (!this.ok()) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  },
  noise(dur, vol = 0.3, freq = 1800, q = 0.8, delay = 0) {
    if (!this.ok()) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master); src.start(t); src.stop(t + dur + 0.05);
  },
  hit() { this.noise(0.07, 0.5, 2400, 1.2); this.tone(260, 110, 0.12, 'triangle', 0.35); },
  power(style) {
    if (style === 'fire') { this.noise(0.35, 0.35, 900, 0.6); this.tone(300, 900, 0.25, 'sawtooth', 0.12); }
    else if (style === 'ice') { this.tone(1500, 700, 0.45, 'sine', 0.18); this.tone(2200, 1200, 0.35, 'sine', 0.08, 0.05); }
    else if (style === 'twin') { this.tone(520, 780, 0.25, 'triangle', 0.16); this.tone(780, 520, 0.25, 'triangle', 0.16, 0.06); }
    else if (style === 'heavy') { this.tone(110, 38, 0.5, 'sine', 0.55); this.noise(0.4, 0.4, 260, 0.7); }
    else if (style === 'ghost') { this.tone(500, 1400, 0.4, 'sine', 0.14); this.tone(503, 1410, 0.4, 'sine', 0.1); }
  },
  pop() { this.tone(900, 300, 0.12, 'square', 0.08); this.noise(0.08, 0.2, 3000, 1); },
  pick() { this.tone(660, 990, 0.08, 'triangle', 0.18); },
  nope() { this.tone(200, 150, 0.12, 'square', 0.08); },
  land() { this.noise(0.18, 0.4, 500, 0.7); this.tone(140, 70, 0.2, 'sine', 0.3); },
  point(won) {
    if (won) { this.tone(660, 660, 0.12, 'triangle', 0.22); this.tone(990, 990, 0.2, 'triangle', 0.22, 0.1); }
    else { this.tone(440, 440, 0.14, 'triangle', 0.18); this.tone(330, 300, 0.25, 'triangle', 0.18, 0.12); }
  },
  win(won) {
    const notes = won ? [523, 659, 784, 1047] : [392, 349, 311, 262];
    notes.forEach((f, i) => this.tone(f, f, 0.22, 'triangle', 0.22, i * 0.12));
  },
};
try { Sound.muted = localStorage.getItem('spikesquad.muted') === '1'; } catch (e) { /* storage blocked */ }

// ---------------------------------------------------------------- reach / timing helpers
function timeLeft(shot) { return shot.dur - shot.t - T.contactLead; }
function needTime(c, spot) { return Math.max(0, dist(c, spot) - c.kind.reach) / c.kind.speed; }
function slack(c, shot) { return c.kind.speed * timeLeft(shot) - Math.max(0, dist(c, shot) - c.kind.reach); }
function available(c) { return c.rest === 0 && !c.frozen; }
function canReach(c, shot) { return available(c) && !shot.done && slack(c, shot) >= 0; }
function liveIncoming(team) { return G.shots.filter((s) => !s.done && s.recv === team); }

function approachPoint(c, shot) {
  const d = dist(c, shot);
  const r = c.kind.reach * 0.9;
  if (d <= r) return { x: c.x, z: c.z };
  return { x: shot.x + ((c.x - shot.x) / d) * r, z: shot.z + ((c.z - shot.z) / d) * r };
}

function clampHalf(p, team) {
  const s = team === 'player' ? 1 : -1;
  return { x: THREE.MathUtils.clamp(p.x, -4.3, 4.3), z: s * THREE.MathUtils.clamp(s * p.z, 0.5, 7.8) };
}
function shovedPos(c, sx, sz, R) {
  let dx = c.x - sx, dz = c.z - sz;
  let d = Math.hypot(dx, dz);
  if (d >= R) return { x: c.x, z: c.z };
  if (d < 1e-3) { dx = 0; dz = c.team === 'player' ? 1 : -1; d = 1; }
  return clampHalf({ x: sx + (dx / d) * R, z: sz + (dz / d) * R }, c.team);
}

// ---------------------------------------------------------------- aiming
function chooseSpots(hitter, P) {
  const recv = other(hitter.team);
  const sign = recv === 'player' ? 1 : -1;
  const cfg = recv === 'player' ? T.aim.atPlayer : T.aim.atRival;
  const free = teamChars(recv).filter(available);
  const A = T.aim;
  const cands = [];
  for (let i = 0; i < A.nx; i++) {
    for (let j = 0; j < A.nz; j++) {
      const x = -A.xMax + (2 * A.xMax * i) / (A.nx - 1) + rand(-0.15, 0.15);
      const z = sign * (A.zMin + ((A.zMax - A.zMin) * j) / (A.nz - 1) + rand(-0.15, 0.15));
      let best = Infinity;
      for (const c of free) {
        const p = P.shove ? shovedPos(c, x, z, P.shove) : c;
        const t = Math.max(0, Math.hypot(p.x - x, p.z - z) - c.kind.reach) / c.kind.speed;
        if (t < best) best = t;
      }
      const window = free.length ? P.dur - T.contactLead - best : -9;
      cands.push({ x, z, window });
    }
  }
  const wMin = randIn(cfg.wMin);
  const pickOne = (list) => {
    if (!list.length) return null;
    const scored = list.map((c) => ({ c, s: c.window + randn() * A.noise }));
    if (Math.random() < cfg.ace) return scored.reduce((a, b) => (b.s < a.s ? b : a)).c;
    const ok = scored.filter((q) => q.c.window >= wMin);
    if (!ok.length) return list.reduce((a, b) => (b.window > a.window ? b : a));
    return ok.reduce((a, b) => (b.s < a.s ? b : a)).c;
  };
  const first = pickOne(cands);
  if (!P.splitMin) return [first];
  const far = cands.filter((c) => Math.hypot(c.x - first.x, c.z - first.z) >= P.splitMin);
  const second = pickOne(far) || cands.reduce((a, b) => (Math.hypot(b.x - first.x, b.z - first.z) > Math.hypot(a.x - first.x, a.z - first.z) ? b : a));
  return [first, second];
}

// ---------------------------------------------------------------- shots
function makeShot(hitter, from, spot, P, real) {
  const slot = takeSlot();
  const s = {
    id: G.nextShotId++, team: hitter.team, recv: other(hitter.team), kindId: hitter.kind.id, style: P.style,
    x0: from.x, y0: from.y, z0: from.z, x: spot.x, z: spot.z, dur: P.dur * (real ? 1 : 1), t: 0,
    real, popAt: real ? null : P.popAt, hideFrom: P.hideFrom ?? null, hideTo: P.hideTo ?? null,
    slot, assigned: null, done: false, H: 0, by: hitter,
  };
  // arc height: at least the power's own arc, and enough to clear the net
  const sn = from.z / (from.z - spot.z);
  const base = from.y + (T.ballR - from.y) * sn;
  const need = (T.netClear - base) / (4 * sn * (1 - sn));
  s.H = Math.max(P.arc, need);
  slot.b.setStyle(P.style);
  slot.b.setOpacity(1);
  slot.b.group.visible = true;
  slot.m.group.position.set(spot.x, 0, spot.z);
  slot.m.set(0, TEAM_COL[hitter.team]);
  slot.m.setVisible(true);
  slot.s.group.visible = true;
  placeBall(s);
  // best decision window any free receiver has (for stats): flight - contactLead - fastest run
  const free = teamChars(s.recv).filter(available);
  s.window0 = free.length ? Math.max(...free.map((c) => s.dur - T.contactLead - needTime(c, s))) : -9;
  return s;
}
const ballPos = new THREE.Vector3();
function shotPos(s, out = ballPos) {
  const u = Math.min(1, s.t / s.dur);
  out.set(s.x0 + (s.x - s.x0) * u, s.y0 + (T.ballR - s.y0) * u + 4 * s.H * u * (1 - u), s.z0 + (s.z - s.z0) * u);
  return out;
}
function isHidden(s) {
  if (s.hideFrom == null) return false;
  const u = s.t / s.dur;
  return u >= s.hideFrom && u < s.hideTo;
}
function placeBall(s) {
  const p = shotPos(s);
  const hidden = isHidden(s);
  s.slot.b.group.position.copy(p);
  s.slot.b.setOpacity(hidden ? 0 : 1);
  s.slot.m.setVisible(!hidden);
  s.slot.m.set(Math.min(1, s.t / s.dur), TEAM_COL[s.team]);
  s.slot.s.group.visible = !hidden;
  s.slot.s.set(p.x, p.z, p.y);
  return p;
}

// Hit: a serve or a return. Applies touch/rest bookkeeping, sends the new shot(s) with the hitter's power.
function launch(hitter, from, { serve = false, iced = false } = {}) {
  const team = hitter.team;
  const P = T.powers[hitter.kind.id];
  for (const m of teamChars(team)) {
    if (m === hitter || m.rest === 0) continue;
    m.rest -= 1;
    if (m.rest === 0 && m.frozen) unfreeze(m);
  }
  hitter.rest = iced ? Math.max(T.iceRest, hitter.kind.cd) : hitter.kind.cd;
  if (iced) hitter.frozen = true;
  hitter.lock = T.hitLock; hitter.lockMode = 'hit';
  hitter.o.setMode('hit'); hitter.mode = 'hit';
  if (!hitter.frozen) hitter.goal = { ...hitter.home };
  G.touches++;
  G.stats.touches++;

  const spots = chooseSpots(hitter, P);
  const realIdx = spots.length > 1 ? (Math.random() < 0.5 ? 0 : 1) : 0;
  const shots = spots.map((sp, i) => makeShot(hitter, from, sp, P, i === realIdx));
  G.shots.push(...shots);

  fx.burst(from.clone ? from.clone() : new THREE.Vector3(from.x, from.y, from.z), hitter.kind.accent, 16);
  Sound.hit(); Sound.power(P.style);
  G.hitStop = P.shove ? T.slamStop : T.hitStop;

  if (P.shove) {
    const spot = spots[0];
    fx.shockwave(new THREE.Vector3(spot.x, 0, spot.z), hitter.kind.accent, P.shove);
    arena.shake(0.55);
    for (const c of teamChars(other(team))) {
      const to = shovedPos(c, spot.x, spot.z, P.shove);
      if (to.x !== c.x || to.z !== c.z) c.shove = { fx: c.x, fz: c.z, tx: to.x, tz: to.z, t: 0 };
    }
  }
  const who = team === 'player' ? 'YOU' : 'RIVAL';
  showToast(`${hitter.kind.power}!`, `${who} · ${hitter.kind.name.toUpperCase()}`, hitter.kind.accent);
  if (bots[other(team)]) bots[other(team)].onIncoming(shots);
  if (serve) G.phase = 'rally';
}

function returnHit(c, shot) {
  const from = shotPos(shot).clone();
  from.y = Math.max(from.y, 0.9);
  const iced = shot.kindId === 'glace';
  endShot(shot);
  c.shot = null;
  if (iced) fx.burst(from, 0x9fe4ff, 20);
  launch(c, from, { iced });
  G.stats.longest = Math.max(G.stats.longest, G.touches);
}

function endShot(s) {
  s.done = true;
  if (s.assigned) { const a = s.assigned; s.assigned = null; if (a.shot === s) unassign(a); }
  freeSlot(s.slot);
  G.shots = G.shots.filter((q) => q !== s);
}

function updateShots(dt) {
  for (const s of [...G.shots]) {
    if (s.done) continue;
    s.t += dt;
    const p = placeBall(s);
    if (!isHidden(s)) fx.trail(p, s.style);
    if (!s.real && s.t / s.dur >= s.popAt) {
      fx.burst(p.clone(), 0xc49bff, 14);
      Sound.pop();
      endShot(s);
      if (bots[s.recv]) bots[s.recv].onPop(s);
      continue;
    }
    if (!s.real) continue;
    const a = s.assigned;
    const rem = s.dur - s.t;
    if (a && rem <= T.contactLead && dist(a, s) <= a.kind.reach + 0.06 && !a.shove) {
      returnHit(a, s);
      continue;
    }
    if (rem <= 0) land(s);
  }
}

function land(s) {
  const spot = new THREE.Vector3(s.x, 0.3, s.z);
  fx.burst(spot, TEAM_COL[s.team], 22);
  Sound.land();
  arena.shake(0.35);
  if (!s.assigned) G.stats.noPick++; else G.stats.missed++;
  const bot = bots[s.recv];
  const cause = s.assigned ? 'picked-late' : s.window0 < 0 ? 'ace' : bot && bot.gaveUp.has(s.id) ? 'no-react' : 'too-slow';
  const key = s.recv + ':' + cause + ':' + s.kindId;
  G.stats.causes[key] = (G.stats.causes[key] || 0) + 1;
  G.stats.byPower[s.kindId] = (G.stats.byPower[s.kindId] || 0) + 1;
  scorePoint(s.team);
}

// ---------------------------------------------------------------- picking
function assign(c, shot) {
  if (c.shot === shot) return;
  if (c.shot) c.shot.assigned = null;
  if (shot.assigned && shot.assigned !== c) unassign(shot.assigned);
  c.shot = shot; shot.assigned = c;
  c.goal = approachPoint(c, shot);
}
function unassign(c) {
  if (c.shot && c.shot.assigned === c) c.shot.assigned = null;
  c.shot = null;
  if (!c.frozen) c.goal = { ...c.home };
}
function unfreeze(c) { c.frozen = false; c.goal = { ...c.home }; }

// Tap logic shared by the human and the bots. Returns 'ok' | 'far' | 'rest' | 'idle'.
function tryAssign(c, prefer) {
  if (G.phase !== 'rally') return 'idle';
  const live = liveIncoming(c.team);
  if (!live.length) return 'idle';
  if (!available(c)) return 'rest';
  const reach = live.filter((s) => canReach(c, s));
  if (!reach.length) return 'far';
  let target;
  if (prefer && reach.includes(prefer)) target = prefer;
  else if (c.shot && reach.length > 1) target = reach.find((s) => s !== c.shot); // tap again = switch ball
  else if (c.shot && reach.includes(c.shot)) target = c.shot;
  else {
    const open = reach.filter((s) => !s.assigned);
    const pool = open.length ? open : reach;
    target = pool.reduce((a, b) => (slack(c, b) > slack(c, a) ? b : a));
  }
  assign(c, target);
  return 'ok';
}

function serveWith(c) {
  if (G.phase !== 'serve' || c.team !== G.server) return false;
  const from = new THREE.Vector3(c.x, T.serveY, c.z + (c.team === 'player' ? -0.3 : 0.3));
  G.touches = 0;
  launch(c, from, { serve: true });
  return true;
}

function playerTap(c) {
  if (!c || c.team !== 'player' || AUTO) return;
  if (G.phase === 'serve' && G.server === 'player') { serveWith(c); return; }
  if (G.phase !== 'rally') return;
  const r = tryAssign(c);
  if (r === 'ok') { Sound.pick(); return; }
  Sound.nope();
  if (c.card) { c.card.classList.remove('nope'); void c.card.offsetWidth; c.card.classList.add('nope'); }
  if (r === 'far') showTip('Too far', 'far');
  else if (r === 'rest') showTip(c.frozen ? 'Frozen' : 'Resting', 'rest');
  else showTip('Wait for the ball', 'info');
}

// ---------------------------------------------------------------- bots
class Bot {
  constructor(team, p) { this.team = team; this.p = p; this.tasks = []; this.gaveUp = new Set(); }
  reset() { this.tasks = []; this.gaveUp.clear(); }
  later(delay, fn) { this.tasks.push({ at: G.time + delay, fn }); }
  update() {
    const due = this.tasks.filter((t) => t.at <= G.time);
    if (!due.length) return;
    this.tasks = this.tasks.filter((t) => t.at > G.time);
    for (const t of due) t.fn();
  }
  onServe() {
    this.later(randIn(T.servePause), () => {
      if (G.phase !== 'serve' || G.server !== this.team) return;
      serveWith(pick(teamChars(this.team).filter(available)));
    });
  }
  onIncoming(shots) {
    const k = shots[0].kindId;
    const fast = k === 'ember' || k === 'wisp';
    if (Math.random() < (fast ? this.p.failFast : this.p.fail)) { // never reacts: the ball lands
      for (const s of shots) this.gaveUp.add(s.id);
      return;
    }
    const delay = randIn(this.p.react) + (k === 'wisp' ? this.p.vanishExtra : 0);
    this.later(delay, () => this.decide(shots));
  }
  decide(shots) {
    if (G.phase !== 'rally') return;
    const live = shots.filter((s) => !s.done);
    if (!live.length) return;
    if (live.length > 1 && this.p.twoOnSplit) {
      for (const s of live) this.pickFor(s);
      return;
    }
    // guess one of the two split balls (or the only ball)
    this.pickFor(live.length > 1 ? pick(live) : live[0]);
  }
  pickFor(shot) {
    if (shot.done || shot.assigned || G.phase !== 'rally') return;
    const mine = teamChars(this.team);
    if (this.p.randomTap) {
      // a weak human: taps someone, maybe the wrong one, and tries again
      const c = pick(mine.filter((m) => !m.shot));
      if (!c) return;
      const r = tryAssign(c, shot);
      if (r !== 'ok' && !shot.done) this.later(this.p.retry, () => this.pickFor(shot));
      return;
    }
    const ok = mine.filter((c) => !c.shot && canReach(c, shot));
    if (!ok.length) return;
    const c = Math.random() < this.p.pickBest ? ok.reduce((a, b) => (slack(b, shot) > slack(a, shot) ? b : a)) : pick(ok);
    tryAssign(c, shot);
  }
  onPop(fake) {
    if (G.phase !== 'rally' || this.gaveUp.has(fake.id)) return;
    const real = liveIncoming(this.team).find((s) => s.real && !s.assigned);
    if (real) this.later(randIn(this.p.repick), () => this.pickFor(real));
  }
}
const bots = { rival: new Bot('rival', T.bots.rival), player: AUTO ? new Bot('player', T.bots[SKILL]) : null };

// ---------------------------------------------------------------- flow
function resetPositions(snap) {
  for (const c of chars) {
    c.shot = null; c.rest = 0; c.frozen = false; c.shove = null; c.goal = { ...c.home };
    if (snap) { c.x = c.home.x; c.z = c.home.z; c.yaw = c.team === 'player' ? Math.PI : 0; }
  }
}
function clearShots() { for (const s of [...G.shots]) endShot(s); G.shots = []; }

function startMatch() {
  G.score = { player: 0, rival: 0 };
  G.matchNo++;
  G.stats = newStats();
  clearShots();
  resetPositions(true);
  el.start.hidden = true; el.end.hidden = true;
  updateScore(false);
  startServe('player');
}

function startServe(team) {
  clearShots();
  resetPositions(true);
  for (const b of Object.values(bots)) b && b.reset();
  G.phase = 'serve'; G.server = team; G.phaseT = 0; G.touches = 0;
  el.serveTag.textContent = team === 'player' ? 'YOUR SERVE' : 'RIVAL SERVE';
  el.serveTag.className = 'serve ' + (team === 'player' ? 'you-serve' : 'riv-serve');
  if (team === 'player' && !AUTO) showToast('Your serve', 'TAP ANY HERO', 0xffd23f);
  if (bots[team]) bots[team].onServe();
}

function scorePoint(team) {
  G.score[team]++;
  G.stats.points++;
  G.phase = 'point'; G.phaseT = 0;
  clearShots();
  for (const b of Object.values(bots)) b && b.reset();
  for (const c of chars) {
    c.shot = null; c.rest = 0; c.frozen = false; c.goal = { ...c.home };
    c.lock = 1.5; c.lockMode = c.team === team ? 'cheer' : 'sad';
  }
  updateScore(team);
  arena.shake(0.45);
  const won = team === 'player';
  Sound.point(won);
  showToast(won ? 'Point!' : 'Rival point', won ? 'YOU +1' : 'RIVAL +1', TEAM_COL[team], true);
}

function endMatch() {
  const won = G.score.player > G.score.rival;
  G.phase = 'end'; G.phaseT = 0;
  el.endTitle.textContent = won ? 'You win!' : 'Rival wins';
  el.endKicker.textContent = won ? 'Victory' : 'So close';
  el.endYou.textContent = G.score.player; el.endRiv.textContent = G.score.rival;
  el.end.classList.toggle('lost', !won);
  el.end.hidden = false;
  Sound.win(won);
  const st = G.stats;
  dlog(`MATCH ${G.matchNo}: YOU ${G.score.player} - ${G.score.rival} RIVAL | points ${st.points}, touches ${st.touches}, longest rally ${st.longest} touches, landed-unpicked ${st.noPick}, landed-picked ${st.missed}, point shots ${JSON.stringify(st.byPower)}, lost-by ${JSON.stringify(st.causes)}`);
  if (AUTO) window.__matchesDone = (window.__matchesDone || 0) + 1;
}

// ---------------------------------------------------------------- per-step simulation
function updateChar(c, dt) {
  if (c.lock > 0) c.lock -= dt;
  let moving = false, dx = 0, dz = 0;
  if (c.shove) {
    c.shove.t += dt;
    const p = Math.min(1, c.shove.t / T.shoveTime);
    const e = 1 - Math.pow(1 - p, 3);
    c.x = c.shove.fx + (c.shove.tx - c.shove.fx) * e;
    c.z = c.shove.fz + (c.shove.tz - c.shove.fz) * e;
    if (p >= 1) c.shove = null;
  } else if (!c.frozen) {
    dx = c.goal.x - c.x; dz = c.goal.z - c.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.02) {
      const spd = c.kind.speed * (c.shot ? 1 : T.walkFactor);
      const step = Math.min(d, spd * dt);
      c.x += (dx / d) * step; c.z += (dz / d) * step;
      moving = true;
    }
  }
  // facing: run direction, else the net
  const want = moving ? Math.atan2(dx, dz) : (c.team === 'player' ? Math.PI : 0);
  let diff = want - c.yaw;
  diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  c.yaw += diff * Math.min(1, dt * 12);
  c.o.group.position.set(c.x, 0, c.z);
  c.o.group.rotation.y = c.yaw;

  let mode = c.frozen ? 'frozen' : moving ? 'run' : 'idle';
  if (c.lock > 0) mode = c.lockMode;
  if (mode !== c.mode) { c.o.setMode(mode); c.mode = mode; }
}

function step(dt) {
  G.real += dt;
  arena.update(dt, G.real);
  fx.update(dt, G.real);
  for (const c of chars) c.o.update(dt, G.real);
  for (const s of slots) s.b.update(dt, G.real);
  if (G.hitStop > 0) { G.hitStop -= dt; return; }
  G.time += dt;
  G.phaseT += dt;
  for (const b of Object.values(bots)) b && b.update();
  if (G.phase === 'rally') updateShots(dt);
  for (const c of chars) updateChar(c, dt);
  if (G.phase === 'point' && G.phaseT >= T.pointPause) {
    if (G.score.player >= T.firstTo || G.score.rival >= T.firstTo) endMatch();
    else startServe(G.phase === 'point' ? lastScorer() : 'player');
  }
  if (G.phase === 'end' && AUTO && G.phaseT >= T.endPause && (!MATCHES || G.matchNo < MATCHES)) startMatch();
  if (G.phase === 'menu' && AUTO && G.phaseT >= 0.6) startMatch();
}
let lastScoreTeam = 'player';
function lastScorer() { return lastScoreTeam; }

// ---------------------------------------------------------------- HUD
function updateScore(team) {
  if (team) lastScoreTeam = team;
  el.sYou.textContent = G.score.player;
  el.sRiv.textContent = G.score.rival;
  const b = team === 'player' ? el.sYou : team === 'rival' ? el.sRiv : null;
  if (b) { b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); }
}

function showToast(text, small, color, long = false) {
  el.toast.innerHTML = '';
  if (small) { const s = document.createElement('small'); s.textContent = small; el.toast.appendChild(s); }
  el.toast.appendChild(document.createTextNode(text));
  el.toast.style.color = color === TEAM_COL.player || color === TEAM_COL.rival ? '#fff' : hex(color);
  el.toast.style.background = color === TEAM_COL.player || color === TEAM_COL.rival ? hex(color) : '';
  el.toast.classList.toggle('long', long);
  el.toast.classList.remove('show'); void el.toast.offsetWidth; el.toast.classList.add('show');
}
function showTip(text, kind) {
  el.tip.textContent = text;
  el.tip.className = 'tip ' + kind;
  void el.tip.offsetWidth;
  el.tip.classList.add('show');
}

function buildCards() {
  for (const c of teamChars('player')) {
    const card = document.createElement('button');
    card.className = 'card';
    card.style.setProperty('--accent', hex(c.kind.accent));
    card.setAttribute('aria-label', `${c.kind.name}, ${c.kind.power}`);
    const img = document.createElement('img');
    img.alt = ''; img.src = portraitOf(c.kind.id);
    const name = document.createElement('span'); name.className = 'name'; name.textContent = c.kind.name;
    const pow = document.createElement('span'); pow.className = 'power'; pow.textContent = c.kind.power;
    const badge = document.createElement('span'); badge.className = 'badge';
    card.append(img, name, pow, badge);
    card.addEventListener('pointerdown', (e) => { e.preventDefault(); Sound.init(); playerTap(c); });
    el.tray.appendChild(card);
    c.card = card; c.badge = badge;
  }
}

const portraits = {};
function portraitOf(id) {
  if (!portraits[id]) {
    try { portraits[id] = renderPortrait(renderer, id, 'player', 160); }
    catch (e) { console.warn('renderPortrait failed', e); portraits[id] = ''; }
  }
  return portraits[id];
}

function buildRoster() {
  for (const k of KINDS) {
    const li = document.createElement('li');
    li.style.setProperty('--accent', hex(k.accent));
    const pic = document.createElement('div'); pic.className = 'pic';
    const img = document.createElement('img'); img.alt = ''; img.src = portraitOf(k.id); pic.appendChild(img);
    const txt = document.createElement('div');
    const who = document.createElement('div'); who.className = 'who'; who.textContent = k.name;
    const em = document.createElement('em'); em.textContent = k.power; who.appendChild(em);
    const desc = document.createElement('div'); desc.className = 'desc'; desc.textContent = k.desc;
    txt.append(who, desc);
    li.append(pic, txt);
    el.roster.appendChild(li);
  }
}

// state per player hero: 'serve' | 'ready' | 'far' | 'rest' | 'chosen' | 'hidden' | 'idle'
function heroState(c) {
  if (c.team === 'player') {
    if (G.phase === 'serve' && G.server === 'player') return 'serve';
    if (G.phase === 'rally') {
      const live = liveIncoming('player');
      if (live.length) {
        if (c.shot) return 'chosen';
        if (!available(c)) return 'rest';
        if (live.every(isHidden)) return 'hidden';
        return live.some((s) => canReach(c, s)) ? 'ready' : 'far';
      }
    }
    return available(c) ? 'idle' : 'rest';
  }
  if (c.shot) return 'chosen';
  return available(c) ? 'idle' : 'rest';
}
const RING_OF = { serve: 'ready', ready: 'ready', far: 'blocked', rest: 'rest', chosen: 'chosen', hidden: 'none', idle: 'none' };

function updateHeroUI() {
  for (const c of chars) {
    const st = heroState(c);
    const ring = RING_OF[st];
    if (ring !== c.ring) { c.o.setRing(ring); c.ring = ring; }
    const dim = st === 'rest' ? 1 : 0;
    if (dim !== c.dim) { c.o.setDim(dim); c.dim = dim; }
    if (!c.card) continue;
    const label = st === 'serve' ? 'SERVE' : st === 'ready' ? 'GO' : st === 'far' ? 'TOO FAR'
      : st === 'chosen' ? 'ON IT' : st === 'rest' ? (c.frozen ? `ICED ${c.rest}` : `REST ${c.rest}`) : '';
    const key = st + label;
    if (key !== c.cardState) {
      c.cardState = key;
      c.card.className = 'card is-' + st + (c.frozen ? ' is-frozen' : '');
      c.badge.textContent = label;
    }
  }
}

function measurePads() {
  const top = el.topbar.getBoundingClientRect().bottom;
  const trayTop = el.tray.getBoundingClientRect().top;
  const h = window.innerHeight;
  const bottom = Math.max(0, h - trayTop);
  document.documentElement.style.setProperty('--tray-h', bottom + 'px');
  return { top: Math.round(top), bottom: Math.round(bottom) };
}
function onResize() {
  arena.resize(window.innerWidth, window.innerHeight, measurePads());
}

// ---------------------------------------------------------------- input
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hitPt = new THREE.Vector3();
function heroAt(clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(playerHit, false);
  if (hits.length) return hitToChar.get(hits[0].object);
  // forgiving fallback: nearest hero to the tapped ground point
  if (raycaster.ray.intersectPlane(ground, hitPt)) {
    let best = null, bd = 1.4;
    for (const c of teamChars('player')) { const d = Math.hypot(c.x - hitPt.x, c.z - hitPt.z); if (d < bd) { bd = d; best = c; } }
    return best;
  }
  return null;
}
canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  Sound.init();
  if (G.phase !== 'serve' && G.phase !== 'rally') return;
  playerTap(heroAt(e.clientX, e.clientY));
});
document.addEventListener('pointerdown', () => Sound.init(), { capture: true });
el.mute.addEventListener('click', () => {
  Sound.init();
  Sound.setMuted(!Sound.muted);
  el.mute.setAttribute('aria-pressed', String(Sound.muted));
  el.mute.setAttribute('aria-label', Sound.muted ? 'Unmute sound' : 'Mute sound');
  try { localStorage.setItem('spikesquad.muted', Sound.muted ? '1' : '0'); } catch (e) { /* storage blocked */ }
});
el.play.addEventListener('click', () => { Sound.init(); startMatch(); });
el.mute.setAttribute('aria-pressed', String(Sound.muted));
el.play.addEventListener('pointerdown', () => Sound.init());
$('again').addEventListener('click', () => { Sound.init(); startMatch(); });
document.addEventListener('contextmenu', (e) => e.preventDefault());

// ---------------------------------------------------------------- boot
buildCards();
buildRoster();
el.hud.hidden = false;
onResize();
window.addEventListener('resize', onResize);
if (window.visualViewport) window.visualViewport.addEventListener('resize', onResize);
el.loading.hidden = true;
G.phase = 'menu'; G.phaseT = 0;
G.stats = newStats();
el.start.hidden = AUTO;

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  if (SPEED > 1) { for (let i = 0; i < SPEED; i++) step(1 / 60); }
  else step(dt);
  updateHeroUI();
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);

// small hook for headless checks
window.__spike = { G, chars, T, camera, tryAssign, heroAt, playerTap, canReach, startMatch };
