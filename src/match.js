// Spike Squad: the whole match, without DOM or three.js, so it also runs in Node.
// Interface and rules: docs/module-contract.md (v2). How it is built and tuned: docs/match-notes.md.
// Same seed + same inputs at the same steps = same match. Either side can be a person (tapAs, swipeAs) or a bot (setBot).
import { createBot } from './bot.js';

// ---------------------------------------------------------------- tuning
export const T = {
  firstTo: 7,
  step: 1 / 120,            // fixed simulation step, real seconds
  g: 9.8,
  ballR: 0.28,
  netTop: 2.4, halfW: 4.5, halfL: 9,
  lineIn: 0.2,              // a ball this far past a line still touches it
  h: { dig: 0.8, set: 2.15, spike: 2.9, serve: 2.5, block: 2.9, dive: 0.25 },
  front: { dig: 0.45, set: 0.25, spike: 0.4, dive: 0.5 }, // the ball is this far in front of the body

  // movement
  dash: 1.05,               // running to a ball: speed x this
  walk: 0.85,               // shifting position: speed x this
  between: 6,               // m/s at least, walking to places between points
  accel: 18, sway: 0.16, modeHold: 0.2,
  reachMargin: 0.04,        // s to spare before a pick counts as reachable
  lockTime: 0.25,           // picking is locked this long after a refused pick

  // passes: seconds from contact to the next contact at set height
  passTime: [0, 1.45, 1.35],
  passScatter: { green: 0.75, white: 0.4, red: 0.2, soft: 0.1 }, // first pass, by power of the ball received
  setSpot: { x: 0.8, z: 1.25 },
  hitSpotZ: 1.35, backSpotZ: 3.9, // back row attacks from behind the attack line
  runUp: 1.5,

  // attack and serve: flight seconds for a 9 m flight, landing depth past the net, scatter in metres (1 sd)
  fly:     { green: 1.02, white: 1.32, red: 1.8, soft: 1.75 },
  depth:   { green: 7.5, white: 6.8, red: 4.8, soft: 5.2 },
  scatter: { green: 0.18, white: 0.7, red: 1.35, soft: 0.5 },
  netSd:   { green: 0.11, white: 0.18, red: 0.27, soft: 0.05 },  // noise on netMargin; below 0 = in the net
  netMargin: 0.36, clip: 0.06,
  touchFly: [0, 0.87, 0.99, 1],   // a first touch is low and lobbed; this keeps it a surprise
  maxG: 22, driveG: 5,                      // attacks use less arc than a lob, more only if the net needs it
  sideIn: 0.45, minDepth: 2.2,
  serveFly: { green: 1.35, white: 1.65, red: 2.0 },
  serveDepth: { green: 7.4, white: 6.6, red: 4.2 },
  serveScatter: { green: 0.2, white: 0.5, red: 0.9 },
  serveNetSd: { green: 0.1, white: 0.16, red: 0.24 },

  // bars: marker 0..1
  bar: {
    attackTime: 1.15, attackMid: 0.7, attackGreen: [0, 0.16, 0.2, 0.29], openBonus: 0.07, white: 0.17,
    servePeriod: 1.7, serveMid: 0.5, serveGreen: 0.15, serveWhite: 0.19,
  },
  openDist: 1.5,            // defenders this far from their places on average = out of position

  serve: { x: 2.6, z: 9.95, contactZ: 9.6, minWait: 0.7, auto: 8 },
  dur: { dig: 0.5, set: 0.5, spike: 0.75, serve: 0.8, block: 0.8, dive: 0.8 }, // one-shot modes, contact at 40 %
  jump: { spike: 0.55, block: 0.55 },

  block: { stuff: 0.13, slow: 0.29, side: 0.9, top: 3.6, join: 2.3, gap: 0.85, slide: 0.7, greenHard: 0.65, stuffTime: 1.15, slowTime: 2.0 },

  save: { window: 0.5, scale: 0.25, trigger: 0.42, cooldown: 40, range: 3.4, afterScale: 0.55, pop: 1.9 },

  power: {
    ember:   { style: 'fire',  fly: 0.86 },
    glace:   { style: 'ice',   fly: 1.4, apex: 5.6, freeze: 3 },
    mirage:  { style: 'twin',  fly: 1.2, split: 3.2, pop: 0.55 },
    boulder: { style: 'heavy', fly: 1.0, shove: 2.6 },
    wisp:    { style: 'ghost', fly: 1.02, hide: [0.15, 0.6] },
    milo:    { style: 'clean', fly: 0.88, scatter: 0.35, pierce: 0.5 },
  },
  combo: {
    steam:   { name: 'Steam Blast',   kinds: ['glace', 'ember'],   style: 'steam',   fly: 0.85, freeze: 2 },
    meteor:  { name: 'Meteor',        kinds: ['boulder', 'ember'], style: 'meteor',  fly: 0.87, shove: 2.5 },
    phantom: { name: 'Phantom Twins', kinds: ['mirage', 'wisp'],   style: 'phantom', fly: 1.26, split: 2.9, pop: 0.5, hide: [0.12, 0.36] },
  },
  lag: { max: 0.35, learn: 0.25, rush: 2.5, dive: 30 }, // two phones: see "lead" below; rush = how much faster a late pick may run
  // the tutorial's rival: flight seconds of its serve, return, spike and of the ball nobody can reach
  tutor: { serve: 2.1, soft: 2.2, spike: 1.6, save: 1.15, margin: 0.45, pierce: 1.5 },
  shoveTime: 0.28,
  pointPause: 1.6,
};

// Same numbers as KINDS in characters.js; keep both equal.
export const ROSTER = [
  { id: 'ember', speed: 3.4, reach: 0.65 },
  { id: 'glace', speed: 2.9, reach: 0.65 },
  { id: 'mirage', speed: 3.1, reach: 0.65 },
  { id: 'boulder', speed: 2.3, reach: 1.15 },
  { id: 'wisp', speed: 3.8, reach: 0.65 },
  { id: 'milo', speed: 3.2, reach: 0.7 },
];

const BASE = { 4: [-3, 2], 3: [0, 2], 2: [3, 2], 5: [-3, 6.8], 6: [0, 7.2], 1: [3, 6.8] };
const ROTATE = { 2: 1, 1: 6, 6: 5, 5: 4, 4: 3, 3: 2 };
// Combo partners start two places apart all the way round, so no rotation has every combo in the front row
// and half of them have none.
const START_POS = { ember: 4, milo: 3, boulder: 2, wisp: 1, glace: 6, mirage: 5 };

const other = (t) => (t === 'player' ? 'rival' : 'player');
const side = (t) => (t === 'player' ? 1 : -1);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const len = (x, z) => Math.sqrt(x * x + z * z);           // Math.hypot is several times slower
const hyp = (ax, az, bx, bz) => len(ax - bx, az - bz);
const isFront = (c) => c.pos >= 2 && c.pos <= 4;

export function makeRng(seed) {
  let a = seed >>> 0;
  const r = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.range = (lo, hi) => lo + r() * (hi - lo);
  r.n = () => (r() + r() + r() - 1.5) / 0.5; // mean 0, sd 1, never past 3
  return r;
}

// ---------------------------------------------------------------- ball paths: y = y0 + vy t - g t^2 / 2
function pathTo(from, to, dur, g) { // reaches `to` (with to.y) after dur, then keeps falling to the floor
  const p = {
    x0: from.x, y0: from.y, z0: from.z, g,
    vx: (to.x - from.x) / dur, vz: (to.z - from.z) / dur, vy: (to.y - from.y) / dur + (g * dur) / 2,
  };
  p.D = timeAtHeight(p, T.ballR) ?? dur;
  return p;
}
function timeAtHeight(p, h) { // on the way down
  if (p.g < 1e-6) return p.vy < 0 ? (h - p.y0) / p.vy : null;
  const q = p.vy * p.vy - 2 * p.g * (h - p.y0);
  return q < 0 ? null : (p.vy + Math.sqrt(q)) / p.g;
}
const at = (p, t) => ({ x: p.x0 + p.vx * t, y: p.y0 + p.vy * t - (p.g * t * t) / 2, z: p.z0 + p.vz * t });

