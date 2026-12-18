// Spike Squad: the whole match, without DOM or three.js, so it also runs in Node.
// Interface and rules: docs/five-players.md, then docs/controls-v2.md (they win over docs/module-contract.md). Tuning: docs/match-notes.md.
// Five a side in a fixed 2-1-2 shape, nobody rotates, the serving side picks its server, and the match runs at T.pace of real speed.
// One move: drag, see the line, let go. Receiving is automatic; every pass and spike is the person's own; no release = the ball drops.
// Same seed + same inputs at the same steps = same match. Either side can be a person (releaseAs, tapAs) or a bot (setBot).
import { createBot } from './bot.js';

// ---------------------------------------------------------------- tuning
export const T = {
  firstTo: 7,
  step: 1 / 120,            // fixed simulation step, real seconds
  pace: 0.9,                // match seconds per real second: the whole match runs this fast (serve limit and point pause stay real)
  g: 9.8,
  ballR: 0.28,
  netTop: 2.4, halfW: 4.5, halfL: 9,
  lineIn: 0.2,              // a ball this far past a line still touches it
  h: { dig: 0.8, set: 2.15, spike: 2.9, serve: 2.5 },      // contact heights, as in characters.js; a dive meets the ball at the floor
  front: { dig: 0.45, set: 0.25, spike: 0.4, dive: 0.5 }, // the ball is this far in front of the body

  // movement
  dash: 0.9,                // running to a ball: speed x this (with react and walk: sets how long rallies last)
  react: 0.54,              // seconds before the receiver starts to run
  walk: 0.7,                // everybody else: speed x this
  between: 6,               // m/s at least, walking to places between points
  accel: 18, sway: 0.12, modeHold: 0.2,
  reachMargin: 0.04,        // seconds to spare for a ball to count as reachable
  gap: 1.6, gapPush: 4,     // teammates who are not on the ball keep this far apart; m/s at most that it moves them

  // time to choose, the same for both sides
  minReceive: 1.0,          // seconds from a spike or serve to the first touch, at least
  passTime: [0, 1.42, 1.4],  // seconds from a pass on touch 1 / 2 to the next contact at set height
  spot: { front: 1.6, mid: 2.6, back: 4.0 }, // where a chosen teammate takes a pass: metres from the net
  lean: { 1: { front: 2, mid: 2.4, back: 0 }, 2: { front: 2, mid: 0.8, back: 0 } }, // who the choices favour, by touch: the middle sets, the front attacks
  // where players without the ball stand, metres from the net, by role: receiving a serve, covering while we have the ball,
  // defending while they build an attack (front at the net to block, middle in the middle of the court, back deep)
  hold: { serve: { front: 3, mid: 4.8, back: 6.6 }, cover: { front: 3.2, mid: 4.4, back: 5.6 }, defend: { front: 1.15, mid: 4.3, back: 6.6 } },
  runUp: 1.5,

  // spikes: flight seconds for a 9 m flight, by charge (touch 1, 2, 3, perfect set)
  charge: [0, 1.5, 1.3, 1.05, 1.0],
  perfect: { early: 0.7 },  // a release this long before contact on touches 2 and 3 makes a perfect set
  netMargin: 0.36, maxG: 22, driveG: 5,

  serve: { x: 2.6, z: 9.95, contactZ: 9.6, minWait: 0.45, auto: 8 },
  serveFly: { green: 1.45, white: 1.75, red: 2.1 },
  serveDepth: { green: 7.6, white: 6.6, red: 4.2 },
  bar: { period: 1.7, mid: 0.5, green: 0.15, white: 0.19 },

  dur: { dig: 0.5, set: 0.5, spike: 0.75, serve: 0.8, block: 0.8, dive: 0.8, miss: 0.7 }, // one-shot modes, contact at 40 %
  jump: { spike: 0.55, block: 0.55 },
  block: { stuff: 0.13, slow: 0.29, side: 0.9, top: 3.6, join: 2.3, gap: 0.85, slide: 0.7, hard: 0.75, stuffTime: 1.25, slowTime: 2.0, back: 2.6, keep: 4.6, near: 3.6, depth: 1.5 }, // near: a front player farther from the net (a server still running home) cannot block
  save: { trigger: 0.6, cooldown: 90, range: 3.4, pop: 1.9, dive: 14 }, // dive: m/s at most, or the save is too late
  open: { step: 0.9, apart: 2.5, every: 0.1, margin: 0.25 },

  power: {
    ember:   { style: 'fire',  fly: 0.86 },
    glace:   { style: 'ice',   fly: 1.4, apex: 5.6, freeze: 3 },
    mirage:  { style: 'twin',  fly: 1.2, split: 3.2, pop: 0.55 },
    boulder: { style: 'heavy', fly: 1.0, shove: 2.6 },
    wisp:    { style: 'ghost', fly: 1.02, hide: [0.15, 0.6] },
  },
  combo: {
    steam:   { name: 'Steam Blast',   kinds: ['glace', 'ember'],   style: 'steam',   fly: 0.85, freeze: 2 },
    meteor:  { name: 'Meteor',        kinds: ['boulder', 'ember'], style: 'meteor',  fly: 0.87, shove: 2.5 },
    phantom: { name: 'Phantom Twins', kinds: ['mirage', 'wisp'],   style: 'phantom', fly: 1.26, split: 2.9, pop: 0.5, hide: [0.12, 0.36] },
  },
  lag: { max: 0.5, learn: 0.25 },
  // the tutorial's rival: flight seconds of its serve, its spike, and of the ball nobody can reach
  tutor: { serve: 2.1, spike: 1.9, block: 1.6, save: 1.15, margin: 0.45, pierce: 1.5, home: { front: 3, mid: 4.6, back: 6.3 } }, // home: where they receive
  shoveTime: 0.28,
  pointPause: 0.9,
};

// Same numbers as KINDS in characters.js; keep both equal.
export const ROSTER = [
  { id: 'ember', speed: 3.4, reach: 0.65 },
  { id: 'glace', speed: 2.9, reach: 0.65 },
  { id: 'mirage', speed: 3.1, reach: 0.65 },
  { id: 'boulder', speed: 2.3, reach: 1.15 },
  { id: 'wisp', speed: 3.8, reach: 0.65 },
];

// The 2-1-2 shape, the same all match: base places in metres in the team's own view (x: + = own right, z: from the net).
// Two of a role stand left then right in ROSTER order.
export const PLACES = { front: [[-2.4, 2.0], [2.4, 2.0]], mid: [[0, 4.6]], back: [[-2.6, 7.0], [2.6, 7.0]] };
export const ROLES = { ember: 'front', boulder: 'front', glace: 'mid', mirage: 'back', wisp: 'back' };
// The game's own serve order (the first one not used yet serves): back right, back left, middle, front right, front left.
const SERVE_ORDER = [['back', 1], ['back', 0], ['mid', 0], ['front', 1], ['front', 0]];
// roles: { [kind]: role } for both teams, or { player: {...}, rival: {...} }. Anything but two front, one mid, two back = the default.
function rolesFor(roles, team) {
  const r = roles && typeof roles === 'object' ? (roles[team] && typeof roles[team] === 'object' ? roles[team] : roles) : null;
  if (!r) return ROLES;
  const n = { front: 0, mid: 0, back: 0 };
  for (const k of ROSTER) { if (!(r[k.id] in n)) return ROLES; n[r[k.id]]++; }
  return n.front === 2 && n.mid === 1 && n.back === 2 ? r : ROLES;
}

