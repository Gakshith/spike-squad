// Plays many matches without a browser, checks the rules on every one, prints the balance numbers.
//   node tools/sim.mjs [matches per pairing = 60] [--only casual:normal] [--trace seed] [--set dash=1.1,fly.green=1]
//   node tools/sim.mjs 200 --strategies      one fixed habit all match long, casual skill, against normal (about 3 minutes)
//   node tools/sim.mjs 100 --two             only the two player part
// Rules are checked from events and positions only, so a wrong counter inside match.js cannot hide. Exit code 1 on any broken rule.
import { createMatch, makeRng, ROSTER, T } from '../src/match.js';
import { LEVELS } from '../src/bot.js';

const args = process.argv.slice(2);
const N = Number(args.find((a) => /^\d+$/.test(a))) || 60;
const opt = (k) => { const i = args.indexOf('--' + k); return i < 0 ? null : args[i + 1]; };
for (const kv of (opt('set') || '').split(',').filter(Boolean)) { // try a tuning number without editing it
  const [k, v] = kv.split('='), path = k.split('.'), last = path.pop();
  const o = path.reduce((a, b) => a[b], T);
  if (o?.[last] === undefined) throw new Error('no tuning number ' + k);
  o[last] = Number(v);
}
const PAIRS = opt('only') ? [opt('only').split(':')] : [
  ['casual', 'easy'], ['casual', 'normal'], ['casual', 'hard'], ['good', 'normal'], ['good', 'hard'], ['taps', 'easy'],
];
const NEXT = { 2: 1, 1: 6, 6: 5, 5: 4, 4: 3, 3: 2 };
const PLAYED = new Set(['dig', 'set', 'attack', 'dive']);
const HEIGHT = { dig: 0.8, set: 2.15, serve: 2.5, dive: 0.25 };
const ENTRIES = new Set(['plain', 'fire', 'ice', 'twin', 'heavy', 'ghost', 'clean', 'steam', 'meteor', 'phantom']);
const other = (t) => (t === 'player' ? 'rival' : 'player');
const inc = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };

const broken = [];
function stats() {
  return { n: 0, wins: 0, diff: 0, time: 0, rallies: 0, crossings: 0, rallyTime: 0, sides: {}, kill: {}, atk: {}, reasons: {}, bar: {}, bars: {}, blocks: 0, stuff: 0, saves: 0, saveHit: 0, frozen: 0, refused: 0, passTime: [], recvTime: [], overs: 0, ace: 0, after: {}, serves: 0, pts: { player: 0, rival: 0 }, barBy: { player: {}, rival: {} }, savesBy: { player: 0, rival: 0 }, sent: { player: {}, rival: {} } };
}

