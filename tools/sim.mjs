// Plays many matches without a browser, checks every rule of controls v2 on each one, prints the balance numbers.
//   node tools/sim.mjs [matches per test = 40] [--only casual:normal] [--trace seed] [--set dash=0.8,charge.3=1]
// Rules are checked from events, views and positions only, so a wrong counter inside match.js cannot hide one.
// Exit code 1 on any broken rule or any target missed. Tests run in parallel worker threads.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { cpus } from 'node:os';
import { createMatch, makeRng, resolveAim, ROSTER, T, AIM } from '../src/match.js';
import { createBot, LEVELS } from '../src/bot.js';

const args = isMainThread ? process.argv.slice(2) : workerData.args;
const N = Number(args.find((a) => /^\d+$/.test(a))) || 40;
const opt = (k) => { const i = args.indexOf('--' + k); return i < 0 ? null : args[i + 1]; };
for (const kv of (opt('set') || '').split(',').filter(Boolean)) { // try a tuning number without editing it
  const [k, v] = kv.split('='), path = k.split('.'), last = path.pop(), o = path.reduce((a, b) => a[b], T);
  if (o?.[last] === undefined) throw new Error('no tuning number ' + k);
  o[last] = Number(v);
}
const other = (t) => (t === 'player' ? 'rival' : 'player');
const NEXT = { 2: 1, 1: 6, 6: 5, 5: 4, 4: 3, 3: 2 };
const BASE = { 4: [-3, 2], 3: [0, 2], 2: [3, 2], 5: [-3, 6.8], 6: [0, 7.2], 1: [3, 6.8] }; // the player side's places, as in match.js
const KINDS = new Set(['serve', 'pass', 'spike', 'block', 'dive']);
const STYLES = new Set(['plain', 'fire', 'ice', 'twin', 'heavy', 'ghost', 'clean', 'steam', 'meteor', 'phantom']);
const inc = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// ---------------------------------------------------------------- a person outside the match
// A bot driven from outside through view, resolveAim, releaseAs and tapAs, seeing everything `delay` seconds late.
function person(match, team, level, seed, delay) {
  const bot = createBot(level, team, makeRng(seed)), seen = [];
  let snap = null;
  const api = {
    team, resolveAim,
    get state() { return snap.state; },
    get now() { return snap.at; },
    view: () => snap.view,
    release: (v) => match.releaseAs(team, v, delay ? { at: snap.at } : {}),
    tap: (id = null) => match.tapAs(team, id, delay ? { at: snap.at } : {}),
  };
  return () => {
    const st = match.state;
    seen.push({ at: st.time, view: match.view(team), state: delay ? { chars: st.chars.map((c) => ({ ...c, _: undefined })), balls: st.balls.map((b) => ({ ...b })) } : st });
    while (seen.length > 1 && seen[1].at <= st.time - delay + 1e-9) seen.shift();
    snap = seen[0];
    if (snap.at <= st.time - delay + 1e-9) bot.update(api);
  };
}

// The play lane's in-page test player, as it describes it (a test tool that reads view.play.open, which a person never sees):
// cycles the spike touch 1, 2, 3 and the pass slot left, mid, right per rally, aims at the shown open spots in turn or else at fixed
// mid-court spots, releases 0.25 to 0.45 s after a play starts (0.15 s every 5th rally) after a 150 ms drag, blocks with one tap when the
// rival's play has touch 2 or 3 and under 0.3 s left, takes every save.
function driver(match, team, seed) {
  const r = makeRng(seed), s = team === 'player' ? 1 : -1, own = (from, to) => ({ x: (to.x - from.x) * s, z: -(to.z - from.z) * s });
  let n = 0, key = '', plan = null, blocked = '';
  return () => {
    const st = match.state, v = match.view(team), p = v.play, k = st.score.player + st.score.rival;
    if (v.ask === 'serve') {
      if (!plan || plan.key !== 'serve' + k) plan = { key: 'serve' + k, at: st.time + 0.3 };
      if (!plan.done && st.time >= plan.at && Math.abs(v.bar.marker - 0.5) < 0.06) { plan.done = true; match.releaseAs(team, { x: 0, z: 6 }); }
    } else if (v.ask === 'aim') {
      if (key !== `${k}:${p.charId}${p.touch}`) { key = `${k}:${p.charId}${p.touch}`; plan = { at: st.time + (k % 5 === 4 ? 0.15 : r.range(0.25, 0.45)) + 0.15 }; }
      if (!plan.done && st.time >= plan.at) {
        plan.done = true;
        let to;
        if (p.touch >= (k % 3) + 1 || p.touch === 3 || !p.choices.length) { n++; to = p.open.length ? p.open[n % p.open.length] : { x: ((n % 3) - 1) * 2.5, z: -5.5 * s }; }
        else { const slot = ['left', 'mid', 'right'][(k + Math.floor(k / 3)) % 3]; to = p.choices.find((h) => h.slot === slot) || p.choices[0]; }
        match.releaseAs(team, own(p, to));
      }
    } else if (v.ask === 'block' && p && p.touch >= 2 && p.contactIn < 0.3 && blocked !== p.charId + p.touch) { blocked = p.charId + p.touch; match.tapAs(team, null); }
    else if (v.ask === 'save') match.tapAs(team, null);
  };
}

