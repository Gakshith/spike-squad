// Rewards: today's gift on a 7-day streak (with one free save a week), three daily tasks,
// four prize drops filled by wins (no timers: a full drop opens now), and the ways on.
import { icon } from '../icons.js';
import { ICON, h, fmt, kitCss, enter, ticker, endOfDay, prizeArt, prizeLabel, reveal, sheet, seasonOf, leagueOf, nextLeague, full } from './_season.js';

kitCss();

// The owner's three daily tasks (data.js has others; told the lead).
const TASKS = [
  { id: 't1', text: 'Win 2 matches', done: 1, of: 2, reward: { kind: 'stars', amount: 10 } },
  { id: 't2', text: 'Make 3 perfect sets', done: 3, of: 3, reward: { kind: 'stars', amount: 10 } },
  { id: 't3', text: 'Play a match with a friend', done: 0, of: 1, reward: { kind: 'coins', amount: 150 } },
];
// What a prize drop can hold. Looks and money, never power.
const DROP_POOL = [
  [{ kind: 'coins', amount: 180 }],
  [{ kind: 'coins', amount: 120 }, { kind: 'diamonds', amount: 5 }],
  [{ kind: 'coins', amount: 90 }, { kind: 'frame', name: 'Wave frame' }],
];
const DAY_ICON = { coins: 'coin', diamonds: 'gem', stars: 'star', chest: 'chest' };

