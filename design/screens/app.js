// Spike Squad screens: the shell. Phone stage, router, top bar, bottom bar, page moves, state, toasts, sheets.
// Screen contract: design/screens/README.md. A screen is screens/<id>.js (default export) + screens/<id>.css.
import { world, leagueOf, fmt } from './data.js';
import * as fx from './fx.js';
import { icon } from './icons.js';

export const IDS = ['home', 'play', 'matchfound', 'result', 'team', 'character', 'balls', 'friends', 'leaderboard', 'profile',
  'settings', 'shop', 'season', 'pass', 'trophyroad', 'rewards'];
const TABS = ['shop', 'team', 'home', 'friends', 'rewards'];
const TAB_ICON = { shop: 'bag', team: 'jersey', home: 'ball', friends: 'friends', rewards: 'gift' };
const TAB_LABEL = { shop: 'Shop', team: 'Team', home: 'Play', friends: 'Friends', rewards: 'Rewards' };
const OWNER = { team: 'collect', character: 'collect', balls: 'collect', friends: 'social', leaderboard: 'social', profile: 'social',
  settings: 'social', shop: 'season', season: 'season', pass: 'season', trophyroad: 'season', rewards: 'season' };
const DUR = 460;
const $ = (sel, root = document) => root.querySelector(sel);
const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };

// ---------- state ----------
const listeners = { change: new Set(), go: new Set() };
const app = {
  state: world,
  fx: null, icon, ids: IDS, fit: 1, current: null, params: {},
  set(patch) {
    const prev = { ...app.state };
    Object.assign(app.state, typeof patch === 'function' ? patch(app.state) : patch);
    listeners.change.forEach((fn) => fn(app.state, prev));
  },
  on(ev, fn) { (listeners[ev] ||= new Set()).add(fn); return () => listeners[ev].delete(fn); },
};
window.app = app; // handy in the console; screens get app through mount(el, app)

// ---------- stage ----------
const phone = $('#phone');
const screensEl = $('#screens');
const fxLayer = $('#fx');
const overlay = $('#overlay');
const toasts = $('#toasts');
function fit() {
  const desk = matchMedia('(min-width: 640px) and (min-height: 560px)').matches;
  app.fit = desk ? Math.min(1, (innerHeight - 40) / 844, (innerWidth - 40) / 390) : 1;
  phone.style.setProperty('--fit', app.fit);
}
addEventListener('resize', fit);
fit();
fx.init({ stage: phone, layer: fxLayer, fit: () => app.fit });

// fly wraps fx.fly: when the first prize lands, the state changes and the counter counts up as the rest arrive.
const FLY_KEY = { coins: 'coins', diamonds: 'diamonds', trophies: 'trophies' };
app.fx = {
  ...fx,
  fly(fromEl, kind, amount, opts = {}) {
    return fx.fly(fromEl, kind, amount, {
      ...opts,
      onFirst(msLeft) {
        countDur = Math.max(500, msLeft + 300);
        if (FLY_KEY[kind]) app.set({ [kind]: app.state[kind] + amount });
        else if (kind === 'stars') app.set({ season: { ...app.state.season, stars: app.state.season.stars + amount } });
        opts.onFirst && opts.onFirst(msLeft);
        countDur = 900;
      },
    });
  },
};
let countDur = 900;

// ---------- press feedback for everything pressable ----------
const PRESS = '.btn, .press, .tbtn, .tab, .pill, .toggle, [data-go], [data-toast]';
let downEl = null;
phone.addEventListener('pointerdown', (e) => {
  const el = e.target.closest(PRESS);
  if (!el || el.disabled) return;
  downEl = el; el.classList.add('is-down');
});
const release = () => {
  if (!downEl) return;
  const el = downEl; downEl = null;
  el.classList.remove('is-down');
  if (!el.classList.contains('tab') && !el.classList.contains('toggle')) fx.press(el);
};
addEventListener('pointerup', release);
addEventListener('pointercancel', release);
phone.addEventListener('pointerleave', release);

// Declarative taps: data-go="team" (data-params='{"id":"ember"}'), data-back, data-toast="Coming soon".
phone.addEventListener('click', (e) => {
  const el = e.target.closest('[data-go], [data-back], [data-toast]');
  if (!el) return;
  if (el.hasAttribute('data-back')) return app.back();
  if (el.dataset.go) return app.go(el.dataset.go, el.dataset.params ? JSON.parse(el.dataset.params) : {});
  if (el.dataset.toast) return app.toast(el.dataset.toast);
});