function run(seed, player, rival, S, onEvent, human) {
  const m = createMatch({ seed, playerBot: player, rivalBot: rival, ...S.opts });
  const st = m.state, tag = `${player ? player.name || player : 'input'} v ${rival} seed ${seed}`;
  const check = (ok, msg) => { if (!ok) broken.push(`${tag} t=${st.time.toFixed(2)}: ${typeof msg === 'function' ? msg() : msg}`); };
  const byId = new Map(st.chars.map((c) => [c.id, c]));
  const score = { player: 0, rival: 0, ...S.opts?.score };
  let real = 0, quiet = 0, server = S.opts?.serving || 'player', expectRotate = null, gotRotate = null;
  let count = 0, lastChar = null, lastSide = null, rallyStart = 0, cross = 0, lastAtk = null, over = false, hits = [], crossedAt = 0;
  let pos = new Map(), walked = new Map(), still = new Map(), longStill = new Map(), frozenSeen = new Set(), prev = new Map();
  for (const c of st.chars) pos.set(c.id, c.pos);
  const dt = 1 / 60;
  m.start();

  while (!over && real < 1500) {
    if (human) human(m, real);
    const evs = m.step(dt);
    real += dt; quiet += dt;
    // positions
    for (const c of st.chars) {
      const s = c.team === 'player' ? 1 : -1, p = prev.get(c.id);
      check(Number.isFinite(c.x + c.z + c.yaw + c.y), () => `${c.id} position is not a number`);
      check(c.z * s > 0.3 && Math.abs(c.x) < 6.5 && Math.abs(c.z) < 11, () => `${c.id} left its half: ${c.x.toFixed(1)}, ${c.z.toFixed(1)}`);
      if (c.frozen) frozenSeen.add(c.id);
      if (p && st.phase === 'rally') {
        const d = Math.sqrt((c.x - p.x) ** 2 + (c.z - p.z) ** 2);
        check(d < 0.36, () => `${c.id} jumped ${d.toFixed(2)} m in one frame`);
        walked.set(c.id, (walked.get(c.id) || 0) + d);
        const q = d < 0.0015 ? (still.get(c.id) || 0) + dt : 0;
        still.set(c.id, q); longStill.set(c.id, Math.max(longStill.get(c.id) || 0, q));
      }
      prev.set(c.id, { x: c.x, z: c.z });
    }
    for (const b of st.balls) check(Number.isFinite(b.x + b.y + b.z) && b.y > 0 && ENTRIES.has(b.style), () => `bad ball ${JSON.stringify(b)}`);
    check(st.phase !== 'rally' || st.balls.filter((b) => b.real).length === 1, 'there must be exactly one real ball in a rally');

    for (const e of evs) {
      quiet = 0;
      if (onEvent) onEvent(e, st);
      if (e.type === 'serveReady') {
        check(byId.get(e.charId).pos === 1 && e.team === server, () => `${e.charId} serves from position ${byId.get(e.charId).pos}`);
        check(expectRotate === gotRotate, () => `rotation: expected ${expectRotate}, got ${gotRotate}`);
        expectRotate = gotRotate = null;
      }
      if (e.type === 'rotate') {
        gotRotate = e.team;
        for (const c of st.chars) {
          check(c.pos === (c.team === e.team ? NEXT[pos.get(c.id)] : pos.get(c.id)), () => `${c.id} rotated ${pos.get(c.id)} to ${c.pos}`);
          pos.set(c.id, c.pos);
        }
        check(new Set(st.chars.filter((c) => c.team === e.team).map((c) => c.pos)).size === 6, 'two characters share a position');
      }
      if (e.type === 'contact') {
        const c = byId.get(e.charId);
        check(c && c.team === e.team, 'contact by the wrong team');
        const ballDist = Math.hypot(c.x - e.x, c.z - e.z);
        if (e.kind !== 'serve') check(ballDist < (e.kind === 'block' ? (S.lag ? 1.9 : 1.6) : /* a late tap blocks before the body has slid in */ ROSTER.find((r) => r.id === c.kind).reach + 0.75), () => `${e.charId} ${e.kind} with the ball ${ballDist.toFixed(2)} m away`);
        if (HEIGHT[e.kind]) check(Math.abs(e.y - HEIGHT[e.kind]) < 0.12, () => `${e.kind} at height ${e.y.toFixed(2)}`);
        if (e.kind === 'serve') {
          rallyStart = real; cross = 1; count = 0; hits = []; lastChar = e.charId; lastSide = null; S.serves++; inc(S.bars, e.power);
          lastAtk = { key: 'serve', team: e.team, touch: 0 }; crossedAt = st.time;
          walked = new Map(); still = new Map(); longStill = new Map(); frozenSeen = new Set();
        } else if (e.kind === 'block') {
          S.blocks++; if (e.timing === 'perfect') S.stuff++;
          check(byId.get(e.charId).pos >= 2 && byId.get(e.charId).pos <= 4, 'block by a back row character');
          count = 0; lastSide = null; lastAtk = { key: 'block', team: e.team, touch: 0 }; crossedAt = st.time;
        } else {
          check(PLAYED.has(e.kind), () => `unknown contact ${e.kind}`);
          if (lastSide !== e.team) { count = 0; lastSide = e.team; S.recvTime.push(st.time - crossedAt); }
          count++;
          check(count <= 3, () => `${e.team} used ${count} touches`);
          check(e.touch === count, () => `event says touch ${e.touch}, counted ${count}`);
          check(e.charId !== lastChar, () => `double touch by ${e.charId}`);
          lastChar = e.charId;
          if (e.kind === 'attack') {
            cross++; S.overs++; inc(S.sides, count); if (e.power) { inc(S.bar, e.power); inc(S.barBy[e.team], e.power); }
            lastAtk = { key: e.style === 'plain' ? (e.power ? 'fault' : 'soft') : e.style, team: e.team, touch: count };
            if (e.power || count === 3) { const k = lastAtk.key; (S.atk[k] ??= { n: 0, won: 0 }).n++; (S.kill[count] ??= { n: 0, won: 0 }).n++; }
            crossedAt = st.time; lastSide = null;
            hits.push([`touch ${count}`, e.team]); if (lastAtk.key !== 'fault') hits.push([lastAtk.key, e.team]);
          }
        }
      }
      if (e.type === 'power' || e.type === 'combo') check(lastAtk && lastAtk.key === e.style || e.type === 'combo' && lastAtk.key === e.id, () => `${e.type} without its attack`);
      if (e.type === 'freeze') S.frozen++;
      if (e.type === 'refused') S.refused++;
      if (e.type === 'saveStart') { S.saves++; S.savesBy[e.team]++; check(rival === null || e.team === 'player', 'a bot rival got an epic save'); }
      if (e.type === 'contact' && e.kind === 'dive') S.saveHit++;
      if (e.type === 'point') {
        score[e.team]++; S.pts[e.team]++;
        check(score[e.team] === st.score[e.team] && score[other(e.team)] === st.score[other(e.team)], () => `score is ${JSON.stringify(st.score)}, counted ${JSON.stringify(score)}`);
        check(e.reason !== 'touches', 'four touches fault');
        inc(S.reasons, e.reason);
        for (const [k, t] of hits) { (S.after[k] ??= { n: 0, won: 0 }).n++; if (t === e.team) S.after[k].won++; }
        S.rallies++; S.crossings += cross; S.rallyTime += real - rallyStart;
        if (lastAtk && lastAtk.key !== 'block' && lastAtk.team === e.team) {
          if (lastAtk.key === 'serve') S.ace++;
          else { S.atk[lastAtk.key].won++; S.kill[lastAtk.touch].won++; }
        }
        if (real - rallyStart > 5) for (const c of st.chars) {
          if (frozenSeen.has(c.id)) continue;
          check((walked.get(c.id) || 0) > 0.8, () => `${c.id} only moved ${(walked.get(c.id) || 0).toFixed(2)} m in a ${(real - rallyStart).toFixed(1)} s rally`);
          check((longStill.get(c.id) || 0) < 3, () => `${c.id} stood still for ${longStill.get(c.id).toFixed(1)} s in a rally`);
        }
        if (server !== e.team) expectRotate = e.team;
        server = e.team;
      }
      if (e.type === 'matchEnd') {
        over = true;
        check(score[e.winner] === T.firstTo && score[other(e.winner)] < T.firstTo, () => `ended at ${JSON.stringify(score)}`);
        S.wins += e.winner === 'player'; S.diff += score.player - score.rival;
      }
    }
    check(quiet < 12, () => `nothing happened for ${quiet.toFixed(0)} s in phase ${st.phase}`);
    if (broken.length > 40) break;
  }
  check(over || broken.length, 'match did not end in 1500 s');
  S.n++; S.time += real;
  return m;
}

