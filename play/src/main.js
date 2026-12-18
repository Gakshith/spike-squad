// Spike Squad shell: draws match.state, plays its events, and sends it releases and taps. No rules live here.
// Controls v2 (docs/controls-v2.md): drag, see the line, let go. How it behaves: docs/game-notes.md.
import * as THREE from '../vendor/three.module.js';
import { createInput } from './input.js';
import { createSound } from './sound.js';
import { createHud, zoneOf } from './hud.js';

// ---------------------------------------------------------------- URL flags
const Q = new URLSearchParams(location.search);
const flag = (k) => Q.has(k) && Q.get(k) !== '0' && Q.get(k) !== 'false';
// Opened from the menu screens: no start card, one match against the bot, then back to the screens' result page.
const FROM = Q.get('from') === 'screens' ? { mode: Q.get('mode') === 'training' ? 'training' : 'trophy', name: (Q.get('name') || 'Rival').replace(/[^\w .-]/g, '').slice(0, 16), back: Q.get('back') === 'dev' ? 'design/screens/' : '../screens/' } : null;
const AUTO = flag('auto');                                                    // a bot plays your side too
const SPEED = Math.max(1, Math.min(120, Math.round(Number(Q.get('speed')) || 1))); // testing: N/60 s per frame
const MATCHES = Math.max(0, Number(Q.get('matches')) || 0);                   // auto: stop after N (0 = forever)
const STUB = Q.get('stub') || '';                                             // '1' = all, or a list: arena,characters,match
const isStub = (name) => STUB !== '0' && (STUB === '1' || (Q.has('stub') && STUB === '') || STUB.split(',').includes(name));

// ---------------------------------------------------------------- debug log (read by tests)
const logLines = [];
function dlog(s) { logLines.push(s); document.getElementById('debuglog').textContent = logLines.join('\n'); }
window.addEventListener('error', (e) => dlog('ERROR ' + (e.message || e)));
window.addEventListener('unhandledrejection', (e) => dlog('ERROR ' + ((e.reason && e.reason.message) || e.reason)));

// ---------------------------------------------------------------- feel (every number the shell adds)
const FEEL = {
  step: 1 / 120,                                  // the match always moves in equal steps; drawing blends between two
  court: 0.45,                                    // the whole court length (18 m) is this part of the screen height for a drag
  early: 0.1,                                     // s before contact: a finger still down sends its line then
  stop: { spike: [0, 0.035, 0.05, 0.07, 0.085], block: 0.045, green: 0.05 },   // hit-stop by charge, seconds
  shake: { spike: [0, 0.08, 0.16, 0.26, 0.34], green: 0.25, white: 0.1, red: 0.03, block: 0.22, quake: 0.45, bounce: 0.12, point: 0.2, drop: 0.12 },
  buzz: { pass: [10], spike: [28], block: [18], dive: [14, 30, 20], lock: [5], drop: [8, 40, 8], pick: [12] },
  dim: 0.6,                                       // the teammates not in the line while aiming, and servers already used
  tapReach: 62,                                   // px: how far from a teammate a tap still counts as theirs
  linger: 1.2,                                    // s the circle stays where a ball fell
  covered: 0.8,                                   // m: a circle with a player this close fades away (receivers stand ~0.45 m in front of the spot)
  endPause: 2,                                    // auto mode: seconds on the end screen
  pixelRatio: 2, minPixelRatio: 1,
};

// ---------------------------------------------------------------- loading: work in small pieces so the bar can move
const loadBar = document.getElementById('loadBar');
const loaded = (part) => { loadBar.style.transform = `scaleX(${part})`; return new Promise((r) => setTimeout(r, SPEED > 1 ? 0 : 16)); };

// ---------------------------------------------------------------- modules
async function load(name, complete) {
  if (!isStub(name)) {
    try { const m = await import(`./${name}.js`); if (complete(m)) return m; console.warn(`${name}.js does not match contract v2 yet, using the stub`); }
    catch (e) { console.warn(`${name}.js did not load, using the stub:`, e.message); }
  }
  dlog(`STUB ${name}`);
  return import(`./stubs/${name}.js`);
}
const [arenaMod, charMod, matchMod] = await Promise.all([
  load('arena', (m) => m.createArena && m.COURT.halfL === 9),
  load('characters', (m) => m.createCharacter && m.KINDS.length === 5),
  load('match', (m) => m.createMatch),
]);
const { KINDS, createCharacter, renderPortrait, createBall, createFx, MODEL_OPTIONS } = charMod;
if (window.SPIKE_MODEL_URLS && MODEL_OPTIONS) Object.assign(MODEL_OPTIONS.urls ||= {}, window.SPIKE_MODEL_URLS);

await loaded(0.15);

// ---------------------------------------------------------------- scene
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
let pixelRatio = Math.min(devicePixelRatio || 1, FEEL.pixelRatio);
renderer.setPixelRatio(pixelRatio);
const arena = arenaMod.createArena(renderer);
const { scene, camera } = arena;
const fx = createFx(scene);
await loaded(0.4);
const sound = createSound({ off: flag('mute') || SPEED > 1 });
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.3 : 1;

const portraits = {};
const portrait = (id) => {
  if (!portraits[id]) { try { portraits[id] = renderPortrait(renderer, id, 'player', 160); } catch (e) { console.warn('portrait failed:', id, e.message); return ''; } }
  return portraits[id];
};
const hud = createHud({ kinds: KINDS, portrait, hints: !AUTO });

