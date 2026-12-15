// The coach: teaches the game inside a real match, one action at a time. Interface: docs/module-contract.md (v4).
// main.js keeps the simulation and the input. This file reads match.state, says how fast time runs, accepts or refuses a
// tap or swipe before the rules see it, and draws its own layer. How it works: docs/tutorial-notes.md.
//
// A live match cannot be rewound, so no lesson is a script. Each one waits for its situation, stops time there, and
// waits for the next one if it passed. Whatever happens in between is ordinary play with a helping hand (assist).

const ART = new URL('../assets/coach/', import.meta.url).href;
const STORE = 'spikesquad.tutorial';
const POSES = ['hello', 'point', 'cheer', 'oops', 'think'];
const COMBO = [['glace', 'ember'], ['boulder', 'ember'], ['mirage', 'wisp']];
const NAME = { ember: 'Ember', glace: 'Glace', mirage: 'Mirage', boulder: 'Boulder', wisp: 'Wisp', milo: 'Milo' };
const DOTS = ['Serve', 'Receive', 'Pass', 'Spike', 'On your own', 'Surprise', 'Block', 'Save', 'Big finish'];
const V = {
  skip: 1.7, rival: 1.3, play: 0.85, slow: 0.35,   // time: dead moments, rival's touches, ordinary play, before a freeze
  solo: 0.6, serve: 0.6,
  blockTap: 0.16,          // seconds before the rival's hit at which a jump meets the ball at the net
  saveGap: 1.35,           // metres: a ball this far from everybody can become an epic save
  nudge: 5,                // seconds without an answer before the coach asks again
};

export const tutorialSeen = () => { try { return !!localStorage.getItem(STORE); } catch { return false; } };

let running = null;                                   // one coach at a time, also when a replay starts over a running lesson

