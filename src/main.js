// Spike Squad shell: draws match.state, plays its events, sends it taps and swipes. No rules live here.
// The modules it joins are described in docs/module-contract.md; how it behaves is in docs/game-notes.md.
import * as THREE from '../vendor/three.module.js';
import { createInput } from './input.js';
import { createSound } from './sound.js';
import { createHud, zoneOf, timingOf } from './hud.js';

// ---------------------------------------------------------------- URL flags
const Q = new URLSearchParams(location.search);
const flag = (k) => Q.has(k) && Q.get(k) !== '0' && Q.get(k) !== 'false';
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
  stop: { green: 0.06, white: 0.025, block: 0.04 },   // hit-stop, seconds
  shake: { green: 0.3, white: 0.12, red: 0.04, block: 0.22, quake: 0.45, bounce: 0.14, point: 0.2 },
  buzz: { green: [22], block: [16], dive: [14, 30, 20], select: [8] },
  tapReach: 62,                                   // px: how far from a character a tap still counts as theirs
  spot: { player: 0xffe24a, rival: 0xffffff },    // landing place on your side (act on it) and on theirs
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
  load('characters', (m) => m.createCharacter && m.KINDS.length === 6),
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
const newMatch = () => {
  match = matchMod.createMatch({ seed: Number(Q.get('seed')) || (Math.random() * 2 ** 31) | 0, firstTo: Number(Q.get('to')) || undefined, playerBot: AUTO ? Q.get('skill') || 'normal' : null, rivalBot: Q.get('rival') || 'normal' });
  stats = { points: 0, perfect: 0, touches: 0, rally: 0, longest: 0, blocks: 0, saves: 0, reasons: {} };
};
newMatch();

// ---------------------------------------------------------------- characters, balls
const views = new Map();                          // char id -> { o, seq, prev, cur, ... }
let built = 0;
for (const c of match.state.chars) {
  const o = createCharacter(c.kind, c.team);
  o.hitMesh.userData.charId = c.id;
  scene.add(o.group);
  views.set(c.id, { o, seq: -1, mode: '', prev: { x: c.x, y: c.y, z: c.z, yaw: c.yaw }, cur: { x: c.x, y: c.y, z: c.z, yaw: c.yaw }, dim: 0, badge: false });
  await loaded(0.4 + 0.3 * (++built / 12));
}
const balls = Array.from({ length: 3 }, () => {
  const b = createBall(), shadow = fx.createShadow(), landing = fx.createLanding();
  scene.add(b.group); b.group.visible = false; shadow.group.visible = false; landing.setVisible(false);
  return { b, shadow, landing, id: null, style: '', alpha: 1, trail: 0, prev: new THREE.Vector3(), cur: new THREE.Vector3() };
});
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
    if (!slot) { slot = balls.find((q) => q.id === null); if (!slot) continue; slot.id = b.id; slot.alpha = 1; slot.prev.set(b.x, b.y, b.z); }
    slot.cur.set(b.x, b.y, b.z);
    if (slot.cur.distanceTo(slot.prev) > 1.2) slot.prev.copy(slot.cur);
  }
}

const tmp = new THREE.Vector3();
const lerpAngle = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
function draw(k, dt, t) {
  const s = match.state;
  const suggest = s.ask === 'play' && s.play && !s.play.queued && s.play.touch < 3 && !AUTO ? s.play.suggestId : null;
  for (const c of s.chars) {
    const v = views.get(c.id), { o, prev: p, cur: q } = v;
    o.group.position.set(p.x + (q.x - p.x) * k, p.y + (q.y - p.y) * k, p.z + (q.z - p.z) * k);
    o.group.rotation.y = lerpAngle(p.yaw, q.yaw, k);
    if (v.seq !== c.modeSeq || v.mode !== c.mode) { o.setMode(c.mode, c.modeDur); v.seq = c.modeSeq; v.mode = c.mode; }
    const dim = c.team === 'player' && c.status === 'far' && s.ask === 'receive' ? 0.55 : 0;
    if (dim !== v.dim) { o.setDim(dim); v.dim = dim; }
    const badge = c.id === suggest;
    if (badge !== v.badge) { o.setBadge(badge); v.badge = badge; }
    o.update(dt, t);
  }
  for (const slot of balls) {
    const b = s.balls.find((q) => q.id === slot.id);
    if (!b) { slot.b.group.visible = false; slot.shadow.group.visible = false; slot.landing.setVisible(false); continue; }
    if (slot.style !== b.style) { slot.b.setStyle(b.style); slot.style = b.style; }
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
    if (showSpot) { slot.landing.group.position.set(b.landing.x, 0, b.landing.z); slot.landing.set(b.landing.u, b.landing.z > 0 ? FEEL.spot.player : FEEL.spot.rival); }
    slot.trail += dt;
    if (s.phase === 'rally' && b.visible && b.style !== 'plain' && slot.trail > 1 / 60) { fx.trail(at, b.style); slot.trail = 0; }
  }
}