export default {
  id: 'rewards', title: 'Rewards', tab: 'rewards', bar: 'full',
  mount(el, app) {
    const d = app.state.daily || {};
    const days = d.rewards || [];
    let today = d.day || 4;
    let claimed = !!d.claimedToday;
    const streak = today - 1;
    let saves = d.saves ?? 1;
    const tasks = TASKS.map((t) => ({ ...t, got: false }));
    // the four drops: two filled by today's wins, two waiting for wins
    const drops = [{ full: true, pool: 1 }, { full: true, pool: 0 }, { full: false }, { full: false }];
    let opened = 0;
    const S = seasonOf(app);
    const T = app.state.trophies ?? 1240;
    const lg = leagueOf(T), nl = nextLeague(T);

    const dayTile = (r) => {
      const big = r.day === 7;
      const p = r.kind === 'chest' ? { kind: 'chest', name: 'Big chest' } : r;
      return `<button class="day press ${big ? 'd7' : ''}" data-day="${r.day}">
        <span class="dglow"><span class="ss-rays"></span></span>
        <span class="dn">${r.day === today ? 'Today' : `Day ${r.day}`}</span>
        <span class="da">${big ? `<span class="pz pz-l">${ICON.chest()}</span>` : prizeArt(p, 's')}</span>
        <b class="dv">${r.kind === 'chest' ? 'Big chest' : fmt(r.amount)}</b>
        <span class="dok">${ICON.check()}</span>
      </button>`;
    };

    el.innerHTML = `
      <section class="daily card" data-in>
        <img class="peek" src="${full('wisp')}" alt="" draggable="false">
        <div class="card-head">
          <h2 class="h2">Daily reward</h2>
          <span class="tag tag-light">${ICON.clock()}<b class="num" data-until="${endOfDay()}"></b></span>
        </div>
        <div class="streak">
          <span class="flame">${ICON.flame()}<b class="num">${streak}</b></span>
          <span class="st-t"><b>${streak} day streak</b><span>Come back every day to keep it</span></span>
          <button class="save press" data-save aria-label="Streak save">${ICON.shield()}<b class="num">${saves}</b></button>
        </div>
        <div class="days">${days.map(dayTile).join('')}</div>
        <button class="btn btn-sun btn-lg btn-block claim breathe">Claim day ${today}</button>
      </section>

      <div class="section-title" data-in><h2 class="h2">Daily tasks</h2><span class="eyebrow on-dark">${ICON.clock()}New in <b class="num" data-until="${endOfDay()}"></b></span></div>
      <section class="tasks card" data-in>
        ${tasks.map((t, i) => `<div class="task" data-task="${i}">
          <span class="tk-art">${prizeArt(t.reward, 's')}<b>${fmt(t.reward.amount)}</b></span>
          <span class="tk-m"><b class="tk-t">${t.text}</b>
            <span class="prog prog-sm ${t.done >= t.of ? '' : 'prog-blue'} on-light" style="--p:${Math.min(1, t.done / t.of)}"><i></i></span>
            <span class="tk-n num">${Math.min(t.done, t.of)} / ${t.of}</span></span>
          <span class="tk-act">${t.done >= t.of ? '<button class="btn btn-sm btn-green take">Collect</button>' : `<button class="btn btn-xs go" data-go="play">Play</button>`}</span>
        </div>`).join('')}
      </section>

      <div class="section-title" data-in><h2 class="h2">Prize drops</h2><span class="eyebrow on-dark"><b class="num dc">${drops.filter((x) => x.full).length}</b>&nbsp;ready to open</span></div>
      <section class="drops" data-in>
        ${drops.map((x, i) => `<button class="drop press ${x.full ? 'full' : 'empty'}" data-drop="${i}">
          <span class="dr-glow"><span class="ss-rays"></span></span>
          <span class="dr-bag">${x.full ? ICON.bag(['#2f6fe0', '#e5484d', '#1fb455', '#a35cff'][i]) : icon('lock')}</span>
          <span class="dr-l">${x.full ? 'Open' : 'Win to fill'}</span>
        </button>`).join('')}
      </section>
      <p class="drops-note" data-in>Every win fills a drop, up to four a day. No waiting: a full drop opens right away.</p>

      <div class="section-title" data-in><h2 class="h2">Keep going</h2></div>
      <div class="ways">
        <button class="way card press road" data-go="trophyroad" data-in>
          <span class="w-art lg-${lg.id}" style="--lg:${lg.color}">${icon('shield', { size: 54 })}<b>${lg.name[0]}</b></span>
          <span class="w-t"><b class="h3">Trophy road</b><span class="muted">${icon('trophy')}${fmt(T)}${nl ? ` · ${nl.name} at ${fmt(nl.min)}` : ''}</span></span>
          <span class="w-go">${ICON.arrow()}</span>
        </button>
        <button class="way card press seas" data-go="season" data-in>
          <span class="w-art sun">${ICON.pass()}</span>
          <span class="w-t"><b class="h3">${S.name}</b><span class="muted">Pass step ${S.step} · ${S.daysLeft} days left</span></span>
          <span class="w-go">${ICON.arrow()}</span>
        </button>
      </div>`;

    const tick = ticker(el);
    const claimBtn = el.querySelector('.claim');

    function paintDays() {
      el.querySelectorAll('.day').forEach((b) => {
        const n = +b.dataset.day;
        b.dataset.st = n < today || (n === today && claimed) ? 'got' : n === today ? 'now' : 'ahead';
        b.querySelector('.dn').textContent = n === today && !claimed ? 'Today' : `Day ${n}`;
      });
      claimBtn.classList.toggle('btn-sun', !claimed);
      claimBtn.classList.toggle('breathe', !claimed);
      claimBtn.classList.toggle('is-off', claimed);
      claimBtn.innerHTML = claimed ? `${ICON.clock()}Next gift in&nbsp;<b class="num" data-until="${endOfDay()}"></b>` : `Claim day ${today}`;
    }
    paintDays();

    function claim() {
      if (claimed) { app.fx?.shake?.(claimBtn); return app.toast('Come back tomorrow for day ' + (today + 1), { icon: 'calendar' }); }
      const tile = el.querySelector(`.day[data-day="${today}"]`);
      const r = days[today - 1];
      claimed = true;
      tile.classList.add('popping');
      setTimeout(() => {
        app.fx?.burst?.(tile, { n: 16 });
        const kind = r.kind === 'stars' ? 'stars' : r.kind;
        if (['coins', 'diamonds', 'stars'].includes(kind)) app.fx.fly(tile.querySelector('.da'), kind, r.amount);
        tile.classList.remove('popping');
        paintDays(); tick.start();
        const f = el.querySelector('.flame');
        f.querySelector('b').textContent = streak + 1;
        el.querySelector('.st-t b').textContent = `${streak + 1} day streak`;
        f.classList.remove('lit'); void f.offsetWidth; f.classList.add('lit');
        const pk = el.querySelector('.peek'); pk.classList.remove('jump'); void pk.offsetWidth; pk.classList.add('jump');
      }, 320);
    }

    function openDrop(i, btn) {
      const x = drops[i];
      if (!x.full) { app.fx?.shake?.(btn); return app.toast('Win a match to fill this drop', { icon: 'trophy' }); }
      if (btn.classList.contains('opening')) return;
      btn.classList.add('opening');           // shake, shake, pop
      setTimeout(() => {
        app.fx?.burst?.(btn, { n: 18, color: '#ffcf33' });
        x.full = false; opened++;
        btn.classList.remove('opening', 'full'); btn.classList.add('empty', 'done');
        btn.querySelector('.dr-bag').innerHTML = ICON.check();
        btn.querySelector('.dr-l').textContent = 'Opened';
        el.querySelector('.dc').textContent = drops.filter((q) => q.full).length;
        reveal(app, el, { title: 'Prize drop!', prizes: DROP_POOL[x.pool ?? 0] });
      }, 900);
    }

    el.addEventListener('click', (e) => {
      if (e.target.closest('.claim')) return claim();
      const dy = e.target.closest('[data-day]');
      if (dy) {
        const n = +dy.dataset.day;
        if (n === today && !claimed) return claim();
        if (dy.dataset.st === 'got') return app.toast(`Day ${n}: collected`, { icon: 'check' });
        const r = days[n - 1];
        return app.toast(`Day ${n}: ${r.kind === 'chest' ? 'a big chest' : `${fmt(r.amount)} ${r.kind}`}`, { icon: DAY_ICON[r.kind] || 'gift' });
      }
      if (e.target.closest('[data-save]')) {
        const node = h(`<div class="ss-sheet rw-sheet">
          <div class="art"><span class="sv-art">${ICON.shield()}</span></div>
          <h3 class="h2">Streak save</h3>
          <p class="lead">Miss a day and a save keeps your streak alive. You get one free save every week.</p>
          <ul class="sl"><li>${ICON.shield()} ${saves} save ready this week</li><li>${ICON.calendar()} A new one every Monday</li></ul>
          <button class="btn btn-sun btn-lg btn-block" data-ok>Got it</button>
        </div>`);
        const s = sheet(app, el, node);
        node.querySelector('[data-ok]').addEventListener('click', () => s.close());
        return;
      }
      const tk = e.target.closest('.take');
      if (tk) {
        const row = tk.closest('[data-task]'), t = tasks[+row.dataset.task];
        if (t.got) return;
        t.got = true;
        app.fx?.burst?.(row.querySelector('.tk-art'), { n: 12 });
        app.fx.fly(row.querySelector('.tk-art'), t.reward.kind, t.reward.amount);
        row.classList.add('got');
        row.querySelector('.tk-act').innerHTML = `<span class="tk-done">${ICON.check()}</span>`;
        if (t.reward.kind === 'stars') setTimeout(() => app.toast(`+${t.reward.amount} stars on the season pass`, { icon: 'star' }), 900);
        return;
      }
      const dr = e.target.closest('[data-drop]');
      if (dr) return openDrop(+dr.dataset.drop, dr);
    });

    return {
      enter() {
        enter(el); tick.start();
        el.querySelectorAll('.tasks .prog').forEach((p) => { const v = p.style.getPropertyValue('--p'); p.style.setProperty('--p', 0); setTimeout(() => p.style.setProperty('--p', v), 400); });
      },
      leave() { tick.stop(); },
    };
  },
};
