// Spike Squad screens: motion helpers. Transform and opacity only, Web Animations API, no libraries.
// Every helper honours prefers-reduced-motion (it skips to the end state) and returns a Promise.
import { icon } from './icons.js';

const mq = matchMedia('(prefers-reduced-motion: reduce)');
export const reduced = () => mq.matches;

export const EASE = {
  out: 'cubic-bezier(.16, 1, .3, 1)',     // settles softly: entrances, page moves
  pop: 'cubic-bezier(.2, 1.6, .4, 1)',    // overshoots: things that land, numbers that bump
  in: 'cubic-bezier(.5, 0, .75, 0)',      // leaves: things that go away
  io: 'cubic-bezier(.65, 0, .35, 1)',
};

let stage = null, layer = null, fitOf = () => 1;
// Called once by app.js. stage = the phone element, layer = an absolutely positioned layer over everything.
export function init(opts) { stage = opts.stage; layer = opts.layer; fitOf = opts.fit || fitOf; }

const done = (a) => (a && a.finished ? a.finished.catch(() => {}) : Promise.resolve());
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export { wait };

// Centre of an element in stage pixels (the phone may be scaled on a desktop).
export function local(el) {
  const r = el.getBoundingClientRect(), s = stage.getBoundingClientRect(), f = fitOf();
  return { x: (r.left - s.left + r.width / 2) / f, y: (r.top - s.top + r.height / 2) / f, w: r.width / f, h: r.height / f };
}

export const fmt = (n) => Math.round(n).toLocaleString('en-US');

// Count a number up (or down) inside el. Keeps the target in el.dataset.n so a second call continues from where it is.
export function count(el, to, { dur = 900, from, format = fmt, delay = 0 } = {}) {
  if (!el) return Promise.resolve();
  const start = from ?? (el.dataset.n != null ? Number(el.dataset.n) : Number(String(el.textContent).replace(/[^\d.-]/g, '')) || 0);
  el.dataset.n = to;
  cancelAnimationFrame(el._cnt);
  if (reduced() || start === to || dur <= 0) { el.textContent = format(to); return Promise.resolve(); }
  return new Promise((res) => {
    let t0 = 0;
    const tick = (t) => {
      if (!t0) t0 = t + delay;
      const k = Math.min(1, Math.max(0, (t - t0) / dur)), e = 1 - Math.pow(1 - k, 3);
      el.textContent = format(start + (to - start) * e);
      if (k < 1) el._cnt = requestAnimationFrame(tick); else res();
    };
    el._cnt = requestAnimationFrame(tick);
  });
}

// A quick scale bump: for a number that changed, an icon that received something.
export function bump(el, scale = 1.3) {
  if (!el || reduced()) return Promise.resolve();
  return done(el.animate([{ transform: 'scale(1)' }, { transform: `scale(${scale})`, offset: 0.35 }, { transform: 'scale(1)' }], { duration: 420, easing: EASE.out }));
}

// The press spring that every .btn / .press gets on release (app.js wires it; call it yourself for custom targets).
export function press(el) {
  if (!el || reduced()) return Promise.resolve();
  return done(el.animate([{ scale: '.94' }, { scale: '1.04', offset: 0.45 }, { scale: '1' }], { duration: 380, easing: 'ease-out' }));
}

export function shake(el, px = 8) {
  if (!el || reduced()) return Promise.resolve();
  return done(el.animate([0, -px, px, -px * 0.6, px * 0.6, -px * 0.25, 0].map((x) => ({ translate: `${x}px 0` })), { duration: 420, easing: 'ease-out' }));
}

// Children enter one after another. target: a container (its children) or a list of elements.
// from: 'up' (rise), 'left' / 'right' (slide in), 'pop' (scale in).
export function stagger(target, { from = 'up', step = 45, delay = 0, dur = 520, dist = 18 } = {}) {
  const els = (target instanceof Element ? [...target.children] : [...target]).filter(Boolean);
  if (reduced()) return Promise.resolve();
  const start = {
    up: `translateY(${dist}px)`, down: `translateY(${-dist}px)`,
    left: `translateX(${-dist * 2}px)`, right: `translateX(${dist * 2}px)`, pop: 'scale(.6)',
  }[from];
  const all = els.map((el, i) => el.animate(
    [{ opacity: 0, transform: start }, { opacity: 1, transform: 'none' }],
    { duration: dur, delay: delay + i * step, easing: from === 'pop' ? EASE.pop : EASE.out, fill: 'backwards' }));
  return Promise.all(all.map(done));
}