// layer: only for tests without a screen
export function createTutorial({ match, place, onDone = () => {}, sound = null, layer = createLayer }) {
  running?.close();
  const ui = layer(() => end('skipped'));
  const state = () => match.state;
  const mine = () => state().chars.filter((c) => c.team === 'player');
  const charOf = (id) => state().chars.find((c) => c.id === id);
  const front = (c) => c.pos >= 2 && c.pos <= 4;
  const name = (c) => NAME[c.kind] || 'your teammate';

  let no = -1, over = false, speed = 1, clock = 0;   // clock = real seconds in this lesson
  let idle = 0, held = false, ask = '', since = 0;   // since = real seconds since the match last changed its question
  let tries = 0, misses = 0, L = null;
  let thaw = 0;                                      // match seconds that must pass although a lesson wants to stop time
  let chat = null;                                   // { text, pose, left }: praise that stays a moment before the next line

  // ------------------------------------------------------------ talking
  let say = null;                                    // the last line of a frame is the one that is spoken
  const line = (text, pose = 'point', big = false) => { say = [text, pose, big]; };
  const react = (text, pose, left = 1.3) => { chat = null; ui.say(text, pose, false, true); chat = { left }; };
  const praise = (text, left) => { misses = 0; react(text, 'cheer', left); ui.win(); play('select'); };
  const oops = (text) => { misses++; idle = 0; react(text, 'oops', 1.5); play('nope'); return false; };
  const play = (s) => { try { sound?.play?.(s); } catch { /* sound is optional */ } };

  // ------------------------------------------------------------ reading the match
  const ours = (s) => (s.ask === 'play' && s.play && s.play.team === 'player' ? s.play : null);
  const inGreen = (b, pad = 0) => b && b.marker >= b.green[0] + pad && b.marker <= b.green[1];
  const landing = (s) => s.balls.map((b) => b.landing).find((l) => l && l.z > 0) || null;
  function receiver(s) {                             // the one who gets there most easily
    const l = landing(s), go = mine().filter((c) => c.status === 'go');
    if (!l) return go[0] || null;
    return go.sort((a, b) => Math.hypot(a.x - l.x, a.z - l.z - 0.45) - Math.hypot(b.x - l.x, b.z - l.z - 0.45))[0] || null;
  }
  const partners = (c, but) => mine().filter((m) => m !== c && m.id !== but && !m.frozen && COMBO.some((k) => k.includes(m.kind) && k.includes(c.kind) && m.kind !== c.kind))
    .sort((a, b) => front(b) - front(a));
  const hold = (id, how) => { held = true; ui.focus(id, how); return 0; };
  const tutor = (o) => { try { return match.tutor?.(o) === true; } catch { return false; } };   // false: an ordinary rival, find the moment in its play

  // ------------------------------------------------------------ ordinary play with a helping hand. Returns the speed of time.
  function assist(s) {
    ui.focus(null);
    if (s.phase === 'point' || (s.phase === 'serve' && s.ask !== 'serve')) return V.skip;
    if (s.ask === 'serve') return serve(s, 'Your serve. Swipe up on green!');
    if (s.ask === 'receive') return receive(s, 0.5, 'Tap this player!');
    if (s.ask === 'save') { line('Swipe to save it!'); return hold(null, 'swipe'); }
    if (ours(s)) return s.bar ? V.solo : V.play;
    return s.play ? V.rival : 1;
  }
  function serve(s, text, wait = 2) {                // wait: sweeps of the marker before time stops on green
    const b = s.bar;
    if (!b || b.stopped) return 1;
    line(text);
    if ((since > wait * 1.7 / V.serve || misses >= 2) && inGreen(b, 0.03)) { line('Now! Swipe up!'); return hold(b.charId, 'swipe'); }
    ui.focus(b.charId, 'swipe', true);
    return V.serve;
  }
  function receive(s, u, text) {                     // time stops when the ball has flown this part of its way
    const c = receiver(s), l = landing(s);
    if (!c) return 1;
    const few = mine().filter((m) => m.status === 'go').length < 2;
    if (!few && l && l.u < u) return V.play;
    line(text);
    return hold(c.id, 'tap');
  }
  function strike(s, p, freeze, text, now) {         // swipe on green
    if (p.queued === 'attack') return 1;
    line(text);
    if (!s.bar) return 0.7;
    if (freeze && s.bar.marker >= s.bar.green[0] + 0.04) { line(now); return hold(p.charId, 'swipe'); }
    ui.focus(p.charId, freeze ? null : 'swipe', true);
    return freeze ? V.slow : V.solo;
  }

  // what to say to an input that does not fit the moment
  const wrongSwipe = (s) => oops(s.ask === 'receive' ? 'First, tap a player.' : 'Not yet. Wait for me!');
  const upward = (dir) => dir.z < -0.2;
  const onGreen = (s, dir) => {
    if (!upward(dir)) return oops('Swipe up, to the other side!');
    if (!s.bar || s.bar.stopped) return s.bar ? true : oops('A bit early. Wait for green!');
    if (inGreen(s.bar)) return true;
    return oops(s.bar.marker < s.bar.green[0] ? 'A bit early. Wait for green!' : 'Close! Try again on green.');
  };

  // ------------------------------------------------------------ the lessons
  // step(s) -> speed; tap(id, s), swipe(dir, s) -> allowed; acted(kind, result), event(e) when something happened
  const LESSONS = [
    { // hello, while the server walks out
      dot: 0, lines: [['Hi, champ! I am Rosa,\nyour coach.', 1.7], ['Let us play volleyball!', 1.5]], at: 0, t: 0,
      step(s, dt) {
        this.t += dt;
        const [text, secs] = this.lines[this.at];
        line(text, this.at ? 'cheer' : 'hello', true);
        if (this.t > secs) { this.t = 0; if (++this.at === this.lines.length) { this.at--; next(); } }
        return s.ask === 'serve' ? 0 : 1.4;
      },
      touch() { if (this.t > 0.35) this.t = 9; },
      tap: () => false, swipe: () => false,
    },
    { // serve
      dot: 0,
      step: (s) => (s.ask === 'serve' ? serve(s, 'Swipe up when the bar is green!') : assist(s)),
      tap: () => oops('Swipe up to serve!'),
      swipe: (dir, s) => (s.ask === 'serve' ? onGreen(s, dir) : false),
      acted(k) { if (k === 'serve') { praise('Great serve!', 1.2); next(); } },
      event(e) { if (e.type === 'contact' && e.kind === 'serve' && e.team === 'player') next(); },   // it went by itself
    },
    { // receive
      dot: 1,
      step(s) { if (s.ask !== 'receive') return quiet(s, 'Here it comes back. Get ready!'); return receive(s, 0.34, 'Tap this player to get the ball!'); },
      tap(id, s) { if (s.ask !== 'receive') return false; if (!held) return true; const c = receiver(s); return id === c?.id || oops(`Not that one. Tap ${c ? name(c) : 'the bright player'}!`); },
      swipe: wrongAt('First, tap the bright player.'),
      acted(k) { if (k === 'receive') { praise('Nice!', 0.5); next(); } },
    },
    { // pass to the teammate with the star
      dot: 2,
      step(s) {
        const p = ours(s);
        if (!p) return assist(s);
        if (p.touch > 1 || p.queued) return 1;
        if (since < 0.45) return 0.6;
        line('Now pass. Tap the star!');
        return hold(p.suggestId, 'tap');
      },
      tap(id, s) { const p = ours(s); if (!p) return true; return id === p.suggestId || oops(id === p.charId ? 'They have the ball. Tap the star!' : 'Tap the player with the star!'); },
      swipe: wrongAt('Pass first. Tap the star!'),
      acted(k) { if (k === 'pass') { praise('Good pass!', 1); next(); } },
      event(e) { if (e.type === 'contact' && e.team === 'player' && e.touch === 1) next(); },
    },
    { // spike, time stops on green
      dot: 3,
      step(s) {
        const p = ours(s);
        if (!p) return assist(s);
        if (p.touch < 3) { ui.focus(null); line(p.touch === 2 ? 'One more pass. It goes by itself.' : 'Three touches, then it must go over.', 'think'); return V.play; }
        return strike(s, p, true, 'Now the spike. Wait for green!', 'Now! Swipe up!');
      },
      tap: (id, s) => (ours(s)?.touch === 3 ? oops('Swipe up to spike!') : true),
      swipe(dir, s) { const p = ours(s); if (!p) return wrongSwipe(s); return p.touch < 3 ? oops('Not yet. One more touch!') : onGreen(s, dir); },
      event(e) { if (hitBy(e, 3)) { praise('Wow! What a spike!', 1.6); next(); } },
    },
    { // the same without the stop
      dot: 4,
      step(s) {
        const p = ours(s);
        if (!p) return s.ask === 'receive' ? receive(s, 0.5, 'Again! Who gets this ball?') : quiet(s, 'Good! Now you do it alone.');
        if (p.touch < 3) { ui.focus(null); line('Pass, then spike. You know it!', 'think'); return V.play; }
        return strike(s, p, tries >= 2, 'Your turn. Swipe on green!', 'Now! Swipe up!');
      },
      tap: (id, s) => (ours(s)?.touch === 3 ? oops('Swipe up to spike!') : true),
      swipe(dir, s) { const p = ours(s); if (!p) return wrongSwipe(s); if (p.touch < 3) return oops('Not yet. Spike on touch three!'); return upward(dir) || oops('Swipe up, to the other side!'); },
      event(e) {
        if (!hitBy(e, 3)) return;
        if (e.power === 'green') praise('Perfect! All by yourself!', 1.6);
        else if (e.power === 'white') praise('Good! Green is even faster.', 1.8);
        else if (++tries < 3) { react(e.timing === 'early' ? 'A bit early. One more time!' : e.timing === 'late' ? 'A bit late. One more time!' : 'Swipe to spike. One more time!', 'oops', 1.8); return; }
        else react('Good try! It comes with practice.', 'cheer', 1.6);
        next();
      },
    },
    { // send it over early
      dot: 5,
      step(s) {
        const p = ours(s);
        if (!p) return s.ask === 'receive' ? receive(s, 0.5, 'Get this ball!') : quiet(s, 'Want to surprise them?');
        if (p.touch === 1) { ui.focus(null); line('Do not wait for touch three!', 'think'); return p.queued ? 1 : V.play; }
        if (p.touch === 2) return strike(s, p, true, 'They think you pass. Wait for green!', 'Surprise! Swipe up!');
        return strike(s, p, false, 'Send it over!', 'Now! Swipe up!');
      },
      tap: (id, s) => (ours(s)?.touch >= 2 ? oops('No pass this time. Swipe!') : true),
      swipe(dir, s) { const p = ours(s); return p ? onGreen(s, dir) : wrongSwipe(s); },
      event(e) {
        if (hitBy(e, 1) || hitBy(e, 2)) { praise('Ha! They were not ready!', 1.7); next(); }
        else if (hitBy(e, 3) && ++tries > 1) next();
      },
    },
    { // block
      dot: 6, jumped: 0, target: null,
      enter() { tutor({ spike: true }); },
      step(s, dt) {
        const p = s.play;
        if (this.jumped) { ui.focus(null); if ((this.jumped -= dt) <= 0) { this.jumped = 0; this.missed(); } return 1; }
        if (!p || p.team !== 'rival') return s.ask === 'play' ? (line('Send it over. Then we block!', 'think'), ui.focus(null), V.play) : quiet(s, 'Now we stop their spike!');
        if (p.touch < 2 || (p.touch === 2 && p.queued !== 'attack')) { ui.focus(null); line('They pass. Watch the net!', 'think'); return 1; }
        const h = charOf(p.charId);
        line('They will spike. Wait for it...', 'think');
        if (p.contactIn > 0.9) return 0.8;
        if (p.contactIn > V.blockTap) return V.slow;
        this.target = mine().filter((c) => front(c) && !c.frozen).sort((a, b) => Math.abs(a.x - h.x) - Math.abs(b.x - h.x))[0];
        if (!this.target) return 1;
        line('Now! Tap to jump!');
        return hold(this.target.id, 'tap');
      },
      missed() { if (++tries < 2) react('So close! Again!', 'oops', 1.4); else { react('Good try! You will get it.', 'cheer', 1.5); next(); } },
      tap(id, s) {
        if (s.ask !== 'block') return true;
        if (!held) return oops('Wait... not yet!');
        return id === this.target?.id || oops(`Tap ${name(this.target)} at the net!`);
      },
      swipe(dir, s) { if (ours(s) || s.ask === 'serve') return upward(dir) || oops('Swipe up!'); return oops(s.ask === 'block' ? 'Tap to block!' : 'First, tap a player.'); },
      acted(k) { if (k === 'block') this.jumped = 1.1; },
      event(e) {
        if (e.type === 'contact' && e.kind === 'block' && e.team === 'player') { this.jumped = 0; praise(e.timing === 'perfect' ? 'Boom! What a block!' : 'Good block!', 1.7); next(); }
        else if (e.type === 'contact' && e.kind === 'attack' && e.team === 'rival' && !this.jumped && ++this.soft > 2) next();   // they never spiked
      },
      soft: 0, leave() { tutor({ spike: false }); },
    },
    { // epic save: let one fall on purpose
      dot: 7, armed: false, seen: 0, asked: false, leave() { tutor({ save: false }); },
      step(s) {
        if (s.ask === 'save') { line('Swipe! Save it!', 'cheer'); return hold(null, 'swipe'); }
        if (s.ask !== 'receive') { this.armed = false; this.asked = tutor({ save: true });   // its next ball goes into the widest gap
          if (ours(s)) { ui.focus(null); line('Keep the ball alive!', 'think'); return V.play; } return quiet(s, 'One more trick. Watch!'); }
        const l = landing(s);
        if (this.asked) this.armed = !!l && !mine().some((c) => c.status === 'go');
        else if (l && l.u < 0.75) {                       // everybody drifts under the ball, so look again until it is close
          const d = Math.min(...mine().map((c) => Math.hypot(c.x - l.x, c.z - l.z)));
          if (since === 0) this.seen++;
          this.armed = (d > V.saveGap + (this.armed ? -0.15 : 0) && d < 3.1) || this.seen > 4;
        }
        if (!this.armed) return receive(s, 0.5, 'Get this ball!');
        ui.focus(null); line('Oh no! Nobody can get there!', 'oops');
        return l && l.u > 0.6 ? 0.6 : 1;
      },
      tap(id, s) { return this.armed && s.ask === 'receive' ? (react('Wait. Watch this!', 'think', 1), false) : s.ask === 'save' ? oops('Swipe! Any direction!') : true; },
      swipe(dir, s) { if (s.ask !== 'receive') return true; return this.armed ? oops('Wait for it...') : wrongSwipe(s); },
      acted(k) { if (k === 'save') { praise('Amazing save!', 1.2); next(); } },
      event(e) { if (e.type === 'point' && this.armed) { this.armed = false; if (++tries > 1) next(); else react('Too fast! Once more.', 'oops', 1.4); } },
    },
    { // one combo, then confetti
      dot: 8, plan: null,
      enter() { this.setUp(); },
      setUp() {                                      // steer the first pass to somebody who has a combo partner
        const p = state().play;
        if (!p || p.team !== 'player' || p.touch !== 1) return;
        const c = mine().filter((m) => m.id !== p.charId && !m.frozen && partners(m, p.charId).length).sort((a, b) => front(b) + front(partners(b, p.charId)[0]) - front(a) - front(partners(a, p.charId)[0]))[0];
        if (c) match.tap(c.id);
      },
      step(s) {
        const p = ours(s);
        if (!p) return s.ask === 'receive' ? receive(s, 0.5, 'Last one. Get the ball!') : quiet(s, 'Now the big finish!');
        if (p.touch === 1) { ui.focus(null); if (!p.queued) this.setUp(); line('Now the big finish!', 'cheer'); return 1; }
        if (p.touch === 2) {
          if (p.queued) return 1;
          const c = charOf(p.charId), to = partners(c)[0] || charOf(p.suggestId);
          if (!to) return V.play;
          this.plan = to.id;
          if (since < 0.5) return V.play;
          line(partners(c).length ? `Tap ${name(to)} for a combo!` : `Tap ${name(to)}. Last pass!`);
          return hold(to.id, 'tap');
        }
        return strike(s, p, true, 'Wait for green...', 'Swipe! Full power!');
      },
      tap(id, s) { const p = ours(s); if (!p || p.touch === 1) return true; if (p.touch === 3) return oops('Swipe up! Full power!'); return !this.plan || id === this.plan || oops(`Tap ${name(charOf(this.plan))}!`); },
      swipe(dir, s) { const p = ours(s); if (!p) return s.ask === 'serve' ? onGreen(s, dir) : wrongSwipe(s); return p.touch < 3 ? oops('Pass first. Then full power!') : onGreen(s, dir); },
      event(e) { if (hitBy(e, 3) || (hitBy(e, 2) && ++tries > 1)) finale(); },
    },
  ];
  function hitBy(e, touch) { return e.type === 'contact' && e.kind === 'attack' && e.team === 'player' && e.touch === touch; }
  function wrongAt(text) { return (dir, s) => (s.ask === 'receive' || s.ask === 'play' ? oops(text) : s.ask === 'serve' ? onGreen(s, dir) : false); }
  function quiet(s, text) { const v = assist(s); if (s.ask !== 'serve' && !held) line(text, 'think'); return v; }

  function next() {
    L?.leave?.();
    if (no >= LESSONS.length - 1) return finale();
    L = LESSONS[++no]; tries = misses = 0; clock = idle = since = 0; held = false;
    ui.focus(null); ui.dot(L.dot);
    L.enter?.();
  }

  let party = null;
  function finale() {
    if (party) return;
    party = 0; chat = null; held = false;
    ui.focus(null); ui.dot(DOTS.length); ui.confetti();
    ui.say('You are ready, champ!\nReal match time!', 'cheer', true, true); play('win');
  }
  function end(reason) {
    if (over) return;
    over = true;
    try { localStorage.setItem(STORE, reason); } catch { /* storage blocked */ }
    L?.leave?.(); ui.close();
    onDone(reason);
  }

  next();
  ui.onTouch = () => L?.touch?.();

  return running = {
    get lesson() { return party !== null ? 'finish' : no; },   // for tests
    get frozen() { return held; },
    step(dt) {
      if (over) return 1;
      const s = state();
      clock += dt;
      if (chat && (chat.left -= dt) <= 0) chat = null;
      const q = `${s.phase}|${s.ask}|${s.play ? s.play.team + s.play.touch : ''}`;
      if (q !== ask) { ask = q; since = 0; misses = 0; } else since += dt;
      let want = 1;
      if (party !== null) { if ((party += dt) > 3.2) { end('finished'); return 1; } } else {
        const was = held;
        held = false;
        want = L.step(s, dt);
        if (held) { idle += dt; if (!was) chat = null; if (idle > V.nudge) { idle = 0; ui.nudge(); } } else idle = 0;
      }
      if (say && !chat && party === null) ui.say(...say);
      say = null;
      if (thaw > 0) { want = Math.max(want, 0.5); thaw -= dt * speed; }
      // time eases into and out of a stop, quickly enough to stay inside the green
      speed += (want - speed) * (1 - Math.exp(-dt * (want < speed ? 20 : 10)));
      if (want === 0 && speed < 0.04) speed = 0;
      ui.slow(party === null && want > 0 && want <= V.slow);
      ui.frame(place, dt);
      return speed;
    },
    event(e) { if (!over && party === null) L.event?.(e); },
    // a serve or a save can come up in any lesson, so they are answered here
    allowTap(id) {
      if (over) return true;
      if (party !== null) return false;
      const s = state();
      if (no > 0 && s.ask === 'serve') return oops('Swipe up to serve!');
      if (no > 0 && s.ask === 'save') return oops('Swipe! Any direction!');
      if (no > 0 && s.ask === 'receive' && charOf(id)?.status !== 'go') {   // a far pick would lock picking, and a stopped clock never unlocks it
        const c = receiver(s);
        return c ? oops(`Too far. Tap ${name(c)}!`) : false;
      }
      return L.tap(id, s) !== false;
    },
    allowSwipe(dir) {
      if (over) return true;
      if (party !== null) return false;
      const s = state();
      if (no > 0 && s.ask === 'serve') return onGreen(s, dir);
      if (no > 0 && s.ask === 'save') return true;
      return L.swipe(dir, s) !== false;
    },
    acted(kind, result) {
      if (over || party !== null) return;
      if (['idle', 'locked', 'far', 'frozen'].includes(result)) thaw = 0.3;   // it changed nothing: let the moment move on
      L.acted?.(result ?? kind);
    },
    close() { if (!over) { over = true; L?.leave?.(); ui.close(); } },
  };
}

