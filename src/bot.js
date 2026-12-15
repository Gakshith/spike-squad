// Bots for both sides. They use the same tap and swipe as a person, see the same ball, and react late,
// mistime the bar and pick the wrong character now and then. Pure JavaScript, no DOM, no three.js.

// react: seconds before it taps a receiver. miss / missHard: chance it never reacts (hard = fast or hidden ball).
// best: chance it picks the character with most time. out: chance it lets a ball go that will land out.
// bar: timing error on the power bar (1 sd, bar units). hit1 / hit2: chance to attack on touch 1 / 2.
// open: added to both when the other side is out of position. combo: chance to pass for a combo.
// follow: chance to pass to the suggested teammate otherwise. gap: 0 = aims anywhere, 1 = aims at the biggest gap.
// block2 / block3: chance to jump on the other side's touch 2 / 3. blockSd: jump timing error in seconds.
// read: how strongly it learns that the other side likes to attack on touch 2, and jumps on it.
// noHit: never swipes in a rally. save: chance to use an epic save.
export const LEVELS = {
  easy:   { react: [0.6, 1.0],   miss: 0.14, missHard: 0.25, best: 0.55,  out: 0.3, bar: 0.2,  hit1: 0.08, hit2: 0.18, open: 0.05, combo: 0.15, follow: 0.7, gap: 0.2,  block2: 0.04, block3: 0.2,  blockSd: 0.2, read: 0.15 },
  normal: { react: [0.48, 0.84],  miss: 0.07, missHard: 0.14, best: 0.78, out: 0.55, bar: 0.15, hit1: 0.1,  hit2: 0.25, open: 0.12, combo: 0.4,  follow: 0.6, gap: 0.45, block2: 0.08, block3: 0.42, blockSd: 0.13, read: 0.38 },
  hard:   { react: [0.36, 0.62], miss: 0.035, missHard: 0.09, best: 0.88, out: 0.75, bar: 0.105, hit1: 0.1, hit2: 0.3,  open: 0.25, combo: 0.65, follow: 0.5, gap: 0.65,  block2: 0.12, block3: 0.5,  blockSd: 0.1, read: 0.6 },
  // teaches in the tutorial: always three touches, soft balls to easy places (match.js, T.tutor), spikes only when match.tutor asks
  tutor:  { react: [0.3, 0.45],  miss: 0,    missHard: 0.1,  best: 1,    out: 0, bar: 0, hit1: 0, hit2: 0, open: 0, combo: 0, follow: 1, gap: 0, block2: 0, block3: 0, blockSd: 0, read: 0, noHit: true, tutor: true },
  // player side, for ?auto=1 and tools/sim.mjs
  casual: { react: [0.5, 0.9],   miss: 0.06, missHard: 0.12, best: 0.75, out: 0.35, bar: 0.15, hit1: 0.1,  hit2: 0.25, open: 0.1,  combo: 0.3,  follow: 0.7, gap: 0.45, block2: 0.05, block3: 0.3,  blockSd: 0.15, save: 0.75, read: 0.2 },
  good:   { react: [0.4, 0.7], miss: 0.03, missHard: 0.08, best: 0.88, out: 0.75, bar: 0.105, hit1: 0.12, hit2: 0.3,  open: 0.2,  combo: 0.6,  follow: 0.5, gap: 0.65, block2: 0.08, block3: 0.5,  blockSd: 0.1,  save: 0.95, read: 0.4 },
  taps:   { react: [0.55, 0.95], miss: 0.06, missHard: 0.12, best: 0.75, out: 0.2, bar: 0.2,  hit1: 0,    hit2: 0,    open: 0,    combo: 0.2,  follow: 0.7, gap: 0,    block2: 0.02, block3: 0.2,  blockSd: 0.18, save: 0.5, noHit: true, read: 0.1 },
};