// ---------- toast and sheet ----------
app.toast = (text, { icon: ic, ms = 1900 } = {}) => {
  const t = h(`<div class="toast" role="status">${ic ? icon(ic) : ''}<span></span></div>`);
  t.querySelector('span').textContent = text;
  toasts.appendChild(t);
  while (toasts.children.length > 2) toasts.firstElementChild.remove();
  const inA = fx.reduced() ? null : t.animate([{ opacity: 0, transform: 'translateY(-14px) scale(.9)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: fx.EASE.pop });
  setTimeout(() => {
    const out = t.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(-8px)' }], { duration: 220, fill: 'forwards' });
    out.finished.then(() => t.remove(), () => t.remove());
  }, ms);
  return inA;
};

app.sheet = (node, { onClose } = {}) => {
  const scrim = h('<div class="scrim"></div>');
  const sheet = h(`<div class="sheet" role="dialog" aria-modal="true"><button class="btn btn-sm btn-icon sheet-x" aria-label="Close">${icon('close')}</button></div>`);
  if (typeof node === 'string') sheet.insertAdjacentHTML('beforeend', node); else sheet.appendChild(node);
  overlay.append(scrim, sheet);
  const r = fx.reduced();
  if (!r) {
    scrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260 });
    sheet.animate([{ transform: 'translateY(100%)' }, { transform: 'translateY(-10px)', offset: 0.7 }, { transform: 'none' }], { duration: 480, easing: fx.EASE.out });
  }
  let closed = false;
  const close = () => {
    if (closed) return; closed = true;
    const a = r ? null : sheet.animate([{ transform: 'none' }, { transform: 'translateY(105%)' }], { duration: 240, easing: fx.EASE.in, fill: 'forwards' });
    const b = r ? null : scrim.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, fill: 'forwards' });
    Promise.all([a?.finished, b?.finished]).finally(() => { scrim.remove(); sheet.remove(); onClose && onClose(); });
  };
  scrim.addEventListener('click', close);
  sheet.querySelector('.sheet-x').addEventListener('click', close);
  return { close, el: sheet };
};

// ---------- top bar ----------
const LVL_SHIELD = '<svg viewBox="0 0 44 48" aria-hidden="true"><path d="M22 2l18 6.5v14C40 35 31.5 42.5 22 46 12.5 42.5 4 35 4 22.5v-14z" fill="currentColor" stroke="#14203d" stroke-width="3" stroke-linejoin="round"/><path d="M22 7l13 4.7v10.8c0 8.8-5.6 14.6-13 17.6z" fill="#fff" opacity=".2"/></svg>';
const topbar = $('#topbar');
topbar.innerHTML = `
  <div class="tb tb-full" hidden>
    <button class="tb-me press" data-go="profile" aria-label="Your profile">
      <span class="lvl-badge">${LVL_SHIELD}<b data-k="level"></b></span>
      <span class="who"><span class="nm" data-k="name"></span><span class="tb-tro" data-go="trophyroad">${icon('trophy')}<span class="num" data-k="trophies"></span></span></span>
    </button>
    <div class="tb-right">
      <button class="pill" data-go="shop" aria-label="Coins">${icon('coin')}<span class="num" data-k="coins"></span></button>
      <button class="pill" data-go="shop" aria-label="Diamonds">${icon('gem')}<span class="num" data-k="diamonds"></span></button>
      <button class="btn btn-dark tb-gear" data-go="settings" aria-label="Settings">${icon('gear')}</button>
    </div>
  </div>
  <div class="tb tb-back" hidden>
    <button class="btn btn-dark btn-sm btn-icon" data-back aria-label="Back">${icon('back')}</button>
    <h1 class="title" data-k="title"></h1>
    <div class="tb-right">
      <button class="pill" data-go="shop" aria-label="Coins">${icon('coin')}<span class="num" data-k="coins"></span></button>
      <button class="pill" data-go="shop" aria-label="Diamonds">${icon('gem')}<span class="num" data-k="diamonds"></span><span class="plus">${icon('plus')}</span></button>
    </div>
  </div>`;
