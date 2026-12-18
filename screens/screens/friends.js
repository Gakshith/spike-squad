// Friends: who is around right now, what they are doing, and one tap to play them.
// Reads app.state.friends / requests / friendCode / player. Extra mock fields it needs (what an online friend is
// doing, the live score of a friend's match, recent opponents) live in EXTRA below until data.js carries them.
import { leagueOf, charById, art, fmt } from '../data.js';
import { icon } from '../icons.js';

const EXTRA = {
  where: { f1: 'In the lobby', f3: 'Picking a team', f8: 'Training with a bot' },
  live: { f2: { score: [4, 3], vs: 'KaiWaves', vsChar: 'ember' }, f5: { score: [2, 5], vs: 'net_ninja', vsChar: 'mirage' } },
  recent: [
    { id: 'x1', name: 'KaiWaves', trophies: 1262, avatar: 'ember', res: 'Won 7–5' },
    { id: 'x2', name: 'net_ninja', trophies: 1219, avatar: 'mirage', res: 'Lost 4–7' },
  ],
  gift: 50,
};
const SAY = ['gg!', 'one more?', 'ready!', 'nice spike', 'hi!', 'rematch?'];

export const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };

// A friend's picture: their favourite character, round, with the status dot.
export function pic(f, size = 52, status = f.status) {
  const c = charById(f.avatar) || charById('ember');
  return `<span class="sf-pic st-${status || 'none'}" style="--size:${size}px">
    <span class="sf-disc" style="--accent:${c.accent}"></span><span class="sf-head-pop"><img src="${art.bust(c.id)}" alt="" draggable="false"></span>
    ${status ? `<i class="dot ${status}"></i>` : ''}</span>`;
}
export function league(trophies, withName = false) {
  const l = leagueOf(trophies);
  return `<span class="league lg-${l.id}">${icon('shield')}${withName ? `<span>${l.name}</span>` : ''}</span>`;
}

