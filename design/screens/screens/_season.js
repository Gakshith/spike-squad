// Shared parts for the season lane's pages (shop, season, pass, trophyroad, rewards).
// Not a screen: app.js only loads the sixteen screen ids. Icons are inline SVG, one style:
// flat fills, a 2px ink outline, a small white shine. Mock data lives here until data.js has it.

const INK = '#14203d';

/* ---------------- icons ---------------- */
// The shell's one icon set (icons.js) first; the few this lane needs that it lacks are drawn here
// on the same 24 grid with the same 1.7 ink outline.
import { icon } from '../icons.js';
import { LEAGUES, leagueOf, nextLeague, BALLS as DB } from '../data.js';
export { LEAGUES, leagueOf, nextLeague };
const O = `stroke="${INK}" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"`;
const S = 'fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"';
const svg = (body, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
const shell = (n) => () => icon(n);
export const ICON = {
  coin: shell('coin'), gem: shell('gem'), star: shell('star'), trophy: shell('trophy'), lock: shell('lock'),
  check: () => svg(`<circle cx="12" cy="12" r="9.2" fill="#1fb455" ${O}/><path d="M7.6 12.4l3 3 5.8-6.2" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`, 'okc'),
  clock: shell('clock'), flame: shell('fire'), shield: () => svg(`<path d="M12 2.8l7.6 2.8v6.2c0 5-3.4 8.4-7.6 10-4.2-1.6-7.6-5-7.6-10V5.6z" fill="#2f6fe0" ${O}/><path d="M12 5.4l5 1.8v4.6c0 3.4-2.2 5.8-5 7z" fill="#fff" opacity=".28"/><path d="M8.6 12.2l2.4 2.4 4.4-4.6" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`, 'shieldc'),
  shirt: (c = '#e5484d') => svg(`<path d="M8 3.6 3.4 6.4l2 4.2 2-1V20.4h9.2V9.6l2 1 2-4.2L16 3.6c-.6 1.6-2 2.6-4 2.6s-3.4-1-4-2.6z" fill="${c}" ${O}/><path d="M7.4 12.6h9.2" stroke="#fff" stroke-width="1.8" opacity=".6"/>`, 'shirt'),
  frame: () => svg(`<path d="M12 2.4l2.6 2.4h3.6v3.6l2.4 2.6-2.4 2.6v3.6h-3.6L12 19.6l-2.6-2.4H5.8v-3.6L3.4 11l2.4-2.6V4.8h3.6z" fill="#ffcf33" ${O}/><circle cx="12" cy="11" r="4.2" fill="#fffaf0" ${O}/><path d="M7.4 20.8l1.8-3.4M16.6 20.8l-1.8-3.4" stroke="#e5484d" stroke-width="2.4" stroke-linecap="round"/>`, 'frame'),
  bag: (c = '#2f6fe0') => svg(`<path d="M9 8.4V6.6a3 3 0 0 1 6 0v1.8" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/><path d="M4.6 8h14.8l-1.2 12.6H5.8z" fill="${c}" ${O}/><path d="M4.9 11h14.2" stroke="${INK}" stroke-width="1.4"/><rect x="10" y="10" width="4" height="3.6" rx="1" fill="#ffcf33" ${O}/><path d="M7.4 14v4.4" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".55"/>`, 'bagc'),
  chest: shell('chest'), pass: shell('pass'), crown: shell('crown'), gift: shell('gift'), medal: shell('medal'),
  arrow: shell('chevron'), up: shell('up'), info: shell('info'), calendar: shell('calendar'), friends: shell('friends'),
  pin: () => svg(`<path d="M12 21.4s6.6-6.2 6.6-11.4a6.6 6.6 0 0 0-13.2 0c0 5.2 6.6 11.4 6.6 11.4z" fill="#e5484d" ${O}/><circle cx="12" cy="10" r="2.6" fill="#fffaf0"/>`, 'pin'),
  wind: () => svg(`<path d="M3.4 9h10.4a3 3 0 1 0-3-3M3.4 13.4h14.4a3 3 0 1 1-3 3M3.4 17.6h6.4" ${S}/>`, 'wind'),
  cup: () => svg(`<path d="M6.6 3.6h10.8v4c0 4-2.4 6.8-5.4 6.8S6.6 11.6 6.6 7.6z" fill="#3fc4ff" ${O}/><path d="M10.2 14h3.6v3h-3.6z" fill="#1688c9" ${O}/><path d="M7.2 17h9.6l1.2 3.6H6z" fill="#3fc4ff" ${O}/><path d="M9.2 5.4v2.6" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>`, 'cup'),
  court: () => svg(`<path d="M6 5.4h12l4.2 14.4H1.8z" fill="#f2c46b" ${O}/><path d="M3.9 12.6h16.2M12 5.4v14.4" stroke="#fff" stroke-width="1.4"/><path d="M3 11.6h18" stroke="${INK}" stroke-width="1.7"/>`, 'courtic'),
  sparkle: () => svg(`<path d="M12 1c.9 6 5 10.2 11 11-6 .8-10.1 5-11 11-.9-6-5-10.2-11-11 6-.8 10.1-5 11-11z" fill="#fff"/>`, 'spk'),
};

/* A volleyball in one of the seven skins, drawn so every page can show one before assets/balls lands. */
export const BALLS = Object.fromEntries(DB.map((x) => [x.id, { name: x.name, a: x.colors[0], b: x.colors[1], c: x.colors[2], how: x.how, rarity: x.rarity }]));
// The collect lane's ball art (assets/balls). spin: the skin turns under a still light, so the shine never rotates.
export function ball(id = 'classic', { spin = false } = {}) {
  const k = BALLS[id] ? id : 'classic';
  if (!spin) return `<img class="ic ball b-${k}" src="assets/balls/${k}.svg" alt="" draggable="false">`;
  const fill = 'position:absolute;inset:0;width:100%;height:100%';
  return `<span class="ic ball-spin b-${k}" style="position:relative;display:block"><img class="sk" style="${fill}" src="assets/balls/skin/${k}.svg" alt="" draggable="false"><img class="sh" style="${fill}" src="assets/balls/shade.svg" alt="" draggable="false"></span>`;
}

/* ---------------- characters ---------------- */
export const CHARS = {
  ember: { name: 'Ember', color: '#ff7a2f' },
  glace: { name: 'Glace', color: '#2a9fd8' },
  mirage: { name: 'Mirage', color: '#9b6bff' },
  boulder: { name: 'Boulder', color: '#8b8f7a' },
  wisp: { name: 'Wisp', color: '#38c9a0' },
};
export const bust = (id) => `assets/chars/${id}_bust.png`;
export const full = (id) => `assets/chars/${id}_full.png`;

/* ---------------- prizes ---------------- */
// p: { kind: 'coins'|'diamonds'|'ball'|'outfit'|'frame'|'bag', amount?, id?, char?, name? }
export function prizeArt(p, size = 'm') {
  switch (p.kind) {
    case 'coins': return `<span class="pz pz-${size} pz-coins">${pile('coin', p.amount)}</span>`;
    case 'diamonds': return `<span class="pz pz-${size} pz-gems">${pile('gem', p.amount)}</span>`;
    case 'ball': return `<span class="pz pz-${size} pz-ball">${ball(p.id)}</span>`;
    case 'outfit': return `<span class="pz pz-${size} pz-outfit" style="--c:${CHARS[p.char]?.color || '#e5484d'}"><img src="${bust(p.char)}" alt="" draggable="false">${ICON.shirt(CHARS[p.char]?.color)}</span>`;
    case 'frame': return `<span class="pz pz-${size} pz-frame">${ICON.frame()}</span>`;
    case 'bag': return `<span class="pz pz-${size} pz-bag">${ICON.bag(p.color)}</span>`;
    case 'stars': return `<span class="pz pz-${size} pz-stars">${pile('star', p.amount * 40)}</span>`;
    case 'chest': return `<span class="pz pz-${size} pz-bag">${ICON.chest()}</span>`;
    default: return '';
  }
}
function pile(kind, n = 1) {
  const count = n >= 1000 ? 3 : n >= 200 ? 2 : 1;
  return Array.from({ length: count }, (_, i) => `<i style="--k:${i}">${ICON[kind]()}</i>`).join('');
}
export function prizeLabel(p) {
  if (p.kind === 'coins') return `${fmt(p.amount)}`;
  if (p.kind === 'diamonds') return `${fmt(p.amount)}`;
  if (p.kind === 'ball') return `${BALLS[p.id]?.name || 'Ball'} ball`;
  if (p.kind === 'outfit') return p.name || `${CHARS[p.char]?.name} outfit`;
  if (p.kind === 'frame') return p.name || 'Frame';
  if (p.kind === 'bag') return p.name || 'Prize drop';
  if (p.kind === 'stars') return `${p.amount} stars`;
  if (p.kind === 'chest') return p.name || 'Chest';
  return '';
}
export const fmt = (n) => Number(n).toLocaleString('en-US');

/* ---------------- mock data (until data.js carries it) ---------------- */
const DAY = 864e5;
const now = Date.now();
export const SEASON = {
  n: 3, name: 'Sunset Beach', theme: 'beach',
  endsAt: now + 12 * DAY + 7 * 36e5,
  price: '$4.99',
  ball: 'beach',
  outfit: { char: 'ember', name: 'Lantern Ember' },
  court: { name: 'Sunset Pier' },
  courtOfDay: { name: 'Windy Pier', rule: 'A sea breeze pushes the ball a little toward the water.', endsAt: endOfDay() },
  cup: { name: 'Weekend Cup', when: 'Sat and Sun', goal: 'Win 8 matches', prize: { kind: 'frame', name: 'Cup frame' } },
};
// 30 steps. Free row: coins and diamonds mostly, some looks. Paid row: looks first, then coins and diamonds.
const FREE = [
  ['coins', 100], ['diamonds', 10], ['coins', 150], ['bag'], ['coins', 200], ['frame', 'Shell frame'], ['diamonds', 15], ['coins', 250], ['bag'], ['diamonds', 20],
  ['coins', 300], ['diamonds', 20], ['coins', 300], ['bag'], ['coins', 350], ['outfit', 'wisp', 'Surf Wisp'], ['diamonds', 25], ['coins', 400], ['bag'], ['diamonds', 30],
  ['coins', 450], ['bag'], ['coins', 500], ['diamonds', 40], ['coins', 550], ['bag'], ['coins', 600], ['diamonds', 50], ['bag'], ['coins', 1000],
];
const PAID = [
  ['outfit', 'glace', 'Lifeguard Glace'], ['diamonds', 30], ['coins', 400], ['frame', 'Wave frame'], ['diamonds', 40], ['coins', 500], ['frame', 'Palm frame'], ['diamonds', 50], ['coins', 600], ['outfit', 'boulder', 'Sandcastle Boulder'],
  ['diamonds', 60], ['coins', 700], ['diamonds', 60], ['coins', 750], ['coins', 800], ['diamonds', 70], ['outfit', 'mirage', 'Heatwave Mirage'], ['ball', 'fire'], ['diamonds', 80], ['frame', 'Sunset frame'],
  ['coins', 1000], ['diamonds', 90], ['outfit', 'wisp', 'Lantern Wisp'], ['coins', 1200], ['diamonds', 100], ['coins', 1500], ['diamonds', 120], ['coins', 2000], ['diamonds', 150], ['outfit', 'ember', 'Lantern Ember'],
];
const mk = ([kind, a, b]) => kind === 'coins' || kind === 'diamonds' ? { kind, amount: a }
  : kind === 'ball' ? { kind, id: a } : kind === 'outfit' ? { kind, char: a, name: b }
  : kind === 'frame' ? { kind, name: a } : { kind: 'bag', name: 'Prize drop', color: '#2f6fe0' };
// The last three reached free prizes are still waiting to be collected, so the page opens with something to take.
export function makeTiers(step) {
  return FREE.map((f, i) => ({ n: i + 1, free: mk(f), paid: mk(PAID[i]), gotFree: i + 1 <= step - 3, gotPaid: false }));
}
/* The season as the pages use it: data.js's season, plus what this lane adds. */
export function seasonOf(app) {
  const d = app.state?.season || {};
  return {
    ...SEASON, ...d,
    name: d.name || SEASON.name, n: d.n || SEASON.n,
    step: d.step ?? 9, steps: d.steps || 30, stars: d.stars ?? 14, per: d.starsPerStep || 20, owned: !!d.premium,
    endsAt: SEASON.endsAt, daysLeft: d.daysLeft ?? 12,
    ball: d.ball || SEASON.ball,
    outfit: { char: 'ember', name: typeof d.outfit === 'string' ? d.outfit : SEASON.outfit.name },
    court: { name: typeof d.court === 'string' ? d.court : SEASON.court.name },
    theme: SEASON.theme, themeLine: typeof d.theme === 'string' ? d.theme : '',
  };
}

/* ---------------- helpers ---------------- */
export function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}
export function endOfDay() { const d = new Date(); d.setHours(24, 0, 0, 0); return d.getTime(); }
export function left(ms) {
  ms = Math.max(0, ms);
  const d = Math.floor(ms / DAY), hh = Math.floor(ms / 36e5) % 24, mm = Math.floor(ms / 6e4) % 60, ss = Math.floor(ms / 1e3) % 60;
  if (d > 0) return `${d}d ${hh}h`;
  if (hh > 0) return `${hh}h ${String(mm).padStart(2, '0')}m`;
  return `${mm}m ${String(ss).padStart(2, '0')}s`;
}
/* Live countdowns: every [data-until] inside root ticks once a second while the page is shown. */
export function ticker(root) {
  let id = 0;
  const tick = () => root.querySelectorAll('[data-until]').forEach((n) => { n.textContent = left(+n.dataset.until - Date.now()); });
  return { start() { tick(); clearInterval(id); id = setInterval(tick, 1000); }, stop() { clearInterval(id); } };
}
/* Restart a CSS entrance: elements with [data-in] get --i and the class "in" again. */
export function enter(root) {
  const items = root.querySelectorAll('[data-in]');
  items.forEach((n, i) => { n.style.setProperty('--i', n.dataset.in || i); n.classList.remove('in'); });
  void root.offsetWidth;
  items.forEach((n) => n.classList.add('in'));
}
/* fx with safe fallbacks, so a page never throws if the shell's fx lacks a call. */
export const fx = (app) => ({
  fly: (el, kind, n) => app.fx?.fly ? app.fx.fly(el, kind, n) : null,
  burst: (el) => (app.fx?.burst ? app.fx.burst(el) : localBurst(el)),
  shake: (el) => (app.fx?.shake ? app.fx.shake(el) : null),
  count: (el, to) => (app.fx?.count ? app.fx.count(el, to) : (el.textContent = fmt(to))),
});
/* A ring of sparks from an element, used for small local bursts on top of the shell's own. */
export function sparks(el, { n = 14, colors = ['#ffcf33', '#fff', '#36b6ff', '#ff7a2f'], spread = 70 } = {}) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const r = el.getBoundingClientRect();
  const host = document.createElement('div');
  host.className = 'ss-sparks';
  host.style.cssText = `position:fixed;left:${r.left + r.width / 2}px;top:${r.top + r.height / 2}px;width:0;height:0;pointer-events:none;z-index:60`;
  for (let i = 0; i < n; i++) {
    const s = document.createElement('i');
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.4, d = spread * (0.6 + Math.random() * 0.6);
    s.style.cssText = `position:absolute;left:-5px;top:-5px;width:10px;height:10px;border-radius:${i % 3 ? '50%' : '2px'};background:${colors[i % colors.length]};box-shadow:0 0 0 2px ${INK}`;
    host.appendChild(s);
    s.animate([{ transform: 'translate(0,0) scale(.4)', opacity: 1 }, { transform: `translate(${Math.cos(a) * d}px,${Math.sin(a) * d}px) scale(1) rotate(${i * 40}deg)`, opacity: 1, offset: 0.6 }, { transform: `translate(${Math.cos(a) * d * 1.15}px,${Math.sin(a) * d * 1.15 + 24}px) scale(.2)`, opacity: 0 }],
      { duration: 700 + Math.random() * 250, easing: 'cubic-bezier(.16,1,.3,1)' });
  }
  document.body.appendChild(host);
  setTimeout(() => host.remove(), 1100);
}
function localBurst(el) { sparks(el); }