// ---------------------------------------------------------------- aiming (pure: the phone draws with it, the host decides with it)
export const AIM = { dead: 0.6, over: 0.3, inset: 0.5, sticky: 0.8 };   // metres
const sideOf = (t) => (t === 'player' ? 1 : -1);
// v = { x, z } in that team's own view (+x right, +z toward the net) -> real court space
const toWorld = (team, v) => ({ x: v.x * sideOf(team), z: -v.z * sideOf(team) });
export function resolveAim(play, v, prevTargetId = null) {
  if (!play || !v || !(Math.hypot(v.x, v.z) >= AIM.dead)) return null;
  const s = sideOf(play.team), w = toWorld(play.team, v);
  if (play.touch === 0) { const n = Math.hypot(w.x, w.z); return { kind: 'serve', dir: { x: w.x / n, z: w.z / n } }; }
  const end = { x: play.x + w.x, z: play.z + w.z };
  const X = T.halfW - AIM.inset, deep = T.halfL - AIM.inset;
  if (end.z * s <= -AIM.over) return { kind: 'spike', spot: { x: clamp(end.x, -X, X), z: -s * clamp(-end.z * s, AIM.inset, deep) } };
  const choices = play.touch < 3 ? play.choices || [] : [];
  if (!choices.length) return { kind: 'spike', spot: { x: clamp(play.x, -X, X), z: -s * T.halfL / 2 } }; // short: straight ahead, mid court
  const d = (c) => Math.hypot(c.x - end.x, c.z - end.z);
  let best = choices[0];
  for (const c of choices) if (d(c) < d(best)) best = c;
  const prev = prevTargetId && choices.find((c) => c.charId === prevTargetId);
  if (prev && d(prev) - d(best) < AIM.sticky) best = prev;        // the line is sticky
  return { kind: 'pass', targetId: best.charId, slot: best.slot };
}

const other = (t) => (t === 'player' ? 'rival' : 'player');
const side = sideOf;
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
const len = (x, z) => Math.sqrt(x * x + z * z);           // Math.hypot is several times slower
const hyp = (ax, az, bx, bz) => len(ax - bx, az - bz);
const isFront = (c) => c.role === 'front';            // only the front blocks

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
function gForApex(y0, apex, D) { return ((Math.sqrt(2 * (apex - y0)) + Math.sqrt(2 * (apex - T.ballR))) / D) ** 2; }

// A ball over the net from `from` to `to` that reaches its first touch no sooner than `minFirst` seconds:
// as little arc as clears the net, more only when the net needs it.
function overNet(from, to, D, { g0 = T.driveG, apex = 0, margin = T.netMargin, minFirst = T.minReceive } = {}) {
  const un = Math.abs(from.z) / (Math.abs(from.z) + Math.abs(to.z)), lin = from.y + (to.y - from.y) * un;
  const need = T.netTop + T.ballR + margin - lin;
  let path = null;
  for (let i = 0; i < 3; i++) {
    let g = Math.max(g0, (2 * need) / (D * D * un * (1 - un)));
    if (g > T.maxG) { g = T.maxG; D = Math.sqrt((2 * need) / (g * un * (1 - un))); } // deep to just past the net: slower, not a plunge
    if (apex) g = Math.max(g, gForApex(from.y, apex, D));
    path = pathTo(from, to, D, g);
    const first = timeAtHeight(path, T.h.dig) ?? path.D;
    if (first >= minFirst - 1e-6) break;
    D += minFirst - first;                                  // time to choose: never less than minReceive
  }
  return path;
}

// A ball that drops onto a side straight away (off a block): longer if it would reach its first touch too soon.
function dropOnto(from, to, D, minFirst) {
  let path = pathTo(from, to, D, T.g);
  for (let i = 0; i < 3; i++) {
    const first = timeAtHeight(path, T.h.dig) ?? path.D;
    if (first >= minFirst - 1e-6) break;
    D += minFirst - first;
    path = pathTo(from, to, D, T.g);
  }
  return path;
}

