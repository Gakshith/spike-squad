// Home: the face of the game. Your five stand on the real court, live (the game's own 3D), passing a ball
// between them; the menu sits over the scene. One big Play button.
import { leagueOf, nextLeague, charById, art, fmt } from '../data.js';
import { getStage } from '../game/stage.js';

// where your five stand on Home: a loose V facing the camera, the net behind them
const SPOTS = { mid: [0, 6.6], fl: [-1.3, 5.7], fr: [1.3, 5.7], bl: [-0.72, 4.3], br: [0.78, 4.3] };
const SHOT = { pos: [0, 2.4, 16.6], look: [0, 1.15, 5.4], fov: 37 };
const SHOT_IN = { pos: [0, 6.5, 16.8], look: [0, 0.6, 3], fov: 44 };

export default {
  id: 'home', title: 'Home', tab: 'home', bar: 'full',
  mount(el, app) {
    const ic = app.icon;
    el.classList.add('full-bleed');
    el.innerHTML = `
      <div class="hm-scene" aria-hidden="true"><img class="hm-still" alt=""></div>
      <div class="hm-ui">
        <div class="hm-top">
          <button class="hm-league press" data-go="trophyroad" aria-label="Trophy road">
            <span class="hm-shield">${ic('shield', { size: 40 })}</span>
            <span class="hm-lg"><b class="hm-lgname"></b><span class="prog prog-sm prog-sun"><i></i></span><small class="hm-lgnext"></small></span>
          </button>
          <button class="hm-fire press" aria-label="Win streak">
            ${ic('fire', { size: 30 })}<span><b class="num hm-streak"></b><small>On fire</small></span>
          </button>
        </div>

        <div class="hm-side hm-left">
          <button class="hm-card hm-pass press" data-go="pass" aria-label="Season pass">
            <span class="hm-ic">${ic('pass', { size: 34 })}</span>
            <span class="hm-txt"><b class="hm-season"></b><span class="prog prog-sm prog-violet"><i></i></span><small class="hm-step"></small></span>
          </button>
          <button class="hm-card press hm-daily" aria-label="Daily reward">
            <span class="hm-ic">${ic('gift', { size: 34 })}</span>
            <span class="hm-txt"><b>Daily gift</b><small class="hm-dailytxt"></small></span>
            <span class="badge badge-dot">1</span>
          </button>
        </div>

        <div class="hm-side hm-right">
          <button class="hm-friend press" data-go="friends" aria-label="Friend online">
            <span class="portrait s round hm-fpic"><img alt=""></span><i class="dot online"></i>
            <span class="hm-txt"><b class="hm-fname"></b><small>Online</small></span>
          </button>
          <button class="hm-card hm-sq press" data-go="leaderboard" aria-label="Leaderboard">${ic('crown', { size: 32 })}<small>Top</small></button>
        </div>

        <div class="hm-bottom">
          <button class="hm-mode press" data-go="play" aria-label="Choose how to play">
            ${ic('trophy', { size: 26 })}<span><small>Mode</small><b>Trophy match</b></span>${ic('chevron', { size: 18 })}
          </button>
          <button class="btn btn-sun btn-xl hm-play breathe" aria-label="Play">Play<span class="hm-bounty">${ic('coin', { size: 18 })}<b class="num"></b></span></button>
        </div>
      </div>`;

    const $ = (s) => el.querySelector(s);
    const scene = $('.hm-scene');
    const stage = getStage();
    let live = false;

    function paint() {
      const s = app.state, lg = leagueOf(s.trophies), nx = nextLeague(s.trophies);
      $('.hm-league').className = `hm-league press lg-${lg.id}`;
      $('.hm-lgname').textContent = `${lg.name} league`;
      const p = nx ? (s.trophies - lg.min) / (nx.min - lg.min) : 1;
      $('.hm-league .prog').style.setProperty('--p', p.toFixed(3));
      $('.hm-lgnext').textContent = nx ? `${fmt(nx.min - s.trophies)} to ${nx.name}` : 'Top league';
      $('.hm-streak').textContent = s.streak;
      $('.hm-fire').hidden = s.streak < 3;
      el.classList.toggle('on-fire', s.streak >= 3);
      const se = s.season;
      $('.hm-left .prog').style.setProperty('--p', (se.step / se.steps).toFixed(3));
      $('.hm-step').textContent = `Step ${se.step} of ${se.steps}`;
      $('.hm-bounty b').textContent = `${s.bounty} bounty`;
      $('.hm-season').textContent = se.name;
      $('.hm-dailytxt').textContent = s.daily.claimedToday ? 'Back tomorrow' : `Day ${s.daily.day} ready`;
      $('.hm-daily .badge').hidden = s.daily.claimedToday;
      const f = s.friends.find((x) => x.status === 'online') || s.friends[0], fc = charById(f.avatar);
      $('.hm-fpic').style.setProperty('--accent', fc.accent);
      $('.hm-fpic img').src = art.bust(f.avatar);
      $('.hm-fname').textContent = f.name;
      $('.hm-friend').dataset.friend = f.id;
    }
    paint();
    const off = app.on('change', paint);

    // ---- the live team ----
    // Home spots are for the picture, not the team's roles: the middle player stands in front, the tallest at the back.
    const cast = () => {
      const t = app.state.team, kinds = [t.mid, t.fl, t.fr, t.bl, t.br];
      const tall = kinds.indexOf('boulder');
      if (tall >= 0 && tall < 3) [kinds[tall], kinds[4]] = [kinds[4], kinds[tall]];
      return ['mid', 'fl', 'fr', 'bl', 'br'].map((spot, i) => ({
        key: spot, kind: kinds[i], team: 'player', x: SPOTS[spot][0], z: SPOTS[spot][1],
        ry: spot === 'mid' ? 0 : (SPOTS[spot][0] < 0 ? 0.25 : -0.25), mode: 'idle',
      }));
    };

    // A ball passed around the team: a slow, high arc from one player's hands to the next.
    const order = ['mid', 'fr', 'br', 'bl', 'fl'];
    let pass = null, passN = 0;
    function nextPass(t) {
      const a = order[passN % order.length], b = order[(passN + 1 + (passN % 2)) % order.length];
      passN++;
      const A = SPOTS[a], B = SPOTS[b];
      pass = { a, b, t0: t, dur: 1.25, from: [A[0], 1.25, A[1] + 0.35], to: [B[0], 1.25, B[1] + 0.35], h: 2.3, hit: false };
      stage.mode(a, passN % 3 === 0 ? 'set' : 'dig');
    }
    function tick(dt, t) {
      if (!pass) { nextPass(t); return; }
      const k = (t - pass.t0) / pass.dur;
      if (k >= 0.78 && !pass.hit) { pass.hit = true; stage.mode(pass.b, passN % 3 === 2 ? 'set' : 'dig'); }
      if (k >= 1) { nextPass(t); return; }
      const [x0, y0, z0] = pass.from, [x1, y1, z1] = pass.to;
      stage.ball.position.set(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k + Math.sin(k * Math.PI) * pass.h, z0 + (z1 - z0) * k);
      stage.ball.rotation.x += dt * 6; stage.ball.rotation.z += dt * 3;
    }

    function startLive(first) {
      if (!stage.ok) { $('.hm-still').src = 'assets/home-still.jpg'; scene.classList.add('still'); return; }
      stage.attach(scene);
      stage.cast(cast());
      stage.ball.visible = true;
      stage.onFrame(tick);
      if (first && !app.fx.reduced()) { stage.shot(SHOT_IN); stage.shot(SHOT, 1400); } else stage.shot(SHOT);
      stage.start();
      live = true;
      scene.classList.add('live');
    }

    // tapping the court: the nearest-ish player jumps and cheers
    scene.addEventListener('click', () => {
      if (!live) return;
      const keys = Object.keys(SPOTS), k = keys[Math.floor(Math.random() * keys.length)];
      stage.mode(k, 'cheer'); stage.hop(k, 0.7, 520);
    });
    el.querySelector('.hm-ui').addEventListener('click', (e) => {
      if (e.target === e.currentTarget) scene.click();
    });

    $('.hm-play').addEventListener('click', () => {
      if (live) { for (const k of Object.keys(SPOTS)) { stage.mode(k, 'cheer'); stage.hop(k, 0.5, 420, Math.random() * 140); } }
      setTimeout(() => app.go('matchfound', { mode: 'trophy' }), live ? 260 : 0);
    });
    $('.hm-fire').addEventListener('click', () => app.toast(`${app.state.streak} wins in a row. Beat you and they win your ${app.state.bounty} coin bounty.`, { icon: 'fire', ms: 2600 }));
    $('.hm-daily').addEventListener('click', (e) => {
      const s = app.state;
      if (s.daily.claimedToday) return app.go('rewards');
      const r = s.daily.rewards.find((x) => x.day === s.daily.day);
      app.set({ daily: { ...s.daily, claimedToday: true } });
      app.fx.burst(e.currentTarget.querySelector('.hm-ic'), { color: '#ffcf33' });
      app.fx.fly(e.currentTarget.querySelector('.hm-ic'), r.kind, r.amount);
    });

    let first = true;
    return {
      enter() {
        paint();
        startLive(first);
        const f = app.fx;
        if (first || !f.reduced()) {
          f.stagger(el.querySelectorAll('.hm-left > *'), { from: 'left', step: 60, delay: first ? 250 : 80 });
          f.stagger(el.querySelectorAll('.hm-right > *'), { from: 'right', step: 60, delay: first ? 300 : 120 });
          f.stagger(el.querySelectorAll('.hm-top > *'), { from: 'down', step: 60, delay: first ? 200 : 60 });
          f.enter($('.hm-mode'), { from: 'up', delay: first ? 380 : 140 });
          f.enter($('.hm-play'), { from: 'pop', delay: first ? 460 : 180, dur: 600 });
        }
        first = false;
      },
      leave() {
        if (stage.ok && stage.host === scene) { stage.stop(); stage.onFrame(null); stage.ball.visible = false; }
        live = false;
      },
    };
  },
};