export default {
  id: 'friends',
  title: 'Friends',
  tab: 'friends',
  bar: 'full',
  mount(root, app) {
    const S = app.state;
    const live = structuredClone(EXTRA.live);
    let giftReady = true;
    const timers = new Set();
    const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); return t; };
    let ticker = 0, chatter = 0, clock = 0;

    root.innerHTML = `
      <header class="sf-head">
        <div>
          <h1 class="h1 stroke">Friends</h1>
          <p class="sf-online"><i class="dot online"></i><b data-online></b> online now</p>
        </div>
        <div class="sf-head-btns">
          <button class="btn btn-dark btn-icon sf-hb" data-go="leaderboard" data-params='{"tab":"friends"}' aria-label="Friends leaderboard">${icon('trophy')}</button>
          <button class="btn btn-green btn-icon sf-hb" data-act="add" aria-label="Add a friend">${icon('plus')}</button>
        </div>
      </header>

      <section class="card sf-gift" data-gift>
        <div class="sf-box" aria-hidden="true"><span class="sf-rays"></span><span class="sf-lid"></span><span class="sf-body"></span><span class="sf-bow"></span></div>
        <div class="sf-gift-txt">
          <h2 class="h3">Squad gift</h2>
          <p class="muted" data-gift-sub>Your squad chipped in today</p>
        </div>
        <button class="btn btn-sun btn-sm breathe sf-gift-btn" data-act="gift">${icon('coin')}<span class="num">+${EXTRA.gift}</span></button>
      </section>

      <section class="card-dark sf-code">
        <div class="sf-code-l">
          <p class="eyebrow on-dark">Your friend code</p>
          <button class="sf-code-chip press" data-act="copy" aria-label="Copy your friend code">
            <b class="num" data-code></b><span class="sf-code-ic">${icon('copy')}</span><span class="sf-stamp">Copied!</span>
          </button>
        </div>
        <button class="btn btn-blue btn-sm" data-act="link">${icon('link')}<span>Invite</span></button>
      </section>

      <section data-req-sec>
        <div class="section-title"><h2 class="h2">Requests <span class="badge" data-req-n></span></h2></div>
        <ul class="list" data-req></ul>
      </section>

      <section>
        <div class="section-title"><h2 class="h2">Your squad</h2><span class="sf-legend"><i class="dot online"></i>Online<i class="dot match"></i>Playing</span></div>
        <ul class="list" data-fr></ul>
      </section>

      <p class="sf-foot">Friend matches are just for fun: no trophies won or lost.</p>`;

    const $ = (s) => root.querySelector(s);
    const ORDER = { online: 0, match: 1, offline: 2 };
    const find = (id) => S.friends.find((f) => f.id === id);

    function sub(f) {
      if (f.status === 'online') return `<span class="sf-on">${EXTRA.where[f.id] || 'Online'}</span>`;
      if (f.status === 'match') {
        const m = live[f.id] || { score: [0, 0], vs: 'someone' };
        return `<span class="sf-live-line"><span class="tag tag-coral sf-live">Live</span><b class="num" data-score>${m.score[0]}–${m.score[1]}</b><span class="sf-vs">vs ${m.vs}</span></span>`;
      }
      return `<span>Seen ${f.seen}</span>`;
    }
    function h2h(f) {
      const { w, l } = f.record || { w: 0, l: 0 };
      if (!(w + l)) return '<span class="sf-h2h is-new">New</span>';
      return `<span class="sf-h2h ${w > l ? 'is-up' : w < l ? 'is-down' : ''}" aria-label="You ${w}, ${f.name} ${l}"><b>${w}</b>–<b>${l}</b></span>`;
    }
    function action(f) {
      if (f.status === 'online') return `<button class="btn btn-green btn-sm sf-act" data-act="challenge">${icon('swords')}<span>Play</span></button>`;
      if (f.status === 'match') return `<button class="btn btn-blue btn-sm sf-act" data-act="watch">${icon('eye')}<span>Watch</span></button>`;
      return `<button class="btn btn-sm btn-icon sf-act" data-act="open" aria-label="Open ${f.name}">${icon('chevron')}</button>`;
    }
    function row(f, i) {
      return el(`<li class="row sf-row is-${f.status}" data-id="${f.id}" style="--i:${i}">
        <button class="sf-hit press" data-act="open" aria-label="Open ${f.name}"></button>
        ${pic(f)}
        <span class="sf-txt">
          <span class="sf-nm"><span class="name">${f.name}</span>${f.rival ? '<span class="tag tag-coral sf-riv">Rival</span>' : ''}</span>
          <span class="meta">${league(f.trophies)}<b class="num">${fmt(f.trophies)}</b>${h2h(f)}</span>
          <span class="meta sf-sub">${sub(f)}</span>
        </span>
        ${action(f)}
        <span class="sf-bubble" aria-hidden="true"></span>
      </li>`);
    }
    function reqRow(r, i) {
      return el(`<li class="row sf-row sf-req" data-id="${r.id}" style="--i:${i}">
        ${pic(r, 52, null)}
        <span class="sf-txt">
          <span class="name">${r.name}</span>
          <span class="meta">${league(r.trophies)}<b class="num">${fmt(r.trophies)}</b><span class="sf-dotsep"></span><span>${r.from || 'Wants to join your squad'}</span></span>
        </span>
        <span class="sf-req-btns">
          <button class="btn btn-sm btn-icon" data-act="decline" aria-label="Decline ${r.name}">${icon('close')}</button>
          <button class="btn btn-green btn-sm btn-icon" data-act="accept" aria-label="Accept ${r.name}">${icon('check')}</button>
        </span>
      </li>`);
    }

    function render() {
      const list = [...S.friends].sort((a, b) => ORDER[a.status] - ORDER[b.status] || b.trophies - a.trophies);
      const fr = $('[data-fr]'); fr.replaceChildren(...list.map((f, i) => row(f, i + 2)));
      const rq = $('[data-req]'); rq.replaceChildren(...S.requests.map((r, i) => reqRow(r, i + 1)));
      $('[data-req-sec]').hidden = !S.requests.length;
      $('[data-req-n]').textContent = S.requests.length;
      $('[data-online]').textContent = S.friends.filter((f) => f.status === 'online').length;
      $('[data-code]').textContent = S.friendCode;
    }

    function paintGift() {
      const g = $('[data-gift]'), btn = $('.sf-gift-btn');
      g.classList.toggle('is-done', !giftReady);
      if (giftReady) return;
      btn.disabled = true; btn.classList.remove('breathe'); btn.innerHTML = `${icon('check')}<span>Got it</span>`;
      const end = new Date(); end.setHours(24, 0, 0, 0);
      const tick = () => {
        const s = Math.max(0, Math.round((end - Date.now()) / 1000));
        const t = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((v) => String(v).padStart(2, '0')).join(':');
        $('[data-gift-sub]').innerHTML = `Next gift in <b class="num">${t}</b>`;
      };
      tick(); clearInterval(clock); clock = setInterval(tick, 1000);
    }

    // ---------- taps ----------
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
      const li = b.closest('.sf-row'); const f = li && find(li.dataset.id);
      ({
        gift: () => claimGift(),
        copy: () => copyCode(b),
        link: () => copyLink(),
        add: () => addSheet(),
        accept: () => accept(li),
        decline: () => decline(li),
        challenge: () => challenge(f, b, li),
        watch: () => watch(f),
        open: () => (f ? friendSheet(f) : null),
      })[b.dataset.act]?.();
    });

    function claimGift() {
      if (!giftReady) return;
      giftReady = false;
      const g = $('[data-gift]'), box = g.querySelector('.sf-box');
      g.classList.add('is-open');
      app.fx.burst(box, { color: '#ffcf33', n: 16 });
      later(() => app.fx.fly(box, 'coins', EXTRA.gift), 220);
      later(() => { g.classList.remove('is-open'); paintGift(); }, 1250);
    }

    const copy = async (t) => { try { await navigator.clipboard?.writeText(t); } catch { /* the prototype may not have clipboard rights */ } };
    function copyCode(chip) {
      copy(S.friendCode);
      chip.classList.remove('is-copied'); void chip.offsetWidth; chip.classList.add('is-copied');
      chip.querySelector('.sf-code-ic').innerHTML = icon('check');
      later(() => { chip.classList.remove('is-copied'); chip.querySelector('.sf-code-ic').innerHTML = icon('copy'); }, 1600);
    }
    function copyLink() {
      copy(`https://spikesquad.example/add/${S.friendCode}`);
      app.toast('Invite link copied. Send it to a friend', { icon: 'link' });
    }

    function accept(li) {
      const r = S.requests.find((x) => x.id === li.dataset.id);
      li.classList.add('is-yes');
      app.fx.burst(li.querySelector('[data-act="accept"]'), { color: '#1fb455', n: 12 });
      later(() => li.classList.add('is-gone'), 380);
      later(() => {
        app.set({ requests: S.requests.filter((x) => x !== r), friends: [...S.friends, { ...r, status: 'online', record: { w: 0, l: 0 }, seen: 'now' }] });
        EXTRA.where[r.id] = 'Just joined your squad';
        render();
        const n = root.querySelector(`.sf-row[data-id="${r.id}"]`);
        n?.classList.add('is-new');
        n?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        later(() => bubble(n, 'hi!'), 700);
      }, 720);
    }
    function decline(li) {
      li.classList.add('is-gone');
      later(() => { app.set({ requests: S.requests.filter((x) => x.id !== li.dataset.id) }); render(); }, 340);
    }

    function challenge(f, btn, li) {
      btn.disabled = true; btn.classList.add('is-wait');
      btn.innerHTML = '<span class="sf-spin"></span><span>Sent</span>';
      li.classList.add('is-calling');
      later(() => {
        btn.classList.remove('is-wait'); btn.classList.add('is-ok');
        btn.innerHTML = `${icon('check')}<span>Ready</span>`;
        bubble(li, 'let’s go!');
        app.fx.burst(btn, { color: '#1fb455', n: 10, spread: 50 });
      }, 1500);
      later(() => app.go('matchfound', { mode: 'friend', friend: f.id }), 2400);
    }

    // ---------- watch a friend's live match ----------
    function watch(f) {
      const m = live[f.id] || { score: [0, 0], vs: 'someone', vsChar: 'ember' };
      let [a, b] = m.score;
      const me = charById(f.avatar), them = charById(m.vsChar);
      const n = el(`<div class="sf-sheet sf-watch">
        <p class="sf-watch-tag"><span class="tag tag-coral sf-live">Live</span><span class="eyebrow">Watching live · first to 7</span></p>
        <div class="sf-ws">
          <div class="sf-ws-side">${pic(f, 48, null)}<span class="name">${f.name}</span></div>
          <div class="sf-ws-mid"><b class="num t-blue" data-a>${a}</b><i>–</i><b class="num t-coral" data-b>${b}</b></div>
          <div class="sf-ws-side is-r">${pic({ avatar: m.vsChar }, 48, null)}<span class="name">${m.vs}</span></div>
        </div>
        <div class="sf-court" aria-hidden="true">
          <span class="sf-sky"></span><span class="sf-sand"></span><span class="sf-net"></span>
          <img class="sf-cp sf-cp-a" src="${art.full(me.id)}" alt=""><img class="sf-cp sf-cp-b" src="${art.full(them.id)}" alt="">
          <span class="sf-ballpath"><span class="sf-ball"></span></span>
        </div>
        <p class="muted sf-watch-note">Cheers show up on their screen.</p>
        <div class="sf-sheet-btns">
          <button class="btn" data-x="close">Leave</button>
          <button class="btn btn-blue sf-cheer-btn" data-x="cheer">${icon('fire')}<span>Cheer ${f.name}</span></button>
        </div>
      </div>`);
      const sh = app.sheet(n, { onClose: () => clearInterval(iv) });
      const iv = setInterval(() => {
        if (a >= 7 || b >= 7) return;
        const you = Math.random() < 0.56;
        if (you) a++; else b++;
        const t = n.querySelector(you ? '[data-a]' : '[data-b]');
        t.textContent = you ? a : b; app.fx.bump(t, 1.5);
        n.querySelector('.sf-court').classList.toggle('is-left', !you);
        if (a >= 7 || b >= 7) {
          const win = a > b;
          n.querySelector('.sf-watch-note').textContent = `${win ? f.name : m.vs} wins ${Math.max(a, b)}–${Math.min(a, b)}!`;
          if (win) app.fx.burst(n.querySelector('[data-a]'), { color: '#2f6fe0' });
        }
      }, 2200);
      n.addEventListener('click', (e) => {
        const x = e.target.closest('[data-x]'); if (!x) return;
        if (x.dataset.x === 'close') return sh.close();
        app.fx.word(x, ['Go!', 'Nice!', 'Yes!', 'Spike it!'][Math.floor(Math.random() * 4)], { color: '#ffcf33', size: 24, rise: 70 });
        app.fx.burst(x, { color: '#ff7a1a', n: 8, ring: false, spread: 46 });
      });
    }

    // ---------- a friend, up close ----------
    function friendSheet(f) {
      const c = charById(f.avatar);
      const { w, l } = f.record || { w: 0, l: 0 };
      const total = w + l, pct = total ? (w / total) * 100 : 50;
      const lg = leagueOf(f.trophies);
      const form = Array.from({ length: Math.min(5, total) }, (_, i) => ((i * 7 + w * 3) % total < w ? 'w' : 'l'));
      const short = f.name.length > 9 ? `${f.name.slice(0, 8)}…` : f.name;
      const n = el(`<div class="sf-sheet sf-card" style="--accent:${c.accent}">
        <div class="sf-card-hero">
          <span class="sf-card-rays"></span>
          <img class="sf-card-art" src="${art.full(c.id)}" alt="${c.name}">
          ${f.rival ? '<span class="tag tag-coral sf-card-riv">Your rival</span>' : ''}
        </div>
        <div class="sf-card-id">
          <h2 class="h1">${f.name}</h2>
          <p class="sf-card-meta"><span class="league lg-${lg.id}">${icon('shield')}<span>${lg.name}</span></span><span class="sf-dotsep"></span>${icon('trophy', { size: 18 })}<b class="num">${fmt(f.trophies)}</b></p>
          <p class="sf-card-st"><i class="dot ${f.status}"></i>${f.status === 'online' ? 'Online' : f.status === 'match' ? 'In a match' : `Seen ${f.seen}`}</p>
        </div>
        <div class="sf-h2h-card">
          <div class="sf-h2h-top">
            <span class="sf-h2h-who t-blue">You</span><b class="num t-blue">${w}</b>
            <span class="eyebrow">${total ? `${total} matches` : 'Not played yet'}</span>
            <b class="num t-coral">${l}</b><span class="sf-h2h-who t-coral">${short}</span>
          </div>
          <div class="sf-h2h-bar"><i style="--p:${pct}%"></i></div>
          ${form.length ? `<p class="sf-form"><span class="eyebrow">Last ${form.length}</span>${form.map((r) => `<i class="is-${r}">${r.toUpperCase()}</i>`).join('')}</p>` : ''}
        </div>
        <div class="sf-sheet-btns">
          <button class="btn" data-x="profile">${icon('user')}<span>Profile</span></button>
          ${f.status === 'online' ? `<button class="btn btn-green" data-x="play">${icon('swords')}<span>Friend match</span></button>`
            : f.status === 'match' ? `<button class="btn btn-blue" data-x="watch">${icon('eye')}<span>Watch live</span></button>`
              : `<button class="btn btn-blue" data-x="nudge">${icon('bell')}<span>Nudge to play</span></button>`}
        </div>
        ${f.status !== 'offline' ? '' : '<p class="muted sf-card-note">They get your nudge next time they open the game.</p>'}
      </div>`);
      const sh = app.sheet(n);
      n.addEventListener('click', (e) => {
        const x = e.target.closest('[data-x]'); if (!x || x.disabled) return;
        const k = x.dataset.x;
        if (k === 'profile') { sh.close(); app.go('profile', { id: f.id }); }
        if (k === 'play') { sh.close(); const li = root.querySelector(`.sf-row[data-id="${f.id}"]`); const b = li?.querySelector('[data-act="challenge"]'); if (b) challenge(f, b, li); }
        if (k === 'watch') { sh.close(); later(() => watch(f), 260); }
        if (k === 'nudge') { x.disabled = true; x.innerHTML = `${icon('check')}<span>Nudged</span>`; app.fx.burst(x, { color: '#2f6fe0', n: 10, spread: 50 }); }
      });
    }

    // ---------- add a friend: code, link, or someone you just played ----------
    function addSheet() {
      const n = el(`<div class="sf-sheet sf-add">
        <h2 class="h2">Add a friend</h2>
        <form class="sf-add-form" data-form novalidate>
          <label class="eyebrow" for="sf-code-in">Their friend code</label>
          <div class="sf-add-row">
            <input id="sf-code-in" class="num" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="SPK-XXX-XXXX">
            <button class="btn btn-green" type="submit">Add</button>
          </div>
          <p class="sf-add-msg" data-msg></p>
        </form>
        <button class="sf-add-link press" data-x="link"><span class="sf-add-ic">${icon('share')}</span><span class="sf-add-lt"><b>Share your invite link</b><small class="muted">Whoever taps it joins your squad</small></span>${icon('chevron')}</button>
        <h3 class="h3 sf-add-h">You just played</h3>
        <ul class="list">
          ${EXTRA.recent.map((r) => `<li class="sf-add-recent" data-id="${r.id}">${pic(r, 44, null)}<span class="sf-txt"><span class="name">${r.name}</span><span class="meta">${league(r.trophies)}<b class="num">${fmt(r.trophies)}</b><span class="sf-dotsep"></span>${r.res}</span></span><button class="btn btn-blue btn-sm btn-icon" data-x="req" aria-label="Send ${r.name} a request">${icon('plus')}</button></li>`).join('')}
        </ul>
      </div>`);
      app.sheet(n);
      const input = n.querySelector('input'), msg = n.querySelector('[data-msg]');
      input.addEventListener('input', () => {
        const v = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
        input.value = [v.slice(0, 3), v.slice(3, 6), v.slice(6)].filter(Boolean).join('-');
        msg.textContent = ''; msg.className = 'sf-add-msg';
      });
      n.querySelector('[data-form]').addEventListener('submit', (e) => {
        e.preventDefault();
        const v = input.value;
        if (!/^[A-Z0-9]{3}-[A-Z0-9]{3}-[A-Z0-9]{4}$/.test(v)) { msg.textContent = 'Codes look like SPK-7Q2-WAVE'; msg.className = 'sf-add-msg is-bad'; app.fx.shake(input); return; }
        if (v === S.friendCode) { msg.textContent = 'That one is yours!'; msg.className = 'sf-add-msg is-bad'; app.fx.shake(input); return; }
        msg.textContent = `Request sent to ${v}`; msg.className = 'sf-add-msg is-good'; input.value = '';
        app.fx.burst(n.querySelector('[type="submit"]'), { color: '#1fb455', n: 10, spread: 46 });
      });
      n.addEventListener('click', (e) => {
        const x = e.target.closest('[data-x]'); if (!x || x.disabled) return;
        if (x.dataset.x === 'link') copyLink();
        if (x.dataset.x === 'req') {
          x.disabled = true; x.classList.remove('btn-blue'); x.classList.add('btn-green'); x.innerHTML = icon('check');
          app.toast(`Request sent to ${x.closest('li').querySelector('.name').textContent}`);
        }
      });
    }

    // ---------- life: online friends feel present, live scores tick ----------
    function bubble(li, text) {
      const b = li?.querySelector('.sf-bubble'); if (!b) return;
      b.textContent = text; b.classList.remove('is-on'); void b.offsetWidth; b.classList.add('is-on');
    }
    function liveTick() {
      for (const [id, m] of Object.entries(live)) {
        if (Math.random() < 0.45) continue;
        if (m.score[0] >= 7 || m.score[1] >= 7) m.score = [0, 0];
        m.score[Math.random() < 0.5 ? 0 : 1]++;
        const s = root.querySelector(`.sf-row[data-id="${id}"] [data-score]`);
        if (s) { s.textContent = `${m.score[0]}–${m.score[1]}`; app.fx.bump(s, 1.45); }
      }
    }
    function chatterTick() {
      const on = [...root.querySelectorAll('.sf-row.is-online:not(.is-calling)')];
      if (on.length) bubble(on[Math.floor(Math.random() * on.length)], SAY[Math.floor(Math.random() * SAY.length)]);
    }

    render();
    return {
      enter() {
        render(); paintGift();
        root.classList.remove('is-entered'); void root.offsetWidth; root.classList.add('is-entered');
        clearInterval(ticker); clearInterval(chatter);
        ticker = setInterval(liveTick, 3000);
        later(chatterTick, 1500);
        chatter = setInterval(chatterTick, 5200);
      },
      leave() {
        clearInterval(ticker); clearInterval(chatter); clearInterval(clock);
        timers.forEach(clearTimeout); timers.clear();
      },
    };
  },
};