// the fly targets are the icons of the visible bar
function markFlyTargets(mode) {
  topbar.querySelectorAll('[data-fly]').forEach((e) => e.removeAttribute('data-fly'));
  const bar = $(mode === 'back' ? '.tb-back' : '.tb-full', topbar);
  bar.querySelectorAll('.pill').forEach((p) => {
    const k = p.getAttribute('aria-label').toLowerCase();
    p.querySelector('.ic').setAttribute('data-fly', k);
  });
  const tro = bar.querySelector('.tb-tro .ic');
  if (tro) tro.setAttribute('data-fly', 'trophies');
}
function paintBar(animate) {
  const s = app.state;
  topbar.querySelectorAll('[data-k="name"]').forEach((e) => (e.textContent = s.player.name));
  topbar.querySelectorAll('[data-k="level"]').forEach((e) => (e.textContent = s.player.level));
    for (const k of ['trophies', 'coins', 'diamonds']) {
    topbar.querySelectorAll(`[data-k="${k}"]`).forEach((e) => {
      if (animate && e.dataset.n != null && Number(e.dataset.n) !== s[k]) fx.count(e, s[k], { dur: countDur });
      else { e.textContent = fmt(s[k]); e.dataset.n = s[k]; }
    });
  }
  const lg = leagueOf(s.trophies);
  topbar.querySelectorAll('.lvl-badge').forEach((e) => (e.className = `lvl-badge lg-${lg.id}`));
}
paintBar(false);
app.on('change', () => paintBar(true));

let barMode = null;
function setBar(mode, title) {
  const full = $('.tb-full', topbar), back = $('.tb-back', topbar);
  $('[data-k="title"]', topbar).textContent = title || '';
  const r = fx.reduced();
  if (mode === barMode) return;
  const prev = barMode; barMode = mode;
  phone.dataset.bar = mode;
  if (mode === 'none') {
    if (!r && prev) topbar.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(-110%)', opacity: 0 }], { duration: 300, easing: fx.EASE.in, fill: 'forwards' });
    else topbar.style.opacity = 0;
    return;
  }
  topbar.getAnimations().forEach((a) => a.cancel());
  topbar.style.opacity = '';
  full.hidden = mode !== 'full'; back.hidden = mode !== 'back';
  markFlyTargets(mode);
  const shown = mode === 'full' ? full : back;
  if (!r && prev) {
    if (prev === 'none') topbar.animate([{ transform: 'translateY(-110%)' }, { transform: 'none' }], { duration: 480, easing: fx.EASE.out });
    else fx.stagger(shown.children, { from: 'down', step: 30, dur: 380, dist: 10 });
  }
}

// ---------- bottom bar ----------
const tabbar = $('#tabbar');
tabbar.innerHTML = TABS.map((t) => `
  <button class="tbtn ${t === 'home' ? 'mid' : ''}" data-tab="${t}" aria-label="${TAB_LABEL[t]}">
    ${t === 'home' ? '<span class="ring"></span>' : ''}<span class="plate-bg"></span>
    ${icon(TAB_ICON[t])}<span class="lb">${TAB_LABEL[t]}</span>
    ${t === 'rewards' ? '<span class="badge" data-badge="rewards">2</span>' : ''}${t === 'friends' ? '<span class="badge" data-badge="friends">2</span>' : ''}
  </button>`).join('');
tabbar.addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab]');
  if (!b) return;
  if (app.current === b.dataset.tab) { fx.bump(b.querySelector('.ic'), 1.2); const pg = pages[b.dataset.tab]; pg?.el.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  app.go(b.dataset.tab);
});
let tabShown = true, booted = false;
function setTabs(mode, tab) {
  tabbar.querySelectorAll('.tbtn').forEach((b) => b.classList.toggle('is-on', b.dataset.tab === tab));
  const want = mode === 'full';
  if (want === tabShown) return;
  tabShown = want;
  const r = fx.reduced() || !booted; // the first page: no slide, just the right state
  tabbar.getAnimations().forEach((a) => a.cancel());
  if (want) {
    tabbar.style.visibility = '';
    if (!r) tabbar.animate([{ transform: 'translateY(105%)' }, { transform: 'none' }], { duration: 480, easing: fx.EASE.out });
  } else if (r) tabbar.style.visibility = 'hidden';
  else tabbar.animate([{ transform: 'none' }, { transform: 'translateY(105%)' }], { duration: 300, easing: fx.EASE.in, fill: 'forwards' })
    .finished.then(() => { if (!tabShown) tabbar.style.visibility = 'hidden'; }, () => {});
}