let match, matchNo = 0, stats;
// A person's first match on this phone has no powers, so there is one new thing to learn at a time (`?powers=` overrides).
const PLAYED = 'spikesquad.played';
const firstMatch = () => { try { return !localStorage.getItem(PLAYED); } catch { return false; } };
const powersFlag = Q.has('powers') ? flag('powers') : null;
const localMatch = (more = {}) => matchMod.createMatch({ seed: Number(Q.get('seed')) || (Math.random() * 2 ** 31) | 0, firstTo: Number(Q.get('to')) || undefined, playerBot: AUTO ? Q.get('skill') || 'good' : null, rivalBot: Q.get('rival') || 'normal', powers: powersFlag ?? (AUTO || !firstMatch()), ...more });
const newMatch = (made) => {
  match = made || localMatch();
  resetStats();
};
const resetStats = () => {
  stats = { points: 0, perfect: 0, touches: 0, rally: 0, longest: 0, blocks: 0, saves: 0, drops: 0, passes: 0, spikes: 0, cancels: 0, reasons: {} };
};
newMatch();
const resolveAim = matchMod.resolveAim || (() => null);            // a match.js from before controls v2 cannot be aimed
const AIM = matchMod.AIM || { dead: 0.6 };

// ---------------------------------------------------------------- characters, balls
const views = new Map();                          // char id -> { o, seq, prev, cur, ... }
let built = 0;
for (const c of match.state.chars) {
  const o = createCharacter(c.kind, c.team);
  o.hitMesh.userData.charId = c.id;
  scene.add(o.group);
  views.set(c.id, { o, seq: -1, mode: '', prev: { x: c.x, y: c.y, z: c.z, yaw: c.yaw }, cur: { x: c.x, y: c.y, z: c.z, yaw: c.yaw }, dim: 0, lit: false, aim: null, call: false });
  await loaded(0.4 + 0.3 * (++built / (KINDS.length * 2)));
}
const balls = Array.from({ length: 3 }, () => {
  const b = createBall(), shadow = fx.createShadow(), landing = fx.createLanding();
  scene.add(b.group); b.group.visible = false; shadow.group.visible = false; landing.setVisible(false);
  return { b, shadow, landing, id: null, style: '', charge: -1, alpha: 1, trail: 0, prev: new THREE.Vector3(), cur: new THREE.Vector3() };
});
const fell = { circle: fx.createLanding(), left: 0 };   // the circle stays a moment where a ball fell
fell.circle.setVisible(false);
const aimMark = fx.createLanding();                 // the only aim mark: the small white circle where a spike will go
aimMark.setVisible(false);
const copyChar = (to, c) => { to.x = c.x; to.y = c.y; to.z = c.z; to.yaw = c.yaw; };

function remember() {                             // the state before a step, to blend from
  for (const v of views.values()) copyChar(v.prev, v.cur);
  for (const s of balls) s.prev.copy(s.cur);
}
function observe() {                              // the state after it
  const s = match.state;
  for (const c of s.chars) {
    const v = views.get(c.id);
    copyChar(v.cur, c);
    if (Math.hypot(v.cur.x - v.prev.x, v.cur.z - v.prev.z) > 0.8) copyChar(v.prev, c);   // moved by the rules, not by running
  }
  for (const slot of balls) if (slot.id !== null && !s.balls.some((b) => b.id === slot.id)) slot.id = null;
  for (const b of s.balls) {
    let slot = balls.find((q) => q.id === b.id);
    if (!slot) { slot = balls.find((q) => q.id === null); if (!slot) continue; slot.id = b.id; slot.alpha = 1; slot.charge = -1; slot.prev.set(b.x, b.y, b.z); }
    slot.cur.set(b.x, b.y, b.z);
    if (slot.cur.distanceTo(slot.prev) > 1.2) slot.prev.copy(slot.cur);
  }
}

const tmp = new THREE.Vector3();
const lerpAngle = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
function draw(k, dt, t) {
  const s = match.state, look = aimLook();
  for (const c of s.chars) {
    const v = views.get(c.id), { o, prev: p, cur: q } = v;
    o.group.position.set(p.x + (q.x - p.x) * k, p.y + (q.y - p.y) * k, p.z + (q.z - p.z) * k);
    o.group.rotation.y = lerpAngle(p.yaw, q.yaw, k);
    const call = look.callMode === c.id && c.mode !== 'frozen';
    if (call !== v.call) { v.call = call; v.seq = -1; }                         // back to what the rules say when the call ends
    if (call) { if (v.mode !== 'call') { o.setMode('call', 0); v.mode = 'call'; } }
    else if (v.seq !== c.modeSeq || v.mode !== c.mode) { o.setMode(c.mode, c.modeDur); v.seq = c.modeSeq; v.mode = c.mode; }
    const dim = (look.dim && c.team === 'player' && c.id !== look.litId && c.id !== look.callId) || look.used?.has(c.id) ? FEEL.dim : 0;
    if (dim !== v.dim) { o.setDim(dim); v.dim = dim; }
    const lit = c.id === look.litId || c.id === look.callId;
    if (lit !== v.lit) { o.setLit?.(lit); v.lit = lit; }
    const aim = c.id === look.litId ? look.aim : null;
    if (aim || v.aim) { o.setAim?.(aim ? aim.yaw : null, aim ? aim.pull : 0); v.aim = aim; }
    o.update(dt, t);
  }
  for (const slot of balls) {
    const b = s.balls.find((q) => q.id === slot.id);
    if (!b) { slot.b.group.visible = false; slot.shadow.group.visible = false; slot.landing.setVisible(false); continue; }
    if (slot.style !== b.style) { slot.b.setStyle(b.style); slot.style = b.style; }
    const charge = ballCharge(b, s);                                             // the touch count, shown on the ball
    if (charge !== slot.charge) { slot.b.setCharge?.(charge); slot.charge = charge; }
    slot.alpha += ((b.visible ? 1 : 0) - slot.alpha) * Math.min(1, dt * 14);
    slot.b.group.visible = slot.alpha > 0.02;
    slot.b.setOpacity(slot.alpha > 0.98 ? 1 : slot.alpha);
    slot.b.group.position.lerpVectors(slot.prev, slot.cur, k);
    slot.b.update(dt, t, tmp.set(b.vx, b.vy, b.vz));
    const at = slot.b.group.position;
    slot.shadow.group.visible = b.visible;
    slot.shadow.set(at.x, at.z, at.y);
    const showSpot = !!b.landing && b.visible;
    slot.landing.setVisible(showSpot);
    if (showSpot) { slot.landing.group.position.set(b.landing.x, 0, b.landing.z); slot.landing.set(b.landing.u, { out: !!b.landing.out, covered: covered(b.landing) }); }
    slot.trail += dt;
    // the charge is told by ball.setCharge alone; only a power's own ball leaves a trail, and a light one
    if (s.phase === 'rally' && b.visible && b.style !== 'plain' && slot.trail > 1 / 30) { fx.trail(at, b.style); slot.trail = 0; }
  }
  if (fell.left > 0 && (fell.left -= dt) <= 0) fell.circle.setVisible(false);
}
// 0 plain, 1..3 the charge a spike from this touch would have, 4 a perfect set. A spike in the air keeps its own.
// Never a circle under a character: a circle with somebody on it fades away (characters.js, 0.12 s).
const covered = (spot) => match.state.chars.some((c) => Math.hypot(c.x - spot.x, c.z - spot.z) < FEEL.covered);
function ballCharge(b, s) {
  if (b.charge) return b.charge;
  const p = s.play;
  if (!p || s.phase !== 'rally') return 0;
  return p.touch === 3 && p.perfect ? 4 : p.charge || p.touch || 0;
}

