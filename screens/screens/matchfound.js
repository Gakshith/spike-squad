// Match found: searching, then the two teams slam in from both sides, VS, a countdown, and on to the match.
// params: { mode: 'trophy' | 'friend' | 'training', friend: '<friend id>', level: 'easy' | 'normal' | 'hard' }

// Where the real game lives beside these screens. On the public site: ../play/. In the repo: two folders up.
// Anywhere else (the hosted design artifact) there is no game, so the prototype shows a sample result instead.
function gameUrl(p, rivalName) {
  const dev = location.pathname.includes('/design/screens/');
  const pub = /\.github\.io$/.test(location.hostname);
  if (!dev && !pub) return null;
  const base = dev ? '../../' : '../play/';
  if (p.mode === 'friend') return base;                      // the game's own "Play a friend" link flow
  const q = new URLSearchParams({ from: 'screens', mode: p.mode === 'training' ? 'training' : 'trophy', rival: p.mode === 'training' ? p.level || 'normal' : 'normal', name: rivalName });
  if (dev) q.set('back', 'dev');
  return base + '?' + q;
}
import { RIVALS, leagueOf, charById, art, fmt } from '../data.js';

const BALL = `<svg class="mf-ballsvg" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.2" fill="#fff" stroke="#14203d" stroke-width="1.2"/><path d="M12 12C12 8 10.2 5.2 6.8 3.9A9.2 9.2 0 0 1 21 13.1C19.2 10.6 15.6 10 12 12z" fill="#2f6fe0"/><path d="M12 12c-2 3.4-1.6 6.8.6 9.2A9.2 9.2 0 0 1 3.2 9.6C5.4 12.4 8.6 13.4 12 12z" fill="#ffcf33"/><path d="M12 12C12 8 10.2 5.2 6.8 3.9M12 12c3.6-2 7.2-1.4 9 1.1M12 12c-2 3.4-1.6 6.8.6 9.2" fill="none" stroke="#14203d" stroke-width="1" stroke-linecap="round"/><circle cx="12" cy="12" r="9.2" fill="none" stroke="#14203d" stroke-width="1.2"/></svg>`;
const TIPS = [
  'Combos fire when two partners pass and spike in a row.',
  'Tap at the last moment for an epic save.',
  'Glace’s Ice Ball freezes whoever touches it.',
  'Boulder reaches higher at the net than anyone.',
];

let visit = 0;

