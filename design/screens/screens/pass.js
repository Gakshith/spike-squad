// Season pass: a road of 30 steps. Free row on the left, paid row on the right, you on the line between.
// Prizes you have reached glow and burst open when you take them. The paid row is visible and honest:
// buy any day and every paid prize you already reached opens at once.
import { ICON, h, fmt, kitCss, enter, ticker, seasonOf, makeTiers, prizeArt, prizeLabel, full, bust, CHARS, sheet, sparks, confetti } from './_season.js';

kitCss();

const ROW = 104;            // px per step on the road
const DAY = 864e5;

export default {
  id: 'pass', title: 'Pass', tab: null, bar: 'back',
  mount(el, app) {
    const S = seasonOf(app);
    const tiers = makeTiers(S.step);
    let owned = S.owned;
    const endsAt = Date.now() + S.daysLeft * DAY - 5 * 36e5;
    const me = app.state.player?.avatar || 'ember';
    const final = tiers[tiers.length - 1];

    const cell = (t, side) => {
      const p = side === 'free' ? t.free : t.paid;
      return `<button class="cell ${side} press" data-n="${t.n}" data-side="${side}" aria-label="Step ${t.n} ${side} prize: ${prizeLabel(p)}">
        <span class="glow"><span class="ss-rays"></span></span>
        <span class="art">${prizeArt(p, 'm')}</span>
        <span class="lbl">${p.kind === 'coins' || p.kind === 'diamonds' ? `<b class="num">${fmt(p.amount)}</b>` : `<b>${prizeLabel(p)}</b>`}</span>
        <span class="state"></span>
      </button>`;
    };

    el.innerHTML = `
      <div class="head card" data-in>
        <div class="hd-top">
          <span class="pass-ic">${ICON.pass()}</span>
          <div class="hd-t"><b class="h3">${S.name}</b><span class="muted">${ICON.clock()}<b class="num" data-until="${endsAt}"></b> left</span></div>
          <button class="btn btn-sun btn-sm buy breathe">Buy pass</button>
        </div>
        <div class="hd-prog">
          <span class="stepnum"><small>Step</small><b class="num">${S.step}</b></span>
          <div class="prog prog-sun on-light" style="--p:${S.stars / S.per}"><i></i><span>${ICON.star()} ${S.stars} / ${S.per}</span></div>
          <span class="stepnum next"><b class="num">${S.step + 1}</b></span>
        </div>
      </div>

      <button class="late card press" data-in>
        <span class="late-art">${tiers.slice(0, 3).map((t) => prizeArt(t.paid, 's')).join('')}</span>
        <span class="late-t"><b><span class="w-n">${S.step}</span> paid prizes are waiting</b><span>Buy any day: every paid prize you reached opens at once.</span></span>
        <span class="late-go">${ICON.arrow()}</span>
      </button>

      <div class="cols" data-in><span class="c-free">Free</span><span class="c-mid"></span><span class="c-paid">${ICON.crown()}Squad Pass</span></div>

      <div class="road" style="--rows:${tiers.length - 1};--row:${ROW}px">
        <div class="track"><i class="fill"></i></div>
        ${tiers.slice(0, -1).map((t) => `
          <div class="step-row" data-row="${t.n}">
            ${cell(t, 'free')}
            <span class="node"><b class="num">${t.n}</b></span>
            ${cell(t, 'paid')}
          </div>`).join('')}
        <div class="you" aria-hidden="true"><b>You</b><span class="portrait round s" style="--accent:${CHARS[me]?.color || '#2f6fe0'}"><img src="${bust(me)}" alt=""></span></div>
      </div>

      <section class="final card" data-row="30">
        <span class="final-rays"></span>
        <img src="${full(final.paid.char)}" alt="" draggable="false">
        <div class="final-t">
          <span class="tag tag-sun">Step 30</span>
          <b class="h2">${final.paid.name}</b>
          <span class="muted">The season's outfit, at the end of the paid road. Free road ends with ${fmt(final.free.amount)} coins.</span>
        </div>
        <span class="final-lock">${ICON.lock()}</span>
      </section>
      <p class="fine">Looks, coins and diamonds only. Nothing on the road makes anyone stronger.</p>
      <div class="dock"><button class="btn btn-green btn-lg collect-all" hidden>Take all <span class="badge ca-n">0</span></button></div>`;

    const road = el.querySelector('.road');
    const tick = ticker(el);
    const byKey = (n, side) => el.querySelector(`.cell[data-n="${n}"][data-side="${side}"]`);
    const tierOf = (n) => tiers[n - 1];
    const topOf = (node) => node.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;

    /* ---------- state of every cell ---------- */
    function stateOf(t, side) {
      const reached = t.n <= S.step;
      if (side === 'free') return !reached ? 'ahead' : t.gotFree ? 'got' : 'ready';
      if (!owned) return reached ? 'waiting' : 'locked';
      return !reached ? 'ahead' : t.gotPaid ? 'got' : 'ready';
    }
    function paint() {
      let ready = 0;
      tiers.slice(0, -1).forEach((t) => ['free', 'paid'].forEach((side) => {
        const c = byKey(t.n, side), st = stateOf(t, side);
        c.dataset.st = st;
        if (st === 'ready') ready++;
        c.querySelector('.state').innerHTML = st === 'got' ? ICON.check() : st === 'waiting' || st === 'locked' ? ICON.lock() : st === 'ready' ? '<span class="tag tag-sun">Take</span>' : '';
      }));
      el.querySelectorAll('.step-row').forEach((r) => r.classList.toggle('reached', +r.dataset.row <= S.step));
      el.classList.toggle('owned', owned);
      el.querySelector('.buy').hidden = owned;
      el.querySelector('.late').hidden = owned;
      const ca = el.querySelector('.collect-all');
      ca.hidden = ready < 2;
      ca.querySelector('.ca-n').textContent = ready;
      ca.classList.toggle('btn-sun', owned); ca.classList.toggle('btn-green', !owned); ca.classList.toggle('breathe', owned);
      el.querySelector('.final').classList.toggle('open', owned);
      return ready;
    }
    paint();

    /* the line: filled up to your step, plus the part of the next step your stars cover */
    function placeYou(animate) {
      const y = (S.step - 1 + S.stars / S.per) * ROW + ROW / 2;
      road.style.setProperty('--y', `${y}px`);
      if (animate) { road.classList.remove('grow'); void road.offsetWidth; road.classList.add('grow'); }
    }

    /* ---------- taking a prize: it swells, bursts open and flies ---------- */
    function take(n, side, quiet) {
      const t = tierOf(n), c = byKey(n, side);
      if (stateOf(t, side) !== 'ready') return false;
      if (side === 'free') t.gotFree = true; else t.gotPaid = true;
      const p = side === 'free' ? t.free : t.paid;
      c.classList.add('opening');
      setTimeout(() => {
        const art = c.querySelector('.art');
        app.fx?.burst?.(art, { color: side === 'paid' ? '#ffcf33' : '#3fc4ff', n: 12 });
        if (p.kind === 'coins' || p.kind === 'diamonds') app.fx.fly(art, p.kind, p.amount);
        else if (p.kind === 'bag') app.fx.fly(art, 'coins', 120);
        else if (!quiet) app.toast(`${prizeLabel(p)} is in your locker`, { icon: 'check' });
        c.classList.remove('opening');
        c.classList.add('taken');
        paint();
        setTimeout(() => c.classList.remove('taken'), 700);
      }, 260);
      return true;
    }

    /* ---------- buying the pass ---------- */
    function buySheet() {
      const waiting = tiers.filter((t) => t.n <= S.step).map((t) => t.paid);
      const node = h(`<div class="ss-sheet pass-sheet">
        <div class="art"><span class="ps-glow"><span class="ss-rays"></span></span><img src="${full('ember')}" alt=""><span class="ps-ic">${ICON.pass()}</span></div>
        <h3 class="h2">Squad Pass</h3>
        <p class="lead">The paid row for ${S.name}. Looks, coins and diamonds.</p>
        <div class="ps-wait"><b>${waiting.length} prizes open the moment you buy</b><span class="ps-row">${waiting.slice(0, 7).map((p) => prizeArt(p, 's')).join('')}${waiting.length > 7 ? `<i>+${waiting.length - 7}</i>` : ''}</span></div>
        <div class="row2"><button class="btn" data-no>Not now</button><button class="btn btn-sun btn-lg" data-yes>Buy ${S.price}</button></div>
        <p class="fine">Design prototype: nothing is charged.</p>
      </div>`);
      const s = sheet(app, el, node);
      node.querySelector('[data-no]').addEventListener('click', () => s.close());
      node.querySelector('[data-yes]').addEventListener('click', () => { s.close(); setTimeout(unlock, 320); });
    }
    function unlock() {
      owned = true;
      app.set?.({ season: { ...app.state.season, premium: true } });
      const first = byKey(1, 'paid');
      el.scrollTo({ top: Math.max(0, topOf(first) - 240), behavior: 'smooth' });
      confetti(document.getElementById('phone') || el, 80);
      app.toast('Squad Pass unlocked', { icon: 'crown' });
      // the locks fly off one by one down the road
      tiers.filter((t) => t.n <= S.step).forEach((t, i) => setTimeout(() => {
        const c = byKey(t.n, 'paid');
        const lock = c.querySelector('.state .ic');
        if (lock) { lock.classList.add('fly-off'); }
        setTimeout(() => { app.fx?.burst?.(c, { n: 10, color: '#ffcf33' }); c.dataset.st = 'ready'; }, 220);
        if (i === S.step - 1) setTimeout(paint, 420);
      }, 500 + i * 140));
    }
    function collectAll() {
      const list = [];
      tiers.forEach((t) => ['free', 'paid'].forEach((side) => { if (t.n <= S.step && stateOf(t, side) === 'ready') list.push([t.n, side]); }));
      const firstCell = byKey(list[0][0], list[0][1]);
      el.scrollTo({ top: Math.max(0, topOf(firstCell) - 240), behavior: 'smooth' });
      let looks = 0;
      list.forEach(([n, side], i) => setTimeout(() => {
        const p = side === 'free' ? tierOf(n).free : tierOf(n).paid;
        if (!['coins', 'diamonds', 'bag'].includes(p.kind)) looks++;
        take(n, side, true);
        if (i === list.length - 1 && looks) setTimeout(() => app.toast(`${looks} new look${looks > 1 ? 's' : ''} in your locker`, { icon: 'check' }), 500);
      }, 350 + i * 170));
    }

    /* ---------- taps ---------- */
    el.addEventListener('click', (e) => {
      if (e.target.closest('.buy') || e.target.closest('.late')) return buySheet();
      if (e.target.closest('.collect-all')) return collectAll();
      if (e.target.closest('.final')) {
        app.fx?.shake?.(el.querySelector('.final img'));
        return app.toast(owned ? `Reach step 30 for ${final.paid.name}` : `${final.paid.name} is on the Squad Pass road`, { icon: 'star' });
      }
      const c = e.target.closest('.cell');
      if (!c) return;
      const n = +c.dataset.n, side = c.dataset.side, t = tierOf(n), st = stateOf(t, side);
      if (st === 'ready') return take(n, side);
      if (st === 'got') return app.toast('Already yours', { icon: 'check' });
      if (st === 'waiting') { app.fx?.shake?.(c); return buySheet(); }
      if (st === 'locked') { app.fx?.shake?.(c); return app.toast(`Step ${n} of the Squad Pass`, { icon: 'lock' }); }
      app.fx?.shake?.(c);
      const need = (n - S.step - 1) * S.per + (S.per - S.stars);
      app.toast(`${fmt(need)} more stars to step ${n}`, { icon: 'star' });
    });

    return {
      // params.step opens the road on that step; default: your place
      enter(params = {}) {
        enter(el); tick.start(); placeYou(true);
        const at = Math.min(29, Math.max(1, Number(params.step) || S.step));
        const row = el.querySelector(`.step-row[data-row="${Math.max(1, at - 1)}"]`);
        requestAnimationFrame(() => el.scrollTo({ top: Math.max(0, topOf(row) - 300) }));
      },
      leave() { tick.stop(); },
    };
  },
};