// ---------------------------------------------------------------- screen <-> court
const px = (v) => { v.project(camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; };
function place(charId) {                          // feet on screen and height in pixels
  const g = views.get(charId).o.group.position;
  const a = px(tmp.set(g.x, g.y, g.z)), x = a.x, y = a.y;
  return { x, y, h: y - px(tmp.set(g.x, g.y + 2, g.z)).y };
}
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const aimAt = (x, y) => ray.setFromCamera(ndc.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2), camera);
const groundAt = (x, y, out) => { aimAt(x, y); return ray.ray.intersectPlane(floor, out); };

// The character a finger meant: the one under it, or the closest body on screen. Those who can act now win near ties.
function charAt(x, y) {
  const mine = match.state.chars.filter((c) => c.team === 'player');
  aimAt(x, y);
  const under = new Set(ray.intersectObjects(mine.map((c) => views.get(c.id).o.hitMesh), false).map((h) => h.object.userData.charId));
  let best = null, score = FEEL.tapReach;
  for (const c of mine) {
    const p = place(c.id);
    const d = Math.hypot(x - p.x, y - Math.max(p.y - p.h, Math.min(p.y, y))) - (under.has(c.id) ? 14 : 0)
      + (c.status === 'onit' || c.status === 'far' || c.status === 'frozen' ? 12 : 0) + (match.state.ask === 'block' && c.status !== 'block' ? 12 : 0);
    if (d < score) { score = d; best = c.id; }
  }
  return best;
}
// The swipe as it lies on the court, seen from the hitter: the ball leaves along the line the finger drew.
const g0 = new THREE.Vector3(), g1 = new THREE.Vector3();
function courtDirection(dx, dy) {
  const s = match.state, id = (s.play && s.play.team === 'player' && s.play.charId) || (s.bar && s.bar.charId);
  const at = id ? place(id) : { x: innerWidth / 2, y: innerHeight * 0.6 };
  const n = 24 / Math.hypot(dx, dy);
  if (!groundAt(at.x, at.y, g0) || !groundAt(at.x + dx * n, at.y + dy * n, g1)) return { x: 0, z: -1 };
  const x = g1.x - g0.x, z = g1.z - g0.z, l = Math.hypot(x, z) || 1;
  return { x: x / l, z: z / l };
}