// One element in, with a choice of entrance.
export function enter(el, { from = 'up', delay = 0, dur = 520, dist = 18 } = {}) {
  return stagger([el], { from, delay, dur, dist });
}

function particle(html, cls = 'fx-p') {
  const p = document.createElement('div');
  p.className = cls;
  p.innerHTML = html;
  layer.appendChild(p);
  return p;
}

const KIND_ICON = { coins: 'coin', diamonds: 'gem', trophies: 'trophy', stars: 'star', xp: 'bolt' };

// Prizes fly from an element into their counter. kind: coins | diamonds | trophies | stars.
// to: the element they fly into (default: the top bar's [data-fly="<kind>"]).
// onFirst(msLeft): called when the first one lands (start counting there). Resolves when the last one lands.
export function fly(fromEl, kind, amount = 10, { to, n, onFirst, onEach, size = 30 } = {}) {
  const target = to || document.querySelector(`[data-fly="${kind}"]`);
  if (!fromEl || !layer) return Promise.resolve();
  const a = local(fromEl);
  const b = target && target.offsetParent !== null ? local(target) : { x: a.x, y: 30 };
  const count = n ?? Math.max(4, Math.min(12, Math.round(Math.sqrt(amount) * 1.4)));
  if (reduced()) { onFirst && onFirst(0); return Promise.resolve(); }
  const svg = icon(KIND_ICON[kind] || kind, { size });
  const flights = [];
  let landed = 0;
  for (let i = 0; i < count; i++) {
    const p = particle(svg);
    const ang = Math.random() * Math.PI * 2, rad = 26 + Math.random() * 38;
    const sx = a.x + Math.cos(ang) * rad, sy = a.y + Math.sin(ang) * rad * 0.8;
    // arc from the scatter point to the target: control point above and to the side
    const cx = (sx + b.x) / 2 + (Math.random() - 0.5) * 120, cy = Math.min(sy, b.y) - 60 - Math.random() * 80;
    const frames = [{ transform: `translate(${a.x}px, ${a.y}px) translate(-50%, -50%) scale(.3)`, opacity: 0, offset: 0 },
      { transform: `translate(${sx}px, ${sy}px) translate(-50%, -50%) scale(1.15)`, opacity: 1, offset: 0.22 },
      { transform: `translate(${sx}px, ${sy + 4}px) translate(-50%, -50%) scale(1)`, opacity: 1, offset: 0.32 }];
    for (let k = 1; k <= 8; k++) {
      const t = k / 8, u = 1 - t;
      const x = u * u * sx + 2 * u * t * cx + t * t * b.x, y = u * u * sy + 2 * u * t * cy + t * t * b.y;
      frames.push({ transform: `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${1 - t * 0.35})`, opacity: 1, offset: 0.32 + t * 0.68 });
    }
    const dur = 900 + Math.random() * 160, delay = i * 55;
    const an = p.animate(frames, { duration: dur, delay, easing: 'cubic-bezier(.45, 0, .55, 1)', fill: 'both' });
    flights.push(an.finished.then(() => {
      p.remove();
      landed++;
      if (landed === 1 && onFirst) onFirst((count - 1) * 55 + 200);
      onEach && onEach(landed, count);
      if (target) bump(target.closest('.pill, .tb-tro') || target, 1.18);
    }).catch(() => p.remove()));
  }
  return Promise.all(flights);
}