// ---------------------------------------------------------------- one match, checked
function stats() {
  return {
    n: 0, wins: 0, time: 0, rallies: 0, crossings: 0, pts: { player: 0, rival: 0 }, reasons: {}, spikes: {}, charge: {}, drops: 0, blocks: 0, stuff: 0,
    saves: 0, dives: 0, perfect: 0, powers: 0, windows: { 1: [], 2: [], 3: [] }, gapLow: 0, gapFrames: 0, gapMin: 9, lost: 0,
  };
}
function run(seed, setup, S, broken) {
  const { player = null, rival = null, persons = null, swap = false, opts = {}, trace = false } = setup;
  const m = createMatch({ seed, playerBot: player, rivalBot: rival, ...opts }), st = m.state;
  const tag = `${setup.name} seed ${seed}`;
  const check = (ok, msg) => { if (!ok && broken.length < 60) broken.push(`${tag} t=${st.time.toFixed(2)}: ${typeof msg === 'function' ? msg() : msg}`); };
  const byId = new Map(st.chars.map((c) => [c.id, c]));
  const P = persons && persons.driver ? { player: driver(m, 'player', seed * 31 + 1), rival: persons.driver === 2 ? driver(m, 'rival', seed * 37 + 2) : null } : persons && { player: persons.player && person(m, 'player', persons.player.level, seed * 31 + 1, persons.player.delay), rival: persons.rival && person(m, 'rival', persons.rival.level, seed * 37 + 2, persons.rival.delay) };
  const score = { player: 0, rival: 0, ...opts.score };
  let server = opts.serving || 'player', expectRotate = null, gotRotate = null, quiet = 0, over = false, real = 0;
  let count = 0, side = null, lastChar = null, cross = 0, rallyStart = 0, crossedAt = 0, blocked = false;
  const queued = { player: null, rival: null }, startOf = { player: null, rival: null }, pos = new Map(st.chars.map((c) => [c.id, c.pos]));
  let flying = null;                                         // the spike in the air: { team, spot } until it lands or is blocked
  let swapTeam = null, swapAt = 3, prev = new Map(), walked = new Map(), frozenSeen = new Set();
  const sw = makeRng(seed * 41);
  const isPerson = (team) => !!(P && P[team] && swapTeam !== team);
  m.start();
  const dt = 1 / 60;
  while (!over && real < 900) {
    if (swap && real >= swapAt && (swapTeam || st.phase === 'rally')) {  // a side drops out mid-rally, a bot plays on, then they are back
      if (swapTeam) { m.setBot(swapTeam, null); swapTeam = null; swapAt = real + sw.range(3, 9); }
      else { swapTeam = sw() < 0.5 ? 'player' : 'rival'; m.setBot(swapTeam, 'normal'); swapAt = real + sw.range(1, 6); inc(S, 'swaps'); }
    }
    if (P) { if (P.player && swapTeam !== 'player') P.player(); if (P.rival && swapTeam !== 'rival') P.rival(); }
    for (const team of ['player', 'rival']) {                // what each side could see just before this step
      const v = m.view(team), p = v.play;
      if (p && p.team === team && p.touch > 0) {
        check(p.choices.length <= 3 && new Set(p.choices.map((h) => h.slot)).size === p.choices.length, 'choices: at most three, one per slot');
        check(p.choices.every((h) => h.charId !== p.charId && byId.get(h.charId).team === team && !byId.get(h.charId).frozen), 'a choice is the hitter, a rival or frozen');
        check(p.touch < 3 || !p.choices.length, 'pass choices on touch 3');
        check(p.open.length <= 2, 'more than two open spots');
        if (startOf[team]?.key !== p.charId + p.touch) { startOf[team] = { key: p.charId + p.touch, window: p.window, touch: p.touch }; S.windows[p.touch].push(p.window); }
        queued[team] = p.queued;
      } else if (!p || p.team !== team) queued[team] = null;
      const o = m.view(other(team)).play;
      if (o && o.team === team) check(o.queued === null && !o.choices.length && !o.open.length, 'the other side can see what was queued');
    }
    const evs = m.step(dt);
    real += dt; quiet += dt;
    if (st.phase === 'rally') {
      for (const team of ['player', 'rival']) {
        const ids = new Set([st.play?.charId]), list = st.chars.filter((c) => c.team === team && !ids.has(c.id) && c.mode !== 'frozen' && c.mode !== 'block' && c.y === 0);
        for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
          const d = dist(list[i], list[j]); S.gapFrames++; S.gapMin = Math.min(S.gapMin, d); if (d < 1.5) S.gapLow++;
        }
      }
    }
    for (const c of st.chars) {
      const s = c.team === 'player' ? 1 : -1, p = prev.get(c.id);
      check(Number.isFinite(c.x + c.z + c.yaw + c.y), () => `${c.id} position is not a number`);
      check(c.z * s > 0.3 && Math.abs(c.x) < 6.5 && Math.abs(c.z) < 11, () => `${c.id} left its half`);
      if (c.frozen) frozenSeen.add(c.id);
      if (p && st.phase === 'rally') { const d = dist(c, p); check(d < 0.36, () => `${c.id} jumped ${d.toFixed(2)} m in one frame`); walked.set(c.id, (walked.get(c.id) || 0) + d); }
      prev.set(c.id, { x: c.x, z: c.z });
    }
    for (const b of st.balls) check(Number.isFinite(b.x + b.y + b.z) && b.y > 0 && STYLES.has(b.style) && b.charge >= 0 && b.charge <= 4, 'bad ball');
    check(st.phase !== 'rally' || st.balls.filter((b) => b.real).length === 1, 'not exactly one real ball');
    check(st.timeScale === 1, 'slow motion');
    for (const e of evs) {
      quiet = 0;
      if (trace && e.type !== 'bounce') console.log(st.time.toFixed(2).padStart(7), JSON.stringify(e, (k, v) => (typeof v === 'number' ? +v.toFixed(2) : v)));
      if (e.type === 'serveReady') {
        check(byId.get(e.charId).pos === 1 && e.team === server, 'server not in position 1');
        check(expectRotate === gotRotate, `rotation: expected ${expectRotate}, got ${gotRotate}`);
        expectRotate = gotRotate = null;
      }
      if (e.type === 'rotate') {
        gotRotate = e.team;
        for (const c of st.chars) { check(c.pos === (c.team === e.team ? NEXT[pos.get(c.id)] : pos.get(c.id)), `${c.id} rotated wrong`); pos.set(c.id, c.pos); }
      }
      if (e.type === 'receive') check(!byId.get(e.charId).frozen && byId.get(e.charId).team === e.team, 'a frozen or wrong receiver');
      if (e.type === 'contact') {
        check(KINDS.has(e.kind) && e.timing === undefined && (e.kind === 'serve' ? ['green', 'white', 'red'].includes(e.power) : e.power === undefined), `contact ${e.kind} carries the wrong fields`);
        flying = null;                                       // any touch ends the flight being followed
        const c = byId.get(e.charId);
        if (e.kind !== 'serve') check(dist(c, e) < (e.kind === 'block' ? (setup.lagged ? 2.2 : 1.9) /* a late tap blocks before the body has slid in */ : ROSTER.find((r) => r.id === c.kind).reach + 0.75), () => `${e.charId} ${e.kind} with the ball ${dist(c, e).toFixed(2)} m away`);
        if (e.kind === 'serve') { rallyStart = real; cross = 1; count = 0; side = null; lastChar = e.charId; crossedAt = st.time; blocked = false; walked = new Map(); frozenSeen = new Set(); }
        else if (e.kind === 'block') { S.blocks++; count = 0; side = null; blocked = true; flying = null; }
        else {
          if (side !== e.team) { count = 0; side = e.team; }
          count++;
          check(count <= 3 && e.touch === count, `touch ${e.touch}, counted ${count}`);
          check(e.charId !== lastChar, `double touch by ${e.charId}`);
          lastChar = e.charId;
          if (e.touch === 1 && !blocked && e.kind !== 'dive' && !setup.lagged) check(st.time - crossedAt >= T.minReceive - 0.02, () => `first touch ${(st.time - crossedAt).toFixed(2)} s after the ball came over`);
          blocked = false;
          if (e.kind === 'spike') {
            cross++; inc(S.spikes, e.touch); inc(S.charge, e.charge); crossedAt = st.time; side = null;
            check(e.charge === e.touch || (e.charge === 4 && e.touch === 3 && perfectNow), 'charge does not match the touches');
            // a person's spike lands exactly where it was released; a bot inside the match may release in the same step, so its
            // spike is held to the spot it flew off to
            const q = queued[e.team], ball = st.balls.find((b) => b.real);
            if (isPerson(e.team)) check(q && q.kind === 'spike', 'a spike nobody released');
            flying = setup.tutor && e.team === 'rival' ? null : { team: e.team, spot: isPerson(e.team) ? q?.spot : ball?.landing || ball };
          } else if (e.kind === 'pass') {
            if (isPerson(e.team)) check(queued[e.team]?.kind === 'pass', 'a pass nobody released');
          }
        }
        perfectNow = false;
      }
      if (e.type === 'perfectSet') { perfectNow = true; S.perfect++; }
      if (e.type === 'pop') { /* a fake: the real ball still lands on its spot */ }
      if (e.type === 'drop') { S.drops++; check(e.touch === 0 || !isPerson(e.team) || !queued[e.team], 'a drop after a release'); }
      if (setup.tutor && e.team === 'rival' && (e.type === 'power' || e.kind === 'block')) check(false, `the tutor used a ${e.type === 'power' ? 'power' : 'block'}`);
      if (e.type === 'power') { S.powers++; check(opts.powers !== false, 'a power with powers off'); }
      if (e.type === 'saveStart') { S.saves++; check(!(e.team === 'rival' ? rival : player) || setup.name.includes('person'), 'a bot was offered a save'); }
      if (e.type === 'contact' && e.kind === 'dive') S.dives++;
      if (e.type === 'land') {
        if (flying) { const d = dist(e, flying.spot); check(d < 0.05, () => `a spike landed ${d.toFixed(2)} m from where it was aimed`); }
        flying = null;
      }
      if (e.type === 'point') {
        score[e.team]++; S.pts[e.team]++;
        check(score[e.team] === st.score[e.team], 'score does not add up');
        check(['land', 'drop', 'out'].includes(e.reason), `point for ${e.reason}`);
        check(e.reason !== 'out', 'a ball went out: spots must be clamped inside');
        inc(S.reasons, e.reason);
        S.rallies++; S.crossings += cross;
        if (real - rallyStart > 6) for (const c of st.chars) if (!frozenSeen.has(c.id)) check((walked.get(c.id) || 0) > 0.8, () => `${c.id} stood still through a rally`);
        if (server !== e.team) expectRotate = e.team;
        server = e.team;
      }
      if (e.type === 'matchEnd') {
        over = true;
        check(score[e.winner] === (opts.firstTo || T.firstTo), 'match ended at the wrong score');
        S.wins += e.winner === 'player';
      }
    }
    check(quiet < 15, 'nothing happened for 15 s');
    if (broken.length >= 60) break;
  }
  check(over || broken.length, 'match did not end in 900 s');
  S.n++; S.time += real;
}
let perfectNow = false;