// ---------------------------------------------------------------- a scripted person
// Sees only view(team) and what is drawn, `delay` seconds late, and acts only through tapAs and swipeAs.
// Average thumb: sometimes slow, picks a poor character, mistimes the bar. Same skill on both sides.
function person(team, seed, delay, sent) {
  const r = makeRng(seed), foe = other(team), fwd = team === 'player' ? -1 : 1, seen = [];
  let key = '', plan = null;
  const say = (kind, res) => { inc(sent, `${kind}>${res}`); return res; };
  return (m, t) => {
    const st = m.state;
    seen.push({ t, at: st.time, ...m.view(team), phase: st.phase, chars: st.chars.map((c) => ({ id: c.id, team: c.team, pos: c.pos, x: c.x, z: c.z })), land: st.balls.map((b) => b.landing && { x: b.landing.x, z: b.landing.z }), n: st.balls.length });
    while (seen.length > 1 && seen[1].t <= t - delay + 1e-6) seen.shift();
    const s = seen[0], opt = delay ? { at: s.at } : undefined;
    if (s.t > t - delay + 1e-6 || m.resting?.(team)) return;
    const k = `${s.phase} ${s.ask} ${s.ask === 'play' || s.ask === 'block' ? s.play.touch + s.play.charId : ''} ${s.ask === 'receive' ? s.n : ''}`;
    const fresh = k !== key;
    key = k;
    if (fresh) plan = null;
    if (!s.ask) return;
    const foes = s.chars.filter((c) => c.team === foe), mine = s.chars.filter((c) => c.team === team);
    const aim = (c) => { // the widest of a few directions
      let best = null, bv = -1;
      for (let i = 0; i < 4; i++) {
        const x = r.range(-3.6, 3.6), z = fwd * 6.5, v = Math.min(...foes.map((f) => Math.hypot(f.x - x, f.z - z))) + r() * 1.5;
        if (v > bv) { bv = v; best = { x: x - c.x, z: z - c.z }; }
      }
      return best;
    };
    if (s.ask === 'serve') {
      plan ??= { from: t + r.range(0.4, 1), mark: 0.5 + r.n() * 0.15, prev: s.bar.marker };
      const hit = (plan.prev - plan.mark) * (s.bar.marker - plan.mark) <= 0; plan.prev = s.bar.marker;
      if (t > plan.from && (hit || t > plan.from + 3) && !plan.done) { plan.done = true; say('serve', m.swipeAs(team, aim(mine.find((c) => c.pos === 1)), opt)); }
    } else if (s.ask === 'receive') {
      plan ??= { go: r() < 0.07 ? Infinity : t + r.range(0.45, 0.8) };
      if (t < plan.go) return;
      const go = mine.filter((c) => s.status[c.id] === 'go'), l = s.land.find(Boolean) || { x: 0, z: -fwd * 5 };
      if (!go.length) { plan.go = t + 0.1; return; }
      go.sort((a, b) => Math.hypot(a.x - l.x, a.z - l.z) - Math.hypot(b.x - l.x, b.z - l.z));
      const c = r() < 0.8 ? go[0] : go[Math.floor(r() * go.length)];
      plan.go = say('pick', m.tapAs(team, c.id, opt)) === 'receive' ? Infinity : t + 0.3;
    } else if (s.ask === 'play') {
      if (!plan) {
        const hit = s.play.touch === 3 || r() < (s.play.touch === 1 ? 0.12 : 0.27);
        plan = { hit, mark: Math.min(0.95, 0.7 + r.n() * 0.15), tap: !hit && r() < 0.4 ? t + r.range(0.15, 0.45) : Infinity };
      }
      if (plan.hit && s.bar && !s.bar.stopped && s.bar.marker >= plan.mark) { plan.hit = false; say('hit', m.swipeAs(team, aim(mine.find((c) => c.id === s.play.charId)), opt)); }
      if (t >= plan.tap) { plan.tap = Infinity; const o = mine.filter((c) => c.id !== s.play.charId && s.status[c.id] !== 'frozen'); say('pass', m.tapAs(team, o[Math.floor(r() * o.length)].id, opt)); }
    } else if (s.ask === 'block') {
      plan ??= { jump: r() < (s.play.touch === 3 ? 0.42 : 0.12), lead: 0.12 + r.n() * 0.13 };
      if (plan.jump && s.play.contactIn <= plan.lead) {
        plan.jump = false;
        const h = s.chars.find((c) => c.id === s.play.charId), f = mine.filter((c) => s.status[c.id] === 'block').sort((a, b) => Math.abs(a.x - h.x) - Math.abs(b.x - h.x))[0];
        if (f) say('block', m.tapAs(team, f.id, opt));
      }
    } else if (s.ask === 'save') {
      plan ??= { go: r() < 0.85 ? t + r.range(0.18, 0.32) : Infinity };
      if (t >= plan.go) { plan.go = Infinity; say('save', m.swipeAs(team, { x: 0, z: fwd }, opt)); }
    }
  };
}

