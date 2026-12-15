// Two phones, one match. The host's phone runs match.js; the guest's phone sends taps and swipes and draws what it gets.
// Three parts: a room (finding each other and staying together), the host's feed, and the guest's remote match.
// Interface: docs/module-contract.md "Two players". Behaviour and numbers: docs/game-notes.md "Live".
// Everything that arrives is checked for type and range here, and nothing from it ever becomes HTML or a name to look up.
import { ROSTER } from './match.js';
import { createRelay, isSecret, newSecret, randomText, relayPossible } from './relay.js';

const VERSION = 2;                       // raise it when messages change: an old page is then told to reload
const ID = 'spike-squad-live-';          // the broker is shared with the whole world
const LETTERS = 'BCDFGHJKMNPRTVWXZ';    // no vowels (no words), nothing that looks like something else
const N = {
  tick: 400, ping: 1000,
  quiet: 2500,                           // ms without a sound from the other phone: call it lost and pause
  redial: 5500,                          // ms: give up on that connection and dial again
  dialEvery: 2000, dialTime: 11000,      // guest: pause between dials, and how long one may take
  brokerTime: 10000, brokerAgain: 2500, brokerTell: 6000,   // tell the player after 6 s without the broker
  seatFree: 8000,                        // host: after this long without the guest, the link works for another browser
  directTime: 6000,                      // guest: try phone to phone this long before the backup route joins in
  settle: 8000,                          // ms of good connection before the routes not used are switched off
  quietRelay: 4000,
  snapEvery: 40, snapRelay: 122,         // ms: 25 snapshots a second, or 8 on the backup route
  delayMin: 50, delayMax: 300,           // guest: how far behind it draws
  inputsPerSecond: 40,
};

const now = () => performance.now();
export const normalizeCode = (text) => { const c = String(text || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5); return c.length === 5 ? c : null; };

let library = null;
function loadPeer() {                    // only when a friend match starts
  return library ||= new Promise((done, fail) => {
    if (window.peerjs) return done(window.peerjs);
    const s = document.createElement('script');
    s.src = new URL('../vendor/peerjs.min.js', import.meta.url).href;
    s.onload = () => (window.peerjs ? done(window.peerjs) : fail(new Error('peerjs missing')));
    s.onerror = () => { library = null; s.remove(); fail(new Error('peerjs did not load')); };
    document.head.append(s);
  });
}

// ================================================================ room
// status: 'opening' no contact with a meeting server yet · 'waiting' for the other phone · 'ready' connected · 'lost' was ready
//         'left' they closed the game · ends the search: 'full' 'old' 'unsupported' 'closed'
// room.trouble: null · 'broker' no meeting server can be reached · 'absent' nobody has this room open
//         · 'path' both are there, but their networks do not let them connect. The room keeps trying through all three.
// room.route: 'direct' phone to phone · 'relay' encrypted through a public broker (src/relay.js)
// events: 'change' (), 'code' (code), 'join' ({ again }), 'message' (m)
export const hostRoom = (opts = {}) => createRoom('host', opts.code || null, opts);
export const joinRoom = (code, opts = {}) => createRoom('guest', code, opts);