// ================================================================ what is on screen
const HAND = '<svg viewBox="0 0 72 74" aria-hidden="true"><path class="glove" d="M17 11a7.500 7.500 0 0 1 15 0v20c1-3 3.600-5 6.800-5 3.400 0 6 2 6.800 5 1.300-2 3.300-3 5.700-3 3.500 0 6 2.500 6.500 6 1-.8 2.200-1.200 3.500-1.200 3.900 0 6.200 2.900 6.200 6.900V49c0 13-8 21-20.500 21h-7c-7 0-11.500-3-15.500-9L6.700 45.500C4.600 42 5.600 38.300 8.300 36.500c2.700-1.800 6-1 8.700 2z"/><path class="fold" d="M32 31v10M45.700 32v9M58 36v6"/></svg>';

// Stand-in until the real art is in assets/coach: same poses, same framing.
function standIn(pose) {
  const brow = { oops: ['M92 106l20-7', 'M148 99l20 7'], think: ['M92 100q10-7 20-3', 'M148 94l20-2'] }[pose] || ['M92 100q10-8 20-2', 'M148 98q10-6 20 2'];
  const mouth = { oops: '<path class="m" d="M116 160q14-10 28 0"/>', think: '<path class="m" d="M118 158h22"/>', cheer: '<path class="t" d="M106 148h48q-4 26-24 26t-24-26z"/>' }[pose] || '<path class="t" d="M110 150h40q-4 19-20 19t-20-19z"/>';
  const arm = { hello: 'M196 240C236 220 240 170 232 132', point: 'M64 244C30 240 18 226 -4 214', cheer: 'M198 240C238 210 236 150 218 100M62 240C22 210 24 150 42 100', oops: 'M196 246C226 220 214 178 182 158', think: 'M196 250C214 226 190 196 152 186' }[pose];
  return `<svg viewBox="-20 20 300 300" aria-hidden="true"><path class="arm" d="${arm}"/><path class="shirt" d="M52 320c0-74 26-104 78-104s78 30 78 104z"/><path class="zip" d="M130 222v98"/>
    <path class="neck" d="M112 188h36v34q-18 14-36 0z"/><ellipse class="skin" cx="130" cy="134" rx="54" ry="60"/><path class="hair" d="M74 128c-6-56 26-82 60-82s62 28 52 80c-8-22-20-32-34-36-24 8-52 6-64 4-8 8-12 18-14 34z"/>
    <path class="band" d="M76 104q54-24 108 0v13q-54-22-108 0z"/><circle class="eye" cx="106" cy="126" r="6.500"/><circle class="eye" cx="156" cy="126" r="6.500"/><path class="brow" d="${brow.join('')}"/>${mouth}
    <path class="cord" d="M104 220q26 46 52 0"/><circle class="whistle" cx="130" cy="252" r="10"/></svg>`;
}

