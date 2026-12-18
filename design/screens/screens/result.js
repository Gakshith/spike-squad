// Result: win or loss, the score, prizes flying into the wallet, the best moment, then rematch / add friend / home.
// params: { win: 1 | 0, mode: 'trophy' | 'friend' | 'training', you, riv, rival }
import { charById, art, fmt } from '../data.js';
import { getStage } from '../game/stage.js';

const LINE = [[-1.75, 4.9], [-0.9, 5.7], [0, 6.3], [0.9, 5.7], [1.75, 4.9]];
const SHOT = { pos: [0, 2.0, 17], look: [0, 0.55, 5.6], fov: 42 };
const SHOT_IN = { pos: [0, 1.2, 12.5], look: [0, 1.3, 5.6], fov: 34 };
const MOMENTS = {
  win: [
    { who: 'mirage', text: 'Mirage split the ball on match point. They dived for the fake one.' },
    { who: 'boulder', text: 'Boulder stuffed three spikes in a row at the net.' },
    { who: 'ember', text: 'A Steam Blast combo from Glace and Ember sealed the set.' },
  ],
  loss: [
    { who: 'wisp', text: 'Wisp’s vanishing serve took the lead at 4–3. Close one.' },
    { who: 'glace', text: 'Glace froze their best spiker twice. Next time.' },
  ],
};