function createRoom(role, code, { token = randomText(16), key = token, secret, relay = false, lag = 0, backup = false } = {}) {
  const host = role === 'host', known = !!code;
  code ||= randomText(5, LETTERS);
  if (!isSecret(secret)) secret = newSecret();   // the host's goes into the link; a guest with only a code offers its own
  const handlers = {};
  let lib = null, peer = null, line = null, dialing = null, courting = null;
  let status = 'opening', trouble = null, closed = false, away = false, peerAway = false;
  let heard = 0, pinged = 0, brokerAt = 0, dialAt = -1e9, readyAt = 0, searchAt = now(), courtAt = 0;
  let everReady = false, everOpen = false, seat = null, rtt = null, ticked = now(), downSince = null;        // backup: phone to phone has failed before, so do not wait for it again
  const emit = (name, data) => { for (const fn of handlers[name] || []) fn(data); };
  const FINAL = ['full', 'old', 'unsupported', 'closed'];

  function set(next, why = trouble) {
    if (FINAL.includes(status) || (next === status && why === trouble)) return;
    if (status === 'ready' && next !== 'ready') searchAt = now();
    status = next; trouble = why; emit('change');
  }
  const search = () => (everReady ? (status === 'left' ? 'left' : 'lost') : everOpen ? 'waiting' : 'opening');

  // ---- two ways to have a line. The backup is only switched on when it may be needed.
  const hub = relayPossible() ? createRelay(role, { onLine: (l) => newLine(l) }) : null;
  hub?.addSecret(secret);
  function routes(t) {
    if (!hub) return;
    if (hub.ready && !everOpen) { everOpen = true; if (status !== 'ready') set(search(), trouble === 'broker' ? null : trouble); }
    if (line && status === 'ready') {
      if (t - readyAt > N.settle) hub.use(line.kind === 'relay' ? line : 'off');
    } else if (host) hub.use('all');                              // listens on both brokers, so a guest in trouble finds it
    else if (line?.kind === 'relay' && t - heard < N.redial) hub.use(line);
    else if (backup || t - searchAt > N.directTime) hub.use('all');
  }
  function directLine(c) {
    let fast = null;
    try {                                // a second lane beside PeerJS's own: late snapshots are dropped, never resent
      fast = c.peerConnection.createDataChannel('fast', { negotiated: true, id: 101, ordered: false, maxRetransmits: 0 });
      fast.onmessage = (e) => { if (typeof e.data === 'string' && e.data.length < 6000) { let m; try { m = JSON.parse(e.data); } catch { return; } l.onmessage?.(m); } };
    } catch { /* snapshots then use the ordered lane */ }
    const l = {
      kind: 'direct', get open() { return c.open; }, onmessage: null, onclose: null,
      send: (m) => c.send(m),
      sendFast(m) {
        if (fast && fast.readyState === 'open') { if (fast.bufferedAmount < 20000) fast.send(JSON.stringify(m)); }
        else if (c.open && c.dataChannel.bufferedAmount < 8000) c.send(m);
      },
      close() { try { c.close(); } catch { /* already closed */ } },
      _break: () => c.peerConnection.close(),
    };
    c.on('data', (m) => l.onmessage?.(m)); c.on('close', () => l.onclose?.());
    return l;
  }

  // ---- PeerJS broker: only needed to find each other, so a running match does not care when it goes away
  function openBroker() {
    brokerAt = now();
    const config = { ...lib.util.defaultConfig, ...(relay ? { iceTransportPolicy: 'relay' } : {}) };
    const options = { token, debug: 0, config };
    const p = peer = host ? new lib.Peer(ID + code, options) : new lib.Peer(options);
    p.on('open', () => { if (p !== peer) return; everOpen = true; dialAt = -1e9; if (status !== 'ready') set(search(), trouble === 'broker' ? null : trouble); });
    p.on('connection', (c) => {
      if (p !== peer || !host || c.serialization !== 'json') return c.close();
      hub?.addSecret(c.metadata?.s);     // reaches us even when the phones cannot reach each other
      const timer = setTimeout(() => c.open || c.close(), 12000);
      c.on('error', () => {}); c.on('open', () => { clearTimeout(timer); newLine(directLine(c)); });
    });
    p.on('disconnected', () => {});      // tick() brings it back
    p.on('error', (e) => {
      if (p !== peer || closed) return;
      if (e.type === 'peer-unavailable') { stopDialing(); if (status !== 'ready') set(search(), 'absent'); }
      else if (e.type === 'browser-incompatible') { if (!hub) set('unsupported'); }
      else if (e.type === 'unavailable-id' && !known && !everReady) { code = randomText(5, LETTERS); peer = null; brokerAt = -1e9; emit('code', code); }
    });
  }
  function keepBroker(t) {
    if ((peer && peer.open) || hub?.ready) downSince = null; else downSince ??= t;
    if (downSince !== null && t - downSince > N.brokerTell && status !== 'ready' && trouble !== 'broker') set(search(), 'broker');
    if (!lib) return;
    if (!peer || peer.destroyed) { if (t - brokerAt > N.brokerAgain) openBroker(); return; }
    if (peer.open) return;
    if (peer.disconnected) { if (t - brokerAt > N.brokerAgain) { brokerAt = t; try { peer.reconnect(); } catch { peer = null; } } return; }
    if (t - brokerAt > N.brokerTime) {   // neither open nor failed: a half-dead socket
      if (line?.kind === 'direct') { try { peer.disconnect(); } catch { /* already down */ } } else { const old = peer; peer = null; old.destroy(); }
      brokerAt = t - N.brokerAgain;
    }
  }
  function dial(t) {                     // guest
    dialAt = t;
    const c = peer.connect(ID + code, { reliable: true, serialization: 'json', metadata: { s: secret } });
    if (!c) return;
    dialing = c;
    c.on('error', () => {}); c.on('close', () => { if (c === dialing) { dialing = null; dialAt = now() - N.dialEvery + 300; } });
    c.on('open', () => { if (c !== dialing) return; dialing = null; newLine(directLine(c)); });
  }
  function stopDialing() { const c = dialing; dialing = null; try { c?.close(); } catch { /* never opened */ } }

  // ---- a new line, from either route: say hello first, and only then is it the line
  function newLine(l) {
    if (closed || FINAL.includes(status) || (!host && (courting || (line && status === 'ready')))) return l.close();   // the guest takes the first that works
    let timer = 0;
    l.onclose = () => {
      clearTimeout(timer);
      if (l === courting) courting = null;
      if (l === line) { line = null; dialAt = now() - N.dialEvery + 300; set(search()); }
    };
    if (host) { timer = setTimeout(() => l !== line && l.close(), 12000); l.onmessage = (m) => (l === line ? receive(m) : checkHello(l, m)); return; }
    courting = l; courtAt = now();
    l.onmessage = (m) => (l === line ? receive(m) : checkWelcome(l, m));
    l.send({ k: 'hello', v: VERSION, key });
  }
  function checkHello(l, m) {
    if (!m || m.k !== 'hello' || typeof m.key !== 'string' || m.key.length > 40 || closed) return;
    const refuse = (why) => { l.send({ k: why }); setTimeout(() => l.close(), 1500); };
    if (m.v !== VERSION) return refuse('old');
    const seatTaken = seat && seat !== m.key && (status === 'ready' || (status === 'lost' && now() - heard < N.seatFree));
    if (seatTaken) return refuse('full');
    const again = seat !== null; seat = m.key;
    l.send({ k: 'welcome', v: VERSION, key });
    adopt(l, again);
  }
  function checkWelcome(l, m) {
    if (!m || closed || l !== courting) return;
    if (m.k === 'full' || m.k === 'old') { set(m.k); l.close(); stopDialing(); hub?.use('off'); return; }
    if (m.k !== 'welcome' || typeof m.key !== 'string') return;
    const again = seat === m.key; seat = m.key;
    courting = null; stopDialing();
    adopt(l, again);
  }
  function adopt(l, again) {
    const old = line; line = l; if (old && old !== l) old.close();
    heard = readyAt = now(); peerAway = false; rtt = null; everReady = true; backup = l.kind === 'relay';
    set('ready', null);
    if (document.hidden || away) send({ k: 'away' });
    emit('join', { again });
  }
  function receive(m) {
    if (!m || typeof m !== 'object' || typeof m.k !== 'string') return;
    heard = now();
    if (status === 'lost') set('ready', null);
    if (m.k === 'ping') { if (Number.isFinite(m.t)) send({ k: 'pong', t: m.t }); }
    else if (m.k === 'pong') { const d = now() - m.t; if (d >= 0 && d < 10000) rtt = rtt === null ? d : rtt + (d - rtt) * 0.2; }
    else if (m.k === 'away') { peerAway = true; emit('change'); }
    else if (m.k === 'back') { peerAway = false; emit('change'); }
    else if (m.k === 'bye') { set('left', null); line?.close(); }
    else emit('message', m);
  }

  function tick() {
    if (closed || FINAL.includes(status)) return;
    const t = now(), slept = t - ticked > 2000; ticked = t;
    if (slept) { heard = Math.max(heard, t - N.quiet + 1200); if (backup || status !== 'ready') hub?.renew(); }   // this phone was asleep: the old line may still be good
    keepBroker(t); routes(t);
    const quiet = line?.kind === 'relay' ? N.quietRelay : N.quiet;
    if (line && t - pinged > N.ping) { pinged = t; send({ k: 'ping', t }); }
    if (status === 'ready' && t - heard > quiet) set('lost', null);
    if (host) return;
    if (status === 'lost' && line && t - heard > N.redial) line.close();
    if (courting && t - courtAt > 5000) courting.close();
    if (dialing && t - dialAt > N.dialTime) {                                              // rang, but never got through
      const answered = !!dialing.peerConnection?.remoteDescription;
      stopDialing(); set(search(), answered ? 'path' : 'absent');
    }
    if (!line && !dialing && !courting && peer && peer.open && t - dialAt > N.dialEvery * (status === 'left' ? 2 : 1)) dial(t);
  }

  // ---- sending. `lag` (testing) holds everything back by that many ms, in order
  let lastOut = 0;
  function later(fn) {
    if (!lag) return fn();
    const at = Math.max(lastOut, now() + lag * (0.9 + Math.random() * 0.3)); lastOut = at;
    setTimeout(fn, at - now());
  }
  const through = (how) => (m) => { const l = line; later(() => { try { if (l && l.open) l[how](m); } catch { /* the tick notices */ } }); };
  const send = through('send'), sendFast = through('sendFast');

  function start() {
    loadPeer().then((l) => { lib = l; if (!l.util.supports.data && !hub) return set('unsupported'); tick(); })
      .catch(() => { setTimeout(() => closed || start(), 3000); });
  }
  start();
  const timer = setInterval(tick, N.tick);

  return {
    role, on(name, fn) { (handlers[name] ||= []).push(fn); },
    get code() { return code; }, get token() { return token; }, get secret() { return secret; },
    // the part after # is never sent to a web server
    get link() { return `${location.origin}${location.pathname}?room=${code}#k=${secret}`; },
    get status() { return status; }, get trouble() { return trouble; }, get rtt() { return rtt; },
    get route() { return line ? line.kind : null; }, get broker() { return line?.broker || null; },
    get snapEvery() { return line?.kind === 'relay' ? N.snapRelay : N.snapEvery; },
    get peerAway() { return peerAway; },
    get live() { return status === 'ready' && !peerAway; },   // both phones are here right now
    send, sendFast,
    // the page went to the background or came back. Phones cut sockets without telling, so the broker lines are made new.
    setAway(v, hiddenFor = 0) {
      if (closed || away === v) return;
      away = v; send({ k: v ? 'away' : 'back' });
      if (!v) this.wake(hiddenFor);
    },
    wake(hiddenFor = 3000) {                                  // back from the background, or back online
      if (closed) return;
      heard = Math.max(heard, now() - N.quiet + 1200);        // give the old line a moment before calling it lost
      if (hiddenFor > 2500) {
        if (peer && !peer.destroyed && !peer.disconnected) { try { peer.disconnect(); } catch { /* down */ } }
        hub?.renew();
      }
      brokerAt = -1e9; dialAt = Math.min(dialAt, now() - N.dialEvery);
      tick();
    },
    close() {
      if (closed) return;
      send({ k: 'bye' }); closed = true; clearInterval(timer);
      const p = peer; setTimeout(() => { hub?.close(); try { p?.destroy(); } catch { /* gone */ } }, 300 + lag);
      status = 'closed';
    },
    _break(ms = 0) { if (line?.kind === 'relay') hub.renew(ms); else line?._break(); },   // testing: the network disappears under the game
  };
}