function createLayer(onSkip) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const css = document.createElement('link');
  css.rel = 'stylesheet'; css.href = new URL('./tutorial.css', import.meta.url).href;
  const root = document.createElement('div');
  root.className = 'tut'; root.style.visibility = 'hidden';
  root.innerHTML = `<div class="tut-dim"></div>
    <div class="tut-hand"><i class="tut-ring"></i><i class="tut-trail"></i><div>${HAND}</div></div>
    <div class="tut-coach"><div class="tut-body"></div></div>
    <div class="tut-bubble" role="status" aria-live="polite"><p></p></div>
    <div class="tut-bar"><ol class="tut-dots" role="img"></ol><button class="tut-skip" data-ui>Skip</button></div>`;
  const q = (c) => root.querySelector('.tut-' + c);
  const dim = q('dim'), hand = q('hand'), coach = q('coach'), body = q('body'), bubble = q('bubble'), text = bubble.firstElementChild, dots = q('dots');
  for (const name of DOTS) { const li = document.createElement('li'), b = document.createElement('b'); b.textContent = name; li.append(b); dots.append(li); }
  document.head.append(css); document.body.append(root); document.body.classList.add('tutoring');
  const show = () => { root.style.visibility = ''; };
  css.onload = css.onerror = show; setTimeout(show, 600);

  const art = {};                                    // pose -> <img> when it has arrived
  let pose = '', words = '', big = null, closed = false;
  for (const p of POSES) {
    const img = new Image();
    img.alt = ''; img.draggable = false;
    img.onload = () => { art[p] = img; if (p === pose) { body.replaceChildren(img); coach.classList.add('real'); } };
    img.src = `${ART}${p}.webp`;
  }
  const api = { onTouch: null };
  const touched = () => api.onTouch?.();
  addEventListener('pointerdown', touched, true);
  q('skip').addEventListener('click', onSkip);

  const anim = (el, frames, opt) => (calm ? null : el.animate(frames, { easing: 'cubic-bezier(.2,1.5,.4,1)', ...opt }));
  function setPose(p, strong) {
    if (p !== pose) {
      pose = p; root.dataset.pose = p;
      if (art[p]) { body.replaceChildren(art[p]); coach.classList.add('real'); } else { body.innerHTML = standIn(p); coach.classList.remove('real'); }
    } else if (!strong) return;
    // squash, stretch, settle: the coach lands into every pose
    const f = p === 'cheer' ? [{ transform: 'translateY(0) scale(1.14,.8)' }, { transform: 'translateY(-13%) scale(.92,1.1)', offset: 0.35 }, { transform: 'translateY(0) scale(1.07,.92)', offset: 0.62 }, { transform: 'none' }]
      : p === 'oops' ? [{ transform: 'scale(1.06,.9)' }, { transform: 'rotate(-4deg) scale(.98,1.03)', offset: 0.3 }, { transform: 'rotate(3deg)', offset: 0.6 }, { transform: 'none' }]
        : [{ transform: 'scale(1.1,.86)' }, { transform: 'scale(.96,1.06)', offset: 0.45 }, { transform: 'none' }];
    anim(body, f, { duration: p === 'cheer' ? 620 : 420, easing: 'ease-out' });
  }

  function throwBits(n, make, secs) {
    if (calm) return;
    const c = document.createElement('canvas'), W = innerWidth, H = innerHeight, d = Math.min(2, devicePixelRatio || 1), g = c.getContext('2d');
    const col = ['#ffcf33', '#2f6fe0', '#e5484d', '#1fb455', '#fffaf0', '#7fd8ff'];
    c.className = 'tut-confetti'; c.width = W * d; c.height = H * d; dim.after(c);
    const bits = Array.from({ length: n }, (_, i) => ({ r: Math.random() * 6, w: Math.random() * 12 - 6, f: Math.random() * 6, c: col[i % col.length], ...make(i) }));
    let last = performance.now(), t = 0;
    requestAnimationFrame(function draw(now) {
      const dt = Math.min(0.04, Math.max(0, (now - last) / 1000)); last = now; t += dt;
      if (closed || t > secs) { c.remove(); return; }
      g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H); g.globalAlpha = Math.min(1, (secs - t) * 2);
      for (const b of bits) {
        b.vx *= 1 - 1.6 * dt; b.vy = b.vy * (1 - 1.2 * dt) + H * 1.1 * dt; b.x += (b.vx + Math.sin(t * 5 + b.f) * 30) * dt; b.y += b.vy * dt; b.r += b.w * dt;
        g.save(); g.translate(b.x, b.y); g.rotate(b.r); g.scale(1, Math.cos(t * 9 + b.f)); g.fillStyle = b.c; g.fillRect(-b.s / 2, -b.s / 3, b.s, b.s * 0.66); g.restore();
      }
      requestAnimationFrame(draw);
    });
  }

  let isSlow = false;
  let target = null, how = null, soft = false, key = '', pulse = 0;
  return Object.assign(api, {
    say(t, p, isBig = false, strong = false) {
      if (closed || (t === words && p === pose && isBig === big && !strong)) return;
      const moved = isBig !== big, fresh = t !== words;
      words = t; text.textContent = t;
      if (moved) {                                   // pop in from below the edge
        big = isBig; root.classList.toggle('big', isBig);
        anim(coach, [{ transform: isBig ? 'translateY(60%) scale(.8)' : 'translateX(-90%) rotate(-10deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 480 });
      }
      setPose(p, strong || moved);
      if (fresh || strong) anim(bubble, [{ transform: 'scale(.6)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 260, delay: moved ? 140 : 0, fill: 'backwards' });
    },
    nudge() { setPose(pose, true); anim(bubble, [{ transform: 'none' }, { transform: 'scale(1.07)' }, { transform: 'none' }], { duration: 380 }); },
    // light one player; gesture 'tap' | 'swipe'; soft = hand only, nothing goes dark because time is still moving
    focus(id, gesture = null, isSoft = false) {
      if (id === target && gesture === how && isSoft === soft) return;
      target = id; how = gesture; soft = isSoft; key = '';
      dim.classList.toggle('on', !!gesture && !isSoft);
      hand.className = 'tut-hand' + (gesture ? ' on ' + gesture : '');
    },
    frame(place, dt) {
      if (!how) return;
      let x = innerWidth / 2, y = innerHeight * 0.66, h = 60;
      if (target) ({ x, y, h } = { h: 60, ...place(target) });
      const k = `${x.toFixed(0)}|${y.toFixed(0)}`;
      if (k === key) return;
      key = k;
      const r = Math.max(52, h * 0.95), cy = y - h * 0.5;
      const card = target && document.querySelector(`.card[data-char="${target}"]`)?.getBoundingClientRect();
      for (const [n, v] of Object.entries({
        x: x + (how === 'swipe' && target ? 12 : 0), y: cy, r: target ? r + (how === 'swipe' ? 26 : 0) : innerWidth * 0.6,
        cx: card && how === 'tap' ? card.left + card.width / 2 : -200, cy: card && how === 'tap' ? card.top + card.height / 2 : -200,
      })) dim.style.setProperty('--' + n, v.toFixed(1) + 'px');
      // the hand comes from below right, and from the left where there is no room
      const flip = x > innerWidth - 78, hx = how === 'swipe' ? Math.max(40, Math.min(innerWidth - 60, x - (target ? 34 : 0))) : x;
      hand.classList.toggle('flip', flip && how === 'tap');
      hand.style.transform = `translate(${hx.toFixed(1)}px, ${(how === 'swipe' ? Math.min(innerHeight - 150, y + 30) : cy + 6).toFixed(1)}px)`;
    },
    dot(n) {
      [...dots.children].forEach((li, i) => { li.className = i < n ? 'done' : i === n ? 'now' : ''; });
      dots.setAttribute('aria-label', n < DOTS.length ? `Lesson ${n + 1} of ${DOTS.length}: ${DOTS[n]}` : 'All lessons done');
    },
    confetti() { throwBits(130, (i) => {           // two cannons, left and right
      const left = i % 2, a = (left ? -1.15 : -2) + (Math.random() - 0.5) * 0.7, v = innerHeight * (0.85 + Math.random() * 0.6);
      return { x: left ? -10 : innerWidth + 10, y: innerHeight * 0.72, vx: Math.cos(a) * v, vy: Math.sin(a) * v, s: 6 + Math.random() * 6 };
    }, 3.6); },
    win() {                                          // a small pop out of the coach's hands
      const r = coach.getBoundingClientRect();
      throwBits(26, () => { const a = -Math.PI * Math.random(), v = 220 + Math.random() * 330; return { x: r.left + r.width * 0.55, y: r.top + r.height * 0.35, vx: Math.cos(a) * v, vy: Math.sin(a) * v, s: 5 + Math.random() * 4 }; }, 1.3);
    },
    slow(v) { if (v !== isSlow) { isSlow = v; root.classList.toggle('slow', v); } },
    close() {
      closed = true;
      removeEventListener('pointerdown', touched, true);
      document.body.classList.remove('tutoring');
      root.classList.add('out');
      setTimeout(() => { root.remove(); css.remove(); }, calm ? 0 : 260);
    },
  });
}