// ================================================================ match
// score and serving: go on from another match's score, choose who serves first.
export function createMatch({ seed = 1, firstTo = T.firstTo, playerBot = null, rivalBot = 'normal', score = null, serving = 'player' } = {}) {
  const from = (v) => (Number.isFinite(v) ? clamp(Math.floor(v), 0, firstTo - 1) : 0); // never starts already won
  const rng = makeRng(seed * 7919 + 17);
  const state = {
    phase: 'menu', score: { player: from(score?.player), rival: from(score?.rival) }, serving: serving === 'rival' ? 'rival' : 'player', timeScale: 1, time: 0,
    chars: [], balls: [], play: null, bar: null, save: null, ask: null,
  };
  let events = [];
  let now = 0;              // simulation seconds (slow motion included)
  let acc = 0;
  const emit = (type, data) => events.push({ type, ...data });

  // internal rally state
  let phaseT = 0;           // seconds in this phase
  let serveS = null;        // { team, char, ready, readyAt, stopped, dir, contactAt }
  let play = null;          // the touch being prepared
  let incoming = null;      // { team } a ball is coming to this team and nobody has it yet
  let last = null;          // last character that touched (a block is not a touch)
  let lastTeam = 'player';  // last team to play the ball, blocks included
  let lastPass = null;      // who passed to the current hitter
  let shotSeq = 0, playSeq = 0, ballSeq = 0;
  let lockUntil = { player: -1, rival: -1 };
  let save = null, lateSave = null, slowUntilContact = false;
  // Seconds a side's inputs are late, learned from `at`. Whatever that side must answer gets this much longer:
  // balls fly to it longer and its bar ends earlier, so on its own late screen everything has the normal timing.
  // 0 for bots and for anyone who sends no `at`, so a match without lag is untouched.
  const lead = { player: 0, rival: 0 };
  const saveReadyAt = { player: 0, rival: 0 };
  let shotAt = -1, lastHit = null; // when the ball last changed sides, and the touch that sent it
  let pendingRotate = null;

  for (const team of ['player', 'rival']) {
    for (const k of ROSTER) {
      const pos = START_POS[k.id], s = side(team), b = BASE[pos];
      state.chars.push({
        id: (team === 'player' ? 'p-' : 'r-') + k.id, kind: k.id, team, pos,
        x: b[0] * s, y: 0, z: b[1] * s, yaw: team === 'player' ? Math.PI : 0,
        mode: 'idle', modeSeq: 0, modeDur: 0, frozen: 0, status: 'idle',
        _: { k, vx: 0, vz: 0, gx: b[0] * s, gz: b[1] * s, modeAt: 0, oneShot: false, lock: -1, shove: null, peakAt: -9, run: false },
      });
    }
  }
  const teamOf = { player: state.chars.filter((c) => c.team === 'player'), rival: state.chars.filter((c) => c.team === 'rival') };
  const byId = new Map(state.chars.map((c) => [c.id, c]));
  const mainBall = () => state.balls.find((b) => b.real) || null;

  const bots = { player: null, rival: null };

  // -------------------------------------------------------------- characters
  function setMode(c, mode, dur = 0, oneShot = false) {
    if (!oneShot && c.mode === mode) return;
    c.mode = mode; c.modeSeq++; c.modeDur = dur;
    c._.modeAt = now; c._.oneShot = oneShot;
  }
  const modeBusy = (c) => c._.oneShot && now < c._.modeAt + c.modeDur;

  function basePos(c) { const s = side(c.team), b = BASE[c.pos]; return { x: b[0] * s, z: b[1] * s }; }

  // Where everybody without the ball wants to be. Jobs come from the position (6-6 system).
  function shift() {
    const ball = mainBall();
    const bx = ball ? clamp(ball.x, -4.5, 4.5) : 0;
    for (const team of ['player', 'rival']) {
      const s = side(team);
      const ours = (play && play.team === team) || (incoming && incoming.team === team);
      const theirPlay = play && play.team !== team ? play : null;
      const setter = ours ? chooseSetter(team) : null;
      for (const c of teamOf[team]) {
        const b = basePos(c);
        let x = b.x, z = b.z;
        if (state.phase === 'serve') {
          if (serveS && serveS.char === c) { x = T.serve.x * s; z = T.serve.z * s; }
          else if (serveS && serveS.team !== team) z = (c.pos === 3 ? 1.6 : isFront(c) ? 3.2 : 6.9) * s;
        } else if (state.phase === 'rally') {
          if (play && play.team === team) {                       // we have the ball
            if (play.touch === 1) {
              if (c === setter) { x = T.setSpot.x * s; z = T.setSpot.z * s; }
              else if (isFront(c)) { x = b.x * 1.05; z = 3.5 * s; }  // step back for a run-up
              else { x = b.x * 0.85 + bx * 0.15; z = 5.9 * s; }
            } else {                                              // a pass is in the air
              if (isFront(c)) { x = b.x * 0.95 + bx * 0.08; z = 2.1 * s; }
              else { x = b.x * 0.6 + bx * 0.35; z = 4.6 * s; }     // cover behind the hitter
            }
          } else if (incoming && incoming.team === team) {         // coming at us, nobody on it yet
            z = isFront(c) ? (c === setter ? 1.7 : 2.6) * s : 6.6 * s;
            const l = ball && ball.visible && ball._.path;
            if (l && !ball._.dead) {                              // lean toward it, the pick stays the player's
              const e = at(l, l.D), d = hyp(b.x, z, e.x, e.z);
              if (d < 4.5) { x += (e.x - x) * 0.12; z += (e.z - z) * 0.12; }
            }
          } else if (theirPlay) {                                  // rival is building an attack
            const hx = theirPlay.tx;
            if (isFront(c)) { x = b.x * 0.5 + hx * 0.5; z = 1.15 * s; }
            else { x = b.x * 1.02 + hx * 0.18; z = (c.pos === 6 ? 7.1 : 6.2) * s; }
          } else {                                                 // our ball is on its way over: back to base
            x = b.x + bx * 0.1;
          }
        }
        if (state.phase === 'rally') {                             // light feet: nobody stands like a post
          const f = now * 2.6 + c.pos * 1.9 + (s > 0 ? 0 : 1);
          x += Math.sin(f) * T.sway; z += Math.cos(f * 0.8) * T.sway;
        }
        c._.gx = x; c._.gz = z;
      }
      // Split: one free teammate drifts toward the ball nobody took.
      if (play && play.team === team && play.touch === 1 && state.balls.length > 1) {
        const o = state.balls.find((b) => b !== play.ball && !b._.dead);
        if (o) {
          const e = at(o._.path, o._.path.D);
          const free = teamOf[team].filter((c) => c !== play.char && !c.frozen).sort((a, b) => hyp(a.x, a.z, e.x, e.z) - hyp(b.x, b.z, e.x, e.z))[0];
          if (free) { free._.gx = free.x + (e.x - free.x) * 0.5; free._.gz = free.z + (e.z - free.z) * 0.5; }
        }
      }
    }
    // the character on the ball
    if (play && !play.done) {
      const c = play.char, s = side(c.team), spot = standSpot(play);
      let gz = spot.z;
      if (play.touch > 1 && play.runUp) {
        const left = contactAt(play) - now, need = T.runUp / (c._.k.speed * T.dash) + 0.18;
        if (left > need) gz = spot.z + T.runUp * s;
      }
      c._.gx = spot.x; c._.gz = gz;
    }
  }

  function standSpot(p) {
    const t = contactAt(p) - p.ball._.t0;
    const pt = at(p.ball._.path, t), s = side(p.team);
    const f = p.dive ? T.front.dive : p.touch === 1 ? T.front.dig : p.queued === 'attack' ? T.front.spike : T.front.set;
    return { x: pt.x, z: pt.z + f * s };
  }

  function moveChars(dt) {
    shift();
    for (const c of state.chars) {
      const m = c._;
      // jumps
      c.y = 0;
      if (m.oneShot && T.jump[c.mode]) {
        const u = (now - m.modeAt) / c.modeDur;
        if (u < 0.8) c.y = Math.max(0, T.jump[c.mode] * (1 - ((u - 0.4) / 0.4) ** 2));
      }
      if (m.shove) {
        const u = clamp((now - m.shove.t0) / m.shove.dur, 0, 1), e = 1 - (1 - u) * (1 - u);
        c.x = m.shove.x0 + (m.shove.x1 - m.shove.x0) * e;
        c.z = m.shove.z0 + (m.shove.z1 - m.shove.z0) * e;
        m.vx = m.vz = 0;
        if (u >= 1) m.shove = null;
        continue;
      }
      const onBall = play && play.char === c && !play.done;
      const serving = serveS && serveS.char === c && serveS.ready;
      if (c.frozen || serving || (now < m.lock && !onBall)) { m.vx = m.vz = 0; face(c, dt); continue; }
      const dx = m.gx - c.x, dz = m.gz - c.z, d = len(dx, dz);
      let vmax = m.k.speed * T.walk;
      if (state.phase === 'serve') vmax = Math.max(m.k.speed, T.between);
      if (state.phase === 'point' || state.phase === 'end') vmax = 0;
      if (onBall) {
        vmax = play.dive ? Math.max(play.diveSpeed, 1) : m.k.speed * T.dash * play.rush;
        const st = Math.min(d, vmax * dt);
        m.vx = d > 1e-6 ? (dx / d) * (st / dt) : 0; m.vz = d > 1e-6 ? (dz / d) * (st / dt) : 0;
      } else {
        const want = Math.min(vmax, d * 5), wx = d > 1e-6 ? (dx / d) * want : 0, wz = d > 1e-6 ? (dz / d) * want : 0;
        const ax = wx - m.vx, az = wz - m.vz, a = len(ax, az), lim = T.accel * dt;
        const f = a > lim ? lim / a : 1;
        m.vx += ax * f; m.vz += az * f;
      }
      c.x += m.vx * dt; c.z += m.vz * dt;
      face(c, dt);
    }
    // teammates do not stand inside each other
    for (const team of ['player', 'rival']) {
      const list = teamOf[team];
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j], d = hyp(a.x, a.z, b.x, b.z);
        if (d > 0.85 || d < 1e-4) continue;
        const push = (0.85 - d) * Math.min(1, dt * 8), ux = (a.x - b.x) / d, uz = (a.z - b.z) / d;
        const held = (c) => c.frozen || (play && play.char === c) || now < c._.lock;
        if (!held(a)) { a.x += ux * push; a.z += uz * push; }
        if (!held(b)) { b.x -= ux * push; b.z -= uz * push; }
      }
      const s = side(team);
      for (const c of list) {
        c.z = s * clamp(c.z * s, 0.5, 10.6); c.x = clamp(c.x, -6, 6);
        if (modeBusy(c)) continue;
        const v = len(c._.vx, c._.vz);
        if (now - c._.modeAt > T.modeHold) c._.run = c._.run ? v > 0.35 : v > 0.9; // no flicker between run and ready
        if (c.frozen) setMode(c, 'frozen');
        else if (serveS && serveS.char === c && serveS.ready && serveS.contactAt == null) setMode(c, 'serveHold');
        else if (state.phase === 'point' || state.phase === 'end') { /* cheer or sad, set once */ }
        else if (c._.run) setMode(c, 'run');
        else setMode(c, state.phase === 'rally' || state.phase === 'serve' ? 'ready' : 'idle');
      }
    }
  }

  function face(c, dt) {
    const v = len(c._.vx, c._.vz);
    let yaw = c.yaw;
    const ball = mainBall();
    if (serveS && serveS.char === c && serveS.ready) yaw = c.team === 'player' ? Math.PI : 0;
    else if (v > 1.2 && !modeBusy(c)) yaw = Math.atan2(c._.vx, c._.vz);
    else if (c.mode === 'spike' || c.mode === 'block' || state.phase === 'point' || state.phase === 'end') yaw = c.team === 'player' ? Math.PI : 0;
    else if (ball && hyp(ball.x, ball.z, c.x, c.z) > 0.3) yaw = Math.atan2(ball.x - c.x, ball.z - c.z);
    let d = (yaw - c.yaw) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2;
    c.yaw += d * Math.min(1, dt * 12);
  }

  // -------------------------------------------------------------- reach
  // Seconds character c needs to be able to play ball b, and the seconds left until it must be played.
  function slack(c, b) {
    if (!b || !b._.path || b._.dead || c.frozen || b._.lost) return -9;
    const tc = timeAtHeight(b._.path, T.h.dig);
    if (tc == null) return -9;
    const p = at(b._.path, tc), s = side(c.team);
    const d = Math.max(0, hyp(c.x, c.z, p.x, p.z + T.front.dig * s) - c._.k.reach);
    const held = Math.max(0, c._.lock - now, c._.shove ? c._.shove.t0 + c._.shove.dur - now : 0);
    return b._.t0 + tc - now - held - d / (c._.k.speed * T.dash) - T.reachMargin;
  }
  const isIn = (x, z) => Math.abs(x) <= T.halfW + T.lineIn && Math.abs(z) <= T.halfL + T.lineIn;

  // -------------------------------------------------------------- balls
  function newBall(style = 'plain') {
    const b = {
      id: 'b' + ++ballSeq, x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, style, visible: true, real: true, landing: null,
      _: { path: null, t0: 0, dead: false, free: false, cross: false, hide: null, popAt: null, power: null, freeze: 0, netEnd: null, checkedNet: true, lead: 0, bounces: 0 },
    };
    state.balls.push(b);
    return b;
  }
  function fly(b, path, extra) {
    Object.assign(b._, { path, t0: now, dead: false, free: false, cross: false, hide: null, popAt: null, power: null, freeze: 0, netEnd: null, checkedNet: true, lead: 0, pierce: 1, lost: false, serve: false, clip: false, net: false }, extra); // nothing carries over from the last flight
    b.visible = true; b.style = extra && extra.style ? extra.style : 'plain';
    place(b);
  }
  function place(b) {
    const p = b._.path, t = now - b._.t0, q = at(p, t);
    b.x = q.x; b.y = q.y; b.z = q.z;
    b.vx = p.vx; b.vy = p.vy - p.g * t; b.vz = p.vz;
    const u = clamp(t / p.D, 0, 1);
    if (b._.hide) b.visible = !(u >= b._.hide[0] && u < b._.hide[1]);
    if (b._.cross && b.visible && b._.netEnd == null) { const e = at(p, p.D); b.landing = { x: e.x, z: e.z, u }; }
    else b.landing = null;
  }

  function updateBalls(dt) {
    for (const b of [...state.balls]) {
      const m = b._;
      if (m.free) {                                       // after the point: bounce and roll
        b.vy -= T.g * dt;
        b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
        if (Math.abs(b.z) < T.ballR && b.y < T.netTop && Math.abs(b.x) < T.halfW + 0.3 && b.vz * b.z < 0) b.vz *= -0.3;
        if (b.y < T.ballR) {
          b.y = T.ballR;
          if (b.vy < -1.2) { b.vy *= -0.52; b.vx *= 0.75; b.vz *= 0.75; emit('bounce', { x: b.x, y: 0, z: b.z }); }
          else { b.vy = 0; const f = Math.exp(-1.1 * dt); b.vx *= f; b.vz *= f; }
        }
        b.landing = null;
        continue;
      }
      if (!m.path) { b.landing = null; continue; }         // held by the server
      const prevZ = b.z;
      place(b);
      const t = now - m.t0;
      if (!m.checkedNet && prevZ * b.z <= 0 && prevZ !== 0) { m.checkedNet = true; if (checkBlock(b)) continue; }
      if (m.netEnd != null && t >= m.netEnd) { hitNet(b); continue; }
      if (m.popAt != null && t >= m.popAt * m.path.D) { m.popAt = null; popFake(b); continue; }
      if (t >= m.path.D && !(play && play.ball === b && contactAt(play) <= now)) landBall(b);
      if (state.phase !== 'rally') break;
    }
  }

  function popFake(b) {
    emit('pop', { x: b.x, y: b.y, z: b.z });
    state.balls.splice(state.balls.indexOf(b), 1);
    shotSeq++;
    if (play && play.ball === b) { const t = play.team; play = null; incoming = { team: t }; }
  }
  function dropFakes() { for (const b of state.balls.filter((x) => !x.real)) { emit('pop', { x: b.x, y: b.y, z: b.z }); state.balls.splice(state.balls.indexOf(b), 1); } }

  function hitNet(b) {
    const s = side(lastTeam), m = b._;
    emit('net', { x: b.x, y: b.y, z: b.z });
    if (m.clip) {                                          // touches the tape and drops over
      const to = { x: clamp(b.x + rng.n() * 0.5, -4, 4), y: T.ballR, z: -s * rng.range(1.6, 3) };
      const L = lead[other(lastTeam)];
      fly(b, pathTo(b, to, 1.15 + L, T.g), { cross: true, power: 'red', style: 'plain', lead: L });
      shotSeq++;
      if (play) { play = null; } incoming = { team: other(lastTeam) };
      return;
    }
    const to = { x: b.x + rng.n() * 0.2, y: T.ballR, z: s * rng.range(0.45, 0.8) };
    fly(b, pathTo({ x: b.x, y: b.y, z: s * 0.3 }, to, 0.62, T.g), { dead: true, net: true });
    play = null; incoming = null;
  }

  function landBall(b) {
    if (!b.real) return popFake(b);
    const e = at(b._.path, b._.path.D);
    b.x = e.x; b.z = e.z; b.y = T.ballR;
    const landTeam = b.z > 0 ? 'player' : 'rival', inside = isIn(b.x, b.z);
    const net = b._.net;
    emit('land', { x: b.x, z: b.z, team: landTeam });
    emit('bounce', { x: b.x, y: 0, z: b.z });
    dropFakes();
    b._.free = true; b.vy = Math.abs(b.vy) * 0.5; b.vx *= 0.6; b.vz *= 0.6; b.visible = true; b.landing = null;
    const winner = inside ? other(landTeam) : other(lastTeam);
    point(winner, net ? 'net' : inside ? 'land' : 'out');
  }

  // -------------------------------------------------------------- touches
  function contactAt(p) { // simulation time of the contact as things stand now
    const path = p.ball._.path, t0 = p.ball._.t0;
    if (p.dive) return t0 + path.D - 0.004; // the ball centre is never below its radius, so this is floor level
    if (p.touch === 1) return t0 + (timeAtHeight(path, T.h.dig) ?? path.D);
    const tSet = t0 + (timeAtHeight(path, T.h.set) ?? path.D), tHit = t0 + (timeAtHeight(path, T.h.spike) ?? tSet - t0);
    if (p.queued !== 'attack') return tSet;
    return Math.min(tSet, Math.max(tHit, p.swipeAt + 0.1));
  }
  const barEnd = (p) => {
    const path = p.ball._.path, t0 = p.ball._.t0;
    return t0 + (timeAtHeight(path, p.touch === 1 ? T.h.dig : T.h.spike) ?? path.D);
  };

  function chooseSetter(team) {
    const s = side(team), busy = play && play.team === team ? play.char : null;
    let best = null, bs = 1e9;
    for (const c of teamOf[team]) {
      if (!isFront(c) || c.frozen || c === busy) continue;
      const v = hyp(c.x, c.z, T.setSpot.x * s, T.setSpot.z * s) + (c.pos === 3 ? 0 : c.pos === 2 ? 0.3 : 0.8);
      if (v < bs) { bs = v; best = c; }
    }
    return best;
  }
  function comboOf(a, b) {
    if (!a || !b || a.team !== b.team) return null;
    for (const id in T.combo) { const k = T.combo[id].kinds; if (k.includes(a.kind) && k.includes(b.kind) && a.kind !== b.kind) return id; }
    return null;
  }
  function suggest(p) {
    const team = p.team;
    if (p.touch >= 3) return null;
    if (p.touch === 1) { const st = chooseSetter(team); if (st) return st; }
    let best = null, bv = -1e9;
    for (const c of teamOf[team]) {
      if (c === p.char || c.frozen) continue;
      let v = isFront(c) ? 2 : 0;
      if (p.touch === 2) {
        if (comboOf(p.char, c)) v += 0.5;
        const near = teamOf[other(team)].filter(isFront).reduce((m, o) => Math.min(m, Math.abs(o.x - spotFor(c, 2).x)), 9);
        v += Math.min(near, 2) * 0.6;                     // away from the block
      }
      v -= hyp(c.x, c.z, spotFor(c, p.touch).x, spotFor(c, p.touch).z) * 0.15;
      v += rng() * 0.8;
      if (v > bv) { bv = v; best = c; }
    }
    return best;
  }
  function spotFor(c, fromTouch) {
    const s = side(c.team), b = BASE[c.pos];
    if (fromTouch === 1 && c === chooseSetter(c.team)) return { x: T.setSpot.x * s, z: T.setSpot.z * s };
    return isFront(c) ? { x: b[0] * s, z: T.hitSpotZ * s } : { x: b[0] * 0.8 * s, z: T.backSpotZ * s };
  }

  function newPlay(team, c, touch, ball, extra) {
    play = { team, char: c, touch, ball, seq: ++playSeq, startAt: now, queued: null, target: null, dir: null, swipeAt: 0, rush: 1, stopped: null, anim: null, dive: false, runUp: false, done: false, ...extra };
    incoming = null;
    const p = at(ball._.path, contactAt(play) - ball._.t0);
    play.tx = p.x; play.tz = p.z;
    play.suggest = suggest(play);
    const end = barEnd(play) - ball._.lead, dur = Math.min(T.bar.attackTime, Math.max(0.2, end - now));
    const w = T.bar.attackGreen[touch] + (outOfPosition(other(team)) ? T.bar.openBonus : 0);
    const g = [T.bar.attackMid - w / 2, T.bar.attackMid + w / 2];
    play.bar = { end, dur, green: g, white: [Math.max(0, g[0] - T.bar.white), Math.min(1, g[1] + T.bar.white)] };
    return play;
  }
  function outOfPosition(team) {
    let sum = 0;
    for (const c of teamOf[team]) {
      if (c.frozen) return true;
      const s = side(team), b = BASE[c.pos];
      sum += hyp(c.x, c.z, b[0] * s, b[1] * s);
    }
    return sum / 6 > T.openDist;
  }
  const markerOf = (p, t = now) => clamp(1 - (p.bar.end - t) / p.bar.dur, 0, 1);
  function readBar(m, green, white) {
    const power = m >= green[0] && m <= green[1] ? 'green' : m >= white[0] && m <= white[1] ? 'white' : 'red';
    return { power, timing: power === 'green' ? 'perfect' : m < green[0] ? 'early' : 'late' };
  }

  function prepareContact() {                               // start the one-shot so that 40 % falls on the contact
    if (!play || play.done) return;
    const p = play, left = contactAt(p) - now;
    const mode = p.dive ? 'dive' : p.touch === 1 ? 'dig' : p.queued === 'attack' ? 'spike' : 'set';
    if (p.anim !== mode && left <= T.dur[mode] * 0.4) { p.anim = mode; setMode(p.char, mode, Math.max(left, 0.06) / 0.4, true); }
  }

  function doContact() {
    const p = play, c = p.char, b = p.ball, team = p.team, m = b._, tc = contactAt(p);
    const q = at(m.path, tc - m.t0);
    const got = { power: m.power, freeze: m.freeze, pierce: m.pierce };
    if (!b.real) { popFake(b); return; }
    dropFakes();
    b.x = q.x; b.y = q.y; b.z = q.z;
    last = c; lastTeam = team;
    for (const f of teamOf[team]) if (f.frozen && f !== c) f.frozen--;
    c._.lock = now + Math.max(0.12, c.modeDur * 0.45);
    slowUntilContact = false;
    play = null;
    lastHit = { team, touch: p.touch, tx: p.tx, startAt: p.startAt };
    if (p.queued === 'attack') attack(c, p, q);
    else if (p.touch >= 3) softOver(c, p, q);
    else pass(c, p, q, got);
    if (p.touch === 1 && got.freeze) { c.frozen = got.freeze; c._.oneShot = false; setMode(c, 'frozen'); emit('freeze', { charId: c.id }); }
  }

  function pass(c, p, q, got) {
    const team = p.team, s = side(team), b = p.ball;
    let tgt = p.target && !p.target.frozen ? p.target : p.suggest && !p.suggest.frozen ? p.suggest : suggest(p);
    if (!tgt) return softOver(c, p, q);                     // nobody free to pass to
    const dur = (p.dive ? T.save.pop : T.passTime[p.touch]) + lead[team];
    const spot = spotFor(tgt, p.touch);
    const sc = p.touch === 1 ? (p.dive ? 0.5 : T.passScatter[got.power || 'soft'] * (2 - got.pierce)) : 0.12;
    spot.x = clamp(spot.x + rng.n() * sc, -4.1, 4.1);
    spot.z = s * clamp(spot.z * s + Math.abs(rng.n()) * sc, 1, 7.5);
    const setting = p.touch === 1 && tgt === chooseSetter(team);
    const far = hyp(tgt.x, tgt.z, spot.x, spot.z), hold = Math.max(0, tgt._.lock - now);
    const can = tgt._.k.speed * T.dash * Math.max(0.1, dur - hold - 0.3);
    if (far > can) { const f = can / far; spot.x = tgt.x + (spot.x - tgt.x) * f; spot.z = tgt.z + (spot.z - tgt.z) * f; }
    emit('contact', { team, charId: c.id, kind: p.dive ? 'dive' : p.touch === 1 ? 'dig' : 'set', x: q.x, y: q.y, z: q.z, power: null, timing: null, style: 'plain', touch: p.touch });
    fly(b, pathTo(q, { x: spot.x, y: T.h.set, z: spot.z }, dur, T.g), { lead: lead[team] });
    lastPass = c;
    const room = hyp(tgt.x, tgt.z, spot.x, spot.z + T.runUp * s) / (tgt._.k.speed * T.dash) + T.runUp / (tgt._.k.speed * T.dash) + 0.2;
    newPlay(team, tgt, p.touch + 1, b, { runUp: !setting && room < dur - hold });
  }

  // Where a swipe would land without scatter: along the direction, as deep as the power allows, inside the lines.
  function aimSpot(team, from, dir, depth) {
    const s = side(team), dz = Math.max(Math.abs(dir.z), 0.05), run = Math.abs(from.z), X = T.halfW - T.sideIn;
    let k = dir.x / dz;
    k = clamp(k, (-X - from.x) / (run + T.minDepth), (X - from.x) / (run + T.minDepth));
    let d = depth;
    const x = from.x + k * (run + d);
    if (Math.abs(x) > X) d = clamp((Math.sign(x) * X - from.x) / k - run, T.minDepth, depth);
    return { x: from.x + k * (run + d), z: -s * d };
  }

  function launch(b, team, from, spot, fl, netSd, sd, extra, opt = {}) {
    const s = side(team);
    const x = spot.x + rng.n() * sd, depth = Math.max(0.9, Math.abs(spot.z) + rng.n() * sd * 1.15);
    const to = { x, y: T.ballR, z: -s * depth };
    const dist = hyp(from.x, from.z, to.x, to.z);
    const L = lead[other(team)];
    let D = fl * clamp(0.55 + 0.45 * (dist / 9), 0.75, 1.5) + L;
    const un = Math.abs(from.z) / (Math.abs(from.z) + depth);
    const margin = T.netMargin + rng.n() * netSd;
    if (margin < T.clip) {                                   // too low: into the net, or just over the tape
      const clip = margin >= 0;
      const nx = from.x + (to.x - from.x) * un;
      const y = clip ? T.netTop + 0.12 : clamp(T.netTop + margin * 2, 1.5, T.netTop - 0.1);
      const tn = Math.max(0.12, D * un), path = pathTo(from, { x: nx, y, z: s * 0.05 }, tn, T.g);
      fly(b, path, { ...extra, style: 'plain', hide: null, popAt: null, freeze: 0, netEnd: tn, clip, cross: true });
      return { ok: false, to };
    }
    const lin = from.y + (to.y - from.y) * un, need = T.netTop + T.ballR + margin - lin;
    let g = Math.max(opt.g ?? T.driveG, (2 * need) / (D * D * un * (1 - un)));
    if (g > T.maxG) { g = T.maxG; D = Math.sqrt((2 * need) / (g * un * (1 - un))); } // deep to just past the net: slower, not a plunge
    if (opt.apex) g = Math.max(g, gForApex(from.y, opt.apex, D));
    fly(b, pathTo(from, to, D, g), { ...extra, cross: true, checkedNet: false, lead: L });
    return { ok: true, to, D };
  }
  function gForApex(y0, apex, D) { // up to apex and down to the ball radius in D seconds
    return ((Math.sqrt(2 * (apex - y0)) + Math.sqrt(2 * (apex - T.ballR))) / D) ** 2;
  }

  function attack(c, p, q) {
    const team = p.team, b = p.ball, rd = readBar(p.stopped, p.bar.green, p.bar.white);
    if (isTutor(team)) {                                    // slow, plain, no power
      tutorShot(b, team, q, 'spike');
      emit('contact', { team, charId: c.id, kind: 'attack', x: q.x, y: q.y, z: q.z, power: 'white', timing: null, style: 'plain', touch: p.touch });
      return crossing(team);
    }
    const passer = p.touch > 1 ? lastPass : null, combo = comboOf(passer, c);
    const pw = combo ? T.combo[combo] : T.power[c.kind];
    const spot = aimSpot(team, q, p.dir, T.depth[rd.power]);
    const sd = T.scatter[rd.power] * (pw.scatter ?? 1) * (p.touch === 1 ? 1.1 : 1);
    const r = launch(b, team, q, spot, T.fly[rd.power] * pw.fly * T.touchFly[p.touch], T.netSd[rd.power] * (pw.scatter ?? 1), sd, {
      style: pw.style, power: rd.power, hide: pw.hide || null, freeze: pw.freeze || 0, pierce: pw.pierce ?? 1,
    }, { apex: pw.apex });
    emit('contact', { team, charId: c.id, kind: 'attack', x: q.x, y: q.y, z: q.z, power: rd.power, timing: rd.timing, style: b.style, touch: p.touch });
    crossing(team);
    if (!r.ok) return;                                      // powers only fire on a ball that gets over
    if (combo) emit('combo', { id: combo, name: pw.name, team, charIds: [passer.id, c.id] });
    emit('power', { kindId: c.kind, team, style: pw.style });
    if (pw.shove) quake(r.to, pw.shove, team);
    if (pw.split) split(b, team, q, r, pw);
  }
  function split(b, team, q, r, pw) {
    const X = T.halfW - T.sideIn, s = side(team);
    let best = null;
    for (let i = 0; i < 24; i++) {
      const x = rng.range(-X, X), d = rng.range(3, 7.6), gap = hyp(x, d, r.to.x, Math.abs(r.to.z));
      if (gap >= pw.split && gap < 6) { best = { x, d }; break; }
    }
    if (!best) best = { x: -Math.sign(r.to.x || 1) * 3, d: clamp(Math.abs(r.to.z), 3, 7) };
    const f = newBall(b.style);
    f.real = false;
    const un = Math.abs(q.z) / (Math.abs(q.z) + best.d), lin = q.y + (T.ballR - q.y) * un;
    const g = Math.max(T.driveG, (2 * (T.netTop + T.ballR + T.netMargin - lin)) / (r.D * r.D * un * (1 - un)));
    fly(f, pathTo(q, { x: best.x, y: T.ballR, z: -s * best.d }, r.D, g), { style: b.style, cross: true, checkedNet: false, power: b._.power, hide: b._.hide, popAt: pw.pop, lead: b._.lead });
    if (rng() < 0.5) state.balls.reverse();                  // order says nothing about which one is real
  }
  function quake(to, radius, team) {
    emit('quake', { x: to.x, z: to.z, radius, team });
    const def = other(team), s = side(def);
    for (const c of teamOf[def]) {
      const d = hyp(c.x, c.z, to.x, to.z);
      if (d >= radius || c.frozen) continue;
      const a = d > 0.05 ? Math.atan2(c.x - to.x, c.z - to.z) : rng.range(0, 6.28);
      c._.shove = {
        dur: T.shoveTime, t0: now, x0: c.x, z0: c.z,
        x1: clamp(to.x + Math.sin(a) * radius, -5, 5), z1: s * clamp((to.z + Math.cos(a) * radius) * s, 0.7, 10),
      };
    }
  }
  // ---- the tutorial's rival. spike stays on until turned off; to and save are for its next ball over the net.
  const want = { spike: false, to: null, save: false };
  const isTutor = (team) => !!(bots[team] && bots[team].level.tutor);
  function tutorShot(b, team, q, kind) {
    const s = side(team), foes = teamOf[other(team)], easy = foes.filter((c) => !c.frozen && c !== last);
    const home = (c) => { const h = basePos(c); return { x: h.x * 0.95, z: -s * (isFront(c) ? 3 : 6.3) }; }; // where they stand to receive
    let spot = null, save = false;
    if (want.save) {                                        // the widest gap that still has somebody close enough to dive
      let bv = -1;
      for (let x = -3.6; x <= 3.6; x += 0.4) for (let d = 2.4; d <= 8; d += 0.4) {
        const v = foes.reduce((m, c) => Math.min(m, hyp(c.x, c.z, x, -s * d), hyp(home(c).x, home(c).z, x, -s * d)), 9);
        if (v > bv && v < T.save.range - 0.5) { bv = v; spot = { x, z: -s * d }; }
      }
      save = true;
    } else {
      const c = foes.find((f) => f.id === want.to) || easy[Math.floor(rng() * easy.length)] || foes[0];
      spot = kind === 'spike' && want.to !== c.id ? { x: clamp(q.x, -3.6, 3.6), z: -s * 6.2 } : home(c); // a spike goes straight on, into the hands of a blocker
    }
    const D = (save ? T.tutor.save : T.tutor[kind]) + lead[other(team)], to = { x: spot.x, y: T.ballR, z: spot.z };
    const un = Math.abs(q.z) / (Math.abs(q.z) + Math.abs(to.z)), lin = q.y + (to.y - q.y) * un;
    const g = Math.max(kind === 'spike' ? 2 : 6.5, (2 * (T.netTop + T.ballR + T.tutor.margin - lin)) / (D * D * un * (1 - un)));
    fly(b, pathTo(q, to, D, g), { cross: true, checkedNet: false, power: kind === 'spike' ? 'white' : 'soft', pierce: T.tutor.pierce, lost: save, serve: kind === 'serve', lead: lead[other(team)] });
    want.to = null; want.save = false;
  }
  function tutor(o = {}) {                                  // true if the rival is a tutor
    if (!isTutor('rival') || !o) return false;
    if ('spike' in o) want.spike = !!o.spike;
    if ('to' in o) want.to = byId.has(o.to) ? o.to : null;
    if ('save' in o) want.save = !!o.save;
    return true;
  }

  function softOver(c, p, q) {
    const team = p.team, b = p.ball, s = side(team);
    if (isTutor(team)) {
      tutorShot(b, team, q, 'soft');
      emit('contact', { team, charId: c.id, kind: 'attack', x: q.x, y: q.y, z: q.z, power: null, timing: null, style: 'plain', touch: p.touch });
      return crossing(team);
    }
    let spot = null, room = -1;                             // a free place: whoever only taps still plays sensibly
    for (let i = 0; i < 4; i++) {
      const o = { x: rng.range(-3.2, 3.2), z: -s * rng.range(T.depth.soft - 1.5, T.depth.soft + 1.5) };
      const near = teamOf[other(team)].reduce((m, f) => Math.min(m, hyp(f.x, f.z, o.x, o.z)), 99);
      if (near > room) { room = near; spot = o; }
    }
    launch(b, team, q, spot, T.fly.soft, T.netSd.soft, T.scatter.soft, { style: 'plain', power: 'soft' }, { g: T.g });
    emit('contact', { team, charId: c.id, kind: 'attack', x: q.x, y: q.y, z: q.z, power: null, timing: null, style: 'plain', touch: p.touch });
    crossing(team);
  }
  function crossing(team) { shotSeq++; shotAt = now; play = null; lastPass = null; incoming = { team: other(team) }; }

  // -------------------------------------------------------------- block
  function checkBlock(b) {
    const def = other(lastTeam);
    if (b.y > T.block.top || b._.power === 'soft' || b._.serve) return false;
    let best = null;
    for (const c of teamOf[def]) {
      const off = Math.abs(now - c._.peakAt), dx = Math.abs(c.x - b.x);
      if (off > T.block.slow || dx > T.block.side) continue;
      if (!best || off < best.off) best = { c, off, dx };
    }
    if (!best) return false;
    const hard = (b._.power === 'green' ? T.block.greenHard : 1) * b._.pierce;
    const stuff = best.off <= T.block.stuff * hard && best.dx < T.block.side * 0.75;
    emit('contact', { team: def, charId: best.c.id, kind: 'block', x: b.x, y: b.y, z: b.z, power: null, timing: stuff ? 'perfect' : now < best.c._.peakAt ? 'late' : 'early', style: 'plain', touch: 0 });
    if (!b.real) { popFake(b); return true; }
    dropFakes();
    lastTeam = def; lastPass = null; play = null; shotSeq++; shotAt = now;
    const s = side(def);
    if (stuff) {
      const to = { x: clamp(b.x + rng.n() * 0.9, -4.8, 4.8), y: T.ballR, z: -s * rng.range(1.4, 3.8) };
      fly(b, pathTo({ x: b.x, y: b.y, z: -s * 0.1 }, to, T.block.stuffTime + lead[other(def)], T.g), { cross: true, power: 'white', lead: lead[other(def)] });
      incoming = { team: other(def) };
    } else {
      const to = { x: clamp(b.x + rng.n() * 1.1, -4.9, 4.9), y: T.ballR, z: s * rng.range(3, 6.6) };
      fly(b, pathTo({ x: b.x, y: b.y, z: s * 0.1 }, to, T.block.slowTime + lead[def], T.g), { cross: true, power: 'soft', lead: lead[def] });
      last = null;                                          // the blocker may play it next
      incoming = { team: def };
    }
    return true;
  }
  function canBlock(team) { return state.phase === 'rally' && play && play.team !== team && play.touch >= 2; }
  // at = when the player tapped, as they saw it: the hands are judged from then, the jump is drawn from now
  function jumpBlock(c, hx, at) {
    const one = (k, x) => {
      setMode(k, 'block', at === now ? T.dur.block : Math.max(0.3, T.dur.block - (now - at) / 0.4), true);
      k._.peakAt = at + T.dur.block * 0.4;
      k._.lock = at + T.dur.block * 0.85;
      k._.vx = k._.vz = 0;
      const x1 = k.x + clamp(x - k.x, -T.block.slide, T.block.slide) * 0.6, z1 = side(k.team) * 0.85; // lines up while going up
      k._.shove = { t0: now, x0: k.x, z0: k.z, x1, z1, dur: at === now ? T.shoveTime : Math.max(hyp(k.x, k.z, x1, z1) / 9, Math.min(T.shoveTime, k._.peakAt - now)) };
    };
    one(c, hx);
    const mate = teamOf[c.team].filter((k) => k !== c && isFront(k) && !k.frozen && now >= k._.lock && Math.abs(k.x - c.x) < T.block.join)
      .sort((a, b) => Math.abs(a.x - c.x) - Math.abs(b.x - c.x))[0];
    if (mate) one(mate, c.x + Math.sign(mate.x - c.x || 1) * T.block.gap);
  }

  // -------------------------------------------------------------- serve
  function beginServe() {
    state.phase = 'serve'; phaseT = 0;
    play = null; incoming = null; last = null; lastPass = null; save = null; lateSave = null; slowUntilContact = false;
    for (const c of state.chars) { c.frozen = 0; c._.lock = -1; c._.oneShot = false; c._.shove = null; }
    if (pendingRotate) {
      for (const c of teamOf[pendingRotate]) c.pos = ROTATE[c.pos];
      emit('rotate', { team: pendingRotate });
      pendingRotate = null;
    }
    const team = state.serving, char = teamOf[team].find((c) => c.pos === 1);
    serveS = { team, char, ready: false, readyAt: 0, stopped: null, dir: null, contactAt: null };
    state.balls.length = 0;
    const b = newBall();
    holdBall(b);
  }
  function holdBall(b) {
    const c = serveS.char, s = side(c.team);
    b.x = c.x + 0.25 * s; b.y = 1.1; b.z = c.z - 0.35 * s; b.vx = b.vy = b.vz = 0;
  }
  function updateServe() {
    const S = serveS, b = mainBall(), s = side(S.team), c = S.char;
    if (!S.ready) {
      holdBall(b);
      if (phaseT > T.serve.minWait && hyp(c.x, c.z, T.serve.x * s, T.serve.z * s) < 0.12) {
        S.ready = true; S.readyAt = now; emit('serveReady', { team: S.team, charId: c.id });
      }
      return;
    }
    if (S.contactAt == null) {
      holdBall(b);
      if (now - S.readyAt > T.serve.auto) doSwipe(S.team, { x: -0.3 * s, z: -s }, 0.3); // the eight second rule: a plain serve by itself
      return;
    }
    const to = { x: c.x, y: T.h.serve, z: T.serve.contactZ * s };
    const u = clamp(1 - (S.contactAt - now) / S.toss, 0, 1);
    b.x = S.from.x + (to.x - S.from.x) * u; b.z = S.from.z + (to.z - S.from.z) * u;
    b.y = S.from.y + (to.y - S.from.y) * u + 2.2 * u * (1 - u);
    b.vy = (to.y - S.from.y) / S.toss + 2.2 * (1 - 2 * u) / S.toss;
    if (now < S.contactAt) return;
    const rd = readBar(S.stopped, SERVE_GREEN, SERVE_WHITE);
    const spot = aimSpot(S.team, to, S.dir, T.serveDepth[rd.power]);
    c._.lock = now + T.dur.serve * 0.4;
    serveS = null;
    state.phase = 'rally'; phaseT = 0;
    last = c; lastTeam = S.team;
    if (isTutor(S.team)) tutorShot(b, S.team, to, 'serve');
    else launch(b, S.team, to, spot, T.serveFly[rd.power] * 0.82, T.serveNetSd[rd.power], T.serveScatter[rd.power], { style: 'plain', power: rd.power === 'green' ? 'white' : 'soft', serve: true });
    emit('contact', { team: S.team, charId: c.id, kind: 'serve', x: to.x, y: to.y, z: to.z, power: rd.power, timing: rd.timing, style: 'plain', touch: 0 });
    crossing(S.team);
  }
  const SERVE_GREEN = [T.bar.serveMid - T.bar.serveGreen / 2, T.bar.serveMid + T.bar.serveGreen / 2];
  const SERVE_WHITE = [SERVE_GREEN[0] - T.bar.serveWhite, SERVE_GREEN[1] + T.bar.serveWhite];
  function serveMarker(t = now) {
    const u = ((Math.max(t, serveS.readyAt) - serveS.readyAt) / T.bar.servePeriod) % 1;
    return u < 0.5 ? u * 2 : 2 - u * 2;
  }

  // -------------------------------------------------------------- points
  function point(team, reason) {
    state.score[team]++;
    emit('point', { team, reason });
    if (state.serving !== team) { pendingRotate = team; state.serving = team; }
    play = null; incoming = null; save = null; lateSave = null; serveS = null; slowUntilContact = false;
    for (const c of state.chars) {
      c.frozen = 0; c._.shove = null; c._.vx = c._.vz = 0;
      c._.oneShot = false;
      setMode(c, c.team === team ? 'cheer' : 'sad');
    }
    phaseT = 0;
    if (state.score[team] >= firstTo) { state.phase = 'end'; emit('matchEnd', { winner: team }); }
    else state.phase = 'point';
  }

  // -------------------------------------------------------------- epic save (people only: a bot rival has none)
  function checkSave() {
    if (save || play || !incoming) return;
    const team = incoming.team;
    const b = mainBall();
    if ((team === 'rival' && bots.rival) || (now < saveReadyAt[team] && !(b && b._.lost))) return;
    if (!b || !b._.path || b._.dead || b._.netEnd != null) return;
    const e = at(b._.path, b._.path.D), left = b._.t0 + b._.path.D - now;
    if (e.z * side(team) <= 0 || !isIn(e.x, e.z) || left > T.save.trigger || left < 0.2) return;
    if (teamOf[team].some((c) => c !== last && slack(c, b) >= 0)) return;
    const c = saver(team, e);
    if (!c) return;
    save = { team, left: T.save.window + lead[team], ball: b };
    saveReadyAt[team] = now + T.save.cooldown;
    emit('saveStart', { team });
  }
  function saver(team, e) {
    return teamOf[team].filter((c) => c !== last && !c.frozen && c.y < 0.1 && hyp(c.x, c.z, e.x, e.z) < T.save.range)
      .sort((a, b) => hyp(a.x, a.z, e.x, e.z) - hyp(b.x, b.z, e.x, e.z))[0] || null;
  }
  function doSave(S) {
    const team = S.team, b = S.ball, e = at(b._.path, b._.path.D), c = saver(team, e);
    const left = b._.t0 + b._.path.D - 0.02 - now;
    if (!c || left < 0.05 || hyp(c.x, c.z, e.x, e.z) / (left - 0.02) > T.lag.dive) return 'idle';
    save = null; lateSave = null; slowUntilContact = true;
    c._.lock = -1;
    newPlay(team, c, 1, b, { dive: true });
    const sp = standSpot(play);
    play.diveSpeed = hyp(c.x, c.z, sp.x, sp.z) / Math.max(0.05, left - 0.02);
    return 'save';
  }

  // -------------------------------------------------------------- input, the same for people and bots
  // seenAt = the state.time the sender was looking at. It decides what they were answering (a tap meant as a block must not
  // become a pick because it arrived after the hit) and where the marker was. Without lag seenAt = now and nothing changes.
  function seen(team, t) {
    if (!Number.isFinite(t)) return now;
    const back = clamp(now - t, 0, T.lag.max);
    lead[team] = lead[team] ? lead[team] + (back - lead[team]) * T.lag.learn : back;
    return now - back;
  }
  function refuse(c, reason) { if (c.team === 'player' || !bots.rival) emit('refused', { team: c.team, charId: c.id, reason }); return reason === 'twice' ? 'far' : reason; }

  function doTap(team, charId, seenAt = now) {
    const c = byId.get(charId);
    if (!c || c.team !== team || state.phase !== 'rally' || save) return 'idle';
    if (incoming && incoming.team === team) {
      if (seenAt < shotAt - 0.002) {                                // they had not seen the hit yet: a block tap, or nothing
        const b = mainBall(), h = lastHit;
        if (!h || h.team === team || h.touch < 2 || seenAt < h.startAt || !isFront(c) || b._.checkedNet) return 'idle';
        if (c.frozen || now < c._.lock || modeBusy(c)) return 'idle';
        jumpBlock(c, h.tx, seenAt);
        return 'block';
      }
      if (now < lockUntil[team]) return refuse(c, 'locked');
      if (c.frozen) return refuse(c, 'frozen');
      if (c === last) return refuse(c, 'twice');
      let best = null, bs = 0;
      for (const b of state.balls) { const v = slack(c, b) - b._.lead + (now - seenAt); if (v >= bs) { bs = v; best = b; } }
      const rush = best ? rushFor(c, best) : 1;
      if (!best || rush > T.lag.rush) { lockUntil[team] = now + T.lockTime; return refuse(c, 'far'); }
      newPlay(team, c, 1, best, { rush });
      c._.lock = -1;
      return 'receive';
    }
    if (play && play.team === team) {
      if (c === play.char || play.touch >= 3 || (play.touch > 1 && seenAt < play.startAt)) return 'idle';
      if (c.frozen) return refuse(c, 'frozen');
      play.queued = 'pass'; play.target = c; play.stopped = null; play.dir = null;
      return 'pass';
    }
    if (canBlock(team) && isFront(c)) {
      if (c.frozen) return refuse(c, 'frozen');
      if (now < c._.lock || modeBusy(c)) return 'idle';
      jumpBlock(c, play.tx, seenAt);
      return 'block';
    }
    return 'idle';
  }

  function rushFor(c, b) {                                  // 1 unless the tap travelled too long for a normal run
    if (slack(c, b) >= 0) return 1;
    const tc = timeAtHeight(b._.path, T.h.dig), p = at(b._.path, tc), left = b._.t0 + tc - now - T.reachMargin;
    const d = Math.max(0, hyp(c.x, c.z, p.x, p.z + T.front.dig * side(c.team)) - c._.k.reach);
    return left < 0.06 || now < c._.lock ? Infinity : Math.max(1, d / (left * c._.k.speed * T.dash));
  }

  function doSwipe(team, dir, forced = null, seenAt = now) {
    const n = dir ? len(dir.x, dir.z) : 0;
    if (!(n > 0 && n < Infinity)) return 'idle';
    const d = { x: dir.x / n, z: dir.z / n };
    if (state.phase === 'serve' && serveS && serveS.team === team && serveS.ready && serveS.contactAt == null) {
      serveS.stopped = forced ?? serveMarker(seenAt); serveS.dir = d;
      serveS.toss = T.dur.serve * 0.4; serveS.contactAt = now + serveS.toss;
      const b = mainBall(); serveS.from = { x: b.x, y: b.y, z: b.z };
      setMode(serveS.char, 'serve', T.dur.serve, true);
      return 'serve';
    }
    if (state.phase !== 'rally') return 'idle';
    if (save) return save.team === team ? doSave(save) : 'idle';
    if (lateSave && lateSave.team === team && seenAt < lateSave.until && !play) return doSave(lateSave); // sent in time, arrived late
    if (play && play.team === team && !play.dive) {
      if (play.touch > 1 && seenAt < play.startAt) return 'idle'; // meant for the touch before
      if (play.stopped == null) { play.stopped = markerOf(play, seenAt); play.swipeAt = now; } // a second swipe only changes the aim
      play.queued = 'attack'; play.dir = d; play.target = null;
      return 'attack';
    }
    return 'idle';
  }

  // -------------------------------------------------------------- public view
  function publishPlay() {                                  // the part bots need on every tick
    state.time = now;
    state.play = playInfo();
  }
  const playInfo = () => (play ? {
      team: play.team, charId: play.char.id, touch: play.touch, contactIn: Math.max(0, contactAt(play) - now),
      suggestId: play.suggest ? play.suggest.id : null, queued: play.queued, targetId: play.target ? play.target.id : null,
  } : null);
  function barOf(team) {
    if (serveS && serveS.team === team && serveS.ready) {
      return { kind: 'serve', charId: serveS.char.id, marker: serveS.stopped ?? serveMarker(), white: SERVE_WHITE, green: SERVE_GREEN, stopped: serveS.stopped != null };
    }
    if (play && play.team === team && !play.dive && (play.stopped != null || play.bar.end - now <= play.bar.dur)) {
      return { kind: 'attack', charId: play.char.id, marker: play.stopped ?? markerOf(play), white: play.bar.white, green: play.bar.green, stopped: play.stopped != null };
    }
    return null;
  }
  function askOf(team) {
    if (save) return save.team === team ? 'save' : null;
    if (serveS) return serveS.team === team && serveS.ready && serveS.contactAt == null ? 'serve' : null;
    if (state.phase !== 'rally') return null;
    if (incoming && incoming.team === team) return 'receive';
    if (play && play.team === team) return 'play';
    return canBlock(team) ? 'block' : null;
  }
  const saveOf = (team) => (save && save.team === team ? { left: save.left } : null);
  function statusOf(c) {
    if (c.frozen) return 'frozen';
    if (serveS && serveS.char === c) return 'serve';
    if (incoming && incoming.team === c.team && state.phase === 'rally') return c !== last && state.balls.some((b) => slack(c, b) >= b._.lead) ? 'go' : 'far';
    if (play && play.char === c) return 'onit';
    if (play && play.team === c.team && (play.target || play.suggest) === c && play.queued !== 'attack') return 'next';
    return canBlock(c.team) && isFront(c) && now >= c._.lock ? 'block' : 'idle';
  }
  function publish() {
    publishPlay();
    state.bar = barOf('player'); state.save = saveOf('player'); state.ask = askOf('player');
    for (const c of state.chars) c.status = statusOf(c);
  }
  // One side's view. What the other side has queued stays hidden: no pass target, no "attack is coming".
  function viewOf(team) {
    const p = playInfo(), status = {};
    if (p && p.team !== team) { p.queued = null; p.targetId = null; p.contactIn = Math.max(0, barEnd(play) - now); }
    for (const c of state.chars) { const st = statusOf(c); status[c.id] = c.team !== team && st === 'next' ? 'idle' : st; }
    return { ask: askOf(team), bar: barOf(team), save: saveOf(team), play: p, status };
  }

  // What a bot may look at. Everything else it knows comes from state, like a person.
  const botView = {
    state, T, side, isFront, comboOf,
    get now() { return now; },
    get shotSeq() { return shotSeq; },
    get playSeq() { return playSeq; },
    get incomingTeam() { return incoming ? incoming.team : null; },
    get lastId() { return last ? last.id : null; },
    get serveReady() { return serveS && serveS.ready && serveS.contactAt == null ? serveS.team : null; },
    get serveMarker() { return serveS && serveS.ready ? serveMarker() : 0; },
    get marker() { return play ? markerOf(play) : 0; },
    get bar() { return play ? play.bar : null; },
    canJump: (c) => canBlock(c.team) && isFront(c) && !c.frozen && now >= c._.lock && !modeBusy(c),
    get wantSpike() { return want.spike; },
    get savingTeam() { return save ? save.team : null; },
    team: (t) => teamOf[t],
    char: (id) => byId.get(id),
    slack,
    goesOut: (b) => { const e = at(b._.path, b._.path.D); return !isIn(e.x, e.z); },
    speedOf: (b) => b._.power,
    isOpen: (team) => outOfPosition(team),
    hitterX: () => (play ? play.tx : 0),
    aimSpot,
    tap: doTap, swipe: doSwipe,
  };
  if (playerBot) bots.player = createBot(playerBot, 'player', makeRng(seed * 104729 + 3));
  if (rivalBot) bots.rival = createBot(rivalBot, 'rival', makeRng(seed * 15485863 + 5));
  let botCount = 0;
  function setBot(team, level) {                            // at any time; what is already queued stays
    if (bots[team] === undefined) return;
    lead[team] = 0;
    bots[team] = level ? createBot(level, team, makeRng(seed * 32452843 + 7 * ++botCount + (team === 'player' ? 0 : 3))) : null;
  }

  // -------------------------------------------------------------- clock
  function tick(h) {
    let scale = 1;
    if (save) scale = T.save.scale; else if (slowUntilContact) scale = T.save.afterScale;
    state.timeScale = scale;
    const dt = h * scale;
    now += dt; phaseT += dt;
    if (save) { save.left -= h; if (save.left <= 0) { lateSave = { ...save, until: now }; save = null; } }
    if (bots.player || bots.rival) {
      publishPlay();
      if (bots.player) bots.player.update(botView, dt);
      if (bots.rival) bots.rival.update(botView, dt);
    }
    if (state.phase === 'serve') updateServe();
    prepareContact();
    moveChars(dt);
    if (state.phase === 'rally') {
      if (play && now >= contactAt(play)) doContact();
      updateBalls(dt);
      if (state.phase === 'rally') checkSave();
    } else if (state.phase === 'point' || state.phase === 'end') {
      updateBalls(dt);
      if (state.phase === 'point' && phaseT >= T.pointPause) beginServe();
    }
  }

  const match = {
    state,
    start() {
      if (state.phase !== 'menu') return;
      emit('matchStart', {});
      beginServe();
      publish();
    },
    step(dt) {
      if (state.phase !== 'menu') {
        acc += Math.min(dt, 0.25);
        while (acc >= T.step - 1e-9) { acc -= T.step; tick(T.step); }
        publish();
      }
      const out = events; events = [];
      return out;
    },
    tap: (charId) => match.tapAs('player', charId),
    swipe: (dir) => match.swipeAs('player', dir),
    view: viewOf,
    tapAs(team, charId, { at: t } = {}) { const r = doTap(team, charId, seen(team, t)); publish(); return r; },
    swipeAs(team, dir, { at: t } = {}) { const r = doSwipe(team, dir, null, seen(team, t)); publish(); return r; },
    setBot,
    tutor,
  };
  publish();
  return match;
}