// ================================================================ what travels
const PHASES = ['menu', 'serve', 'rally', 'point', 'end'], ASKS = ['serve', 'receive', 'play', 'block', 'save'], QUEUED = ['pass', 'attack'];
const MODES = ['idle', 'ready', 'run', 'frozen', 'cheer', 'sad', 'serveHold', 'dig', 'set', 'spike', 'serve', 'block', 'dive'];
const STYLES = ['plain', 'fire', 'ice', 'twin', 'heavy', 'ghost', 'clean', 'steam', 'meteor', 'phantom'];
const STATUS = ['idle', 'serve', 'go', 'far', 'onit', 'next', 'frozen', 'block'];
const KINDS = ROSTER.map((r) => r.id), HALF = KINDS.length;
const COMBOS = { steam: 'Steam Blast', meteor: 'Meteor', phantom: 'Phantom Twins' };
// characters travel as 0..11: the host's six, then the guest's six
const hostId = (i) => (i < HALF ? 'p-' : 'r-') + KINDS[i % HALF];
const guestId = (i) => (i < HALF ? 'r-' : 'p-') + KINDS[i % HALF];
const indexOfHostId = (id) => (id ? KINDS.indexOf(id.slice(2)) + (id[0] === 'p' ? 0 : HALF) : -1);
const cm = (v) => Math.round(v * 100);