/* Confetti over the whole phone for big moments (league reached, pass bought). */
export function confetti(host, n = 70) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = document.createElement('div');
  box.className = 'ss-confetti';
  box.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:5';
  const cols = ['#ffcf33', '#2f6fe0', '#e5484d', '#1fb455', '#36b6ff', '#fff'];
  for (let i = 0; i < n; i++) {
    const p = document.createElement('i');
    const w = 6 + Math.random() * 6;
    p.style.cssText = `position:absolute;left:${Math.random() * 100}%;top:-20px;width:${w}px;height:${w * 1.6}px;border-radius:2px;background:${cols[i % cols.length]}`;
    box.appendChild(p);
    const dx = (Math.random() - 0.5) * 160, rot = (Math.random() - 0.5) * 900;
    p.animate([{ transform: 'translate(0,0) rotate(0)' }, { transform: `translate(${dx}px, ${host.clientHeight + 60}px) rotate(${rot}deg)` }],
      { duration: 1800 + Math.random() * 1400, delay: Math.random() * 500, easing: 'cubic-bezier(.3,.1,.6,1)', fill: 'both' });
  }
  host.appendChild(box);
  setTimeout(() => box.remove(), 4000);
}

/* Load the shared lane stylesheet once. */
let cssDone = false;
export function kitCss() {
  if (cssDone) return; cssDone = true;
  const l = document.createElement('link');
  l.rel = 'stylesheet'; l.href = new URL('./_season.css', import.meta.url).href;
  document.head.appendChild(l);
}