// A burst of sparks and a ring around an element: collecting, unlocking, a big moment.
export function burst(el, { color = '#ffcf33', n = 14, ring = true, spread = 70, kind } = {}) {
  if (!el || !layer || reduced()) return Promise.resolve();
  const c = local(el);
  const all = [];
  if (ring) {
    const r = particle('', 'fx-ring');
    r.style.setProperty('--c', color);
    all.push(done(r.animate([
      { transform: `translate(${c.x}px, ${c.y}px) translate(-50%, -50%) scale(.2)`, opacity: 1 },
      { transform: `translate(${c.x}px, ${c.y}px) translate(-50%, -50%) scale(2.2)`, opacity: 0 }],
    { duration: 620, easing: EASE.out })).then(() => r.remove()));
  }
  for (let i = 0; i < n; i++) {
    const p = particle(kind ? icon(kind, { size: 18 }) : '', kind ? 'fx-p' : 'fx-spark');
    if (!kind) p.style.setProperty('--c', i % 3 === 0 ? '#fff' : color);
    const ang = (i / n) * Math.PI * 2 + Math.random() * 0.4, d = spread * (0.6 + Math.random() * 0.6);
    const x = c.x + Math.cos(ang) * d, y = c.y + Math.sin(ang) * d;
    const rot = (ang * 180) / Math.PI + 90;
    all.push(done(p.animate([
      { transform: `translate(${c.x}px, ${c.y}px) translate(-50%, -50%) rotate(${rot}deg) scale(.6)`, opacity: 1 },
      { transform: `translate(${x}px, ${y}px) translate(-50%, -50%) rotate(${rot}deg) scale(1)`, opacity: 1, offset: 0.6 },
      { transform: `translate(${x}px, ${y + 14}px) translate(-50%, -50%) rotate(${rot}deg) scale(.2)`, opacity: 0 }],
    { duration: 640 + Math.random() * 220, easing: EASE.out })).then(() => p.remove()));
  }
  return Promise.all(all);
}

// Confetti over the whole stage, for wins. Pieces fall and spin; colours from the game.
export function confetti({ n = 70, colors = ['#ffcf33', '#2f6fe0', '#e5484d', '#1fb455', '#fffaf0', '#7fd8ff'], dur = 2600 } = {}) {
  if (!layer || reduced()) return Promise.resolve();
  const W = stage.offsetWidth, H = stage.offsetHeight;
  const all = [];
  for (let i = 0; i < n; i++) {
    const p = particle('', 'fx-confetti');
    p.style.setProperty('--c', colors[i % colors.length]);
    const x0 = Math.random() * W, x1 = x0 + (Math.random() - 0.5) * 160, r0 = Math.random() * 360, r1 = r0 + (Math.random() - 0.5) * 900;
    const y0 = -20 - Math.random() * 120;
    all.push(done(p.animate([
      { transform: `translate(${x0}px, ${y0}px) rotate(${r0}deg) rotateX(0deg)`, opacity: 1 },
      { transform: `translate(${x1}px, ${H + 30}px) rotate(${r1}deg) rotateX(720deg)`, opacity: 1 }],
    { duration: dur * (0.7 + Math.random() * 0.6), delay: Math.random() * 500, easing: 'cubic-bezier(.3, .2, .6, 1)' })).then(() => p.remove()));
  }
  return Promise.all(all);
}

// Float a short word up from an element ("+31", "Perfect!"), like the game's court words.
export function word(el, text, { color = '#fff', size = 26, rise = 40 } = {}) {
  if (!el || !layer) return Promise.resolve();
  const c = local(el);
  const p = particle('', 'fx-word');
  p.textContent = text;
  p.style.color = color;
  p.style.fontSize = size + 'px';
  if (reduced()) { p.remove(); return Promise.resolve(); }
  return done(p.animate([
    { transform: `translate(${c.x}px, ${c.y}px) translate(-50%, -50%) scale(.5)`, opacity: 0 },
    { transform: `translate(${c.x}px, ${c.y - 8}px) translate(-50%, -50%) scale(1.15)`, opacity: 1, offset: 0.2 },
    { transform: `translate(${c.x}px, ${c.y - 12}px) translate(-50%, -50%) scale(1)`, opacity: 1, offset: 0.6 },
    { transform: `translate(${c.x}px, ${c.y - rise}px) translate(-50%, -50%) scale(1)`, opacity: 0 }],
  { duration: 1100, easing: EASE.out })).then(() => p.remove());
}