const bad = () => { throw new Error('bad message'); };
const num = (v, lo, hi) => (typeof v === 'number' && v >= lo && v <= hi ? v : bad());
const int = (v, lo, hi) => (Number.isInteger(v) ? num(v, lo, hi) : bad());
const list = (v, min, max = min) => (Array.isArray(v) && v.length >= min && v.length <= max ? v : bad());
const pick = (names, v) => names[int(v, 0, names.length - 1)];
const orNull = (names, v) => (v === -1 ? null : pick(names, v));

// ================================================================ host side
// feed.frame(now, info) after every drawn frame, feed.events(events) after every step
export function createHostFeed(room, getMatch) {
  let sentAt = -1e9, ack = 0, budget = N.inputsPerSecond, budgetAt = now(), urgent = false, open = true;
  room.on('join', () => { ack = 0; sentAt = -1e9; });
  room.on('message', (m) => {
    if (m.k !== 'in' || !getMatch()) return;
    try {
      const t = now(); budget = Math.min(N.inputsPerSecond, budget + (t - budgetAt) / 1000 * N.inputsPerSecond); budgetAt = t;
      if (budget < 1) return;
      budget--;
      const s = int(m.s, 1, 1e9), at = num(m.at, 0, 1e6);
      if (s <= ack) return;
      ack = s; urgent = true;
      if (!open) return;                                       // paused or counting down
      if (m.a === 'tap') getMatch().tapAs('rival', 'r-' + pick(KINDS, m.c), { at });
      else if (m.a === 'swipe') getMatch().swipeAs('rival', { x: -num(m.x, -1.01, 1.01), z: -num(m.z, -1.01, 1.01) }, { at });
    } catch { /* not from our game */ }
  });

  function snapshot(t, { no, hold }) {
    const match = getMatch(), s = match.state, v = match.view('rival'), p = v.play, b = v.bar;
    return {
      k: 's', n: no, w: Math.round(t), t: Math.round(s.time * 1000), f: PHASES.indexOf(s.phase), sc: [s.score.player, s.score.rival],
      sv: s.serving === 'player' ? 0 : 1, ts: cm(s.timeScale ?? 1), h: Math.round(hold * 1000), i: ack, a: v.ask ? ASKS.indexOf(v.ask) : -1,
      c: s.chars.map((c) => [cm(c.x), cm(c.y), cm(c.z), cm(Math.atan2(Math.sin(c.yaw), Math.cos(c.yaw))), MODES.indexOf(c.mode), c.modeSeq, Math.round(c.modeDur * 1000), STATUS.indexOf(v.status[c.id])]),
      b: s.balls.slice(0, 3).map((q) => [+String(q.id).replace(/\D/g, '') || 0, cm(q.x), cm(q.y), cm(q.z), cm(q.vx), cm(q.vy), cm(q.vz), STYLES.indexOf(q.style), q.visible ? 1 : 0,
        ...(q.landing ? [cm(q.landing.x), cm(q.landing.z), cm(q.landing.u)] : [])]),
      p: p ? [indexOfHostId(p.charId), p.touch, Math.round(p.contactIn * 1000), indexOfHostId(p.suggestId), p.queued ? QUEUED.indexOf(p.queued) : -1, indexOfHostId(p.targetId)] : 0,
      r: b ? [b.kind === 'serve' ? 0 : 1, indexOfHostId(b.charId), cm(b.marker * 10), cm(b.white[0] * 10), cm(b.white[1] * 10), cm(b.green[0] * 10), cm(b.green[1] * 10), b.stopped ? 1 : 0] : 0,
      v: v.save ? Math.round(v.save.left * 1000) : -1,
    };
  }
  return {
    setOpen(v) { open = v; },
    frame(t, info) {
      if (room.status !== 'ready' || !getMatch()) return;
      if (t - sentAt < (urgent ? 12 : room.snapEvery - 4)) return;
      sentAt = t; urgent = false;
      room.sendFast(snapshot(t, info));
    },
    events(events, no) {
      const out = events.filter((e) => e.type !== 'refused');
      if (!out.length || room.status !== 'ready') return;
      urgent = true;                                           // the picture that belongs to it should follow at once
      room.send({ k: 'e', n: no, w: Math.round(now()), e: out });
    },
  };
}