// ---------------------------------------------------------------- one match, printed
if (opt('trace')) {
  run(Number(opt('trace')), PAIRS[0][0], PAIRS[0][1], stats(), (e, st) => e.type !== 'bounce' && console.log(st.time.toFixed(2).padStart(7), JSON.stringify(e, (k, v) => (typeof v === 'number' ? +v.toFixed(2) : v))));
  console.log(broken.join('\n') || 'rules ok');
  process.exit(broken.length ? 1 : 0);
}

// ---------------------------------------------------------------- fixed habits: the honest test of "is this choice worth it"
// (the "worth" line below is biased: bots pick touch 1 or 2 mostly when it already looks good)
if (args.includes('--strategies')) {
  const never = { hit1: 0, hit2: 0, open: 0 };
  const habits = {
    'mixes everything': {}, 'always attacks on touch 1': { hit1: 1 }, 'always on touch 2': { ...never, hit2: 1 }, 'always on touch 3': never,
    'attacks early only when the rival is open': { ...never, open: 1 }, 'touch 3, combos only': { ...never, combo: 1 }, 'never plays a combo': { combo: 0 },
    'never blocks': { block2: 0, block3: 0, read: 0 }, 'never uses the epic save': { save: 0 },
  };
  for (const k in habits) {
    const S = stats();
    for (let i = 1; i <= N && broken.length <= 40; i++) run(5000 + i, { ...LEVELS.casual, ...habits[k], name: k }, 'normal', S);
    console.log(`${k.padEnd(42)} wins ${((100 * S.wins) / S.n).toFixed(0)}%`);
  }
  console.log(broken.slice(0, 25).join('\n') || 'rules ok');
  process.exit(broken.length ? 1 : 0);
}