// ---------------------------------------------------------------- screen <-> court
const px = (v) => { v.project(camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; };
function place(charId) {                          // feet on screen and height in pixels
  const g = views.get(charId).o.group.position;
  const a = px(tmp.set(g.x, g.y, g.z)), x = a.x, y = a.y;
  return { x, y, h: y - px(tmp.set(g.x, g.y + 2, g.z)).y };
}
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
const aimAt = (x, y) => ray.setFromCamera(ndc.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2), camera);

// A drag in metres, in the viewer's own view: right is +x, up the screen is +z (toward the net). Both phones feel the same.
const metres = () => 18 / (FEEL.court * innerHeight);
const toView = (dx, dy) => ({ x: dx * metres(), z: -dy * metres() });
// Our side looks toward -z, so forward is -z and right is +x.
const toReal = (from, v) => ({ x: from.x + v.x, z: from.z - v.z });
const yawOf = (v) => Math.atan2(v.x, -v.z);

// The teammate a finger meant: the one under it, or the closest body on screen, among those that can be passed to now.
function charAt(x, y, ids) {
  const mine = match.state.chars.filter((c) => c.team === 'player' && (!ids || ids.includes(c.id)));
  aimAt(x, y);
  const under = new Set(ray.intersectObjects(mine.map((c) => views.get(c.id).o.hitMesh), false).map((h) => h.object.userData.charId));
  let best = null, score = FEEL.tapReach;
  for (const c of mine) {
    const p = place(c.id);
    const d = Math.hypot(x - p.x, y - Math.max(p.y - p.h, Math.min(p.y, y))) - (under.has(c.id) ? 14 : 0);
    if (d < score) { score = d; best = c.id; }
  }
  return best;
}

// ---------------------------------------------------------------- aiming: drag, see the line, let go
// drag = { key, v, res, target, sent } while a finger is down. key names the play it is for; when the play changes under
// the finger (the ball was hit), the drag is spent and its lift does nothing.
let drag = null, held = null;                     // held: what the line shows after a release, until the ball has gone there
const playing = () => ['serve', 'rally'].includes(match.state.phase) && !AUTO && (!live || live.open);
const ours = () => { const s = match.state; return s.ask === 'aim' && s.play && s.play.team === 'player' ? s.play : null; };
const keyOf = () => { const s = match.state, p = ours(); return s.ask === 'serve' && s.bar ? 'serve:' + s.bar.charId : p ? `${p.charId}:${p.touch}` : null; };
function resolve(v, prev) {
  const s = match.state, p = ours();
  if (Math.hypot(v.x, v.z) < AIM.dead) return null;
  if (s.ask === 'serve') { const d = s.play ? resolveAim(s.play, v) : null; return d && d.kind === 'serve' ? d : { kind: 'serve', dir: { x: v.x, z: -v.z } }; }
  return p ? resolveAim(p, v, prev) : null;
}
// No line is ever drawn (docs/controls-v2.md). The aim is told by the players: the hitter lit, turning and winding up; for a pass the
// chosen teammate lit and calling for it, the rest dimmed; for a spike one small white circle on the rival floor.
function aimLook() {
  const s = match.state, p = ours();
  const look = { litId: p ? p.charId : null, callId: null, callMode: null, dim: false, aim: null, spot: null };
  const r = drag && !drag.sent ? drag.res : null;
  if (r && r.kind === 'pass') look.callId = look.callMode = r.targetId;      // after the release match.js sets 'call' itself
  else if (r && r.kind === 'spike') look.spot = r.spot;
  else if (held && held.until()) { if (held.kind === 'pass') look.callId = held.targetId; else look.spot = held.spot; }
  else if (p && p.queued) { if (p.queued.kind === 'pass') look.callId = p.queued.targetId; else look.spot = p.queued.spot; }
  else {                                                                  // a pass in the air: its teammate stays lit until it arrives
    const b = s.balls.find((q) => q.pass && s.chars.some((c) => c.id === q.pass.toId && c.team === 'player'));
    if (b && s.phase === 'rally') look.callId = b.pass.toId;
  }
  if (held && !held.until()) held = null;
  look.dim = !!look.callId;
  const sv = serving;                                                     // our serve: the server wears the outline;
  if (sv && sv.team === 'player' && !look.callId) {                       // while picking is open, servers already used are dimmed
    look.litId = sv.charId;
    if (pickable(sv)) look.used = new Set(sv.options.filter((o) => o.used && o.charId !== sv.charId).map((o) => o.charId));
  }
  if (r && (p || s.ask === 'serve')) {
    const v = drag.v, len = Math.hypot(v.x, v.z);
    look.aim = { yaw: yawOf(v), pull: Math.min(1, len / 9) };
    if (s.ask === 'serve' && s.bar) look.litId = s.bar.charId;
  }
  return look;
}
// The serve must come within T.serve.auto real seconds, or it is a fault: the HUD shows the time running down.
// The rules' own count (view.serve.left) wins; without it, real seconds on this phone since the serve began, so a slower
// match (T.pace) never stretches the clock, and a changed server (the bar hides while they walk) never restarts it.
const SERVE_TIME = matchMod.T?.serve?.auto ?? 8;
let serveFrom = null;
function serveClock(realNow) {
  const s = match.state, sv = serving;
  if (!sv && !(s.ask === 'serve' && s.bar)) { serveFrom = null; return null; }
  if (sv && sv.team !== 'player') { serveFrom = null; return null; }
  if (serveFrom && serveFrom.key !== pointKey()) serveFrom = null;
  serveFrom ??= { key: pointKey(), at: realNow };
  const secs = Math.max(0, sv && Number.isFinite(sv.left) ? sv.left : SERVE_TIME - (realNow - serveFrom.at) / 1000);
  return { secs, part: secs / SERVE_TIME };
}