// ---------------------------------------------------------------- tests
const L = (name, delay = 0) => ({ level: name, delay });
// Plays like the play lane's in-page player (docs/game-notes.md): a person's pace (0.25 to 0.5 s to react, then a 150 ms drag),
// passes to any choice, and spikes somewhere over the net without hunting for a gap. A new person, roughly.
const SCRIPT = { ...LEVELS.casual, react: [0.4, 0.65], look: 1, aimSd: 0, early: 0.3, combo: 0.2 };
const TESTS = [
  { name: 'casual v casual', player: 'casual', rival: 'casual', fair: true, target: true },
  { name: 'good v good', player: 'good', rival: 'good', fair: true, target: true },
  { name: 'script v script', player: SCRIPT, rival: SCRIPT, fair: true, target: true },
  { name: 'script v normal (the rival on phones)', player: SCRIPT, rival: 'normal', newcomer: true, target: true },
  // the play lane's test player: it reads view.play.open, which no person sees, so it is held to rally length, not fairness.
  // Against itself both sides run the same cycle in lockstep, so the score says which side the cycle favours, nothing more.
  { name: 'driver v normal (the play lane test player)', rival: 'normal', persons: { driver: 1 }, target: true },
  { name: 'driver v driver', rival: null, persons: { driver: 2 }, rallyOnly: true },
  { name: 'casual v normal', player: 'casual', rival: 'normal' },
  { name: 'casual v easy', player: 'casual', rival: 'easy' },
  { name: 'good v hard', player: 'good', rival: 'hard' },
  { name: 'two persons, casual, no delay', rival: null, persons: { player: L('casual'), rival: L('casual') }, fair: true, target: true },
  { name: 'two persons, guest 0.1 s late', rival: null, persons: { player: L('casual'), rival: L('casual', 0.1) }, fair: true, lagged: true },
  { name: 'two persons, guest 0.25 s late', rival: null, persons: { player: L('casual'), rival: L('casual', 0.25) }, fair: true, lagged: true },
  { name: 'two persons, host 0.25 s late', rival: null, persons: { player: L('casual', 0.25), rival: L('casual') }, fair: true, lagged: true },
  { name: 'two persons, sides handed to a bot and back', rival: null, persons: { player: L('casual'), rival: L('casual') }, swap: true },
  { name: 'first match: powers off', player: 'casual', rival: 'casual', opts: { powers: false } },
  { name: 'tutorial rival', player: 'casual', rival: 'tutor', tutor: true, small: true },
  { name: 'from 4-5, rival serves first', player: 'casual', rival: 'normal', opts: { score: { player: 4, rival: 5 }, serving: 'rival' }, small: true },
];