// ================================================================ guest side
// One event, checked and turned half a turn: what the host calls rival is the player here.
const TEAMS = { player: 'rival', rival: 'player' };
const swapTeam = (v) => (v === 'player' || v === 'rival' ? TEAMS[v] : bad());
const swapId = (v) => { const i = typeof v === 'string' && v.length < 12 && (v[0] === 'p' || v[0] === 'r') && v[1] === '-' ? KINDS.indexOf(v.slice(2)) : -1; return i < 0 ? bad() : guestId(i + (v[0] === 'p' ? 0 : HALF)); };
const oneOf = (v, names) => (names.includes(v) ? v : bad());
const spot = (e) => ({ x: -num(e.x, -40, 40), z: -num(e.z, -40, 40) });
const spot3 = (e) => ({ ...spot(e), y: num(e.y, -5, 40) });
const EVENTS = {
  matchStart: () => ({}),
  serveReady: (e) => ({ team: swapTeam(e.team), charId: swapId(e.charId) }),
  contact: (e) => ({ team: swapTeam(e.team), charId: swapId(e.charId), kind: oneOf(e.kind, ['serve', 'dig', 'set', 'attack', 'block', 'dive']), ...spot3(e),
    power: oneOf(e.power ?? null, ['green', 'white', 'red', null]), timing: oneOf(e.timing ?? null, ['perfect', 'early', 'late', null]), style: oneOf(e.style, STYLES), touch: int(e.touch, 0, 3) }),
  power: (e) => ({ kindId: oneOf(e.kindId, KINDS), team: swapTeam(e.team), style: oneOf(e.style, STYLES) }),
  combo: (e) => { const id = oneOf(e.id, Object.keys(COMBOS)); return { id, name: COMBOS[id], team: swapTeam(e.team), charIds: list(e.charIds, 2).map(swapId) }; },
  quake: (e) => ({ ...spot(e), radius: num(e.radius, 0, 10), team: swapTeam(e.team) }),
  freeze: (e) => ({ charId: swapId(e.charId) }),
  pop: spot3, net: spot3, bounce: spot3,
  land: (e) => ({ ...spot(e), team: swapTeam(e.team) }),
  saveStart: (e) => ({ team: e.team === undefined ? 'rival' : swapTeam(e.team) }),
  rotate: (e) => ({ team: swapTeam(e.team) }),
  point: (e) => ({ team: swapTeam(e.team), reason: oneOf(e.reason, ['land', 'out', 'net', 'touches']) }),
  matchEnd: (e) => ({ winner: swapTeam(e.winner) }),
};