// ---------------------------------------------------------------- picking the server (docs/five-players.md)
// view.serve: { team, charId, canPick, options: [{ charId, used }] } while a serve waits, else null. A match.js from before
// five players has none, and then nothing here happens. Picks close for this serve once the serve drag starts.
let serving = null, pickShut = null;
const pointKey = () => { const s = match.state; return `${matchNo}:${s.score.player}-${s.score.rival}`; };
function readServe() {
  const s = match.state;
  if ('serve' in s) return s.serve || null;
  return match.view && !match.remote ? match.view('player').serve || null : null;
}
const pickable = (sv) => !!sv && sv.team === 'player' && sv.canPick && pickShut !== pointKey() && playing();
const pickFree = (sv) => sv.options.filter((o) => !o.used && o.charId !== sv.charId).map((o) => o.charId);
function tapPick(x, y) {                                                  // true when the tap was meant for the pick
  const sv = serving = readServe();
  if (!pickable(sv)) return false;
  const id = charAt(x, y, sv.options.filter((o) => o.charId !== sv.charId).map((o) => o.charId));
  if (!id) return true;                                                   // a tap on the floor: nothing
  if (!pickFree(sv).includes(id) || match.tap(id) !== 'pick') { sound.play('nope'); return true; }
  serving = readServe() || serving;
  hud.learn('pick'); sound.play('pick'); sound.buzz(FEEL.buzz.pick);
  return true;
}
function showMark(spot) {
  aimMark.setVisible(!!spot);
  if (spot) { aimMark.group.position.set(spot.x, 0, spot.z); aimMark.set(0, { out: false, covered: covered(spot) }); }
}

function onStart() {
  if (!playing()) return;
  if (serving && serving.team === 'player') pickShut = pointKey();      // the serve drag began: the server is final
  drag = { key: keyOf(), v: { x: 0, z: 0 }, res: null, target: null, sent: false };
  held = null;
}
function onMove({ dx, dy }) {
  if (!drag || drag.sent) return;
  const key = keyOf();
  if (drag.key && key !== drag.key) { drag.sent = true; sound.stretch(null); return; }   // hit while aiming: spent
  drag.key ||= key;
  drag.v = toView(dx, dy);
  const was = drag.res;
  drag.res = key ? resolve(drag.v, drag.target) : null;
  const target = drag.res && drag.res.kind === 'pass' ? drag.res.targetId : null;
  if (target && target !== drag.target) { sound.play('lock'); sound.buzz(FEEL.buzz.lock); }
  if (drag.res && (!was || was.kind !== drag.res.kind) && drag.res.kind === 'spike') sound.play('lock');
  drag.target = target;
  sound.stretch(drag.res ? Math.min(1, Math.hypot(drag.v.x, drag.v.z) / 12) : null);
}
function onEnd({ dx, dy, flick }) {
  const d = drag; drag = null;
  sound.stretch(null);
  if (!d || d.sent || !playing() || (d.key && keyOf() !== d.key)) return;
  let v = toView(dx, dy);
  if (flick && Math.hypot(v.x, v.z) < 4) v = { x: 0, z: 30 };          // a fast short flick up: a spike straight ahead (clamped by the rules)
  const r = resolve(v, d.target);
  if (!r) { stats.cancels++; return; }                                  // dragged back to the start: nothing happens
  send(v, r);
}
function onCancel() { drag = null; sound.stretch(null); }
// One release. What the aim showed stays until the ball has gone there.
function send(v, r) {
  const p = ours(), key = keyOf();
  const out = match.release(v);
  if (out === 'idle') { sound.play('nope'); return; }
  hud.learn(out);
  if (out === 'serve') { held = null; return; }
  if (p) held = { kind: r.kind, targetId: r.kind === 'pass' ? r.targetId : null, spot: r.kind === 'spike' ? r.spot : null, until: () => keyOf() === key || (r.kind === 'pass' && match.state.balls.some((b) => b.pass && b.pass.toId === r.targetId)) };
}
// A finger still down when the ball arrives: its line counts, so "I was still aiming" never drops the ball.
function sendEarly() {
  if (!drag || drag.sent || !drag.res || drag.res.kind === 'serve') return;
  const p = ours();
  if (!p || `${p.charId}:${p.touch}` !== drag.key || p.contactIn > FEEL.early) return;
  drag.sent = true; sound.stretch(null);
  send(drag.v, drag.res);
}
function onTap({ x, y }) {
  if (!playing()) return;
  if (tapPick(x, y)) return;
  const s = match.state;
  if (s.ask === 'block' || s.ask === 'save') {                            // their ball: tap anywhere
    const r = match.tap(null);
    if (r !== 'idle') hud.learn(r);
    return;
  }
  const p = ours();
  if (!p || !(p.choices || []).length) return;
  const id = charAt(x, y, p.choices.map((c) => c.charId));               // a tap on a teammate = a pass to them
  if (!id) return;
  const r = match.tap(id);
  if (r !== 'pass') return;
  hud.learn('pass'); sound.play('lock'); sound.buzz(FEEL.buzz.lock);
  const key = keyOf();
  held = { kind: 'pass', targetId: id, until: () => keyOf() === key || match.state.balls.some((b) => b.pass && b.pass.toId === id) };
}
const input = createInput({ onStart, onMove, onEnd, onCancel, onTap, onTouch: sound.unlock });