// ---------- screens ----------
const pages = {}; // id -> { def, el, ctrl }
const cssDone = new Set();
function loadCss(id) {
  if (cssDone.has(id)) return Promise.resolve();
  cssDone.add(id);
  return new Promise((res) => {
    const l = document.createElement('link');
    l.rel = 'stylesheet'; l.href = `screens/${id}.css`;
    l.onload = l.onerror = () => res();
    document.head.appendChild(l);
  });
}
function placeholder(id) {
  const lane = OWNER[id] || 'shell';
  return {
    id, title: id[0].toUpperCase() + id.slice(1), tab: TABS.includes(id) ? id : null, bar: TABS.includes(id) ? 'full' : 'back',
    mount(el) {
      el.innerHTML = `<div class="ph">${icon(TAB_ICON[id] || 'ball')}<h2 class="h1 stroke">${this.title}</h2><p>This page is being built by the ${lane} lane.</p>
        <button class="btn btn-sun" data-go="home">Back home</button></div>`;
      return { enter() { fx.stagger(el.querySelector('.ph'), { from: 'pop', step: 60 }); }, leave() {} };
    },
  };
}
async function load(id) {
  if (pages[id]) return pages[id];
  let def;
  try {
    def = (await import(`./screens/${id}.js`)).default;
    await loadCss(id);
  } catch (err) {
    if (!(err instanceof TypeError) && !String(err).includes('Failed to fetch')) console.warn(`screen ${id}:`, err);
    def = placeholder(id);
  }
  if (!pages[id]) {
    const el = document.createElement('section');
    el.className = `screen s-${id} bar-${def.bar || 'full'} is-hidden`;
    el.dataset.screen = id;
    screensEl.appendChild(el);
    let ctrl = {};
    try { ctrl = def.mount(el, app) || {}; } catch (err) { console.error(`screen ${id} mount:`, err); }
    pages[id] = { def, el, ctrl };
  }
  return pages[id];
}

// ---------- the router ----------
let stack = [];
let busy = Promise.resolve();
const tabIndex = (id) => TABS.indexOf(id);

function kindOf(from, to, opts) {
  if (!from) return 'none';
  if (to.def.bar === 'none') return from.def.bar === 'none' ? 'swap' : 'rise';
  if (from.def.bar === 'none') return 'settle';
  if (opts.back) return 'pop';
  const a = tabIndex(from.def.id), b = tabIndex(to.def.id);
  if (a >= 0 && b >= 0) return b > a ? 'slide-l' : 'slide-r';
  return 'push';
}

function animatePages(kind, out, inn) {
  const r = fx.reduced();
  const o = { duration: DUR, easing: fx.EASE.out, fill: 'both' };
  if (r || kind === 'none') return [];
  const A = (el, f, opt = o) => el.animate(f, opt).finished.catch(() => {});
  switch (kind) {
    case 'slide-l': case 'slide-r': {
      const d = kind === 'slide-l' ? 1 : -1;
      return [A(inn, [{ transform: `translateX(${d * 100}%)` }, { transform: 'none' }]),
        A(out, [{ transform: 'none' }, { transform: `translateX(${-d * 100}%)` }])];
    }
    case 'push':
      return [A(inn, [{ transform: 'translateX(100%)', boxShadow: '-20px 0 40px rgba(6,12,34,.0)' }, { transform: 'none', boxShadow: '-20px 0 40px rgba(6,12,34,.45)' }]),
        A(out, [{ transform: 'none', opacity: 1 }, { transform: 'translateX(-28%)', opacity: 0.5 }])];
    case 'pop':
      return [A(inn, [{ transform: 'translateX(-28%)', opacity: 0.5 }, { transform: 'none', opacity: 1 }]),
        A(out, [{ transform: 'none' }, { transform: 'translateX(100%)' }], { ...o, duration: DUR - 60 })];
    case 'rise': // into a moment: the old page falls back, the new one zooms in through it
      return [A(inn, [{ transform: 'scale(1.18)', opacity: 0 }, { transform: 'none', opacity: 1 }], { ...o, duration: 560 }),
        A(out, [{ transform: 'none', opacity: 1 }, { transform: 'scale(.86)', opacity: 0 }], { ...o, duration: 420 })];
    case 'swap': // between two moments: a quick white-out cut
      return [A(inn, [{ transform: 'translateY(40px) scale(.96)', opacity: 0 }, { transform: 'none', opacity: 1 }], { ...o, duration: 520, delay: 120 }),
        A(out, [{ transform: 'none', opacity: 1 }, { transform: 'translateY(-30px) scale(1.04)', opacity: 0 }], { ...o, duration: 320, easing: fx.EASE.in })];
    case 'settle': // out of a moment: it lifts away, home settles in under it
      return [A(inn, [{ transform: 'scale(.92)', opacity: 0 }, { transform: 'none', opacity: 1 }], { ...o, duration: 520, delay: 80 }),
        A(out, [{ transform: 'none', opacity: 1 }, { transform: 'scale(1.08)', opacity: 0 }], { ...o, duration: 360, easing: fx.EASE.in })];
  }
  return [];
}