function readSnapshot(m) {
  const half = (v) => -int(v, -4000, 4000) / 100, up = (v) => int(v, -500, 4000) / 100, part = (v) => int(v, 0, 1000) / 1000;
  return {
    n: int(m.n, 0, 1e6), w: num(m.w, 0, 1e12), t: num(m.t, 0, 1e9) / 1000, phase: pick(PHASES, m.f),
    score: (([p, r]) => ({ player: int(r, 0, 99), rival: int(p, 0, 99) }))(list(m.sc, 2)),
    serving: int(m.sv, 0, 1) ? 'player' : 'rival', timeScale: int(m.ts, 0, 100) / 100, hold: num(m.h, 0, 10000) / 1000, ack: int(m.i, 0, 1e9),
    ask: orNull(ASKS, m.a),
    chars: list(m.c, HALF * 2).map((c) => (list(c, 8), { x: half(c[0]), y: up(c[1]), z: half(c[2]), yaw: int(c[3], -400, 400) / 100 + Math.PI,
      mode: pick(MODES, c[4]), modeSeq: int(c[5], 0, 1e9), modeDur: num(c[6], 0, 20000) / 1000, status: pick(STATUS, c[7]) })),
    balls: list(m.b, 0, 3).map((q) => (list(q, 9, 12), { id: int(q[0], 0, 1e9), x: half(q[1]), y: up(q[2]), z: half(q[3]), vx: -num(q[4], -9000, 9000) / 100, vy: num(q[5], -9000, 9000) / 100, vz: -num(q[6], -9000, 9000) / 100,
      style: pick(STYLES, q[7]), visible: q[8] === 1, real: true, landing: q.length === 12 ? { x: half(q[9]), z: half(q[10]), u: int(q[11], 0, 100) / 100 } : null })),
    play: m.p === 0 ? null : (([c, touch, left, sug, queued, target]) => ({ team: int(c, 0, HALF * 2 - 1) < HALF ? 'rival' : 'player', charId: guestId(c), touch: int(touch, 1, 3), contactIn: num(left, 0, 60000) / 1000,
      suggestId: int(sug, -1, HALF * 2 - 1) < 0 ? null : guestId(sug), queued: orNull(QUEUED, queued), targetId: int(target, -1, HALF * 2 - 1) < 0 ? null : guestId(target) }))(list(m.p, 6)),
    bar: m.r === 0 ? null : (([kind, c, marker, w0, w1, g0, g1, stopped]) => ({ kind: int(kind, 0, 1) ? 'attack' : 'serve', charId: guestId(int(c, 0, HALF * 2 - 1)), marker: part(marker),
      white: [part(w0), part(w1)], green: [part(g0), part(g1)], stopped: stopped === 1 }))(list(m.r, 8)),
    save: m.v === -1 ? null : { left: num(m.v, 0, 5000) / 1000 },
  };
}