// ---------------------------------------------------------------- events: every sound has a motion that says the same thing
let hitStop = 0;
const charOf = (id) => match.state.chars.find((c) => c.id === id);
const kindOf = (id) => KINDS.find((k) => k.id === id);
const at = (e) => new THREE.Vector3(e.x, e.y ?? 0.05, e.z);
const shake = (a) => arena.shake(a * calm);
const stop = (s) => { if (SPEED === 1 && !match.remote) hitStop = Math.max(hitStop, s * calm); };
const squash = (a) => { for (const s of balls) if (s.id !== null) s.b.squash(a); };
const say = (charId, text, tone) => { const p = place(charId); hud.word(text, p.x, Math.max(130, p.y - p.h - 18), tone); };
const on = {
  matchStart() { hud.score(match.state.score); },
  serveReady() { sound.play('whistle'); },
  serverPick(e) { if (!e.auto && e.team !== 'player') sound.play('pick'); },   // our own pick sounded on the tap
  contact(e) {
    const mine = e.team === 'player';   // every burst is white and small: no warm streaks on the court
    stats.touches++; stats.rally++; stats.longest = Math.max(stats.longest, stats.rally);
    if (e.kind === 'serve') {                                             // the one bar left: its colour is the sound and the size of the hit
      const p = e.power || 'red', name = { green: 'serveGreen', white: 'serveWhite', red: 'serveRed' }[p] || 'serveRed';
      sound.play(name); squash(p === 'green' ? 1 : 0.6); stop(p === 'green' ? FEEL.stop.green : 0); shake(FEEL.shake[p] ?? 0);
      fx.burst(at(e), 0xffffff, p === 'green' ? 12 : p === 'white' ? 6 : 3);
      if (mine) sound.buzz(p === 'green' ? FEEL.buzz.spike : FEEL.buzz.pass);
    } else if (e.kind === 'pass') {                                       // a pop, a step higher each touch; the ball squashes and starts to glow
      sound.play('pass', e.touch || 1); squash(0.35 + 0.1 * (e.touch || 1)); fx.burst(at(e), 0xffffff, 2 + 2 * (e.touch || 1));
      if (mine) { stats.passes++; sound.buzz(FEEL.buzz.pass); }
      if ((e.touch || 1) === 1) fx.dust(at({ ...e, y: 0.05 }));
    } else if (e.kind === 'spike') {                                      // a deep smack: jump (rules), short freeze, shake, all growing with the charge
      const n = Math.max(1, Math.min(4, e.charge || 1));
      sound.play('spike', n); squash(0.6 + 0.12 * n); stop(FEEL.stop.spike[n]); shake(FEEL.shake.spike[n]);
      fx.burst(at(e), 0xffffff, 3 + 3 * n);
      if (n === 4) say(e.charId, 'Perfect', 'good');
      if (mine) { stats.spikes++; sound.buzz(FEEL.buzz.spike); }
    } else if (e.kind === 'block') {
      sound.play('block'); squash(0.8); stop(FEEL.stop.block); shake(FEEL.shake.block); fx.burst(at(e), 0xffffff, 8);
      if (mine) { stats.blocks++; sound.buzz(FEEL.buzz.block); say(e.charId, 'Block!', 'good'); }
    } else if (e.kind === 'dive') {
      sound.play('dive'); squash(0.7); fx.dust(at({ ...e, y: 0.05 })); fx.burst(at(e), 0xffffff, 8);
      if (mine) { stats.saves++; sound.buzz(FEEL.buzz.dive); say(e.charId, 'Saved!', 'good'); }
    }
  },
  perfectSet(e) {                                                         // three rising notes; the ball's bright trail says it too
    if (e.team !== 'player') return;
    stats.perfect++; sound.play('perfect');
    const id = (e.charIds || [])[e.charIds.length - 1]; if (id) say(id, 'Perfect set', 'good');
  },
  drop(e) {                                                               // a dull bounce and a sigh; the player reaches too late ('miss')
    if (e.team === 'player') stats.drops++;
    sound.play('drop'); shake(FEEL.shake.drop); if (e.team === 'player') sound.buzz(FEEL.buzz.drop);
  },
  land(e) { lastFell(e); },
  power(e) { sound.play(e.style); if (Date.now() - comboAt > 300) hud.power(e.kindId); },
  combo(e) { comboAt = Date.now(); sound.play('combo'); hud.combo(e.name, e.charIds.map((id) => charOf(id).kind)); },
  quake(e) { sound.play('quake'); fx.shockwave(at(e), 0xffffff, e.radius); fx.dust(at(e)); shake(FEEL.shake.quake); },
  freeze(e) { sound.play('freeze'); const c = charOf(e.charId); fx.burst(new THREE.Vector3(c.x, 1.2, c.z), 0xdff4ff, 10); if (c.team === 'player') say(e.charId, 'Frozen', 'mid'); },
  pop(e) { sound.play('pop'); fx.burst(at(e), 0xffffff, 8); },
  net(e) { sound.play('net'); squash(0.5); fx.burst(at(e), 0xffffff, 6); },
  bounce(e) { sound.play('bounce'); squash(0.8); fx.dust(at({ ...e, y: 0.05 })); shake(FEEL.shake.bounce); },
  saveStart(e) { if (e.team && e.team !== 'player') return; sound.play('slow'); sound.buzz(FEEL.buzz.lock); },
  point(e) {                                                              // the crowd roars; the scorers cheer (rules)
    const won = e.team === 'player';
    stats.points++; stats.rally = 0; stats.reasons[e.reason] = (stats.reasons[e.reason] || 0) + 1;
    held = null; drag && (drag.sent = true); sound.stretch(null);
    hud.score(match.state.score, e.team); hud.point(e.team, e.reason); shake(FEEL.shake.point);
    sound.play('whistle'); sound.play(won ? 'roar' : 'lost'); if (won) sound.play('point');
  },
  matchEnd(e) {
    const s = match.state.score;
    if (!match.remote) { try { localStorage.setItem(PLAYED, '1'); } catch { /* storage blocked */ } }
    if (FROM && !live) setTimeout(() => location.replace(`${FROM.back}#/result?mode=${FROM.mode}&win=${e.winner === 'player' ? 1 : 0}&you=${s.player}&riv=${s.rival}&rival=${encodeURIComponent(FROM.name)}`), 2200);
    else showEndIn(1.3, { score: { ...s }, live: !!live, facts: [['Passes', stats.passes], ['Longest rally', stats.longest], ['Blocks', stats.blocks]] });
    sound.play(e.winner === 'player' ? 'win' : 'lose');
    dlog(`MATCH ${matchNo}: YOU ${s.player} - ${s.rival} RIVAL | ${match.state.time.toFixed(0)} s, points ${stats.points}, touches ${stats.touches}, longest ${stats.longest}, passes ${stats.passes}, spikes ${stats.spikes}, blocks ${stats.blocks}, saves ${stats.saves}, perfect sets ${stats.perfect}, drops ${stats.drops}, cancels ${stats.cancels}, ended ${JSON.stringify(stats.reasons)}`);
    window.__matchesDone = matchNo; endT = 0;
  },
};
// The circle stays a moment where the ball fell, so a lost point shows why.
function lastFell(e) {
  const l = { x: e.x, z: e.z, out: Math.abs(e.x) > 4.7 || Math.abs(e.z) > 9.2 };
  fell.circle.group.position.set(l.x, 0, l.z); fell.circle.set(1, { out: l.out, covered: covered(l) }); fell.circle.setVisible(true); fell.left = FEEL.linger;
}
let comboAt = 0, endT = 0, endCard = null, fromStarted = false;
const showEndIn = (left, data) => { endCard = { left, data }; };                        // let the last ball bounce first

