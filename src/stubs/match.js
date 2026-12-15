// Stub match: a small, playable stand-in for src/match.js (docs/module-contract.md v2). It covers every state
// field and event the shell reads, with rough rules. Loaded with ?stub=1, ?stub=match, or if the real one is missing.
export const T = { firstTo: 7 };
export const ROSTER = [
  { id: 'ember', speed: 3.4, reach: 0.65 }, { id: 'glace', speed: 2.9, reach: 0.65 }, { id: 'mirage', speed: 3.1, reach: 0.65 },
  { id: 'boulder', speed: 2.3, reach: 1.15 }, { id: 'wisp', speed: 3.8, reach: 0.65 }, { id: 'milo', speed: 3.2, reach: 0.7 },
];
const POS = { 4: [-3, 2], 3: [0, 2], 2: [3, 2], 5: [-3, 6.8], 6: [0, 7.2], 1: [3, 6.8] };
const NEXT = { 2: 1, 1: 6, 6: 5, 5: 4, 4: 3, 3: 2 };
const STYLE = { ember: 'fire', glace: 'ice', mirage: 'twin', boulder: 'heavy', wisp: 'ghost', milo: 'clean' };
const COMBOS = { 'ember+glace': ['steam', 'Steam Blast'], 'boulder+ember': ['meteor', 'Meteor'], 'mirage+wisp': ['phantom', 'Phantom Twins'] };
const other = (t) => (t === 'player' ? 'rival' : 'player');
const sgn = (t) => (t === 'player' ? 1 : -1);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createMatch({ seed = 1, firstTo = T.firstTo, playerBot = null } = {}) {
  let s = seed >>> 0 || 1;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  let ev = [], f = null, wait = 0, botAt = 0, ballId = 0, lockT = 0, saveCd = 0, lastTouch = null, serveBar = 0;
  const bots = { rival: true, player: !!playerBot };
  const chars = [];
  for (const team of ['player', 'rival']) {
    ROSTER.forEach((r, i) => chars.push({ id: `${team[0]}-${r.id}`, kind: r.id, team, pos: [4, 3, 2, 5, 6, 1][i], x: 0, y: 0, z: 0,
      yaw: 0, mode: 'idle', modeSeq: 0, modeDur: 0, frozen: 0, status: 'idle', speed: r.speed, reach: r.reach, hold: 0, goal: null }));
  }
  const st = { phase: 'menu', score: { player: 0, rival: 0 }, serving: 'player', timeScale: 1, time: 0, chars, balls: [], play: null, bar: null, save: null, ask: null };
  const byId = (id) => chars.find((c) => c.id === id);
  const squad = (t) => chars.filter((c) => c.team === t);
  const home = (c) => ({ x: POS[c.pos][0] * sgn(c.team), z: POS[c.pos][1] * sgn(c.team) });
  const emit = (type, o = {}) => ev.push({ type, ...o });
  const mode = (c, m, dur = 0) => { if (!dur && c.mode === m) return; c.mode = m; c.modeDur = dur; c.modeSeq++; c.hold = dur; };
  const front = (c) => c.pos >= 2 && c.pos <= 4;
  squad('player').concat(squad('rival')).forEach((c) => Object.assign(c, home(c)));

  function serve(team) {
    st.phase = 'serve'; st.serving = team; st.play = st.save = null; st.balls = []; f = null; lastTouch = null; serveBar = 0;
    for (const c of chars) { c.frozen = 0; c.goal = null; }
    const c = squad(team).find((q) => q.pos === 1);
    c.goal = { x: 3 * sgn(team), z: 10 * sgn(team) };
    st.bar = { kind: 'serve', charId: c.id, marker: 0, white: [0.55, 0.95], green: [0.72, 0.85], stopped: false };
    st.balls = [{ id: ++ballId, x: c.x, y: 1.2, z: c.z, vx: 0, vy: 0, vz: 0, style: 'plain', visible: true, real: true, landing: null }];
    botAt = 1.4; emit('serveReady', { team, charId: c.id });
  }
  // one flight of the ball: straight in x and z, a parabola in y
  function fly(to, dur, h, info) {
    const b = st.balls[0];
    f = { x0: b.x, y0: b.y, z0: b.z, x1: to.x, y1: to.y, z1: to.z, t: 0, dur, h, ...info };
    b.landing = info.over ? { x: to.x, z: to.z, u: 0 } : null;
    b.style = info.style || 'plain';
  }
  function zone(bar) { const m = bar.marker, i = (r) => m >= r[0] && m <= r[1]; return i(bar.green) ? 'green' : i(bar.white) ? 'white' : 'red'; }
  function over(c, dir, power, kind) {
    const b = st.balls[0], t = c.team, d = -sgn(t);
    const dz = d * Math.max(0.2, Math.abs(dir ? dir.z : 1)), dx = dir ? dir.x : 0;
    const wild = power === 'red' ? 2.2 : 0.4, depth = power === 'red' ? 3 : 6;
    const k = (d * depth - b.z) / dz;
    const to = { x: clamp(b.x + dx * k, -4, 4) + (rnd() - 0.5) * wild, y: 0.28, z: d * depth + (rnd() - 0.5) * 2 };
    let style = 'plain';
    if (kind === 'attack') {
      style = STYLE[c.kind];
      const mate = lastTouch && byId(lastTouch);
      const combo = mate && mate.team === t && COMBOS[[mate.kind, c.kind].sort().join('+')];
      if (combo) { style = combo[0]; emit('combo', { id: combo[0], name: combo[1], team: t, charIds: [mate.id, c.id] }); }
      emit('power', { kindId: c.kind, team: t, style });
      if (c.kind === 'boulder') emit('quake', { x: to.x, z: to.z, radius: 3, team: other(t) });
    }
    fly(to, power === 'green' ? 1.15 : power === 'white' ? 1.5 : 2, power === 'green' ? 1.6 : 3, { over: true, to: other(t), style, power });
    st.play = null; st.bar = null; lastTouch = null; botAt = 0.45 + rnd() * 0.3;
  }
  function contact(c, kind, extra = {}) { const b = st.balls[0]; emit('contact', { team: c.team, charId: c.id, kind, x: b.x, y: b.y, z: b.z, power: null, timing: null, style: b.style, touch: st.play ? st.play.touch : 0, ...extra }); }
  function timing(bar) { const m = bar.marker; return zone(bar) === 'green' ? 'perfect' : m < bar.green[0] ? 'early' : 'late'; }
  function assign(c, touch) {
    const mates = squad(c.team).filter((q) => q !== c && !q.frozen && front(q));
    const left = f.dur - f.t;
    st.play = { team: c.team, charId: c.id, touch, contactIn: left, suggestId: mates.length ? mates[(rnd() * mates.length) | 0].id : null, queued: null, targetId: null };
    const g = [0, 0.1, 0.16, 0.24][touch];
    st.bar = { kind: 'attack', charId: c.id, marker: 0, white: [0.45, 1], green: [0.9 - g, 0.9], stopped: false, t0: f.t };
    c.goal = { x: f.x1, z: f.z1 + 0.35 * sgn(c.team) };
    botAt = 0.25 + left * 0.6;
  }
  const canReach = (c) => !c.frozen && Math.hypot(c.x - f.x1, c.z - f.z1) - c.reach <= c.speed * (f.dur - f.t);
  function point(team, reason) {
    st.score[team]++; st.phase = 'point'; st.play = st.bar = st.save = null; st.timeScale = 1; f = null; wait = 1.8;
    emit('point', { team, reason });
    for (const c of chars) { c.goal = null; mode(c, c.team === team ? 'cheer' : 'sad', 1.6); }
    if (st.serving !== team) { emit('rotate', { team }); for (const c of squad(team)) c.pos = NEXT[c.pos]; }
    st.serving = team;
  }
  function arrive() {
    const b = st.balls[0], p = st.play;
    if (!p) { emit('land', { x: b.x, z: b.z, team: b.z > 0 ? 'player' : 'rival' }); emit('bounce', { x: b.x, y: 0.28, z: b.z });
      const out = Math.abs(b.x) > 4.5 || Math.abs(b.z) > 9; return point(out ? f.to : other(f.to), out ? 'out' : 'land'); }
    const c = byId(p.charId);
    let q = p.queued;
    if (!q) q = p.touch < 3 && p.suggestId && !(bots[c.team] && rnd() < 0.15) ? 'pass' : 'attack';
    if (f.style === 'ice' && f.over) { c.frozen = 3; emit('freeze', { charId: c.id }); } else if (c.frozen) c.frozen--;
    if (q === 'pass') {
      contact(c, p.touch === 1 ? 'dig' : 'set'); mode(c, p.touch === 1 ? 'dig' : 'set', 0.4);
      const m = byId(p.targetId || p.suggestId); lastTouch = c.id;
      fly({ x: clamp(m.x * 0.8, -3.6, 3.6), y: p.touch === 1 ? 2.15 : 2.9, z: 1.6 * sgn(c.team) }, 1.35, 2.6, { to: c.team });
      assign(m, p.touch + 1); if (c.frozen) mode(c, 'frozen');
    } else {
      const bar = st.bar || {}, had = !!p.dir || bots[c.team];
      if (bots[c.team]) bar.marker = 0.4 + rnd() * 0.5;
      const pw = had ? zone(bar) : 'red';
      contact(c, 'attack', { power: pw, timing: p.dir ? timing(bar) : null });
      mode(c, 'spike', 0.5); over(c, p.dir || { x: (rnd() - 0.5) * 0.9, z: -sgn(c.team) }, pw, 'attack');
    }
  }
  function ask() {
    if (st.save) return 'save';
    if (st.phase === 'serve') return st.serving === 'player' && !st.bar.stopped ? 'serve' : null;
    if (st.phase !== 'rally' || !f) return null;
    if (st.play) return st.play.team === 'player' ? 'play' : st.play.touch === 3 ? 'block' : null;
    return f.over && f.to === 'player' ? 'receive' : null;
  }
  function doServe(team, dir) {
    const c = byId(st.bar.charId); st.bar.stopped = true;
    const pw = zone(st.bar), tm = timing(st.bar);
    mode(c, 'serve', 0.5); wait = 0.2; st.pending = () => { const b = st.balls[0]; b.y = 2.5; contact(c, 'serve', { power: pw, timing: tm }); st.phase = 'rally'; over(c, dir, pw, 'serve'); c.goal = null; };
  }
  const api = {
    state: st,
    start() { st.score.player = st.score.rival = 0; st.phase = 'serve'; emit('matchStart'); serve('player'); },
    tap(id) {
      const c = byId(id); if (!c || c.team !== 'player') return 'idle';
      const a = ask();
      if (c.frozen) { emit('refused', { charId: id, reason: 'frozen' }); return 'frozen'; }
      if (a === 'receive') {
        if (lockT > 0) return 'locked';
        if (!canReach(c)) { lockT = 0.25; emit('refused', { charId: id, reason: 'far' }); return 'far'; }
        assign(c, 1); return 'receive';
      }
      if (a === 'play' && id !== st.play.charId) { Object.assign(st.play, { queued: 'pass', targetId: id, dir: null }); return 'pass'; }
      if (a === 'block' && front(c)) { mode(c, 'block', 0.6); if (f.dur - f.t < 0.4) st.blocked = c; return 'block'; }
      return 'idle';
    },
    swipe(dir) {
      const a = ask();
      if (a === 'serve') { doServe('player', dir); return 'serve'; }
      if (a === 'play' || (st.play && st.play.team === 'player')) { if (!st.bar.stopped) st.bar.stopped = true; Object.assign(st.play, { queued: 'attack', dir }); return 'attack'; }
      if (a === 'save') {
        const c = squad('player').filter((q) => !q.frozen).sort((m, n) => Math.hypot(m.x - f.x1, m.z - f.z1) - Math.hypot(n.x - f.x1, n.z - f.z1))[0];
        st.save = null; st.timeScale = 1; c.x = f.x1; c.z = f.z1 + 0.5; mode(c, 'dive', 0.6); contact(c, 'dive');
        const m = squad('player').find((q) => q !== c && q.pos === 3) || squad('player').find((q) => q !== c); lastTouch = c.id;
        fly({ x: m.x, y: 2.15, z: 1.8 }, 1.6, 3.2, { to: 'player' }); assign(m, 2); return 'save';
      }
      return 'idle';
    },
    step(real) {
      if (st.save) { st.save.left -= real; if (st.save.left <= 0) { st.save = null; st.timeScale = 1; } }
      const dt = real * st.timeScale; st.time += dt; lockT -= dt; saveCd -= dt; wait -= dt; botAt -= dt;
      const b = st.balls[0];
      if (st.phase === 'serve') {
        const c = byId(st.bar.charId);
        if (st.pending) { if (wait <= 0) { const p = st.pending; st.pending = null; p(); } } else {
          serveBar += dt * 0.9; st.bar.marker = 1 - Math.abs((serveBar % 2) - 1);
          if (Math.hypot(c.x - c.goal.x, c.z - c.goal.z) < 0.1) mode(c, 'serveHold');
          if (bots[st.serving] && botAt <= 0) doServe(st.serving, { x: (rnd() - 0.5) * 0.7 - 0.3 * sgn(st.serving), z: -sgn(st.serving) });
        }
        if (st.phase === 'serve') Object.assign(b, { x: c.x, z: c.z - 0.4 * sgn(c.team), y: 1.3 });
      } else if (st.phase === 'rally' && f) {
        f.t += dt; const u = Math.min(1, f.t / f.dur), px = b.x, py = b.y, pz = b.z;
        b.x = f.x0 + (f.x1 - f.x0) * u; b.z = f.z0 + (f.z1 - f.z0) * u; b.y = f.y0 + (f.y1 - f.y0) * u + 4 * f.h * u * (1 - u);
        if (dt > 0) { b.vx = (b.x - px) / dt; b.vy = (b.y - py) / dt; b.vz = (b.z - pz) / dt; }
        if (b.landing) b.landing.u = u;
        b.visible = !(f.style === 'ghost' && u > 0.2 && u < 0.6);
        if (st.play) st.play.contactIn = f.dur - f.t;
        if (st.bar && !st.bar.stopped) st.bar.marker = clamp((f.t - st.bar.t0) / (f.dur - st.bar.t0), 0, 1);
        if (f.over && !st.play && bots[f.to] && botAt <= 0) {
          const c = squad(f.to).filter(canReach).sort((m, n) => Math.hypot(m.x - f.x1, m.z - f.z1) - Math.hypot(n.x - f.x1, n.z - f.z1))[0];
          if (c && rnd() > 0.12) assign(c, 1); else botAt = 9;
        }
        if (f.over && f.to === 'player' && !st.play && !st.save && !bots.player && saveCd <= 0 && f.dur - f.t < 0.2) {
          st.save = { left: 0.5 }; st.timeScale = 0.2; saveCd = 12; emit('saveStart');
        }
        if (u >= 1) {
          if (st.blocked && st.play && st.play.team === 'rival') { const c = st.blocked; st.blocked = null; contact(c, 'block'); over(c, null, 'white', 'block'); } else { st.blocked = null; arrive(); }
        }
      } else if (st.phase === 'point' && wait <= 0) {
        const w = ['player', 'rival'].find((t) => st.score[t] >= firstTo);
        if (w) { st.phase = 'end'; st.balls = []; emit('matchEnd', { winner: w }); } else serve(st.serving);
      }
      const a = st.ask = ask();
      for (const c of chars) {
        c.hold -= dt;
        const g = c.goal || home(c), dx = g.x - c.x, dz = g.z - c.z, d = Math.hypot(dx, dz);
        if (st.play && c.id !== st.play.charId && c.goal && st.phase === 'rally') c.goal = null;
        if (!c.frozen && c.hold <= 0) {
          if (d > 0.06) { const m = Math.min(d, c.speed * dt); c.x += dx / d * m; c.z += dz / d * m; c.yaw = Math.atan2(dx, dz); mode(c, 'run'); } else {
            c.yaw = c.team === 'player' ? Math.PI : 0; if (c.mode !== 'serveHold') mode(c, st.phase === 'rally' ? 'ready' : 'idle'); }
        } else if (c.frozen && c.hold <= 0) mode(c, 'frozen');
        c.y = (c.mode === 'spike' || c.mode === 'block') && c.hold > 0 ? Math.sin(clamp(1 - c.hold / c.modeDur, 0, 1) * Math.PI) * 0.7 : 0;
        const p = st.play;
        c.status = c.frozen ? 'frozen' : c.team !== 'player' ? 'idle' : a === 'serve' && c.id === st.bar.charId ? 'serve'
          : a === 'receive' || a === 'save' ? (canReach(c) ? 'go' : 'far') : a === 'play' ? (c.id === p.charId ? 'onit' : p.targetId === c.id && p.queued === 'pass' ? 'next' : 'idle')
          : a === 'block' && front(c) ? 'block' : 'idle';
      }
      const out = ev; ev = []; return out;
    },
  };
  return api;
}