/* The prize moment: the page dims, the prize drops in on turning rays, one tap sends it home.
   prizes: [{ kind, amount?, id?, char?, name? }]. Currency flies to the top bar; looks go to the locker. */
export function reveal(app, el, { prizes, title = 'You got', sub = '' }) {
  return new Promise((done) => {
    const ov = h(`<div class="ss-reveal" role="dialog" aria-label="${title}">
      <div class="ss-rv-glow"><span class="ss-rays"></span></div>
      <p class="ss-rv-t stroke">${title}</p>
      <div class="ss-rv-art">${prizes.map((p, i) => `<div class="ss-rv-item" style="--k:${i}">${prizeArt(p, prizes.length > 2 ? 'l' : 'xl')}<b class="stroke-s">${prizeLabel(p)}</b></div>`).join('')}</div>
      ${sub ? `<p class="ss-rv-sub">${sub}</p>` : ''}
      <button class="btn btn-sun btn-lg ss-rv-go">Collect</button>
    </div>`);
    (document.getElementById('phone') || el).appendChild(ov);
    requestAnimationFrame(() => { ov.classList.add('on'); setTimeout(() => app.fx?.burst ? app.fx.burst(ov.querySelector('.ss-rv-art'), { n: 22, spread: 130 }) : sparks(ov.querySelector('.ss-rv-art'), { n: 22, spread: 120 }), 300); });
    const go = ov.querySelector('.ss-rv-go');
    let used = false;
    const finish = () => {
      if (used) return; used = true;
      const f = fx(app);
      const looks = [];
      ov.querySelectorAll('.ss-rv-item').forEach((node, i) => {
        const p = prizes[i];
        if (p.kind === 'coins' || p.kind === 'diamonds' || p.kind === 'stars') {
          give(app, p.kind, p.amount, node);
        } else looks.push(prizeLabel(p));
        node.classList.add('away');
      });
      if (looks.length) app.toast?.(`${looks.join(', ')} ${looks.length > 1 ? 'are' : 'is'} in your locker`);
      ov.classList.add('off');
      setTimeout(() => { ov.remove(); done(); }, 420);
    };
    go.addEventListener('click', finish);
  });
}