// `first` is any fresh local match: only its starting line-up is used, until the first snapshot arrives.
export function createRemoteMatch(room, first) {
  const state = {
    phase: 'menu', score: { player: 0, rival: 0 }, serving: 'rival', timeScale: 1, time: 0,
    chars: [...first.state.chars].map((c) => ({ id: c.id, kind: c.kind, team: c.team, pos: c.pos, x: c.x, y: 0, z: c.z, yaw: c.yaw, mode: 'idle', modeSeq: 0, modeDur: 0, frozen: 0, status: 'idle' })),
    balls: [], play: null, bar: null, save: null, ask: null,
  };
  const byId = new Map(state.chars.map((c) => [c.id, c]));
  let snaps = [], queue = [], clock = null, offsets = [], seq = 0, shown = null, hold = 0, pending = [], matchNo = -1, delay = 90, gap = N.snapEvery, before = null, drawn = 0;
  const errors = new Map();

  room.on('join', () => { snaps = []; clock = null; offsets = []; seq = 0; pending = []; });
  room.on('message', (m) => {
    try {
      if (m.k === 's') {
        const s = readSnapshot(m), t = now();
        const last = snaps[snaps.length - 1];
        offsets.push([t, t - s.w]); while (offsets.length > 60) offsets.shift();
        if (last && s.w <= last.w) return;                     // overtaken on the way
        if (last) gap += (Math.min(300, s.w - last.w) - gap) * 0.1;
        snaps.push(s); if (snaps.length > 60) snaps.shift();
      } else if (m.k === 'e') {
        const w = num(m.w, 0, 1e12), n = int(m.n, 0, 1e6);
        for (const e of list(m.e, 1, 40)) if (e && typeof e === 'object' && Object.hasOwn(EVENTS, e.type)) queue.push({ n, w, e: { type: e.type, ...EVENTS[e.type](e) } });
      }
    } catch { /* not from our game: ignored */ }
  });

  // How far behind the newest picture to draw: enough for the usual spread of arrivals, no more.
  function target(t) {
    let min = Infinity; const all = offsets.map((o) => o[1]);
    for (const o of all) min = Math.min(min, o);
    const late = all.map((o) => o - min).sort((a, b) => a - b)[Math.floor(all.length * 0.9)] || 0;
    // Pictures are far apart on the backup route: there it draws almost up to date and carries motion forward (ahead) instead.
    const want = room.route === 'relay' ? Math.max(30, Math.min(120, late * 0.6)) : Math.max(N.delayMin, Math.min(N.delayMax, gap + 12 + late));
    delay += (want - delay) * 0.02;
    return t - min - delay;
  }
  const mix = (a, b, k) => a + (b - a) * k;
  const curve = (a, da, b, db, k) => { const k2 = k * k, k3 = k2 * k; return (2 * k3 - 3 * k2 + 1) * a + (k3 - 2 * k2 + k) * da + (3 * k2 - 2 * k3) * b + (k3 - k2) * db; };
  const turn = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

  // What picture `a` looks like `late` seconds later, from its own speeds and the picture before it.
  function ahead(a, late) {
    const moving = !a.hold && (a.phase === 'rally' || a.phase === 'serve');
    const t = moving ? late * a.timeScale : 0, p = before && before.n === a.n && a.t - before.t > 0.03 && a.t - before.t < 0.4 ? before : null, h = p ? a.t - p.t : 1;
    if (!t) return a;
    const chars = a.chars.map((c, i) => {
      const o = p && p.chars[i], vx = o ? (c.x - o.x) / h : 0, vz = o ? (c.z - o.z) / h : 0, v = Math.hypot(vx, vz), s = Math.min(t, 0.2);
      return v > 0.3 && v < 9 && c.mode === 'run' ? { ...c, x: c.x + vx * s, z: c.z + vz * s } : c;
    });
    const flight = a.play ? Math.min(t, a.play.contactIn) : t;                  // the next touch is news: the ball waits for it in the hands
    const balls = a.phase !== 'rally' ? a.balls : a.balls.map((q) => {
      const o = p && p.balls.find((x) => x.id === q.id), g = o && Math.abs(o.vx - q.vx) + Math.abs(o.vz - q.vz) < 0.3 ? Math.max(-14, Math.min(-3, (q.vy - o.vy) / h)) : -8;
      return { ...q, x: q.x + q.vx * flight, y: Math.max(0.28, q.y + q.vy * flight + g * flight * flight / 2), z: q.z + q.vz * flight, vy: q.vy + g * flight,
        landing: q.landing && { ...q.landing, u: Math.min(1, q.landing.u + (o && o.landing ? Math.max(0, (q.landing.u - o.landing.u) / h) * t : 0)) } };
    });
    let bar = a.bar;
    const o = p && p.bar;
    if (bar && !bar.stopped && o && o.charId === bar.charId && o.kind === bar.kind) {
      const m = bar.marker + (bar.marker - o.marker) / h * t;
      bar = { ...bar, marker: bar.kind === 'attack' ? Math.max(0, Math.min(1, m)) : m > 1 ? 2 - m : Math.abs(m) };
    }
    return { ...a, t: a.t + t, chars, balls, bar, play: a.play && { ...a.play, contactIn: Math.max(0, a.play.contactIn - t) } };
  }

  function show(a, b, k, dt) {
    Object.assign(state, { phase: a.phase, serving: a.serving, timeScale: a.timeScale, time: b ? mix(a.t, b.t, k) : a.t, ask: a.ask });
    state.score.player = a.score.player; state.score.rival = a.score.rival;
    const fade = Math.exp(-dt * 14), news = a.w !== drawn;       // a new picture never makes anybody jump: the difference fades out
    drawn = a.w;
    const settle = (id, o, limit) => {
      let e = errors.get(id); if (!e) errors.set(id, e = { x: 0, y: 0, z: 0, at: null });
      if (news && e.at) { const d = { x: e.at.x - o.x, y: e.at.y - o.y, z: e.at.z - o.z }, l = Math.hypot(d.x, d.y, d.z); if (l < limit) Object.assign(e, d); else e.x = e.y = e.z = 0; }
      e.x *= fade; e.y *= fade; e.z *= fade;
      o.x += e.x; o.y += e.y; o.z += e.z; e.at = { x: o.x, y: o.y, z: o.z };
    };
    a.chars.forEach((p, i) => {
      const c = byId.get(guestId(i)), q = b ? b.chars[i] : p, jump = Math.hypot(q.x - p.x, q.z - p.z) > 1.4;
      c.x = jump ? p.x : mix(p.x, q.x, k); c.y = mix(p.y, q.y, k); c.z = jump ? p.z : mix(p.z, q.z, k); c.yaw = turn(p.yaw, q.yaw, k);
      c.mode = p.mode; c.modeSeq = p.modeSeq; c.modeDur = p.modeDur; c.status = p.status; c.frozen = p.status === 'frozen' ? 1 : 0;
      settle(c.id, c, 1);
    });
    state.balls = a.balls.map((p) => {
      const q = b && b.balls.find((x) => x.id === p.id), far = q && Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) > 2.5;
      const out = { ...p };
      if (q && !far) {
        const h = b.t - a.t;                                     // match seconds between the two pictures: a curve that keeps both speeds
        for (const v of ['x', 'y', 'z']) out[v] = h > 0.03 && h < 0.4 && !b.hold ? curve(p[v], p['v' + v] * h, q[v], q['v' + v] * h, k) : mix(p[v], q[v], k);
        for (const v of ['vx', 'vy', 'vz']) out[v] = mix(p[v], q[v], k);
        if (p.landing && q.landing) out.landing = { ...p.landing, u: mix(p.landing.u, q.landing.u, k) };
      }
      settle('ball' + p.id, out, 1.6);
      return out;
    });
    for (const id of errors.keys()) if (id.startsWith('ball') && !a.balls.some((q) => 'ball' + q.id === id)) errors.delete(id);
    state.play = a.play && { ...a.play };
    const ab = a.bar, bb = b && b.bar;
    state.bar = ab && { ...ab, marker: bb && bb.charId === ab.charId && bb.kind === ab.kind && !ab.stopped && !bb.stopped ? mix(ab.marker, bb.marker, k) : ab.marker };
    state.save = a.save && { ...a.save };
    hold = a.hold;
    pending = pending.filter((p) => p.s > a.ack && now() - p.at < 2500);   // the host has seen it: its picture counts again
    for (const p of pending) p.apply();
  }

  function input(a, data, apply) {
    const s = ++seq;
    room.send({ k: 'in', s, a, at: Math.round(state.time * 1000) / 1000, ...data });
    if (apply) { pending.push({ s, at: now(), apply }); apply(); }
  }

  return {
    state, remote: true,
    get hold() { return hold; }, get delay() { return delay; }, get no() { return matchNo; }, get _offsets() { return offsets; },
    start() {},
    step(dt) {
      if (!snaps.length) return [];
      const t = now(), want = target(t);
      if (clock === null || Math.abs(want - clock) > 400) clock = want;
      else clock += dt * 1000 * (1 + Math.max(-0.15, Math.min(0.15, (want - clock) / 150)));
      let i = 0;
      while (i + 1 < snaps.length && snaps[i + 1].w <= clock) i++;
      if (i > 0) { before = snaps[i - 1]; snaps.splice(0, i); }
      const a = snaps[0], b = snaps[1] || null;
      if (b) show(a, b, Math.max(0, Math.min(1, (clock - a.w) / (b.w - a.w))), dt);
      else show(ahead(a, Math.min(0.3, Math.max(0, (clock - a.w) / 1000))), null, 0, dt);
      shown = a; matchNo = a.n;
      const out = [];
      while (queue.length && (queue[0].w <= a.w + 2 || queue[0].w < clock - 150)) out.push(queue.shift().e);
      return out;
    },
    // The same answers match.js would give, judged from what this phone shows, so a touch is felt at once.
    tap(charId) {
      const c = byId.get(charId), s = state;
      if (!c || c.team !== 'player' || !shown || hold > 0) return 'idle';
      const data = { c: KINDS.indexOf(c.kind) };
      if (s.ask === 'receive') {
        if (c.status === 'go') { input('tap', data, () => { if (s.ask === 'receive') { for (const q of s.chars) if (q.team === 'player') q.status = q === c ? 'onit' : 'idle'; s.ask = null; } }); return 'receive'; }
        input('tap', data); return c.status === 'frozen' ? 'frozen' : 'far';
      }
      if (s.ask === 'play' && s.play && s.play.charId !== charId && s.play.touch < 3) {
        if (c.status === 'frozen') return 'frozen';
        const who = s.play.charId;
        input('tap', data, () => { if (s.play && s.play.charId === who) { s.play.queued = 'pass'; s.play.targetId = charId; for (const q of s.chars) if (q.team === 'player' && (q.status === 'next' || q === c)) q.status = q === c ? 'next' : 'idle'; } });
        return 'pass';
      }
      if (s.ask === 'block' && c.status === 'block') { input('tap', data, () => { if (c.status === 'block') c.status = 'idle'; }); return 'block'; }
      return c.status === 'frozen' ? 'frozen' : 'idle';
    },
    swipe({ x, z }) {
      const s = state, data = { x: Math.round(x * 1000) / 1000, z: Math.round(z * 1000) / 1000 };
      if (!shown || hold > 0) return 'idle';
      const stopBar = (id) => { const at = s.bar && s.bar.charId === id ? s.bar.marker : null; return () => { if (s.bar && s.bar.charId === id) { s.bar.stopped = true; if (at !== null) s.bar.marker = at; } }; };
      if (s.ask === 'serve' && s.bar) { const stop = stopBar(s.bar.charId); input('swipe', data, () => { if (s.ask === 'serve') { stop(); s.ask = null; } }); return 'serve'; }
      if (s.ask === 'save') { input('swipe', data, () => { s.save = null; if (s.ask === 'save') s.ask = null; }); return 'save'; }
      if (s.ask === 'play' && s.play) { const who = s.play.charId, stop = stopBar(who); input('swipe', data, () => { if (s.play && s.play.charId === who) { s.play.queued = 'attack'; s.play.targetId = null; stop(); } }); return 'attack'; }
      return 'idle';
    },
  };
}