// ---------------------------------------------------------------- input
const say = (charId, text, tone, shift = 0) => { const p = place(charId); hud.word(text, p.x + shift, Math.max(130, p.y - p.h - 18), tone); };
const playing = () => ['serve', 'rally'].includes(match.state.phase) && !AUTO;
function onTap({ x, y, target }) {
  if (!playing()) return;
  const card = target instanceof Element && target.closest('.card');
  tapChar(card ? card.dataset.char : charAt(x, y));
}
function tapChar(id) {
  if (!id) return;
  const r = match.tap(id);
  if (r === 'receive' || r === 'pass' || r === 'block') {
    hud.learn(r); hud.card(id, 'hit'); sound.play('select'); sound.buzz(FEEL.buzz.select);
  } else if (r === 'far' || r === 'frozen') { hud.card(id, 'nope'); sound.play('nope'); say(id, r === 'far' ? 'Too far' : 'Frozen', 'bad'); }
}
function onSwipe({ dx, dy }) {
  if (!playing()) return;
  const { bar, play } = match.state, again = (bar && bar.stopped) || (play && play.queued === 'attack');
  const fresh = bar && { ...bar };                                                    // read before the swipe stops it
  const r = match.swipe(courtDirection(dx, dy));
  aiming = r === 'attack' ? play.charId : null;
  if (r === 'idle') return;
  if (r === 'save') return;                                                           // the dive event speaks for it
  hud.learn(r);
  if (again) return;                                                                  // only the aim changed
  const zone = fresh ? zoneOf(fresh) : 'red', timing = fresh ? timingOf(fresh) : 'early';   // no bar yet = far too early
  say(fresh ? fresh.charId : play.charId, timing === 'perfect' ? 'Perfect' : timing === 'early' ? 'Early' : 'Late', zone === 'green' ? 'good' : zone === 'white' ? 'mid' : 'bad', -34 * hud.barSide);
  sound.buzz(FEEL.buzz.select);
}
function onSwipeEnd({ dx, dy }) {                                                     // same swipe, steadier direction
  const p = match.state.play;
  if (playing() && aiming && p && p.charId === aiming && p.queued === 'attack') match.swipe(courtDirection(dx, dy));
}
let aiming = null;
createInput({ onTap, onSwipe, onSwipeEnd, onTouch: sound.unlock });
document.getElementById('tray').addEventListener('click', (e) => { if (e.detail === 0 && playing()) tapChar(e.target.closest('.card')?.dataset.char); }); // keyboard

// ---------------------------------------------------------------- events
let hitStop = 0;
const charOf = (id) => match.state.chars.find((c) => c.id === id);
const kindOf = (id) => KINDS.find((k) => k.id === id);
const at = (e) => new THREE.Vector3(e.x, e.y ?? 0.05, e.z);
const shake = (a) => arena.shake(a * calm);
const stop = (s) => { if (SPEED === 1) hitStop = Math.max(hitStop, s * calm); };
const squash = (a) => { for (const s of balls) if (s.id !== null) s.b.squash(a); };
const on = {
  matchStart() { hud.score(match.state.score); },
  serveReady() { sound.play('whistle'); },
  contact(e) {
    const accent = kindOf(charOf(e.charId).kind).accent, mine = e.team === 'player';
    stats.touches++; stats.rally++; stats.longest = Math.max(stats.longest, stats.rally);
    if (e.kind === 'serve' || e.kind === 'attack') {
      const p = e.power || 'red';
      sound.play(p); squash(p === 'green' ? 1 : 0.6); stop(FEEL.stop[p] || 0); shake(FEEL.shake[p]);
      fx.burst(at(e), p === 'green' ? 0xfff2b0 : accent, p === 'green' ? 24 : p === 'white' ? 12 : 5);
      if (p === 'green' && mine) { stats.perfect++; sound.buzz(FEEL.buzz.green); }
    } else if (e.kind === 'block') {
      sound.play('block'); squash(0.8); stop(FEEL.stop.block); shake(FEEL.shake.block); fx.burst(at(e), accent, 14);
      if (mine) { stats.blocks++; sound.buzz(FEEL.buzz.block); say(e.charId, 'Block!', 'good'); }
    } else if (e.kind === 'dive') {
      sound.play('dive'); squash(0.7); fx.dust(at({ ...e, y: 0.05 })); fx.burst(at(e), accent, 14);
      if (mine) { stats.saves++; sound.buzz(FEEL.buzz.dive); say(e.charId, 'Saved!', 'good'); }
    } else { sound.play(e.kind); squash(0.45); if (e.kind === 'dig') fx.dust(at({ ...e, y: 0.05 })); }
  },
  power(e) { sound.play(e.style); if (Date.now() - comboAt > 300) hud.power(e.kindId); },
  combo(e) { comboAt = Date.now(); sound.play('combo'); hud.combo(e.name, e.charIds.map((id) => charOf(id).kind)); },
  quake(e) { sound.play('quake'); fx.shockwave(at(e), kindOf('boulder').accent, e.radius); fx.dust(at(e)); shake(FEEL.shake.quake); },
  freeze(e) { sound.play('freeze'); const c = charOf(e.charId); fx.burst(new THREE.Vector3(c.x, 1.2, c.z), 0xbfeaff, 18); if (c.team === 'player') say(e.charId, 'Frozen', 'mid'); },
  pop(e) { sound.play('pop'); fx.burst(at(e), 0xd9b8ff, 14); },
  net(e) { sound.play('net'); squash(0.5); fx.burst(at(e), 0xffffff, 6); },
  bounce(e) { sound.play('bounce'); squash(0.8); fx.dust(at({ ...e, y: 0.05 })); shake(FEEL.shake.bounce); },
  saveStart() { sound.play('slow'); sound.buzz(FEEL.buzz.select); },
  point(e) {
    const won = e.team === 'player';
    stats.points++; stats.rally = 0; stats.reasons[e.reason] = (stats.reasons[e.reason] || 0) + 1;
    hud.score(match.state.score, e.team); hud.point(e.team, e.reason); shake(FEEL.shake.point);
    sound.play('whistle'); sound.play(won ? 'point' : 'lost');
  },
  matchEnd(e) {
    const s = match.state.score;
    showEndIn(1.3, { score: { ...s }, facts: [['Perfect hits', stats.perfect], ['Longest rally', stats.longest], ['Blocks', stats.blocks]] });
    sound.play(e.winner === 'player' ? 'win' : 'lose');
    dlog(`MATCH ${matchNo}: YOU ${s.player} - ${s.rival} RIVAL | ${match.state.time.toFixed(0)} s, points ${stats.points}, touches ${stats.touches}, longest ${stats.longest}, blocks ${stats.blocks}, saves ${stats.saves}, perfect ${stats.perfect}, ended ${JSON.stringify(stats.reasons)}`);
    window.__matchesDone = matchNo; endT = 0;
  },
};
let comboAt = 0, endT = 0, endCard = null;
const showEndIn = (left, data) => { endCard = { left, data }; };                        // let the last ball bounce first