// ---------------------------------------------------------------- flow
function freshScreen() {
  matchNo++; hitStop = 0; acc = 0; endCard = null;
  hud.showStart(false); hud.showEnd(false); hud.showRoom(null); hud.clearToast(); hud.score(match.state.score);
}
function begin(made) {                            // a match that runs on this phone
  if (made || match.state.phase !== 'menu' || match.remote) newMatch(made);
  freshScreen(); match.start(); observe(); remember();
}
function startMatch() { hud.setRival('Rival'); begin(); }

// ---------------------------------------------------------------- live: two phones, see src/net.js and docs/game-notes.md
// live = { room, role, feed, started, open, hold, gone, bot, mine, theirs }. The host's `hold` is the 3-2-1 both see.
let live = null, net = null;
const COUNT = 3, OFFER_BOT = 30;                  // seconds
const store = {                                   // this tab only: a reload comes back to the same room and the same seat
  get(k) { try { return JSON.parse(sessionStorage.getItem('spikesquad.' + k)); } catch { return null; } },
  set(k, v) { try { v ? sessionStorage.setItem('spikesquad.' + k, JSON.stringify(v)) : sessionStorage.removeItem('spikesquad.' + k); } catch { /* blocked */ } },
};
const roomInUrl = (Q.get('room') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5);
const secretInUrl = (location.hash.match(/^#k=([A-Za-z0-9]{22,40})$/) || [])[1] || null;     // opens the backup route, see src/relay.js
const testing = { relay: flag('relay'), lag: Math.max(0, Math.min(1000, Number(Q.get('lag')) || 0)) };
const forgetLink = () => { if (location.search.includes('room=')) history.replaceState(null, '', location.pathname); };

async function openRoom(role, code) {
  try { net ||= await import('./net.js'); } catch { hud.note('Could not load live play. Check your internet and try again.', 'bad'); return; }
  closeRoom();
  const kept = store.get(role), same = kept && (role === 'host' ? Date.now() - kept.at < 20 * 60e3 : kept.code === code);
  const token = same ? kept.token : undefined, secret = (role === 'guest' && code === roomInUrl && secretInUrl) || (same ? kept.secret : null);
  const room = role === 'host' ? net.hostRoom({ ...testing, code: same ? kept.code : null, token, secret }) : net.joinRoom(code, { ...testing, token, secret, backup: same && kept.backup });
  const L = live = { room, role, feed: null, started: false, open: false, hold: 0, gone: null, bot: false, mine: false, theirs: false };
  const keep = () => store.set(role, { code: room.code, token: room.token, secret: room.secret, backup: room.route === 'relay', at: Date.now() });
  keep();
  if (role === 'host') L.feed = net.createHostFeed(room, () => (L.started && L === live ? match : null));
  else newMatch(net.createRemoteMatch(room, localMatch({ rivalBot: null })));
  room.on('code', () => { keep(); showRoom(); });
  room.on('change', () => { if (L === live) showRoom(); });
  room.on('message', (m) => { if (m.k === 'again' && L === live) { L.theirs = true; rematch(); } });
  room.on('join', () => {
    if (L !== live) return;
    keep(); awake(); hud.backup(room.route === 'relay');
    if (role === 'guest') return;
    if (!L.started) startLive();
    else L.hold = COUNT;
  });
  showRoom();
}
function startLive() {                            // host only
  const L = live;
  Object.assign(L, { started: true, hold: COUNT, gone: null, mine: false, theirs: false });
  hud.setRival('Friend');
  begin(localMatch({ rivalBot: null, serving: (L.games = (L.games || 0) + 1) % 2 ? 'player' : 'rival' }));
}
function closeRoom() { if (live) { live.room.close(); live = null; } hud.pause(null); hud.count(0); }
function leaveLive() {                            // back to the first screen
  closeRoom(); store.set('host', null); forgetLink();
  endCard = null; newMatch(); observe(); remember(); hud.clearToast();
  hud.setRival('Rival'); hud.score(match.state.score); hud.showEnd(false); hud.showRoom(null); hud.showStart(true);
}
function rematch() {
  const L = live;
  if (L.role === 'host' && L.mine && L.theirs && match.state.phase === 'end') return startLive();
  if (L.mine) { hud.el.again.disabled = true; hud.note('Waiting for your friend', 'wait'); } else if (L.theirs) hud.note('Your friend wants to play again');
}
function playOnWithBot() {
  const L = live;
  if (L.role === 'host') { L.bot = true; L.gone = null; L.hold = 0; match.setBot('rival', 'normal'); hud.setRival('Bot'); hud.pause(null); return; }   // the room stays open for them
  const score = { ...match.state.score };
  closeRoom(); forgetLink();
  const m = localMatch({ score });
  Object.assign(m.state.score, score);            // in case match.js has no `score` option
  begin(m); hud.setRival('Bot');
}

const ROOM_TEXT = {
  full: 'This room already has two players. Ask your friend for a new link.',
  old: 'You two have different versions of the game. Both reload the page, then try again.',
  unsupported: 'This browser cannot play live. Open the link in Safari or Chrome.',
  broker: 'Cannot reach the meeting point. Check your internet. Still trying.',
  absent: 'Waiting for your friend. Their game is not open right now, or the code is wrong. Still trying.',
  path: 'Your two networks do not let the phones connect. Try the same Wi-Fi, or switch off a VPN. Still trying.',
};
function showRoom() {
  const L = live, { status, trouble, code } = L.room, stuck = ['full', 'old', 'unsupported'].includes(status);
  if (L.started || (L.role === 'guest' && match.state.phase !== 'menu' && !stuck)) return;
  hud.showStart(false); hud.showRoom(L.role, code, { joining: true, stuck });
  if (stuck) hud.note(ROOM_TEXT[status], 'bad');
  else if (trouble && (L.role === 'guest' || trouble === 'broker')) hud.note(ROOM_TEXT[trouble], trouble === 'absent' ? 'wait' : 'bad');
  else hud.note(L.role === 'host' ? (status === 'opening' ? 'Opening the room' : 'Waiting for your friend') : status === 'ready' ? 'Starting' : 'Connecting', 'wait');
}
async function share() {
  const url = live.room.link;
  if (navigator.share) { try { await navigator.share({ title: 'Spike Squad', text: 'Play me at Spike Squad', url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(url); hud.el.share.textContent = 'Link copied'; } catch { prompt('Copy this link', url); }
  setTimeout(() => { hud.el.share.textContent = 'Share link'; }, 1800);
}

// Every frame: may the match move, and what do the two people need to read?
function liveFrame(real, t, slept) {
  const L = live, s = match.state, running = s.phase !== 'menu' && s.phase !== 'end', guest = L.role === 'guest';
  if (guest && s.phase !== 'menu' && L.no !== match.no) {      // the first picture of a new match
    Object.assign(L, { started: true, no: match.no, mine: false, theirs: false });
    hud.setRival('Friend'); resetStats(); freshScreen();
  }
  if (!L.started) return guest;                   // the guest listens for the first picture, the host waits for a friend
  const here = L.room.live;
  if (slept && !guest && !L.bot && running) L.hold = COUNT;                       // this phone slept: never run on before the other one is back
  if (L.bot && here) { L.bot = false; match.setBot('rival', null); hud.setRival('Friend'); L.hold = COUNT; }   // the friend is back
  if (here || L.bot || !running) { if (L.gone !== null && !guest && running && !L.bot) L.hold = COUNT; L.gone = null; } else L.gone ??= t;
  if (!guest && here && L.hold > 0 && running) L.hold = Math.max(0, L.hold - real);
  const hold = guest ? match.hold : L.hold;
  L.open = L.bot || (here && hold <= 0);
  hud.count(L.gone === null && running && !L.bot ? Math.ceil(hold) : 0);
  const { status, trouble, peerAway } = L.room, long = L.gone !== null && t - L.gone > OFFER_BOT * 1000;
  hud.pause(L.gone === null ? null
    : status === 'left' ? { title: 'Your friend left', text: 'The match waits if they come back.', bot: true }
    : ['full', 'old', 'unsupported'].includes(status) ? { title: 'Cannot get back in', text: ROOM_TEXT[status], bot: true }
    : status === 'ready' && peerAway ? { title: 'Paused', text: 'Your friend left the game for a moment. The match waits.', bot: long }
    : navigator.onLine === false ? { title: 'No internet', text: 'Your phone is offline. The match waits and comes back by itself.', bot: long }
    : { title: 'Connection lost', text: trouble === 'broker' ? ROOM_TEXT.broker : 'Getting your friend back. The match waits.', bot: long });
  if (s.phase === 'end' && (status === 'left' || status === 'lost') && !hud.el.end.hidden) hud.note(status === 'left' ? 'Your friend left' : 'Connection lost. Getting your friend back', status === 'left' ? '' : 'wait');
  if (guest && s.phase === 'end' && !endCard && hud.el.end.hidden && (L.endFor = (L.endFor || 0) + real) > 2) on.matchEnd({ winner: s.score.player > s.score.rival ? 'player' : 'rival' });   // joined again after the last point
  else if (s.phase !== 'end') L.endFor = 0;
  if (guest) { const k = s.score.player + '-' + s.score.rival; if (k !== L.scoreShown) { L.scoreShown = k; hud.score(s.score); } }
  if (L.feed) { L.feed.setOpen(L.open); L.feed.frame(t, { no: matchNo, hold: L.hold }); }
  return guest || L.open || !running;
}

let wakeLock = null, hiddenAt = 0;
async function awake() { try { if (!document.hidden && (!wakeLock || wakeLock.released)) wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* not allowed, battery low */ } }
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); live?.room.setAway(true); } else { live?.room.setAway(false, Date.now() - hiddenAt); if (live) awake(); }
});
window.addEventListener('online', () => live?.room.wake());
window.addEventListener('pagehide', (e) => { if (!e.persisted) live?.room.send({ k: 'bye' }); });

const onPress = (id, fn) => document.getElementById(id).addEventListener('click', () => { sound.unlock(); fn(); });
onPress('play', startMatch);
onPress('again', () => { if (!live) return startMatch(); live.mine = true; live.room.send({ k: 'again' }); rematch(); });
onPress('friend', () => { hud.showStart(false); hud.showRoom('host', '     '); hud.note('Opening the room', 'wait'); openRoom('host'); });
onPress('share', () => live && share());
onPress('join', () => openRoom('guest', roomInUrl || live?.room.code));
onPress('roomBack', leaveLive);
onPress('leave', leaveLive);
onPress('pauseLeave', leaveLive);
onPress('pauseBot', playOnWithBot);
document.getElementById('codeForm').addEventListener('submit', (e) => {
  e.preventDefault(); sound.unlock();
  const code = hud.el.codeIn.value.toUpperCase().replace(/[^A-Z]/g, '');
  if (code.length !== 5) return hud.note('A code has five letters.', 'bad');
  hud.el.codeIn.blur(); history.replaceState(null, '', '?room=' + code); openRoom('guest', code);
});
const showMute = () => { hud.el.mute.setAttribute('aria-pressed', String(sound.muted)); hud.el.mute.setAttribute('aria-label', sound.muted ? 'Turn sound on' : 'Mute sound'); };
onPress('mute', () => { sound.setMuted(!sound.muted); showMute(); });
showMute();

function layout() { renderer.setPixelRatio(pixelRatio); arena.resize(innerWidth, innerHeight, hud.pads()); }
for (const [i, k] of KINDS.entries()) { portrait(k.id); await loaded(0.7 + 0.15 * ((i + 1) / KINDS.length)); }
hud.build(match.state.chars.filter((c) => c.team === 'player'));   // the start screen's line-up
hud.showHud(); layout();
window.addEventListener('resize', layout);
document.fonts?.ready.then(layout);

// Portraits are drawn at once with whatever is ready, and again when a character's model file has arrived.
const modelSeen = {};
setInterval(() => {
  const st = MODEL_OPTIONS?.status;
  if (!st || match.state.phase === 'rally') return;
  for (const k of KINDS) {
    if (st[k.id] === modelSeen[k.id]) continue;
    modelSeen[k.id] = st[k.id];
    if (st[k.id] === 'ok') { delete portraits[k.id]; hud.portraitsChanged(k.id, match.state.chars.filter((c) => c.team === 'player')); return; }
  }
}, 400);

// ---------------------------------------------------------------- loop
let last = performance.now(), acc = 0, clock = 0, slowFrames = 0, frames = 0;
function advance(dt) {
  acc += dt;
  while (acc >= FEEL.step) {
    acc -= FEEL.step;
    remember();
    const events = match.step(FEEL.step) || [];
    observe();
    if (live?.feed && live.started) live.feed.events(events, matchNo);
    for (const e of events) if (on[e.type]) on[e.type](e);
    sendEarly();
    if (hitStop > 0) { remember(); acc = 0; return; }      // hold exactly on the contact
  }
}
function watchSpeed(ms) {                                   // too slow for this phone: draw fewer pixels, never fewer frames
  if (document.hidden || ms > 250) return;
  frames++; if (ms > 21) slowFrames++;
  if (frames < 90) return;
  if (slowFrames > 45 && pixelRatio > FEEL.minPixelRatio) { pixelRatio = Math.max(FEEL.minPixelRatio, pixelRatio - 0.25); layout(); }
  frames = slowFrames = 0;
}
function frame(now) {
  requestAnimationFrame(frame);
  const ms = now - last; last = now;
  const real = Math.min(0.05, Math.max(0, ms / 1000));
  watchSpeed(ms);
  let dt = real;
  const moving = !live || liveFrame(real, now, ms > 1500);
  if (hitStop > 0) { hitStop -= real; dt = 0; } else if (!moving) { if (match.state.phase === 'rally') dt = 0; }
  else if (match.state.phase !== 'menu' || match.remote) advance(SPEED > 1 ? SPEED / 60 : real);
  if (live && live.gone !== null && match.state.phase === 'rally') dt = 0;
  if (endCard && (endCard.left -= real) <= 0) { hud.clearToast(); hud.showEnd(true, endCard.data); endCard = null; }
  if (FROM && !fromStarted && match.state.phase === 'menu') { fromStarted = true; startMatch(); hud.setRival(FROM.name); }
  if (AUTO) {
    if (match.state.phase === 'menu') startMatch();
    else if (match.state.phase === 'end' && (!MATCHES || matchNo < MATCHES) && (endT += real) > (SPEED > 1 ? 0.1 : FEEL.endPause)) startMatch();
  }
  dt *= match.state.timeScale ?? 1;
  clock += dt;
  arena.update(real, now / 1000);
  fx.update(dt, clock);
  serving = readServe();
  draw(hitStop > 0 ? 1 : acc / FEEL.step, dt, clock);
  showMark(aimLook().spot);
  hud.update(match.state, place, { dragging: input.down, serveLeft: serveClock(now), pick: pickable(serving) && pickFree(serving).length > 0 });
  renderer.render(scene, camera);
}
draw(1, 0.016, 0);
if (renderer.compileAsync) await renderer.compileAsync(scene, camera).catch(() => {});   // shaders, without freezing the page
await loaded(0.95);
renderer.render(scene, camera);
if (roomInUrl.length === 5 && !AUTO) { hud.showRoom('guest', roomInUrl); hud.note(''); }
else hud.showStart(!AUTO && !FROM);
if (!match.view) document.getElementById('friend').disabled = true;             // the stub match has no second player
const keptRoom = store.get('host');                                             // the phone threw the page away while the link was being sent
if (keptRoom && !roomInUrl && !AUTO && Date.now() - keptRoom.at < 20 * 60e3) openRoom('host');
hud.el.loading.hidden = true;
requestAnimationFrame(frame);

window.__spike = { get match() { return match; }, get state() { return match.state; }, get pixelRatio() { return pixelRatio; }, get stats() { return stats; }, get live() { return live; }, get drag() { return drag; }, place, charAt, toView, metres, startMatch, renderer };