// ---------------------------------------------------------------- many matches
const pc = (a, b) => (b ? ((100 * a) / b).toFixed(0) + '%' : '-');
const share = (o, keys = Object.keys(o).sort()) => { const t = Object.values(o).reduce((a, b) => a + b, 0); return keys.map((k) => `${k} ${pc(o[k] || 0, t)}`).join('  '); };
const won = (o) => Object.keys(o).sort((a, b) => o[b].n - o[a].n).map((k) => `${k} ${o[k].n}/${pc(o[k].won, o[k].n)}`).join('  ');
const quant = (a, q) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.floor(q * (b.length - 1))].toFixed(2) : '-'; };
const t0 = Date.now();
let total = 0;
for (const [p, r] of args.includes('--two') ? [] : PAIRS) {
  if (broken.length > 40) break;
  const S = stats();
  for (let i = 1; i <= N && broken.length <= 40; i++) { run(i, p, r, S); total++; }
  console.log(`\n${p} v ${r}: ${S.n} matches, player wins ${pc(S.wins, S.n)}, average score gap ${(S.diff / S.n).toFixed(1)}`);
  console.log(`  time        match ${(S.time / S.n).toFixed(0)} s, rally ${(S.rallyTime / S.rallies).toFixed(1)} s, ${(S.crossings / S.rallies).toFixed(1)} balls over the net per rally`);
  console.log(`  touches     ${share(S.sides, ['1', '2', '3'])}`);
  console.log(`  won by hit  on touch 1 ${pc(S.kill[1]?.won, S.kill[1]?.n)}, 2 ${pc(S.kill[2]?.won, S.kill[2]?.n)}, 3 ${pc(S.kill[3]?.won, S.kill[3]?.n)}   aces ${pc(S.ace, S.serves)}`);
  console.log(`  attacks     (count/won at once) ${won(S.atk)}`);
  console.log(`  worth       (rally won in the end) ${Object.keys(S.after).sort((a, b) => S.after[b].won / S.after[b].n - S.after[a].won / S.after[a].n).map((k) => `${k} ${pc(S.after[k].won, S.after[k].n)}`).join('  ')}`);
  console.log(`  bar         ${share(S.bar, ['green', 'white', 'red'])}   serve: ${share(S.bars, ['green', 'white', 'red'])}`);
  console.log(`  points      ${share(S.reasons)}`);
  console.log(`  per match   blocks ${(S.blocks / S.n).toFixed(1)} (straight back ${pc(S.stuff, S.blocks)})  saves ${(S.saves / S.n).toFixed(1)} (made ${pc(S.saveHit, S.saves)})  freezes ${(S.frozen / S.n).toFixed(1)}  refused taps ${(S.refused / S.n).toFixed(1)}`);
  console.log(`  ball over -> first touch, seconds: fast ${quant(S.recvTime, 0.05)}  middle ${quant(S.recvTime, 0.5)}`);
}