function writeHash(id, params) {
  const q = params && Object.keys(params).length ? '?' + new URLSearchParams(params).toString() : '';
  const hash = `#/${id}${q}`;
  lastHash = hash;
  if (location.hash !== hash) { try { history.replaceState(null, '', hash); } catch { /* a sandboxed frame may refuse; the page still works */ } }
}

async function show(id, params = {}, opts = {}) {
  if (!IDS.includes(id)) id = 'home';
  const to = await load(id);
  const from = app.current ? pages[app.current] : null;
  if (from === to) { // same page, new params (e.g. #/character?id=a -> ?id=b): enter again
    app.params = params; writeHash(id, params);
    try { to.ctrl.enter?.(params); } catch (err) { console.error(`screen ${id} enter:`, err); }
    return;
  }
  const kind = kindOf(from, to, opts);
  // the stack: tab pages are roots; deeper pages push; moments replace each other
  if (opts.back) {/* already popped */}
  else if (tabIndex(id) >= 0) stack = [id];
  else if (opts.replace || (from && from.def.bar === 'none' && to.def.bar === 'none')) stack[stack.length - 1] = id;
  else stack.push(id);
  if (!stack.length) stack = [id];

  app.current = id; app.params = params;
  writeHash(id, params);
  setBar(to.def.bar || 'full', to.def.title);
  setTabs(to.def.bar || 'full', to.def.tab);
  to.el.classList.remove('is-hidden');
  to.el.style.zIndex = kind === 'pop' || kind === 'settle' ? 1 : 2;
  if (from) from.el.style.zIndex = kind === 'pop' || kind === 'settle' ? 2 : 1;
  if (!opts.keepScroll && !opts.back) to.el.scrollTop = 0;
  try { to.ctrl.enter?.(params); } catch (err) { console.error(`screen ${id} enter:`, err); }
  listeners.go.forEach((fn) => fn(id, params));
  booted = true;
  const moves = from ? animatePages(kind, from.el, to.el) : [];
  await Promise.all(moves);
  if (from && app.current !== from.def.id) {
    from.el.classList.add('is-hidden');
    from.el.getAnimations().forEach((a) => a.cancel());
    try { from.ctrl.leave?.(); } catch (err) { console.error(`screen ${from.def.id} leave:`, err); }
  }
  to.el.getAnimations().forEach((a) => a.cancel());
  to.el.style.zIndex = '';
}

app.go = (id, params = {}, opts = {}) => (busy = busy.then(() => show(id, params, opts)));
app.back = () => (busy = busy.then(() => {
  if (stack.length <= 1) return show('home', {}, { back: true });
  stack.pop();
  return show(stack[stack.length - 1], {}, { back: true, keepScroll: true });
}));

// deep links: #/<id> or #/<id>?a=1
function fromHash() {
  const m = location.hash.match(/^#\/([a-z]+)(?:\?(.*))?$/);
  if (!m) return { id: 'home', params: {} };
  return { id: m[1], params: Object.fromEntries(new URLSearchParams(m[2] || '')) };
}
let lastHash = '';
addEventListener('hashchange', () => {
  if (location.hash === lastHash) return; // our own write
  const { id, params } = fromHash();
  app.go(id, params);
});

// first page: a deep link to a deeper page still has home under it, so Back works
(async () => {
  const { id, params } = fromHash();
  if (IDS.includes(id) && tabIndex(id) < 0 && id !== 'home') { stack = ['home']; }
  await app.go(IDS.includes(id) ? id : 'home', params);
  document.documentElement.classList.add('ready');
  // warm the rest so first visits are instant
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 400));
  idle(() => IDS.forEach((x) => { if (!pages[x]) import(`./screens/${x}.js`).catch(() => {}); }));
})();

export default app;