/* Money and its moves. give(): the prize flies to the top bar and the balance goes up.
   STATE_KEY maps the prize kinds to app.state fields. */
const STATE_KEY = { coins: 'coins', diamonds: 'diamonds', trophies: 'trophies' };
// The shell's app.fx.fly already changes app.state when the first prize lands (coins, diamonds, trophies, stars).
export function give(app, kind, n, fromEl) {
  if (fromEl && app.fx?.fly) return app.fx.fly(fromEl, kind, n);
  const key = STATE_KEY[kind];
  if (key && typeof app.state?.[key] === 'number') app.set?.({ [key]: app.state[key] + n });
}
export function spend(app, kind, n) {
  const key = STATE_KEY[kind];
  const have = app.state?.[key] ?? 0;
  if (have < n) return false;
  app.set?.({ [key]: have - n });
  return true;
}
/* app.sheet when the shell has it, else a plain rising panel inside el. */
export function sheet(app, el, node) {
  if (typeof app.sheet === 'function') return app.sheet(node);
  const wrap = h('<div class="ss-fsheet"><div class="ss-fsheet-bg"></div><div class="ss-fsheet-p"></div></div>');
  wrap.querySelector('.ss-fsheet-p').appendChild(node);
  el.appendChild(wrap);
  requestAnimationFrame(() => wrap.classList.add('on'));
  const close = () => { wrap.classList.remove('on'); setTimeout(() => wrap.remove(), 300); };
  wrap.querySelector('.ss-fsheet-bg').addEventListener('click', close);
  return { close };
}
