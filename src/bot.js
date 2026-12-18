// Bots for testing, and for a side whose person dropped out. They play like a person: they read only `view`, aim with
// `resolveAim`, and act only through `release` and `tap`, after a human delay. Pure JavaScript, no DOM, no three.js.

// react: seconds from a new touch to the release (a person's time to see, drag and let go). late: chance the release never comes.
// spike1 / spike2: chance to spike on touch 1 / 2 (touch 3 always spikes).
// look: how many places on the rival floor it weighs up before a spike, by where the rivals stand (what a person sees: there is no
// open-floor glow on screen, so bots do not read view.play.open). 1 = it picks somewhere over the net. aimSd: metres it misses that place by.
// early: chance to release early enough for a perfect set. combo: chance to pass to a combo partner.
// block2 / block3: chance to jump when the other side plays touch 2 / 3. blockSd: jump timing error, seconds.
// serveSd: serve bar timing error, bar units. save: chance to take an epic save (people only; a bot is never offered one).
// pick: chance to change the server the game picked, when its side may (docs/five-players.md), to a teammate not used yet.
// All delays are a person's, in real seconds: they are turned into match time with api.pace (T.pace), so a slower match
// gives a bot the same extra room it gives a person.
export const LEVELS = {
  easy:   { react: [0.75, 1.2],  late: 0.012, spike1: 0.05, spike2: 0.15, look: 1, aimSd: 1.2, early: 0.15, combo: 0.15, block2: 0.03, block3: 0.15, blockSd: 0.2,  serveSd: 0.2, pick: 0.2 },
  normal: { react: [0.55, 0.95], late: 0.005, spike1: 0.08, spike2: 0.2,  look: 1, aimSd: 0.6, early: 0.35, combo: 0.35, block2: 0.08, block3: 0.35, blockSd: 0.14, serveSd: 0.15, pick: 0.3 },
  hard:   { react: [0.4, 0.7],   late: 0.002, spike1: 0.1,  spike2: 0.3,  look: 3, aimSd: 0.6, early: 0.6,  combo: 0.65, block2: 0.12, block3: 0.5,  blockSd: 0.1,  serveSd: 0.1, pick: 0.4 },
  // player side, for ?auto=1 and tools/sim.mjs
  casual: { react: [0.55, 0.95], late: 0.005, spike1: 0.08, spike2: 0.2,  look: 2, aimSd: 0.9, early: 0.35, combo: 0.35, block2: 0.08, block3: 0.35, blockSd: 0.14, serveSd: 0.15, save: 0.75, pick: 0.3 },
  good:   { react: [0.4, 0.7],   late: 0.002, spike1: 0.1,  spike2: 0.3,  look: 3, aimSd: 0.6, early: 0.6,  combo: 0.6,  block2: 0.12, block3: 0.5,  blockSd: 0.1,  serveSd: 0.1,  save: 0.95, pick: 0.4 },
  // the tutorial's rival: quick, always three touches, never blocks; where its balls go is decided in match.js (T.tutor)
  tutor:  { react: [0.3, 0.45],  late: 0,     spike1: 0,    spike2: 0,    look: 1, aimSd: 0,   early: 0,    combo: 0,    block2: 0,    block3: 0,    blockSd: 0,    serveSd: 0.05, pick: 0, tutor: true },
};