// ---------------------------------------------------------------- input from outside: random thumbs and no thumbs at all
{
  const S = stats();
  for (let i = 1; i <= Math.ceil(N / 5); i++) {
    let x = i * 7 + 1; const r = () => ((x = (x * 48271) % 2147483647) / 2147483647);
    run(1000 + i, null, 'normal', S, null, (m) => {
      if (r() < 0.06) m.tap(m.state.chars[Math.floor(r() * 12)].id);
      if (r() < 0.02) m.swipe({ x: r() * 2 - 1, z: r() * 2 - 1 });
    });
    total++;
  }
  console.log(`\nrandom taps and swipes v normal: ${S.n} matches, player wins ${pc(S.wins, S.n)}`);
  const I = stats();
  for (let i = 1; i <= 3; i++) { run(2000 + i, null, 'normal', I); total++; }
  console.log(`no input at all v normal: ${I.n} matches finish, ${(I.time / I.n).toFixed(0)} s each`);
}
// ---------------------------------------------------------------- two people
console.log('\ntwo people, equal skill, through tapAs and swipeAs only (first name = host)');
const lost = (o) => { const a = Object.entries(o).filter(([k]) => /^(hit|pass|block|save|pick)>/.test(k)), bad = a.filter(([k]) => /(idle|far|locked)$/.test(k)); return ['pick', 'pass', 'hit', 'block', 'save'].map((k) => { const n = a.filter(([x]) => x.startsWith(k)).reduce((q, x) => q + x[1], 0), b = bad.filter(([x]) => x.startsWith(k)).reduce((q, x) => q + x[1], 0); return `${k} ${pc(b, n)}`; }).join(' '); };
for (const [a, b, swap] of [[0, 0], [0, 0.1], [0, 0.25], [0.25, 0], [0, 0, true]]) {
  const S = stats(), n = N * 2;
  S.lag = a + b;
  for (let i = 1; i <= n && broken.length <= 40; i++) {
    const A = person('player', i * 31 + 1, a, S.sent.player), B = person('rival', i * 37 + 2, b, S.sent.rival), sw = makeRng(i * 41);
    let team = null, until = 2;
    run(9000 + i, null, null, S, null, (m, t) => {
      if (swap && t >= until && (team || m.state.phase === 'rally')) { // one side drops out mid-rally, a bot plays on, then they come back
        if (team) { m.setBot(team, null); team = null; until = t + sw.range(3, 9); }
        else { team = sw() < 0.5 ? 'player' : 'rival'; m.setBot(team, 'normal'); until = t + sw.range(1, 6); inc(S.sent, 'swaps'); }
      }
      if (team !== 'player') A(m, t);
      if (team !== 'rival') B(m, t);
    });
    total++;
  }
  const share = S.pts.player / (S.pts.player + S.pts.rival);
  console.log(`  delay ${a} v ${b} s${swap ? `, sides handed to a bot and back ${(S.sent.swaps / S.n).toFixed(0)} times a match` : ''}: ${S.n} matches, host wins ${pc(S.wins, S.n)}, ${(100 * share).toFixed(1)}% of points, ${(S.time / S.n).toFixed(0)} s`);
  for (const t of ['player', 'rival']) console.log(`    ${t === 'player' ? 'host ' : 'guest'}  green ${pc(S.barBy[t].green || 0, Object.values(S.barBy[t]).reduce((x, y) => x + y, 0))} red ${pc(S.barBy[t].red || 0, Object.values(S.barBy[t]).reduce((x, y) => x + y, 0))}  saves ${(S.savesBy[t] / S.n).toFixed(1)}  inputs lost: ${lost(S.sent[t])}`);
  if (n >= 100 && Math.abs(share - 0.5) > 0.06) broken.push(`two people, delay ${a} v ${b}: ${(100 * share).toFixed(1)}% of points is not fair`);
}
// the tutorial's rival: soft, always over and in, no power, no block, spikes only when asked, and its special balls work
{
  const S = stats(), R = { balls: 0, spikes: 0, to: 0, toGo: 0, save: 0, saveStart: 0 };
  const bad = (m) => broken.push(`tutor: ${m}`);
  for (let i = 1; i <= 40; i++) {
    const P = person('player', i * 53, 0, S.sent.player), mode = ['soft', 'spike', 'to', 'save'][i % 4];
    let lastTeam = null, asked = null, match = null, key = '';
    run(4000 + i, null, 'tutor', S, (e, st) => {
      if (e.type === 'power' && e.team === 'rival') bad('used a power');
      if (e.type === 'net' && lastTeam === 'rival') bad('hit the net');
      if (e.type === 'saveStart' && asked === 'flying') { R.saveStart++; asked = null; }
      if (e.type === 'point') { if (asked === 'flying') asked = null; if (e.team === 'player' && e.reason === 'out' && lastTeam === 'rival') bad('hit the ball out'); }
      if (e.type !== 'contact') return;
      lastTeam = e.team;
      if (e.team !== 'rival') return;
      if (e.kind === 'block') bad('blocked');
      if (e.kind !== 'attack' && e.kind !== 'serve') return;
      R.balls++;
      if (e.kind === 'attack' && e.touch !== 3) bad(`sent it over on touch ${e.touch}`);
      if (e.kind === 'attack' && e.power) { R.spikes++; if (mode !== 'spike') bad('spiked without being asked'); }
      if (mode === 'to' && asked) { R.to++; if (st.chars.find((c) => c.id === asked).status === 'go') R.toGo++; asked = null; }
      if (mode === 'save' && asked === 'next') { R.save++; asked = 'flying'; }
    }, (m, t) => {
      if (!match) { match = m; if (m.tutor({ spike: mode === 'spike' }) !== true) bad('match.tutor said no'); }
      const k = m.state.ask; // ask for a special ball while the rival has it
      if (k !== key && k !== 'receive' && !asked) { if (mode === 'to') { asked = `p-${ROSTER[(i + Math.floor(t)) % 6].id}`; m.tutor({ to: asked }); } else if (mode === 'save') { asked = 'next'; m.tutor({ save: true }); } }
      key = k;
      P(m, t);
    });
    total++;
  }
  if (R.saveStart < R.save * 0.97) bad(`only ${R.saveStart} of ${R.save} save balls gave a save`);
  if (R.toGo < R.to) bad(`${R.to - R.toGo} aimed balls could not be reached`);
  if (!R.spikes || !R.to || !R.save) bad('a request was never tried');
  if (createMatch({ rivalBot: 'normal' }).tutor({ spike: true }) !== false) bad('worked on a normal rival');
  console.log(`\ntutor: ${S.n} matches, ${R.balls} balls over, ${R.spikes} spikes, aimed balls in reach ${R.toGo}/${R.to}, save balls that gave a save ${R.saveStart}/${R.save}`);
}
// going on from a score, with the rival serving first
{
  const S = stats(); S.opts = { score: { player: 4, rival: 5 }, serving: 'rival' };
  for (let i = 1; i <= 20; i++) { run(3000 + i, 'casual', 'normal', S); total++; }
  console.log(`\nfrom 4-5, rival serves first: ${S.n} matches, ${(S.rallies / S.n).toFixed(1)} rallies each`);
  const odd = createMatch({ score: { player: 99, rival: -3 }, serving: 'x' }).state;
  if (odd.score.player !== T.firstTo - 1 || odd.score.rival !== 0 || odd.serving !== 'player') broken.push('a bad starting score was accepted');
}
// same seed = same match, and the frame rate does not change it
{
  const log = (dt) => { const m = createMatch({ seed: 5, playerBot: 'good' }); m.start(); const o = []; for (let t = 0; t < 900 && m.state.phase !== 'end'; t += dt) for (const e of m.step(dt)) o.push(JSON.stringify(e)); return o.join('\n'); };
  const a = log(1 / 60);
  if (a !== log(1 / 60)) broken.push('same seed gave a different match');
  if (a !== log(1 / 30)) broken.push('30 fps gave a different match than 60 fps');
}

console.log(`\n${total} matches in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
if (broken.length) {
  console.error(`\nRULES BROKEN (${broken.length}${broken.length > 40 ? ', stopped early' : ''})\n` + broken.slice(0, 25).join('\n'));
  process.exit(1);
}
console.log('rules ok: touches, double touch, rotation, server, score, movement, contact distance and height, powers, determinism' + (N >= 50 ? ', two people fair' : ''));