export default {
  id: 'result', title: 'Result', tab: null, bar: 'none',
  mount(el, app) {
    const ic = app.icon;
    el.innerHTML = `
      <div class="rs-scene" aria-hidden="true"><img class="rs-still" alt=""></div>
      <div class="rs-ui">
        <header class="rs-head">
          <p class="eyebrow on-dark rs-mode"></p>
          <div class="rs-ribbon"><h1 class="rs-title"></h1></div>
          <div class="rs-score">
            <span class="rs-side you"><b class="num rs-you">0</b><small class="rs-yname"></small></span>
            <span class="rs-dash">–</span>
            <span class="rs-side riv"><b class="num rs-riv">0</b><small class="rs-rname"></small></span>
          </div>
          <p class="rs-streak"></p>
        </header>

        <div class="rs-bottom">
          <div class="rs-moment card-dark">
            <span class="portrait s round rs-mpic"><img alt=""></span>
            <p><b>Best moment</b><span class="rs-mtext"></span></p>
          </div>
          <div class="card rs-card">
            <div class="rs-wallet">
              <span class="pill pill-sm on-light" data-k="trophies">${ic('trophy')}<span class="num"></span></span>
              <span class="pill pill-sm on-light" data-k="coins">${ic('coin')}<span class="num"></span></span>
              <span class="pill pill-sm on-light" data-k="stars">${ic('star')}<span class="num"></span></span>
            </div>
            <div class="rs-prizes"></div>
          </div>
          <div class="rs-actions">
            <button class="btn btn-dark btn-lg btn-icon rs-home" aria-label="Home">${ic('back')}</button>
            <button class="btn btn-sun btn-lg rs-again">Rematch</button>
            <button class="btn btn-blue btn-lg btn-icon rs-add" aria-label="Add as friend">${ic('person')}<span class="rs-plus">${ic('plus', { size: 14 })}</span></button>
          </div>
        </div>
      </div>`;

    const $ = (s) => el.querySelector(s);
    const stage = getStage();
    const timers = [];
    const later = (ms, fn) => timers.push(setTimeout(fn, ms));
    let params = {}, live = false, added = false;

    const wallet = { trophies: () => app.state.trophies, coins: () => app.state.coins, stars: () => app.state.season.stars };
    function paintWallet(animate) {
      for (const k of Object.keys(wallet)) {
        const n = el.querySelector(`.rs-wallet [data-k="${k}"] .num`);
        if (animate) app.fx.count(n, wallet[k](), { dur: 900 }); else { n.textContent = fmt(wallet[k]()); n.dataset.n = wallet[k](); }
      }
    }
    const off = app.on('change', () => { if (app.current === 'result') paintWallet(true); });

    $('.rs-home').addEventListener('click', () => app.go('home'));
    $('.rs-again').addEventListener('click', () => app.go('matchfound', { mode: params.mode || 'trophy' }, { replace: true }));
    $('.rs-add').addEventListener('click', (e) => {
      if (added) return app.toast('Friend request already sent');
      added = true;
      e.currentTarget.classList.add('is-sent');
      e.currentTarget.innerHTML = ic('check');
      app.fx.burst(e.currentTarget, { color: '#2f6fe0', n: 10 });
      app.toast(`Friend request sent to ${params.rival || 'your rival'}`, { icon: 'check' });
    });
    $('.rs-ribbon').addEventListener('click', () => { if (params.win && !app.fx.reduced()) { app.fx.confetti({ n: 40 }); cheerAll(); } });

    function prizesFor(p) {
      const mode = p.mode || 'trophy', win = !!p.win;
      const out = [];
      if (mode === 'trophy') out.push({ kind: 'trophies', amount: win ? 31 : -18 });
      out.push({ kind: 'coins', amount: mode === 'training' ? (win ? 10 : 5) : win ? 60 : 15 });
      out.push({ kind: 'stars', amount: win ? 4 : 1 });
      if (win && mode === 'trophy' && app.state.streak + 1 >= 3) out.push({ kind: 'coins', amount: 20, label: 'Streak bonus' });
      return out;
    }

    function cast() {
      const t = app.state.team;
      const kinds = [t.bl, t.fl, t.mid, t.fr, t.br];
      const tall = kinds.indexOf('boulder'); // the tallest stands at an outer, back spot
      if (tall > 0 && tall < 4) [kinds[tall], kinds[4]] = [kinds[4], kinds[tall]];
      return kinds.map((k, i) => ({ key: 'r' + i, kind: k, team: 'player', x: LINE[i][0], z: LINE[i][1], ry: -LINE[i][0] * 0.08, mode: 'idle' }));
    }
    function cheerAll() {
      if (!live) return;
      for (let i = 0; i < 5; i++) { stage.mode('r' + i, params.win ? 'cheer' : 'sad'); if (params.win) stage.hop('r' + i, 0.75, 480, i * 90 + Math.random() * 60); }
    }
    function startLive() {
      if (!stage.ok) { $('.rs-still').src = 'assets/home-still.jpg'; $('.rs-scene').classList.add('still'); return; }
      stage.attach($('.rs-scene'));
      stage.cast(cast());
      stage.ball.visible = false;
      stage.onFrame(null);
      stage.shot(SHOT_IN); stage.shot(SHOT, 1600);
      stage.start();
      live = true;
      $('.rs-scene').classList.add('live');
      later(450, cheerAll);
      if (params.win) { const loop = () => { cheerAll(); later(2600, loop); }; later(3000, loop); }
    }

    function paint(p) {
      const s = app.state, win = !!p.win;
      el.classList.toggle('is-win', win); el.classList.toggle('is-loss', !win);
      $('.rs-mode').textContent = p.mode === 'training' ? 'Training' : p.mode === 'friend' ? 'Friend match · no trophies' : 'Trophy match';
      $('.rs-title').textContent = win ? 'You win!' : 'So close';
      $('.rs-yname').textContent = s.player.name;
      $('.rs-rname').textContent = p.rival || s.lastMatch.rivalName;
      $('.rs-you').textContent = '0'; $('.rs-riv').textContent = '0';
      const m = (win ? MOMENTS.win : MOMENTS.loss)[Math.floor(Math.random() * (win ? 3 : 2))];
      $('.rs-mpic').style.setProperty('--accent', charById(m.who).accent);
      $('.rs-mpic img').src = art.bust(m.who);
      $('.rs-mtext').textContent = m.text;
      const pr = prizesFor(p);
      $('.rs-prizes').innerHTML = pr.map((x, i) => `
        <button class="rs-prize press ${x.amount < 0 ? 'neg' : ''}" data-i="${i}" aria-label="${x.label || x.kind}">
          <span class="rs-pic">${ic(x.kind === 'trophies' ? 'trophy' : x.kind === 'coins' ? 'coin' : 'star', { size: 40 })}</span>
          <b class="num">${x.amount > 0 ? '+' : ''}${x.amount}</b><small>${x.label || (x.kind === 'stars' ? 'Season stars' : x.kind[0].toUpperCase() + x.kind.slice(1))}</small>
        </button>`).join('');
      $('.rs-prizes').querySelectorAll('.rs-prize').forEach((b) => b.addEventListener('click', () => app.fx.burst(b.querySelector('.rs-pic'), { n: 8, color: '#ffcf33' })));
      const add = $('.rs-add');
      add.hidden = p.mode === 'training';
      added = false; add.classList.remove('is-sent');
      add.innerHTML = `${ic('person')}<span class="rs-plus">${ic('plus', { size: 14 })}</span>`;
      paintWallet(false);
      return pr;
    }

    function play(p, pr) {
      const f = app.fx, win = !!p.win, s = app.state;
      const you = Number(p.you ?? (win ? 7 : 5)), riv = Number(p.riv ?? (win ? 5 : 7));
      // the banner drops, the score counts up, prizes pop and fly
      f.enter($('.rs-mode'), { from: 'down', delay: 100 });
      if (!f.reduced()) $('.rs-ribbon').animate([{ transform: 'translateY(-160px) rotate(-10deg) scale(1.4)', opacity: 0 }, { transform: 'translateY(8px) rotate(2deg) scale(.96)', opacity: 1, offset: 0.65 }, { transform: 'none', opacity: 1 }], { duration: 620, delay: 200, easing: f.EASE.out, fill: 'backwards' });
      f.stagger($('.rs-score'), { from: 'pop', step: 80, delay: 560 });
      later(700, () => { f.count($('.rs-you'), you, { dur: 700, from: 0 }); f.count($('.rs-riv'), riv, { dur: 700, from: 0 }); });
      later(1450, () => f.bump(win ? $('.rs-you') : $('.rs-riv'), 1.4));
      // streak
      const st = $('.rs-streak');
      const newStreak = p.mode === 'trophy' ? (win ? s.streak + 1 : 0) : s.streak;
      st.innerHTML = p.mode !== 'trophy' ? '' : win
        ? `${ic('fire', { size: 20 })}<span>${newStreak} wins in a row${newStreak >= 3 ? ' · on fire' : ''}</span>`
        : `<span>Streak ended at ${s.streak}</span>`;
      st.hidden = p.mode !== 'trophy';
      if (!st.hidden) f.enter(st, { from: 'pop', delay: 1500 });
      if (p.mode === 'trophy') app.set({ streak: newStreak });
      // the bottom
      f.stagger([$('.rs-moment'), $('.rs-card'), $('.rs-actions')], { from: 'up', step: 90, delay: 900, dist: 30 });
      const tiles = [...el.querySelectorAll('.rs-prize')];
      f.stagger(tiles, { from: 'pop', step: 110, delay: 1250 });
      tiles.forEach((tile, i) => later(1900 + i * 420, () => {
        const x = pr[i], pic = tile.querySelector('.rs-pic');
        tile.classList.add('is-taken');
        if (x.amount < 0) {
          f.shake(tile, 6);
          app.set({ trophies: Math.max(0, s.trophies + x.amount) });
          return;
        }
        f.burst(pic, { color: x.kind === 'stars' ? '#ffcf33' : '#ffe27a', n: 10, spread: 50 });
        f.fly(pic, x.kind, x.amount, { to: el.querySelector(`.rs-wallet [data-k="${x.kind}"] .ic`), n: Math.min(8, Math.max(4, Math.round(Math.abs(x.amount) / 8))) });
      }));
      if (win) later(1100, () => f.confetti({ n: 80 }));
      app.set({ lastMatch: { ...s.lastMatch, win, you, rival: riv, mode: p.mode } });
    }

    return {
      enter(p) {
        params = { mode: 'trophy', ...(p || {}) };
        params.win = params.win == null ? 1 : Number(params.win);
        timers.splice(0).forEach(clearTimeout);
        const pr = paint(params);
        startLive();
        play(params, pr);
      },
      leave() {
        timers.splice(0).forEach(clearTimeout);
        if (stage.ok && stage.host === $('.rs-scene')) stage.stop();
        live = false;
      },
    };
  },
};