export function createBot(level, team, rng) {
  const L = typeof level === 'object' ? level : LEVELS[level] || LEVELS.normal;
  const other = team === 'player' ? 'rival' : 'player';
  let shot = -1, recvAt = Infinity;
  let playId = -1, plan = null;
  let serve = null, blockPlay = -1, block = null, saveAt = null;
  let habit = 0.2, second = false;                         // how often the other side attacks on touch 2, lately

  function aim(v, from) {                                  // a direction, judged by the gap it finds
    const s = v.side(team), foes = v.team(other);
    let best = null, bv = -1e9;
    for (let i = 0; i < 9; i++) {
      const tx = -3.8 + (7.6 * i) / 8 + rng.n() * 0.2, dir = { x: tx - from.x, z: -s * (Math.abs(from.z) + 6.6) };
      const n = Math.hypot(dir.x, dir.z); dir.x /= n; dir.z /= n;
      const spot = v.aimSpot(team, from, dir, 6.8);
      let near = 9;
      for (const c of foes) if (!c.frozen) near = Math.min(near, Math.hypot(c.x - spot.x, c.z - spot.z) / (0.6 + c._.k.speed / 6));
      const val = near * L.gap + rng() * 2.2 * (1 - L.gap) - (Math.abs(spot.x) > 3.7 ? 0.25 : 0);
      if (val > bv) { bv = val; best = dir; }
    }
    return best;
  }

  function makePlan(v) {
    const p = v.state.play, me = v.char(p.charId), bar = v.bar;
    const free = v.team(team).filter((c) => c !== me && !c.frozen);
    const open = v.isOpen(other) ? L.open : 0;
    const hit = !L.noHit && (p.touch >= 3 || !free.length || rng() < (p.touch === 1 ? L.hit1 : L.hit2) + open);
    const mid = (bar.green[0] + bar.green[1]) / 2;
    // a rushed first touch is harder to time
    const err = rng.n() * L.bar * (p.touch === 1 ? 1.15 : 1);
    if (hit) return { hit: true, at: Math.max(0.05, Math.min(0.97, mid + err)) };
    let to = null;
    if (p.touch === 2 && rng() < L.combo) to = free.find((c) => v.comboOf(me, c)) || null;
    if (!to && rng() > L.follow) {
      const pool = p.touch === 2 ? free.filter((c) => v.isFront(c) || rng() < 0.4) : free.filter(v.isFront);
      to = pool[Math.floor(rng() * pool.length)] || null;
    }
    // no target = leave it to the suggested teammate, which needs no tap
    return { hit: false, to, tapAt: v.now + rng.range(0.15, 0.45) };
  }

  function receive(v) {
    if (shot !== v.shotSeq) {
      shot = v.shotSeq;
      const again = recvAt !== Infinity && recvAt > v.now - 2 && v.state.balls.length === 1 && recvAt !== -1;
      const b = v.state.balls[0], fast = v.state.balls.some((x) => v.speedOf(x) === 'green' || ['ghost', 'phantom', 'fire', 'meteor', 'steam'].includes(x.style));
      if (rng() < (fast ? L.missHard : L.miss) * (again ? 0.4 : 1)) recvAt = Infinity;
      else recvAt = v.now + rng.range(L.react[0], L.react[1]) * (again ? 0.6 : 1) + (b && ['ghost', 'phantom'].includes(b.style) ? 0.12 : 0);
      if (b && v.state.balls.length === 1 && v.goesOut(b) && rng() < L.out) recvAt = Infinity;
    }
    if (v.now < recvAt) return;
    const can = [];
    for (const c of v.team(team)) {
      if (c.id === v.lastId) continue;
      const sl = Math.max(...v.state.balls.map((b) => v.slack(c, b)));
      if (sl >= 0) can.push({ c, sl });
    }
    if (!can.length) { recvAt = v.now + 0.12; return; }
    can.sort((a, b) => b.sl - a.sl);
    if (rng() < L.best) v.tap(team, can[0].c.id);
    else { // a wrong guess can be refused, like a person tapping somebody too far away
      const near = v.team(team).filter((c) => !c.frozen && c.id !== v.lastId);
      const c = rng() < 0.5 ? can[Math.floor(rng() * can.length)].c : near[Math.floor(rng() * near.length)];
      if (v.tap(team, c.id) !== 'receive') recvAt = v.now + 0.27;
    }
  }

  function update(v) {
    const st = v.state;
    if (st.phase === 'serve') {
      if (v.serveReady !== team) { serve = null; return; }
      if (!serve) serve = { from: v.now + rng.range(0.5, 1.1), at: 0.5 + rng.n() * L.bar * 1.1, prev: v.serveMarker };
      const m = v.serveMarker, hit = (serve.prev - serve.at) * (m - serve.at) <= 0;
      serve.prev = m;
      if (v.now >= serve.from && (hit || v.now > serve.from + 3)) {
        const c = v.team(team).find((x) => x.pos === 1);
        v.swipe(team, aim(v, c));
        serve = null;
      }
      return;
    }
    if (st.phase !== 'rally') { shot = -1; playId = -1; saveAt = null; return; }
    if (v.savingTeam === team) {
      if (saveAt == null) saveAt = rng() < (L.save ?? 0.8) ? v.now + 0.06 : Infinity; // 0.06 here is 0.24 s of real time
      if (v.now >= saveAt) v.swipe(team, { x: 0, z: -1 });
      return;
    }
    saveAt = null;
    if (v.incomingTeam === team) {
      if (second) { second = false; habit += (1 - habit) * 0.25; }
      return receive(v);
    }
    const p = st.play;
    if (p && p.team === team) {
      if (playId !== v.playSeq) { playId = v.playSeq; plan = p.queued ? null : makePlan(v); } // a queued action is from the person it took over from
      if (L.tutor && v.wantSpike && p.touch === 3 && !p.queued && v.marker >= 0.7) { v.swipe(team, { x: 0, z: -v.side(team) }); plan = null; }
      if (!plan) return;
      if (plan.hit && v.marker >= plan.at) { v.swipe(team, aim(v, v.char(p.charId))); plan = null; }
      else if (!plan.hit && plan.to && v.now >= plan.tapAt) { v.tap(team, plan.to.id); plan = null; }
      return;
    }
    if (p && p.touch >= 2) { // the other side is about to hit: jump or not, decided once per touch
      if (blockPlay !== v.playSeq) {
        blockPlay = v.playSeq; block = null;
        if (p.touch === 2) second = true; else { second = false; habit *= 0.75; }
        if (rng() < (p.touch === 3 ? L.block3 : L.block2 + L.read * habit)) block = { lead: v.T.dur.block * 0.4 - 0.2 + rng.n() * L.blockSd };
      }
      // aims for hands at the top just as the ball crosses the net
      if (block && v.bar.end - v.now <= block.lead) {
        const hx = v.hitterX();
        const c = v.team(team).filter((x) => v.canJump(x)).sort((a, b) => Math.abs(a.x - hx) - Math.abs(b.x - hx))[0];
        if (c && Math.abs(c.x - hx) < 2.2) v.tap(team, c.id);
        block = null;
      }
    }
  }
  return { update, level: L };
}