// ---------------------------------------------------------------- flow
function startMatch() {
  if (match.state.phase !== 'menu') newMatch();
  matchNo++; hitStop = 0; acc = 0; endCard = null;
  hud.showStart(false); hud.showEnd(false); hud.clearToast(); hud.score({ player: 0, rival: 0 });
  match.start(); observe(); remember();
}
const onPress = (id, fn) => document.getElementById(id).addEventListener('click', () => { sound.unlock(); fn(); });
onPress('play', startMatch);
onPress('again', startMatch);
const showMute = () => { hud.el.mute.setAttribute('aria-pressed', String(sound.muted)); hud.el.mute.setAttribute('aria-label', sound.muted ? 'Turn sound on' : 'Mute sound'); };
onPress('mute', () => { sound.setMuted(!sound.muted); showMute(); });
showMute();

function layout() { renderer.setPixelRatio(pixelRatio); arena.resize(innerWidth, innerHeight, hud.pads()); }
for (const [i, k] of KINDS.entries()) { portrait(k.id); await loaded(0.7 + 0.15 * ((i + 1) / 6)); }
hud.build(match.state.chars.filter((c) => c.team === 'player'));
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
    for (const e of events) if (on[e.type]) on[e.type](e);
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
  if (hitStop > 0) { hitStop -= real; dt = 0; } else if (match.state.phase !== 'menu') advance(SPEED > 1 ? SPEED / 60 : real);
  if (endCard && (endCard.left -= real) <= 0) { hud.clearToast(); hud.showEnd(true, endCard.data); endCard = null; }
  if (AUTO) {
    if (match.state.phase === 'menu') startMatch();
    else if (match.state.phase === 'end' && (!MATCHES || matchNo < MATCHES) && (endT += real) > (SPEED > 1 ? 0.1 : FEEL.endPause)) startMatch();
  }
  dt *= match.state.timeScale ?? 1;
  clock += dt;
  arena.update(real, now / 1000);
  fx.update(dt, clock);
  draw(hitStop > 0 ? 1 : acc / FEEL.step, dt, clock);
  hud.update(match.state, place);
  renderer.render(scene, camera);
}
draw(1, 0.016, 0);
if (renderer.compileAsync) await renderer.compileAsync(scene, camera).catch(() => {});   // shaders, without freezing the page
await loaded(0.95);
renderer.render(scene, camera);
hud.showStart(!AUTO);
hud.el.loading.hidden = true;
requestAnimationFrame(frame);

window.__spike = { get match() { return match; }, get state() { return match.state; }, get pixelRatio() { return pixelRatio; }, get stats() { return stats; }, place, charAt, courtDirection, startMatch, renderer };