if (!isMainThread) {
  const t = TESTS[workerData.i], S = stats(), broken = [];
  const n = t.small ? Math.ceil(N / 4) : t.persons ? N * 2 : N;
  for (let i = 1; i <= n && broken.length < 60; i++) run(1000 * workerData.i + i, t, S, broken);
  parentPort.postMessage({ S, broken });
} else if (opt('trace')) {
  const t = TESTS.find((x) => x.name.startsWith((opt('only') || 'casual v casual').replace(':', ' v '))) || TESTS[0];
  const broken = [];
  run(Number(opt('trace')), { ...t, trace: true }, stats(), broken);
  console.log(broken.join('\n') || 'rules ok');
  process.exit(broken.length ? 1 : 0);
} else {
  const t0 = Date.now(), broken = [];
  const pick = opt('only') ? TESTS.map((t, i) => [t, i]).filter(([t]) => t.name === opt('only').replace(':', ' v ')) : TESTS.map((t, i) => [t, i]);
  const results = new Array(TESTS.length);
  let next = 0;
  await new Promise((done) => {
    let running = 0;
    const go = () => {
      if (next >= pick.length && !running) return done();
      while (running < Math.max(2, cpus().length - 1) && next < pick.length) {
        const [, i] = pick[next++]; running++;
        const w = new Worker(new URL(import.meta.url), { workerData: { i, args } });
        w.on('message', (r) => { results[i] = r; });
        w.on('error', (e) => { broken.push(`${TESTS[i].name}: ${e.stack}`); });
        w.on('exit', () => { running--; go(); });
      }
    };
    go();
  });
  const pc = (a, b) => (b ? `${((100 * a) / b).toFixed(0)}%` : '-');
  const share = (o, keys) => { const s = Object.values(o).reduce((a, b) => a + b, 0); return keys.map((k) => `${k} ${pc(o[k] || 0, s)}`).join('  '); };
  const q = (a, p) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.floor(p * (b.length - 1))].toFixed(2) : '-'; };
  let total = 0;
  for (const [t, i] of pick) {
    const r = results[i];
    if (!r) continue;
    const { S } = r; broken.push(...r.broken); total += S.n;
    const ptShare = S.pts.player / (S.pts.player + S.pts.rival), cr = S.crossings / S.rallies, secs = S.time / S.n;
    console.log(`\n${t.name}: ${S.n} matches, player side wins ${pc(S.wins, S.n)} (${(100 * ptShare).toFixed(1)}% of points)`);
    console.log(`  time        match ${secs.toFixed(0)} s, ${cr.toFixed(2)} balls over the net per rally (serve included)`);
    console.log(`  spikes      on touch ${share(S.spikes, ['1', '2', '3'])}   charge ${share(S.charge, ['1', '2', '3', '4'])}`);
    console.log(`  points      ${share(S.reasons, ['land', 'drop'])}   per match: drops ${(S.drops / S.n).toFixed(1)}, blocks ${(S.blocks / S.n).toFixed(1)}, perfect sets ${(S.perfect / S.n).toFixed(1)}, powers ${(S.powers / S.n).toFixed(1)}, saves ${(S.saves / S.n).toFixed(1)} (${S.dives} dives)${S.swaps ? `, side swaps ${(S.swaps / S.n).toFixed(0)}` : ''}`);
    console.log(`  time to choose, shortest 5% / middle: touch 1 ${q(S.windows[1], 0.05)} / ${q(S.windows[1], 0.5)} s, touch 2 ${q(S.windows[2], 0.05)} / ${q(S.windows[2], 0.5)} s, touch 3 ${q(S.windows[3], 0.05)} / ${q(S.windows[3], 0.5)} s`);
    console.log(`  gap         teammates off the ball under 1.5 m in ${((100 * S.gapLow) / Math.max(1, S.gapFrames)).toFixed(3)}% of pair-frames (closest ${S.gapMin.toFixed(2)} m; a double block is left out)`);
    const minWin = t.lagged ? 9 : Math.min(...[2, 3].map((k) => S.windows[k].length ? Math.min(...S.windows[k]) : 9));
    if (minWin < 1.4 - 1e-6) broken.push(`${t.name}: a pass gave only ${minWin.toFixed(2)} s to choose`);
    if (S.gapLow / Math.max(1, S.gapFrames) > 0.002) broken.push(`${t.name}: teammates closer than 1.5 m too often`);
    if (t.newcomer && N >= 20 && ptShare < 0.42) broken.push(`${t.name}: a new person wins only ${(100 * ptShare).toFixed(1)}% of points against the phone rival`);
    if (t.fair && S.n >= 60 && Math.abs(ptShare - 0.5) > 0.04) broken.push(`${t.name}: ${(100 * ptShare).toFixed(1)}% of points is not fair`);
    if ((t.target || t.rallyOnly) && N >= 20 && (cr < 3 || cr > 5)) broken.push(`${t.name}: ${cr.toFixed(2)} balls over the net per rally, target 3 to 5`);
    if (t.target && N >= 20 && (secs < 120 || secs > 180)) broken.push(`${t.name}: matches last ${secs.toFixed(0)} s, target 120 to 180`);
  }
  // same seed = same match, and the frame rate does not change it
  const log = (dt) => { const m = createMatch({ seed: 5, playerBot: 'good', rivalBot: 'normal' }); m.start(); const o = []; for (let t = 0; t < 600 && m.state.phase !== 'end'; t += dt) for (const e of m.step(dt)) o.push(JSON.stringify(e)); return o.join('\n'); };
  const a = log(1 / 60);
  if (a !== log(1 / 60)) broken.push('same seed gave a different match');
  if (a !== log(1 / 30)) broken.push('30 fps gave a different match than 60 fps');
  // the tutorial asks for a ball to one character, a blockable spike, and a ball nobody reaches (an epic save)
  {
    let to = 0, toOk = 0, saves = 0, asked = 0, spikes = 0;
    for (let i = 1; i <= 6; i++) {
      const m = createMatch({ seed: 70 + i, playerBot: null, rivalBot: 'tutor', firstTo: 3 }), me = person(m, 'player', 'casual', i, 0);
      if (m.tutor({ spike: i % 3 === 1 }) !== true) broken.push('tutor: match.tutor said no');
      m.start();
      let ask = null;
      for (let t = 0; t < 300 && m.state.phase !== 'end'; t += 1 / 60) {
        const v = m.view('player');
        if (!ask && v.ask === 'block' && m.state.play.touch === 1) {  // the tutor has the ball: ask for its next one
          ask = i % 3 === 2 ? { save: true } : { to: m.state.chars[i % 6].id };
          m.tutor(ask); asked++;
        }
        me();
        for (const e of m.step(1 / 60)) {
          if (e.type === 'contact' && e.kind === 'spike' && e.team === 'rival') {
            spikes++;
            if (ask?.to) {                                     // it lands where that character stands to receive
              to++;
              const r = m.state.chars.find((c) => c.id === ask.to), base = BASE[r.pos], l = m.state.balls.find((b) => b.real).landing;
              toOk += Math.abs(l.x - base[0] * 0.95) < 0.6 && Math.abs(l.z - (base[1] > 4 ? 6.3 : 3)) < 0.6;
            }
            if (!ask?.save) ask = null;
          }
          if (e.type === 'saveStart' && ask?.save) { saves++; ask = null; }
          if (e.type === 'point' && ask?.save) ask = null;
        }
      }
    }
    if (!spikes || toOk < to || saves < 1) broken.push(`tutor: aimed balls ${toOk}/${to} near their character, ${saves} save balls gave a save`);
    else console.log(`\ntutor: ${spikes} spikes, aimed balls ${toOk}/${to} went to their character, ${saves} save balls gave a save`);
  }
  // input that makes no sense must change nothing and break nothing
  {
    const m = createMatch({ seed: 9, playerBot: null, rivalBot: null }); m.start();
    let x = 7; const r = () => ((x = (x * 48271) % 2147483647) / 2147483647);
    const junk = [null, undefined, {}, { x: NaN, z: 1 }, { x: Infinity, z: 0 }, { x: 0.1, z: 0.1 }, 'x'];
    for (let t = 0; t < 300 && m.state.phase !== 'end'; t += 1 / 60) {
      for (const team of ['player', 'rival']) {
        if (r() < 0.03) m.releaseAs(team, r() < 0.3 ? junk[Math.floor(r() * junk.length)] : { x: r() * 12 - 6, z: r() * 20 - 6 }, { at: r() < 0.5 ? m.state.time - r() : 'x' });
        if (r() < 0.03) m.tapAs(team, r() < 0.3 ? 'nobody' : r() < 0.5 ? null : m.state.chars[Math.floor(r() * 12)].id);
      }
      m.step(1 / 60);
      if (!m.state.chars.every((c) => Number.isFinite(c.x + c.z))) { broken.push('random input broke the match'); break; }
    }
    if (resolveAim(null, { x: 1, z: 1 }) !== null || resolveAim({ team: 'player', touch: 1, x: 0, z: 3, choices: [] }, { x: 0, z: AIM.dead * 0.9 }) !== null) broken.push('resolveAim: a short drag must cancel');
  }
  console.log(`\n${total} matches in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  if (broken.length) {
    const kinds = {};
    for (const b of broken) { const k = b.replace(/^.*?: /, '').replace(/[\d.]+/g, '#'); (kinds[k] ??= []).push(b); }
    console.error(`\nRULES BROKEN OR TARGETS MISSED (${broken.length})\n` + Object.values(kinds).map((l) => `${l.length} x ${l[0]}`).join('\n'));
    process.exit(1);
  }
  console.log('rules ok: touches, double touch, receive, choices, hidden queue, drops, no luck (every spike lands on its spot), charge, perfect set,');
  console.log('          time to choose, gap, rotation, score, no slow motion, powers off, lag, side swaps, determinism, junk input; fair; rally length');
}