export default {
  id: 'matchfound', title: 'Match found', tab: null, bar: 'none',
  mount(el, app) {
    const ic = app.icon;
    el.innerHTML = `
      <div class="mf-rays" aria-hidden="true"></div>
      <section class="mf-search">
        <p class="eyebrow on-dark mf-mode"></p>
        <div class="mf-ballwrap"><i class="mf-pulse"></i><i class="mf-pulse p2"></i><div class="mf-ball">${BALL}</div><i class="mf-shadow"></i></div>
        <h1 class="h1 stroke mf-title">Finding a rival</h1>
        <p class="mf-sub"><span class="mf-near"></span> · <b class="num mf-time">0:00</b></p>
        <div class="mf-squad"></div>
        <p class="mf-tip"><b>Tip</b> <span></span></p>
        <button class="btn btn-dark btn-lg mf-cancel">Cancel</button>
      </section>

      <section class="mf-vs" hidden>
        <div class="mf-band riv">
          <div class="mf-who">
            <span class="mf-tag riv"></span>
            <h2 class="mf-name"></h2>
            <p class="mf-meta"></p>
          </div>
          <div class="mf-team"></div>
        </div>
        <div class="mf-band you">
          <div class="mf-team"></div>
          <div class="mf-who">
            <h2 class="mf-name"></h2>
            <p class="mf-meta"></p>
          </div>
        </div>
        <div class="mf-center">
          <div class="mf-badge"><span>VS</span></div>
        </div>
        <div class="mf-count"><small>Starts in</small><b class="num">3</b></div>
      </section>`;

    const $ = (s) => el.querySelector(s);
    const timers = [];
    const later = (ms, fn) => timers.push(setTimeout(fn, ms));
    let clock = 0, params = {}, phase = 'search';

    $('.mf-cancel').addEventListener('click', () => { app.toast('Search cancelled'); app.back(); });
    $('.mf-badge').addEventListener('click', () => { app.fx.shake($('.mf-badge'), 6); app.fx.burst($('.mf-badge'), { color: '#ffcf33', n: 10 }); });

    function figures(kinds, side) {
      // the hero (middle) stands in front and biggest; the others step back
      const order = [3, 1, 0, 2, 4]; // left to right: back, front-side, hero, front-side, back
      return order.map((i, pos) => {
        const k = kinds[i], c = charById(k);
        return `<figure class="mf-fig f${pos}" style="--accent:${c.accent}"><img src="${art.full(k)}" alt="${c.name}"><figcaption>${c.name}</figcaption></figure>`;
      }).join('');
    }

    function rivalFor(p) {
      const s = app.state;
      if (p.mode === 'training') {
        const lv = p.level || 'normal';
        return { name: `Bot · ${lv[0].toUpperCase()}${lv.slice(1)}`, trophies: null, team: ['glace', 'mirage', 'boulder', 'wisp', 'ember'], bot: true };
      }
      if (p.mode === 'friend') {
        const f = s.friends.find((x) => x.id === p.friend) || s.friends[0];
        return { name: f.name, trophies: f.trophies, team: [f.avatar, ...['ember', 'glace', 'mirage', 'boulder', 'wisp'].filter((k) => k !== f.avatar)].slice(0, 5), friend: true, record: f.record, rival: f.rival };
      }
      const r = RIVALS[visit % RIVALS.length];
      return { ...r, record: r.rival ? s.rival.record : null };
    }

    function paintSearch(p) {
      const s = app.state;
      $('.mf-mode').textContent = p.mode === 'training' ? 'Training' : p.mode === 'friend' ? 'Friend match · no trophies' : 'Trophy match';
      $('.mf-title').textContent = p.mode === 'training' ? 'Warming up the bot' : p.mode === 'friend' ? 'Calling your friend' : 'Finding a rival';
      $('.mf-near').textContent = p.mode === 'trophy' || !p.mode ? `Near ${fmt(s.trophies)} trophies` : 'Getting the court ready';
      $('.mf-time').textContent = '0:00';
      const t = s.team;
      $('.mf-squad').innerHTML = [t.fl, t.fr, t.mid, t.bl, t.br].map((k) =>
        `<span class="portrait m round" style="--accent:${charById(k).accent}"><img src="${art.bust(k)}" alt=""></span>`).join('');
      $('.mf-tip span').textContent = TIPS[visit % TIPS.length];
    }

    function paintVs(p, r) {
      const s = app.state, t = s.team;
      const riv = $('.mf-band.riv'), you = $('.mf-band.you');
      riv.querySelector('.mf-team').innerHTML = figures(r.team, 'riv');
      you.querySelector('.mf-team').innerHTML = figures([t.mid, t.fl, t.fr, t.bl, t.br], 'you');
      riv.querySelector('.mf-name').textContent = r.name;
      you.querySelector('.mf-name').textContent = s.player.name;
      const meta = (tro) => {
        if (tro == null) return `${ic('bot', { size: 22 })}<span>Practice bot</span>`;
        const lg = leagueOf(tro);
        return `<span class="league lg-${lg.id}">${ic('shield')}</span>${ic('trophy', { size: 20 })}<span class="num">${fmt(tro)}</span>`;
      };
      riv.querySelector('.mf-meta').innerHTML = meta(r.trophies);
      you.querySelector('.mf-meta').innerHTML = meta(s.trophies) + (s.streak >= 3 && p.mode !== 'training' ? `<span class="mf-fire">${ic('fire', { size: 18 })}${s.streak}</span>` : '');
      const tag = riv.querySelector('.mf-tag');
      tag.hidden = !(r.rival || r.friend || r.bot);
      tag.innerHTML = r.rival ? `${ic('swords', { size: 16 })} Your rival · ${r.record.w}–${r.record.l}` : r.friend ? `${ic('friends', { size: 18 })} Friend · no trophies` : r.bot ? 'Training' : '';
    }

    function startSearch() {
      phase = 'search';
      $('.mf-search').hidden = false; $('.mf-vs').hidden = true;
      el.classList.remove('found');
      const f = app.fx;
      f.stagger([$('.mf-mode'), $('.mf-ballwrap'), $('.mf-title'), $('.mf-sub')], { from: 'pop', step: 70 });
      f.stagger($('.mf-squad'), { from: 'up', step: 50, delay: 250 });
      f.stagger([$('.mf-tip'), $('.mf-cancel')], { from: 'up', step: 80, delay: 450 });
      clock = 0;
      const tick = () => { clock++; $('.mf-time').textContent = `0:0${clock}`; if (phase === 'search') later(1000, tick); };
      later(1000, tick);
      const wait = params.mode === 'training' ? 1400 : 2600 + (visit % 2) * 600;
      later(wait, found);
    }

    function found() {
      phase = 'vs';
      const r = rivalFor(params);
      paintVs(params, r);
      const f = app.fx, R = f.reduced();
      // searching flies apart
      const out = [...$('.mf-search').children];
      if (!R) out.forEach((c, i) => c.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `scale(${i === 1 ? 1.6 : 0.9})` }], { duration: 260, easing: f.EASE.in, fill: 'forwards' }));
      later(R ? 0 : 240, () => {
        $('.mf-search').hidden = true; $('.mf-vs').hidden = false;
        out.forEach((c) => c.getAnimations().forEach((a) => a.cancel()));
        el.classList.add('found');
        if (R) { countdown(); return; }
        const riv = $('.mf-band.riv'), you = $('.mf-band.you');
        // the bands slam in from opposite sides
        riv.animate([{ transform: 'translateX(110%) skewY(-7deg)' }, { transform: 'translateX(-3%) skewY(-7deg)', offset: 0.75 }, { transform: 'skewY(-7deg)' }], { duration: 520, easing: f.EASE.out });
        you.animate([{ transform: 'translateX(-110%) skewY(-7deg)' }, { transform: 'translateX(3%) skewY(-7deg)', offset: 0.75 }, { transform: 'skewY(-7deg)' }], { duration: 520, easing: f.EASE.out, delay: 90, fill: 'backwards' });
        // then each team steps in, hero last and biggest
        f.stagger(riv.querySelectorAll('.mf-fig'), { from: 'right', step: 55, delay: 300, dist: 40 });
        f.stagger([...you.querySelectorAll('.mf-fig')].reverse(), { from: 'left', step: 55, delay: 380, dist: 40 });
        f.stagger([riv.querySelector('.mf-who')], { from: 'right', delay: 420 });
        f.stagger([you.querySelector('.mf-who')], { from: 'left', delay: 480 });
        // VS slams down
        const badge = $('.mf-badge');
        badge.animate([{ transform: 'scale(3.2) rotate(-20deg)', opacity: 0 }, { transform: 'scale(.86) rotate(4deg)', opacity: 1, offset: 0.7 }, { transform: 'none', opacity: 1 }], { duration: 460, delay: 720, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'backwards' });
        later(1050, () => {
          f.shake($('.mf-vs'), 10);
          f.burst(badge, { color: '#ffcf33', n: 18, spread: 120 });
          const tag = riv.querySelector('.mf-tag');
          if (!tag.hidden) f.enter(tag, { from: 'pop' });
        });
        later(1500, countdown);
      });
    }

    function countdown() {
      const c = $('.mf-count'), b = c.querySelector('b');
      c.classList.add('on');
      let n = 3;
      const step = () => {
        b.textContent = n;
        app.fx.bump(b, 1.6);
        if (n === 0) return;
        n--;
        later(n === 0 ? 700 : 800, n === 0 ? go : step);
      };
      const go = () => {
        b.textContent = 'Go!';
        app.fx.bump(b, 1.5);
        later(500, () => {
          const game = gameUrl(params, rivalFor(params).name);
          if (game) { location.href = game; return; }       // the real match; it comes back to the result page
          const win = params.win != null ? params.win !== '0' && params.win !== false : visit % 2 === 1;
          app.go('result', { mode: params.mode || 'trophy', win: win ? 1 : 0, rival: rivalFor(params).name }, { replace: true });
        });
      };
      step();
    }

    return {
      enter(p) {
        params = p || {};
        visit++;
        timers.splice(0).forEach(clearTimeout);
        $('.mf-count').classList.remove('on');
        paintSearch(params);
        startSearch();
      },
      leave() {
        timers.splice(0).forEach(clearTimeout);
        phase = 'off';
      },
    };
  },
};