export function createBot(level, team, rng) {
  const L = typeof level === 'object' ? level : LEVELS[level] || LEVELS.normal;
  const s = team === 'player' ? 1 : -1;
  const own = (from, to) => ({ x: (to.x - from.x) * s, z: -(to.z - from.z) * s }); // real court -> this team's own view
  let key = '', plan = null, pick = null;

  function spikeAt(api, v) {                                // the emptiest of the places it weighs up, missed by aimSd
    const p = v.play, foes = api.state.chars.filter((c) => c.team !== team && c.mode !== 'frozen');
    let t = null, bv = -1;
    for (let i = 0; i < L.look; i++) {
      const o = { x: rng.range(-3.8, 3.8), z: -s * rng.range(1.5, 8.3) };
      const d = Math.min(...foes.map((c) => Math.hypot(c.x - o.x, c.z - o.z)));
      if (d > bv) { bv = d; t = o; }
    }
    return own(p, { x: t.x + rng.n() * L.aimSd, z: t.z + rng.n() * L.aimSd });
  }
  function passTo(v) {
    const p = v.play, cs = p.choices;
    const combo = cs.find((c) => c.combo);
    const h = combo && rng() < L.combo ? combo : cs[Math.floor(rng() * cs.length)];
    return own(p, { x: h.x, z: h.z });
  }

  function update(api) {
    const v = api.view(), p = v.play, pc = api.pace ?? 1;    // pc: match seconds per real second
    const sv = v.serve;                                     // our serve, and we may pick: maybe change who serves, a moment in
    if (sv && sv.team === team && sv.canPick) {
      const id = `${api.state.score.player}-${api.state.score.rival}`;
      if (pick?.id !== id) {
        const free = sv.options.filter((o) => !o.used && o.charId !== sv.charId);
        pick = { id, at: api.now + rng.range(L.react[0], L.react[1]) * pc, to: free.length && rng() < (L.pick ?? 0) ? free[Math.floor(rng() * free.length)].charId : null };
      }
      if (pick.to && api.now >= pick.at) { api.tap(pick.to); pick.to = null; }
    }
    // one plan per touch: if a Split fake pops and a teammate takes over, the person keeps their choice and their clock
    const k = `${v.ask}|${p ? `${p.team}${p.touch}@${p.window == null ? p.charId : (api.now + p.contactIn - p.window).toFixed(2)}` : ''}`;
    if (k !== key) { key = k; plan = null; }
    if (v.ask === 'serve') {
      plan ??= { from: api.now + rng.range(0.5, 1.1) * pc, mark: 0.5 + rng.n() * L.serveSd, prev: v.bar.marker };
      const hit = (plan.prev - plan.mark) * (v.bar.marker - plan.mark) <= 0;
      plan.prev = v.bar.marker;
      if (api.now >= plan.from && (hit || api.now > plan.from + 3)) {
        const foes = api.state.chars.filter((c) => c.team !== team);
        let t = null, bv = -1;
        for (let i = 0; i < 8; i++) {
          const o = { x: rng.range(-3.6, 3.6), z: -s * rng.range(4, 8) };
          const d = Math.min(...foes.map((c) => Math.hypot(c.x - o.x, c.z - o.z))) + rng();
          if (d > bv) { bv = d; t = o; }
        }
        api.release(own(p, t));
        plan.from = Infinity;
      }
    } else if (v.ask === 'aim') {
      if (!plan) {
        const room = p.contactIn;                           // a person sees the ball coming and needs a moment
        const early = p.touch > 1 && rng() < L.early;
        let at = api.now + (early ? Math.min(rng.range(L.react[0], L.react[1]) * pc, Math.max(0.05, room - 0.5)) : rng.range(L.react[0], L.react[1]) * pc);
        if (rng() < L.late) at = api.now + room + 1;        // looks away: the ball drops
        const spike = p.touch === 3 || !p.choices.length || rng() < (p.touch === 1 ? L.spike1 : L.spike2);
        plan = { at, spike };
      }
      if (api.now >= plan.at) {
        const vv = api.view();
        api.release(plan.spike ? spikeAt(api, vv) : passTo(vv));
        plan.at = Infinity;
      }
    } else if (v.ask === 'block') {
      if (!plan) plan = { jump: rng() < (p.touch === 3 ? L.block3 : p.touch === 2 ? L.block2 : L.block2 * 0.5), lead: (0.16 + rng.n() * L.blockSd) * pc };
      if (plan.jump && p.contactIn <= plan.lead) { api.tap(null); plan.jump = false; }
    } else if (v.ask === 'save') {
      plan ??= { at: rng() < (L.save ?? 0.8) ? api.now + rng.range(0.12, 0.3) * pc : Infinity };
      if (api.now >= plan.at) { api.tap(null); plan.at = Infinity; }
    }
  }
  return { update, level: L };
}