// ================================================================ match
// score and serving: go on from another match's score, choose who serves first. powers: false for a first match.
// roles: see rolesFor. pace: match seconds per real second (default T.pace).
export function createMatch({ seed = 1, firstTo = T.firstTo, playerBot = null, rivalBot = 'normal', score = null, serving = 'player', powers = true, roles = null, pace = T.pace } = {}) {
  const from = (v) => (Number.isFinite(v) ? clamp(Math.floor(v), 0, firstTo - 1) : 0); // never starts already won
  pace = Number.isFinite(pace) && pace > 0 ? clamp(pace, 0.25, 2) : T.pace;
  const state = {
    phase: 'menu', score: { player: from(score?.player), rival: from(score?.rival) }, serving: serving === 'rival' ? 'rival' : 'player', timeScale: 1, time: 0, pace,
    chars: [], balls: [], play: null, bar: null, save: null, ask: null, serve: null,
  };
  const rng = makeRng(seed * 7919 + 17);                    // only for powers: where a fake Split ball goes
  let events = [];
  let now = 0, acc = 0;
  const emit = (type, data) => events.push({ type, ...data });

  // rally state
  let phaseT = 0;
  let serveS = null;        // { team, char, canPick, ready, readyAt, firstReady, stopped, dir, contactAt }
  let play = null;          // the touch being prepared
  let shadow = null;        // with a Split ball, the teammate running to the other ball
  let incoming = null;      // { team } a ball is coming to this team and nobody can reach it
  let last = null;          // last character that touched (a block is not a touch)
  let lastTeam = 'player';  // last team to play the ball, blocks included
  let chain = [];           // who touched on this side since the ball came over
  let save = null;
  let playSeq = 0, ballSeq = 0;
  let newTurn = true;       // the serving side won the serve back (or serves first): the game picks, the person may change it
  const turns = { player: { used: new Set(), server: null }, rival: { used: new Set(), server: null } }; // used: served this round
  // Seconds a side's inputs are late, learned from `at`. Whatever that side must answer gets this much longer, so on its own
  // late screen the timing is normal. 0 for bots and for anyone who sends no `at`.
  const lead = { player: 0, rival: 0 };
  const saveReadyAt = { player: 0, rival: 0 };

  for (const team of ['player', 'rival']) {
    const rl = rolesFor(roles, team), s = side(team), taken = { front: 0, mid: 0, back: 0 };
    ROSTER.forEach((k, n) => {
      const role = rl[k.id], slot = taken[role]++, b = PLACES[role][slot];
      state.chars.push({
        id: (team === 'player' ? 'p-' : 'r-') + k.id, kind: k.id, team, role,
        x: b[0] * s, y: 0, z: b[1] * s, yaw: team === 'player' ? Math.PI : 0,
        mode: 'idle', modeSeq: 0, modeDur: 0, frozen: 0, status: 'idle',
        _: { k, n, slot, base: { x: b[0] * s, z: b[1] * s }, home: false, vx: 0, vz: 0, gx: b[0] * s, gz: b[1] * s, modeAt: 0, oneShot: false, lock: -1, shove: null, peakAt: -9, run: false },
      });
    });
  }
  const teamOf = { player: state.chars.filter((c) => c.team === 'player'), rival: state.chars.filter((c) => c.team === 'rival') };
  const serveOrder = {};                                    // also the stable order of view.serve.options
  for (const team of ['player', 'rival']) serveOrder[team] = SERVE_ORDER.map(([r, i]) => teamOf[team].find((c) => c.role === r && c._.slot === i));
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
  const basePos = (c) => c._.base;
  const onBall = (c) => (play && play.char === c) || (shadow && shadow.char === c);

  // Where everybody without the ball wants to be. Jobs come from the role (front, mid, back), then everybody keeps a gap.
  function shift() {
    const ball = mainBall();
    const bx = ball ? clamp(ball.x, -4.5, 4.5) : 0;
    for (const team of ['player', 'rival']) {
      const s = side(team);
      const ours = play && play.team === team ? play : null, theirs = play && play.team !== team ? play : null;
      const picked = ours ? new Map(ours.choices.map((h) => [h.char, h])) : null;
      for (const c of teamOf[team]) {
        const b = basePos(c), r = c.role;
        let x = b.x, z = b.z;
        if (state.phase === 'serve') {
          if (serveS && serveS.char === c) { x = T.serve.x * s; z = T.serve.z * s; }
          else if (serveS && serveS.team !== team) z = T.hold.serve[r] * s;
        } else if (state.phase === 'rally') {
          if (ours) {                                           // we have the ball: the choices wait where they would take it
            const h = picked.get(c);
            if (h) { x = h.x; z = h.z + (r === 'front' && ours.touch === 2 ? T.runUp * 0.6 * s : 0); }
            else { x = b.x * 0.7 + bx * 0.3; z = T.hold.cover[r] * s; }
          } else if (theirs) {                                  // they build an attack: front to the net, middle covers the middle, back deep
            if (r === 'front') x = b.x * 0.5 + theirs.tx * 0.5;
            else if (r === 'mid') {                             // ...and steps aside for a front player still running back to the net
              x = b.x + theirs.tx * 0.35;
              const f = teamOf[team].find((k) => k.role === 'front' && Math.abs(k.z) > 2.6 && !onBall(k));
              if (f && Math.abs(f.x - x) < T.gap) x = f.x + (x >= f.x ? 1 : -1) * T.gap;
            }
            else x = b.x * 1.02 + theirs.tx * 0.15;
            z = T.hold.defend[r] * s;
          } else x = b.x + bx * 0.1;                            // the ball is on its way: back to base
          const f = now * 2.6 + c._.n * 2.3 + (s > 0 ? 0 : 1);  // light feet: nobody stands like a post
          x += Math.sin(f) * T.sway; z += Math.cos(f * 0.8) * T.sway;
        }
        c._.gx = clamp(x, -T.halfW + 0.3, T.halfW - 0.3);
        c._.gz = s * clamp(z * s, 0.6, 10.2);
      }
      keepGap(team, (c) => c._.gx, (c) => c._.gz, (c, x, z) => { c._.gx = x; c._.gz = z; }, 1);
    }
    for (const p of [play, shadow]) {
      if (!p) continue;
      const c = p.char, s = side(c.team), spot = standSpot(p);
      let gz = spot.z;
      if (p.touch > 1 && p.runUp) {
        const left = contactAt(p) - now, need = T.runUp / (c._.k.speed * T.dash) + 0.18;
        if (left > need) gz = spot.z + T.runUp * s;
      }
      c._.gx = spot.x; c._.gz = gz;
    }
  }
  // Pushes teammates who are not on the ball (and not frozen or shoved) apart until they are T.gap apart.
  function keepGap(team, gx, gz, set, k, cap = Infinity) {
    const list = teamOf[team].filter((c) => !onBall(c));
    const fixed = (c) => c.frozen || c._.shove || (serveS && serveS.char === c);
    for (let it = 0; it < 3; it++) {
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j], dx = gx(a) - gx(b), dz = gz(a) - gz(b), d = len(dx, dz);
        if (d >= T.gap) continue;
        const ux = d > 1e-4 ? dx / d : 1, uz = d > 1e-4 ? dz / d : 0, push = Math.min((T.gap - d) * k, cap);
        const fa = fixed(a), fb = fixed(b);
        if (fa && fb) continue;
        const wa = fa ? 0 : fb ? 1 : 0.5, wb = 1 - wa;
        set(a, gx(a) + ux * push * wa, gz(a) + uz * push * wa);
        set(b, gx(b) - ux * push * wb, gz(b) - uz * push * wb);
      }
    }
  }

  function standSpot(p) {
    const t = contactAt(p) - p.ball._.t0;
    const pt = at(p.ball._.path, t), s = side(p.team);
    const f = p.dive ? T.front.dive : p.touch === 1 ? T.front.dig : p.queued && p.queued.kind === 'spike' ? T.front.spike : T.front.set;
    return { x: pt.x, z: pt.z + f * s };
  }

  function moveChars(dt) {
    shift();
    for (const c of state.chars) {
      const m = c._;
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
      const p = play && play.char === c ? play : shadow && shadow.char === c ? shadow : null;
      const serving = serveS && serveS.char === c && serveS.ready;
      if (c.frozen || serving || (now < m.lock && !p) || (p && now < p.runAt)) { m.vx = m.vz = 0; face(c, dt); continue; }
      const dx = m.gx - c.x, dz = m.gz - c.z, d = len(dx, dz);
      let vmax = m.k.speed * T.walk;
      if (state.phase === 'serve') vmax = Math.max(m.k.speed, T.between);
      if (state.phase === 'point' || state.phase === 'end') vmax = 0;
      if (m.home) {                                         // a server runs back to their own place after the serve
        if (state.phase !== 'rally' || len(m.base.x - c.x, m.base.z - c.z) < 0.6) m.home = false;
        else vmax = m.k.speed * T.dash;
      }
      if (p) {                                              // on the ball: straight there at full running speed
        vmax = p.dive ? Math.max(p.diveSpeed, 1) : m.k.speed * T.dash;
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
    for (const team of ['player', 'rival']) {
      if (state.phase === 'rally') keepGap(team, (c) => c.x, (c) => c.z, (c, x, z) => { c.x = x; c.z = z; }, 1, T.gapPush * dt / 3); // firm, but never faster than gapPush
      const s = side(team);
      for (const c of teamOf[team]) {
        c.z = s * clamp(c.z * s, 0.5, 10.6); c.x = clamp(c.x, -6, 6);
        if (modeBusy(c)) continue;
        const v = len(c._.vx, c._.vz);
        if (now - c._.modeAt > T.modeHold) c._.run = c._.run ? v > 0.35 : v > 0.9; // no flicker between run and ready
        const calling = play && play.team === team && play.queued && play.queued.kind === 'pass' && play.queued.target === c;
        if (c.frozen) setMode(c, 'frozen');
        else if (serveS && serveS.char === c && serveS.ready && serveS.contactAt == null) setMode(c, 'serveHold');
        else if (state.phase === 'point' || state.phase === 'end') { /* cheer or sad, set once */ }
        else if (c._.run) setMode(c, 'run');
        else if (calling) setMode(c, 'call');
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

  // -------------------------------------------------------------- reach: one rule, used for receiving, `open` and saves
  // Seconds to spare for character c to meet a ball at its first touch at (px, pz) `tc` seconds from now. < 0 = too late.
  function spare(c, px, pz, tc, from = null) {
    if (c.frozen) return -9;
    const o = from || (c._.shove ? { x: c._.shove.x1, z: c._.shove.z1 } : c); // a shoved character runs from where the shove leaves them
    const d = Math.max(0, hyp(o.x, o.z, px, pz + T.front.dig * side(c.team)) - c._.k.reach);
    const held = Math.max(0, c._.lock - now, c._.shove ? c._.shove.t0 + c._.shove.dur - now : 0);
    return tc - held - T.react - d / (c._.k.speed * T.dash) - T.reachMargin;
  }
  function slack(c, b) {
    if (!b || !b._.path || b._.dead || b._.lost) return -9;
    const tc = timeAtHeight(b._.path, T.h.dig);
    if (tc == null) return -9;
    const p = at(b._.path, tc);
    return spare(c, p.x, p.z, b._.t0 + tc - now) - b._.lead; // the lag lead is time to choose, not to run
  }
  const isIn = (x, z) => Math.abs(x) <= T.halfW + T.lineIn && Math.abs(z) <= T.halfL + T.lineIn;

  // -------------------------------------------------------------- balls
  function newBall(style = 'plain') {
    const b = { id: 'b' + ++ballSeq, x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, style, visible: true, real: true, charge: 0, pass: null, landing: null, _: { path: null } };
    state.balls.push(b);
    return b;
  }
  function fly(b, path, extra = {}) {
    b._ = { path, t0: now, dead: false, free: false, cross: false, hide: null, popAt: null, freeze: 0, checkedNet: true, lead: 0, pierce: 1, lost: false, serve: false, dropped: null, ...extra }; // nothing carries over
    b.visible = true; b.style = extra.style || 'plain'; b.charge = extra.charge || 0; b.pass = extra.pass || null;
    place(b);
  }
  function place(b) {
    const p = b._.path, t = now - b._.t0, q = at(p, t);
    b.x = q.x; b.y = q.y; b.z = q.z;
    b.vx = p.vx; b.vy = p.vy - p.g * t; b.vz = p.vz;
    const u = clamp(t / p.D, 0, 1);
    if (b._.hide) b.visible = !(u >= b._.hide[0] && u < b._.hide[1]);
    if (b._.cross && b.visible) { const e = at(p, p.D); b.landing = { x: e.x, z: e.z, u, out: !isIn(e.x, e.z) }; }
    else b.landing = null;
  }

  function updateBalls(dt) {
    for (const b of [...state.balls]) {
      if (!state.balls.includes(b)) continue;               // popped earlier in this step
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
        b.landing = null; b.pass = null;
        continue;
      }
      if (!m.path) { b.landing = null; continue; }         // held by the server
      const prevZ = b.z;
      place(b);
      const t = now - m.t0;
      if (!m.checkedNet && prevZ * b.z <= 0 && prevZ !== 0) { m.checkedNet = true; if (checkBlock(b)) continue; }
      if (m.popAt != null && t >= m.popAt * m.path.D) { m.popAt = null; popFake(b); continue; }
      if (t >= m.path.D && !(play && play.ball === b && contactAt(play) <= now)) landBall(b);
      if (state.phase !== 'rally') break;
    }
  }

  function popFake(b) {
    const i = state.balls.indexOf(b);
    if (i < 0 || b.real) return;
    emit('pop', { x: b.x, y: b.y, z: b.z });
    state.balls.splice(i, 1);
    if (shadow && shadow.ball === b) shadow = null;
    if (play && play.ball === b) {                          // the receiver ran to the fake: the other runner takes over
      const team = play.team, was = play;
      play = null;
      if (shadow) {                                         // what the person chose goes with it: same spot, or the same slot
        const sh = shadow; shadow = null;
        startPlay(team, sh.char, 1, sh.ball, { runAt: sh.runAt, startAt: was.startAt });
        emit('receive', { team, charId: sh.char.id });
        const q = was.queued;
        if (q && q.kind === 'spike') { play.queued = q; play.releasedAt = was.releasedAt; }
        else if (q) {
          const slot = was.choices.find((h) => h.char === q.target)?.slot;
          const h = play.choices.find((x) => x.slot === slot) || play.choices.find((x) => x.char === q.target) || play.choices[0];
          if (h) { play.queued = { kind: 'pass', target: h.char }; play.releasedAt = was.releasedAt; }
        }
      } else incoming = { team };
    }
  }
  function dropFakes() { for (const b of state.balls.filter((x) => !x.real)) { emit('pop', { x: b.x, y: b.y, z: b.z }); state.balls.splice(state.balls.indexOf(b), 1); } shadow = null; }

  function landBall(b) {
    if (!b.real) return popFake(b);
    const e = at(b._.path, b._.path.D);
    b.x = e.x; b.z = e.z; b.y = T.ballR;
    const landTeam = b.z > 0 ? 'player' : 'rival', inside = isIn(b.x, b.z), dropped = b._.dropped;
    emit('land', { x: b.x, z: b.z, team: landTeam });
    emit('bounce', { x: b.x, y: 0, z: b.z });
    dropFakes();
    b._.free = true; b.vy = Math.abs(b.vy) * 0.5; b.vx *= 0.6; b.vz *= 0.6; b.visible = true; b.landing = null; b.pass = null;
    if (dropped) point(other(dropped), 'drop');
    else point(inside ? other(landTeam) : other(lastTeam), inside ? 'land' : 'out');
  }

  // -------------------------------------------------------------- receiving: automatic, by reach
  function receiveFor(team) {
    const balls = state.balls.filter((b) => b._.path && !b._.dead && b._.cross);
    const free = teamOf[team].filter((c) => !c.frozen && c !== last);
    let best = null;
    for (const b of balls) for (const c of free) { const v = slack(c, b); if (v >= 0 && (!best || v > best.v)) best = { c, b, v }; }
    if (!best) { incoming = { team }; return; }             // nobody reaches it: nobody runs under it
    startPlay(team, best.c, 1, best.b, { runAt: now + T.react + best.b._.lead });
    emit('receive', { team, charId: best.c.id });
    const o = balls.find((b) => b !== best.b);              // Split: somebody runs to the other ball too
    if (o) {
      let s2 = null;
      for (const c of free) { if (c === best.c) continue; const v = slack(c, o); if (v >= 0 && (!s2 || v > s2.v)) s2 = { c, v }; }
      if (s2) shadow = { team, char: s2.c, ball: o, touch: 1, runAt: now + T.react + o._.lead, queued: null, dive: false };
    }
  }

  // -------------------------------------------------------------- the play
  function contactAt(p) { // simulation time of the contact as things stand now
    const path = p.ball._.path, t0 = p.ball._.t0;
    if (p.dive) return t0 + path.D - 0.004;                 // the ball centre is never below its radius, so this is floor level
    if (p.touch === 1) return t0 + (timeAtHeight(path, T.h.dig) ?? path.D);
    const tSet = t0 + (timeAtHeight(path, T.h.set) ?? path.D), tHit = t0 + (timeAtHeight(path, T.h.spike) ?? tSet - t0);
    if (!p.queued || p.queued.kind !== 'spike') return tSet;
    return Math.min(tSet, Math.max(tHit, p.releasedAt + 0.1));
  }
  const hitAt = (p) => p.ball._.t0 + (timeAtHeight(p.ball._.path, T.h.spike) ?? p.ball._.path.D);
  function comboOf(a, b) {
    if (!powers || !a || !b || a.team !== b.team) return null;
    for (const id in T.combo) { const k = T.combo[id].kinds; if (k.includes(a.kind) && k.includes(b.kind) && a.kind !== b.kind) return id; }
    return null;
  }
  // At most three teammates to pass to, as `left`, `mid`, `right` in that team's own view: the best open teammate in each.
  function choicesFor(p) {
    if (p.touch >= 3 || p.dive) return [];
    const team = p.team, s = side(team), dur = T.passTime[p.touch];
    const cands = teamOf[team].filter((c) => c !== p.char && !c.frozen).map((c) => {
      const b = basePos(c);
      let x = clamp(c.role === 'back' ? b.x * 0.8 : b.x, -3.6, 3.6), z = s * T.spot[c.role];
      const far = hyp(c.x, c.z, x, z), can = c._.k.speed * T.dash * Math.max(0.2, dur - 0.4);
      if (far > can) { x = c.x + (x - c.x) * (can / far); z = c.z + (z - c.z) * (can / far); }
      const score = T.lean[p.touch][c.role] - far * 0.25 + (comboOf(p.char, c) ? 0.6 : 0);
      return { c, x, z, own: x * s, score };
    });
    const top = cands.sort((a, b) => b.score - a.score).slice(0, 3).sort((a, b) => a.own - b.own);
    const slots = top.length === 3 ? ['left', 'mid', 'right'] : top.length === 2 ? ['left', 'right'] : ['mid'];
    return top.map((h, i) => ({ slot: slots[i], char: h.c, x: h.x, z: h.z }));
  }
  function startPlay(team, c, touch, ball, extra = {}) {
    play = { team, char: c, touch, ball, seq: ++playSeq, startAt: now, runAt: now, queued: null, releasedAt: -9, anim: null, dive: false, runUp: false, perfectSoFar: false, ...extra };
    incoming = null;
    const p = at(ball._.path, contactAt(play) - ball._.t0);
    play.tx = p.x; play.tz = p.z;
    play.choices = choicesFor(play);
    return play;
  }
  // A perfect set needs three touches, and the releases on touches 2 and 3 each at least T.perfect.early s before contact.
  const releasedEarly = (p) => !!p.queued && contactAt(p) - p.releasedAt >= T.perfect.early - 1e-9;
  function perfectPossible(p) {
    if (p.dive || (p.touch > 1 && !p.perfectSoFar)) return false;
    if (p.touch === 1) return true;
    return p.queued ? releasedEarly(p) : contactAt(p) - now >= T.perfect.early;
  }

  function prepareContact() {                               // start the one-shot so that 40 % falls on the contact
    if (!play || !play.queued) return;
    const p = play, left = contactAt(p) - now;
    const mode = p.dive ? 'dive' : p.touch === 1 ? 'dig' : p.queued.kind === 'spike' ? 'spike' : 'set';
    if (p.anim !== mode && left <= T.dur[mode] * 0.4) { p.anim = mode; setMode(p.char, mode, Math.max(left, 0.06) / 0.4, true); }
  }

  function doContact() {
    const p = play, c = p.char, b = p.ball, team = p.team, m = b._, tc = contactAt(p);
    if (!b.real) { popFake(b); return; }
    const q = at(m.path, tc - m.t0);
    if (!p.queued && !p.dive) {                              // no release by contact: the ball drops
      play = null;
      setMode(c, 'miss', T.dur.miss, true);
      b._.dropped = team;
      emit('drop', { team, charId: c.id, touch: p.touch });
      return;
    }
    const got = { freeze: m.freeze };
    dropFakes();
    b.x = q.x; b.y = q.y; b.z = q.z;
    last = c; lastTeam = team;
    chain.push(c);
    for (const f of teamOf[team]) if (f.frozen && f !== c) f.frozen--;
    c._.lock = now + Math.max(0.12, c.modeDur * 0.45);
    play = null;
    if (p.touch === 1 && got.freeze) { c.frozen = got.freeze; c._.oneShot = false; setMode(c, 'frozen'); emit('freeze', { charId: c.id }); } // before the next choices
    if (p.dive) dive(c, p, q);
    else if (p.queued.kind === 'spike') spike(c, p, q);
    else pass(c, p, q);
  }

  function passTo(c, p, q, tgt, spot, dur, kind) {
    const team = p.team, b = p.ball, L = lead[team], s = side(team);
    emit('contact', { team, charId: c.id, kind, x: q.x, y: q.y, z: q.z, touch: p.touch, charge: 0 });
    fly(b, pathTo(q, { x: spot.x, y: T.h.set, z: spot.z }, dur + L, T.g), { lead: L, pass: { toId: tgt.id, x: spot.x, y: T.h.set, z: spot.z } });
    const hold = Math.max(0, tgt._.lock - now), room = hyp(tgt.x, tgt.z, spot.x, spot.z + T.runUp * s) / (tgt._.k.speed * T.dash) + T.runUp / (tgt._.k.speed * T.dash) + 0.2;
    const perfectSoFar = p.touch === 1 ? !p.dive : p.perfectSoFar && releasedEarly(p);
    startPlay(team, tgt, p.touch + 1, b, { runUp: isFront(tgt) && room < dur + L - hold, perfectSoFar });
  }
  function pass(c, p, q) {
    const h = p.choices.find((x) => x.char === p.queued.target) || p.choices[0];
    passTo(c, p, q, h.char, { x: h.x, z: h.z }, T.passTime[p.touch], 'pass');
  }
  function dive(c, p, q) {                                  // the save pops it up to the teammate who reaches the middle best
    const s = side(p.team), spot = { x: clamp(q.x * 0.5, -2.5, 2.5), z: s * 3.2 };
    const tgt = teamOf[p.team].filter((k) => k !== c && !k.frozen).sort((a, b) => hyp(a.x, a.z, spot.x, spot.z) - hyp(b.x, b.z, spot.x, spot.z))[0];
    if (!tgt) { p.ball._.dropped = p.team; emit('drop', { team: p.team, charId: c.id, touch: 1 }); return; }
    passTo(c, p, q, tgt, spot, T.save.pop, 'dive');
    emit('receive', { team: p.team, charId: tgt.id });
  }

  // Flight of a spike from `from` to `spot` at a charge, power included: the same for the real ball and for `open`.
  function spikePath(team, from, spot, charge, pw) {
    const to = { x: spot.x, y: T.ballR, z: spot.z };
    const D = T.charge[charge] * (pw ? pw.fly : 1) * clamp(0.55 + 0.45 * (hyp(from.x, from.z, to.x, to.z) / 9), 0.75, 1.5) + lead[other(team)];
    return overNet(from, to, D, { apex: pw && pw.apex, minFirst: T.minReceive + lead[other(team)] });
  }
  function spike(c, p, q) {
    const team = p.team, b = p.ball;
    if (isTutor(team)) return tutorShot(c, p, q);
    const perfect = p.touch === 3 && p.perfectSoFar && releasedEarly(p);
    const charge = perfect ? 4 : p.touch;
    const passer = p.touch > 1 ? chain[chain.length - 2] : null, combo = comboOf(passer, c);
    const pw = !powers ? null : combo ? T.combo[combo] : T.power[c.kind];
    const path = spikePath(team, q, p.queued.spot, charge, pw);
    fly(b, path, { cross: true, checkedNet: false, charge, style: pw ? pw.style : 'plain', hide: pw && pw.hide || null, freeze: pw && pw.freeze || 0, pierce: pw && pw.pierce || 1, lead: lead[other(team)] });
    if (perfect) emit('perfectSet', { team, charIds: chain.slice(-3).map((k) => k.id) });
    emit('contact', { team, charId: c.id, kind: 'spike', x: q.x, y: q.y, z: q.z, touch: p.touch, charge });
    spiked = { team, at: now, x: q.x };
    if (pw) {
      if (combo) emit('combo', { id: combo, name: pw.name, team, charIds: [passer.id, c.id] });
      emit('power', { kindId: c.kind, team, style: pw.style });
      if (pw.shove) quake(p.queued.spot, pw.shove, team);
      if (pw.split) split(b, team, q, path, pw);
    }
    crossing(team);
  }
  function split(b, team, q, path, pw) {                    // the fake goes to the free floor farthest from the real spot
    const s = side(team), real = at(path, path.D);
    let best = null, bv = -1;
    for (let x = -3.6; x <= 3.6; x += 0.9) for (let d = 2.5; d <= 7.5; d += 1) {
      const gap = hyp(x, -s * d, real.x, real.z);
      if (gap >= pw.split && gap > bv) { bv = gap; best = { x, z: -s * d }; }
    }
    if (!best) return;
    const f = newBall(b.style);
    f.real = false;
    fly(f, overNet(q, { x: best.x, y: T.ballR, z: best.z }, path.D), { style: b.style, cross: true, checkedNet: false, charge: b.charge, hide: b._.hide, popAt: pw.pop, lead: b._.lead });
    if (rng() < 0.5) state.balls.reverse();                  // order says nothing about which one is real
  }
  function quake(to, radius, team) {
    emit('quake', { x: to.x, z: to.z, radius, team });
    const def = other(team), s = side(def);
    for (const c of teamOf[def]) {
      const d = hyp(c.x, c.z, to.x, to.z);
      if (d >= radius || c.frozen) continue;
      const a = d > 0.05 ? Math.atan2(c.x - to.x, c.z - to.z) : rng.range(0, 6.28);
      const x1 = clamp(to.x + Math.sin(a) * radius, -5, 5), z1 = s * clamp((to.z + Math.cos(a) * radius) * s, 0.7, 10);
      c._.shove = {
        dur: Math.max(T.shoveTime, hyp(c.x, c.z, x1, z1) / 7), t0: now, x0: c.x, z0: c.z, x1, z1,
      };
    }
  }
  function crossing(team) { play = null; chain = []; receiveFor(other(team)); }

  // -------------------------------------------------------------- the tutorial's rival
  // spike stays on until turned off; to and save are for its next ball over the net.
  const want = { spike: false, to: null, save: false };
  const isTutor = (team) => !!(bots[team] && bots[team].level.tutor);
  function tutorShot(c, p, q) {
    const team = p.team, b = p.ball, s = side(team), foes = teamOf[other(team)];
    const home = (k) => { const h = basePos(k); return { x: h.x * 0.95, z: -s * T.tutor.home[k.role] }; }; // where they stand to receive
    let spot, D = T.tutor.spike, save = false;
    if (want.save) {                                        // the widest gap that still has somebody close enough to dive
      let bv = -1;
      for (let x = -3.6; x <= 3.6; x += 0.4) for (let d = 2.4; d <= 8; d += 0.4) {
        const v = foes.reduce((m, k) => Math.min(m, hyp(k.x, k.z, x, -s * d), hyp(home(k).x, home(k).z, x, -s * d)), 9);
        if (v > bv && v < T.save.range - 0.5) { bv = v; spot = { x, z: -s * d }; }
      }
      D = T.tutor.save; save = true;
    } else {
      const k = foes.find((f) => f.id === want.to);
      spot = k ? home(k) : want.spike ? { x: clamp(q.x, -3.6, 3.6), z: -s * 6.2 } // straight on, into a blocker's hands
        : home(foes.filter((f) => !f.frozen)[(p.touch + chain.length) % (foes.length - 1)] || foes[0]);
      if (want.spike) D = T.tutor.block;
    }
    want.to = null; want.save = false;
    const L = lead[other(team)];
    fly(b, overNet(q, { x: spot.x, y: T.ballR, z: spot.z }, D + L, { g0: want.spike ? 2 : 6.5, margin: T.tutor.margin, minFirst: save ? 0 : T.minReceive + L }),
      { cross: true, checkedNet: false, charge: p.touch, pierce: T.tutor.pierce, lost: save, lead: L });
    emit('contact', { team, charId: c.id, kind: 'spike', x: q.x, y: q.y, z: q.z, touch: p.touch, charge: p.touch });
    crossing(team);
  }
  function tutor(o = {}) {                                  // true if the rival is a tutor
    if (!isTutor('rival') || !o) return false;
    if ('spike' in o) want.spike = !!o.spike;
    if ('to' in o) want.to = byId.has(o.to) ? o.to : null;
    if ('save' in o) want.save = !!o.save;
    return true;
  }

  // -------------------------------------------------------------- block: tap anywhere
  function checkBlock(b) {
    const def = other(lastTeam);
    if (b.y > T.block.top || b._.serve) return false;
    let best = null;
    for (const c of teamOf[def]) {
      const off = Math.abs(now - c._.peakAt), dx = Math.abs(c.x - b.x);
      if (off > T.block.slow || dx > T.block.side || Math.abs(c.z) > T.block.depth) continue; // hands must be at the net
      if (!best || off < best.off) best = { c, off, dx };
    }
    if (!best) return false;
    const stuff = best.off <= T.block.stuff * (b.charge >= 3 ? T.block.hard : 1) * b._.pierce && best.dx < T.block.side * 0.75;
    emit('contact', { team: def, charId: best.c.id, kind: 'block', x: b.x, y: b.y, z: b.z, touch: 0, charge: 0 });
    if (!b.real) { popFake(b); return true; }
    dropFakes();
    lastTeam = def; play = null; chain = [];
    const s = side(def), x = clamp(b.x, -T.halfW + AIM.inset, T.halfW - AIM.inset);
    if (stuff) {                                            // straight back down on their side
      const L = lead[other(def)];
      fly(b, dropOnto({ x: b.x, y: b.y, z: -s * 0.1 }, { x, y: T.ballR, z: -s * T.block.back }, T.block.stuffTime + L, T.minReceive + L), { cross: true, lead: L, charge: b.charge });
      receiveFor(other(def));
    } else {                                                // slowed, up on our side, still ours to play
      const L = lead[def];
      fly(b, dropOnto({ x: b.x, y: b.y, z: s * 0.1 }, { x, y: T.ballR, z: s * T.block.keep }, T.block.slowTime + L, T.minReceive + L), { cross: true, lead: L });
      last = null;                                          // the blocker may play it next
      receiveFor(def);
    }
    return true;
  }
  const canBlock = (team) => state.phase === 'rally' && !!play && play.team !== team;
  const jumpers = (team) => teamOf[team].filter((k) => isFront(k) && !k.frozen && now >= k._.lock && !modeBusy(k) && Math.abs(k.z) < T.block.near);
  // at = when the player tapped, as they saw it: the hands are judged from then, the jump is drawn from now
  function jumpBlock(team, hx, seenAt) {
    const c = jumpers(team).sort((a, b) => Math.abs(a.x - hx) - Math.abs(b.x - hx))[0];
    if (!c) return false;
    const one = (k, x) => {
      setMode(k, 'block', seenAt === now ? T.dur.block : Math.max(0.3, T.dur.block - (now - seenAt) / 0.4), true);
      k._.peakAt = seenAt + T.dur.block * 0.4;
      k._.lock = seenAt + T.dur.block * 0.85;
      k._.vx = k._.vz = 0;
      const x1 = k.x + clamp(x - k.x, -T.block.slide, T.block.slide) * 0.6, z1 = side(k.team) * 0.85; // lines up while going up
      k._.shove = { t0: now, x0: k.x, z0: k.z, x1, z1, dur: Math.max(hyp(k.x, k.z, x1, z1) / 7, seenAt === now ? T.shoveTime : Math.min(T.shoveTime, k._.peakAt - now)) }; // from far back it takes longer
    };
    one(c, hx);
    const mate = jumpers(team).filter((k) => k !== c && Math.abs(k.x - c.x) < T.block.join).sort((a, b) => Math.abs(a.x - c.x) - Math.abs(b.x - c.x))[0];
    if (mate) one(mate, c.x + Math.sign(mate.x - c.x || 1) * T.block.gap);
    return true;
  }

  // -------------------------------------------------------------- serve: the only bar left
  const SERVE_GREEN = [T.bar.mid - T.bar.green / 2, T.bar.mid + T.bar.green / 2];
  const SERVE_WHITE = [SERVE_GREEN[0] - T.bar.white, SERVE_GREEN[1] + T.bar.white];
  function serveMarker(t = now) {
    const u = ((Math.max(t, serveS.readyAt) - serveS.readyAt) / T.bar.period) % 1;
    return u < 0.5 ? u * 2 : 2 - u * 2;
  }
  const readBar = (m) => (m >= SERVE_GREEN[0] && m <= SERVE_GREEN[1] ? 'green' : m >= SERVE_WHITE[0] && m <= SERVE_WHITE[1] ? 'white' : 'red');
  function beginServe() {
    state.phase = 'serve'; phaseT = 0;
    play = null; shadow = null; incoming = null; last = null; chain = []; save = null;
    for (const c of state.chars) { c.frozen = 0; c._.lock = -1; c._.oneShot = false; c._.shove = null; }
    for (const c of state.chars) c._.home = false;
    const team = state.serving, turn = turns[team];
    let char = turn.server, canPick = false;
    if (newTurn || !char) {                                 // the game picks the next one not used yet; the person may change it
      if (turn.used.size >= teamOf[team].length) turn.used.clear(); // everyone has served once: all free again
      char = turn.server = serveOrder[team].find((c) => !turn.used.has(c));
      canPick = true; newTurn = false;
      emit('serverPick', { team, charId: char.id, auto: true });
    }
    serveS = { team, char, canPick, ready: false, readyAt: 0, firstReady: null, stopped: null, dir: null, contactAt: null };
    state.balls.length = 0;
    holdBall(newBall(), true);
  }
  // The server holds the ball. After a new pick it is handed across to the new server in a quick low arc, never teleported.
  function holdBall(b, snap = false) {
    const c = serveS.char, s = side(c.team), x = c.x + 0.25 * s, z = c.z - 0.35 * s, d = hyp(b.x, b.z, x, z), most = 14 * T.step * pace;
    if (snap || d <= most) { b.x = x; b.z = z; b.y = 1.1; }
    else { b.x += ((x - b.x) / d) * most; b.z += ((z - b.z) / d) * most; b.y = 1.1 + Math.min(1.2, d * 0.2); }
    b.vx = b.vy = b.vz = 0;
  }
  // Picking the server: open for the serving side while it won the serve back, until the serve is released. Picking costs time
  // (the new server walks to the serve place) but never adds any: the 8 s limit runs from the first time a server was ready.
  function pickServer(team, c) {
    const S = serveS;
    if (state.phase !== 'serve' || !S || S.team !== team || !S.canPick || S.contactAt != null) return 'idle';
    if (!c || c.team !== team || turns[team].used.has(c)) return 'idle';
    if (c === S.char) return 'pick';
    S.char = turns[team].server = c; S.ready = false;
    emit('serverPick', { team, charId: c.id, auto: false });
    return 'pick';
  }
  function lockServer(S) { S.canPick = false; turns[S.team].used.add(S.char); }
  // Where a serve lands: along the direction, as deep as the power allows, inside the lines.
  function serveSpot(team, from, dir, depth) {
    const s = side(team), X = T.halfW - AIM.inset, run = Math.abs(from.z), dz = Math.max(Math.abs(dir.z), 0.05);
    const k = clamp(dir.x / dz, (-X - from.x) / (run + depth), (X - from.x) / (run + depth));
    return { x: from.x + k * (run + depth), z: -s * depth };
  }
  function updateServe() {
    const S = serveS, b = mainBall(), s = side(S.team), c = S.char;
    if (S.contactAt == null) {                              // waiting for the serve (a new server may still be walking to it)
      holdBall(b);
      if (!S.ready && phaseT > T.serve.minWait && hyp(c.x, c.z, T.serve.x * s, T.serve.z * s) < 0.12) {
        S.ready = true; S.readyAt = now; S.firstReady ??= now; emit('serveReady', { team: S.team, charId: c.id });
      }
      if (S.firstReady != null && now - S.firstReady > T.serve.auto * pace + lead[S.team]) { // the eight second rule (real seconds): no serve is a fault
        lockServer(S);
        serveS = null; state.phase = 'rally';
        emit('drop', { team: S.team, charId: c.id, touch: 0 });
        point(other(S.team), 'drop');
      }
      return;
    }
    const to = { x: c.x, y: T.h.serve, z: T.serve.contactZ * s };
    const u = clamp(1 - (S.contactAt - now) / S.toss, 0, 1);
    b.x = S.from.x + (to.x - S.from.x) * u; b.z = S.from.z + (to.z - S.from.z) * u;
    b.y = S.from.y + (to.y - S.from.y) * u + 2.2 * u * (1 - u);
    b.vy = (to.y - S.from.y) / S.toss + 2.2 * (1 - 2 * u) / S.toss;
    if (now < S.contactAt) return;
    const power = readBar(S.stopped), L = lead[other(S.team)];
    c._.lock = now + T.dur.serve * 0.4; c._.home = true;
    serveS = null;
    state.phase = 'rally'; phaseT = 0;
    last = c; lastTeam = S.team; chain = [];
    if (isTutor(S.team)) {
      const foes = teamOf[other(S.team)], k = foes.find((f) => f.id === want.to) || foes[(state.score.player + state.score.rival) % foes.length];
      const h = basePos(k), spot = { x: h.x * 0.95, z: -s * T.tutor.home[k.role] };
      want.to = null;
      fly(b, overNet(to, { x: spot.x, y: T.ballR, z: spot.z }, T.tutor.serve + L, { g0: 6.5, margin: T.tutor.margin, minFirst: T.minReceive + L }), { cross: true, serve: true, lead: L });
    } else {
      const spot = serveSpot(S.team, to, S.dir, T.serveDepth[power]);
      fly(b, overNet(to, { x: spot.x, y: T.ballR, z: spot.z }, T.serveFly[power] + L, { minFirst: T.minReceive + L }), { cross: true, serve: true, lead: L });
    }
    emit('contact', { team: S.team, charId: c.id, kind: 'serve', x: to.x, y: to.y, z: to.z, touch: 0, charge: 0, power });
    crossing(S.team);
  }

  // -------------------------------------------------------------- points
  function point(team, reason) {
    state.score[team]++;
    emit('point', { team, reason });
    if (state.serving !== team) { newTurn = true; state.serving = team; } // won the serve back: a new pick, nobody rotates
    play = null; shadow = null; incoming = null; save = null; serveS = null;
    for (const c of state.chars) {
      c.frozen = 0; c._.shove = null; c._.vx = c._.vz = 0;
      c._.oneShot = false;
      setMode(c, c.team === team ? 'cheer' : 'sad');
    }
    phaseT = 0;
    if (state.score[team] >= firstTo) { state.phase = 'end'; emit('matchEnd', { winner: team }); }
    else state.phase = 'point';
  }

  // -------------------------------------------------------------- epic save (people only: a bot has none)
  function checkSave() {
    if (save || play || !incoming) return;
    const team = incoming.team, b = mainBall();
    if (bots[team] || !b || !b._.path || b._.dead || b._.dropped) return;
    if (now < saveReadyAt[team] && !b._.lost) return;
    const e = at(b._.path, b._.path.D), left = b._.t0 + b._.path.D - now;
    if (e.z * side(team) <= 0 || !isIn(e.x, e.z) || left > T.save.trigger + lead[team] || left < 0.12) return;
    if (!saver(team, e)) return;
    save = { team, ball: b, until: b._.t0 + b._.path.D - 0.08 };
    saveReadyAt[team] = now + T.save.cooldown;
    emit('saveStart', { team });
  }
  function saver(team, e) {
    return teamOf[team].filter((c) => c !== last && !c.frozen && c.y < 0.1 && !c._.shove && hyp(c.x, c.z, e.x, e.z) < T.save.range)
      .sort((a, b) => hyp(a.x, a.z, e.x, e.z) - hyp(b.x, b.z, e.x, e.z))[0] || null;
  }
  function doSave() {
    const team = save.team, b = save.ball, e = at(b._.path, b._.path.D), c = saver(team, e);
    const left = b._.t0 + b._.path.D - 0.024 - now, spot = { x: e.x, z: e.z + T.front.dive * side(team) };
    if (!c || left < 0.06 || hyp(c.x, c.z, spot.x, spot.z) / left > T.save.dive) return 'idle'; // too late to get there
    save = null;
    c._.lock = -1;
    startPlay(team, c, 1, b, { dive: true });
    const sp = standSpot(play);
    play.diveSpeed = hyp(c.x, c.z, sp.x, sp.z) / left;
    emit('receive', { team, charId: c.id });
    return 'save';
  }

  // -------------------------------------------------------------- input, the same for people and bots
  // seenAt = the state.time the sender was looking at: it decides where the serve marker was, when a block jump started, and
  // which touch a release was meant for. Without `at`, seenAt = now and the learned lag stays 0.
  function seen(team, t) {
    if (!Number.isFinite(t)) return now;
    const back = clamp(now - t, 0, T.lag.max);
    lead[team] = lead[team] ? lead[team] + (back - lead[team]) * T.lag.learn : back;
    return now - back;
  }
  function doRelease(team, v, seenAt = now) {
    if (!v || !Number.isFinite(v.x) || !Number.isFinite(v.z)) return 'idle';
    const vp = viewOf(team).play;
    if (state.phase === 'serve' && serveS && serveS.team === team && serveS.ready && serveS.contactAt == null) {
      const a = resolveAim(vp, v);
      if (!a || a.kind !== 'serve') return 'idle';
      const dir = a.dir.z * side(team) < 0 ? a.dir : { x: a.dir.x, z: -a.dir.z }; // backwards means forwards
      lockServer(serveS);
      serveS.stopped = serveMarker(seenAt); serveS.dir = dir;
      serveS.toss = T.dur.serve * 0.4; serveS.contactAt = now + serveS.toss;
      const b = mainBall(); serveS.from = { x: b.x, y: b.y, z: b.z };
      setMode(serveS.char, 'serve', T.dur.serve, true);
      return 'serve';
    }
    if (state.phase !== 'rally' || !play || play.team !== team || play.dive || seenAt < play.startAt) return 'idle'; // meant for a touch that is over
    const a = resolveAim(vp, v, play.queued && play.queued.kind === 'pass' ? play.queued.target.id : null);
    if (!a) return 'idle';                                  // a drag back inside AIM.dead cancels nothing that was queued
    return queue(a);
  }
  function queue(a) {
    if (a.kind === 'pass') {
      const h = play.choices.find((x) => x.char.id === a.targetId);
      if (!h) return 'idle';
      play.queued = { kind: 'pass', target: h.char };
    } else play.queued = { kind: 'spike', spot: a.spot };
    play.releasedAt = now;
    if (play.anim) play.anim = null;                       // the next contact pose follows the new choice
    return a.kind;
  }
  function doTap(team, charId, seenAt = now) {
    const c = charId != null ? byId.get(charId) : null;
    if (state.phase === 'serve') return c ? pickServer(team, c) : 'idle';
    if (state.phase !== 'rally') return 'idle';
    if (c && c.team === team && play && play.team === team && !play.dive && seenAt >= play.startAt) { // tap a teammate = pass
      if (play.choices.some((h) => h.char === c)) return queue({ kind: 'pass', targetId: c.id });
    }
    if (save && save.team === team) return doSave();       // tap anywhere: the save if one is offered, else the block
    if (canBlock(team)) return jumpBlock(team, play.tx, seenAt) ? 'block' : 'idle';
    const b = mainBall();                                   // tapped before their spike, arrived after it: still a block
    if (spiked && spiked.team !== team && seenAt < spiked.at && b && !b._.checkedNet) return jumpBlock(team, spiked.x, seenAt) ? 'block' : 'idle';
    return 'idle';
  }
  let spiked = null;                                        // the last spike: { team, at, x }

  // -------------------------------------------------------------- views
  // Up to two spots on the rival floor that nobody there reaches, for a spike from this play at this charge.
  let openCache = null;
  function openSpots(p) {                                   // worked out again every T.open.every seconds
    if (openCache && openCache.p === p && now - openCache.at < T.open.every) return openCache.spots;
    openCache = { p, at: now, spots: findOpen(p) };
    return openCache.spots;
  }
  function findOpen(p) {
    const s = side(p.team), foes = teamOf[other(p.team)], charge = p.touch === 3 && perfectPossible(p) ? 4 : p.touch;
    const from = { x: p.tx, y: p.touch === 1 ? T.h.dig : T.h.spike, z: p.tz }, X = T.halfW - AIM.inset;
    // Defenders do not know where the spike will go: until the hit they walk to their places, then they react and run.
    // So judge each from where it will stand at the hit, with only the flight to reach the spot.
    const left = Math.max(0, contactAt(p) - now), where = {};
    for (const c of foes) {
      const o = c._.shove ? { x: c._.shove.x1, z: c._.shove.z1 } : c, d = hyp(o.x, o.z, c._.gx, c._.gz);
      const f = d > 1e-6 ? Math.min(1, (left * c._.k.speed * T.walk) / d) : 0;
      where[c.id] = { x: o.x + (c._.gx - o.x) * f, z: o.z + (c._.gz - o.z) * f };
    }
    const passer = p.touch > 1 ? chain[chain.length - 1] : null, combo = comboOf(passer, p.char); // the power it would fly with
    const pw = !powers || isTutor(p.team) ? null : combo ? T.combo[combo] : T.power[p.char.kind];
    const found = [];
    const nx = Math.round((2 * X) / T.open.step), xs = Array.from({ length: nx + 1 }, (_, i) => -X + (2 * X * i) / nx); // the same both ways round
    for (const x of xs) for (let d = AIM.inset + 0.4; d <= T.halfL - AIM.inset + 1e-6; d += T.open.step) {
      const path = spikePath(p.team, from, { x, z: -s * d }, charge, pw), tc = timeAtHeight(path, T.h.dig);
      const q = at(path, tc);
      let best = -9;
      for (const c of foes) best = Math.max(best, spare(c, q.x, q.z, tc, where[c.id]) - lead[other(p.team)]);
      if (best < -T.open.margin) found.push({ x, z: -s * d, v: best }); // open with room to spare, so the spot is sure
    }
    found.sort((a, b) => a.v - b.v);
    const out = [];
    for (const f of found) if (out.every((o) => hyp(o.x, o.z, f.x, f.z) >= T.open.apart)) { out.push({ x: f.x, z: f.z }); if (out.length === 2) break; }
    return out;
  }
  function playView(team) {
    if (serveS && serveS.ready) {                             // the serve is a play too: touch 0, direction only
      const c = serveS.char;
      return { team: serveS.team, charId: c.id, touch: 0, charge: 0, x: c.x, z: c.z, contactIn: null, window: null, choices: [], queued: null, perfect: false, open: [] };
    }
    if (!play) return null;
    const p = play, mine = p.team === team, contact = contactAt(p);
    const q = p.queued;
    return {
      team: p.team, charId: p.char.id, touch: p.touch, charge: p.touch, x: p.tx, z: p.tz,
      contactIn: Math.max(0, (mine || p.touch === 1 ? contact : hitAt(p)) - now), window: contact - p.startAt,
      choices: mine ? p.choices.map((h) => ({ slot: h.slot, charId: h.char.id, x: h.x, z: h.z, combo: comboOf(p.char, h.char) })) : [],
      queued: !mine || !q ? null : q.kind === 'pass' ? { kind: 'pass', targetId: q.target.id } : { kind: 'spike', spot: { ...q.spot } },
      perfect: mine && p.touch > 1 ? perfectPossible(p) : mine && !p.dive,
      open: mine && !p.dive ? openSpots(p) : [],
    };
  }
  function barOf(team) {
    if (!(serveS && serveS.team === team && serveS.ready)) return null;
    return { kind: 'serve', charId: serveS.char.id, marker: serveS.stopped ?? serveMarker(), white: SERVE_WHITE, green: SERVE_GREEN, stopped: serveS.stopped != null };
  }
  function askOf(team) {
    if (save) return save.team === team ? 'save' : null;
    if (serveS) return serveS.team === team && serveS.ready && serveS.contactAt == null ? 'serve' : null;
    if (state.phase !== 'rally' || !play) return null;
    if (play.team === team) return play.dive ? null : 'aim';
    return jumpers(team).length ? 'block' : null;
  }
  // While a serve waits: who serves, whether this side may change it, and who has served this round. left: real seconds to serve.
  function serveOf(team) {
    const S = serveS;
    if (state.phase !== 'serve' || !S || S.contactAt != null) return null;
    const used = turns[S.team].used;
    const left = S.firstReady == null ? T.serve.auto : clamp((T.serve.auto * pace + lead[S.team] - (now - S.firstReady)) / pace, 0, T.serve.auto); // on a late screen it looks normal
    return { team: S.team, charId: S.char.id, canPick: team === S.team && S.canPick, options: serveOrder[S.team].map((c) => ({ charId: c.id, used: used.has(c) })), left };
  }
  function statusOf(c, team) {
    if (c.frozen) return 'frozen';
    if (serveS && serveS.char === c) return 'serve';
    if (play && play.char === c) return 'onit';
    if (play && play.team === c.team && c.team === team && play.queued && play.queued.target === c) return 'next';
    return canBlock(c.team) && isFront(c) && now >= c._.lock ? 'block' : 'idle';
  }
  function viewOf(team) {
    const status = {};
    for (const c of state.chars) status[c.id] = statusOf(c, team);
    return { ask: askOf(team), bar: barOf(team), save: save && save.team === team ? { left: Math.max(0, save.until - now) } : null, play: playView(team), serve: serveOf(team), status };
  }
  function publish() {
    state.time = now;
    const v = viewOf('player');
    state.play = v.play; state.bar = v.bar; state.save = v.save; state.ask = v.ask; state.serve = v.serve;
    for (const c of state.chars) c.status = v.status[c.id];
  }

  // -------------------------------------------------------------- bots: the same view, the same inputs, a person's delays
  function botApi(team) {
    return {
      team, state, resolveAim, pace,
      get now() { return now; },
      view: () => viewOf(team),
      release: (v) => doRelease(team, v),
      tap: (id = null) => doTap(team, id),
    };
  }
  let botCount = 0;
  const api = { player: botApi('player'), rival: botApi('rival') };
  if (playerBot) bots.player = createBot(playerBot, 'player', makeRng(seed * 104729 + 3));
  if (rivalBot) bots.rival = createBot(rivalBot, 'rival', makeRng(seed * 15485863 + 5));
  function setBot(team, level) {                            // at any time; what is already queued stays
    if (bots[team] === undefined) return;
    lead[team] = 0;
    bots[team] = level ? createBot(level, team, makeRng(seed * 32452843 + 7 * ++botCount + (team === 'player' ? 0 : 3))) : null;
  }

  // -------------------------------------------------------------- clock
  function tick(h) {
    now += h; phaseT += h;
    if (save && now >= save.until) save = null;
    if (bots.player) bots.player.update(api.player, h);
    if (bots.rival) bots.rival.update(api.rival, h);
    if (state.phase === 'serve') updateServe();
    prepareContact();
    moveChars(h);
    if (state.phase === 'rally') {
      if (play && now >= contactAt(play)) doContact();
      updateBalls(h);
      if (state.phase === 'rally') checkSave();
    } else if (state.phase === 'point' || state.phase === 'end') {
      updateBalls(h);
      if (state.phase === 'point' && phaseT >= T.pointPause * pace) beginServe(); // the pause stays in real seconds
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
        while (acc >= T.step - 1e-9) { acc -= T.step; tick(T.step * pace); } // T.pace: the one place match time is slowed
        publish();
      }
      const out = events; events = [];
      return out;
    },
    view: viewOf,
    releaseAs(team, v, { at: t } = {}) { const r = doRelease(team, v, seen(team, t)); publish(); return r; },
    tapAs(team, charId = null, { at: t } = {}) { const r = doTap(team, charId, seen(team, t)); publish(); return r; },
    release: (v) => match.releaseAs('player', v),
    tap: (id = null) => match.tapAs('player', id),
    setBot,
    tutor,
  };
  publish();
  return match;
}
