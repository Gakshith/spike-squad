// Leaderboard: Friends, Season and World. The top three stand on a podium as their favourite characters;
// your row is lit and pins to the bottom when it scrolls away. Rank changes since yesterday show beside the rank.
import { leagueOf, charById, art, fmt } from '../data.js';
import { icon } from '../icons.js';
import { el, pic, league } from './friends.js';

const CHARS = ['ember', 'glace', 'mirage', 'boulder', 'wisp'];
// mock movement since yesterday for friends (data.js has none)
const MOVE = { f7: 0, f1: 1, f2: -1, f3: 2, me: 1, f4: -2, f5: 'new', f6: 0, f8: 1 };

// a stable fake world: the same names every visit
const A = ['Sun', 'Net', 'Ace', 'Dig', 'Sky', 'Wave', 'Zap', 'Mega', 'Volt', 'Coco', 'Rally', 'Jet', 'Pogo', 'Tiki', 'Blitz', 'Moxi', 'Fizz', 'Nimbus'];
const B = ['Kid', 'Spike', 'Hopper', 'Smash', 'Setter', 'Bop', 'Dash', 'Fox', 'Bloom', 'Rex', 'Wing', 'Bean', 'Star', 'Loop'];
function crowd(n, top, step, seed) {
  let s = seed;
  const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  return Array.from({ length: n }, (_, i) => {
    const value = Math.round(top - i * step - r() * step * 0.6);
    const d = r() < 0.2 ? 0 : Math.round((r() - 0.45) * 8) || 1;
    const name = `${A[Math.floor(r() * A.length)]}${B[Math.floor(r() * B.length)]}${r() < 0.4 ? Math.floor(r() * 99) : ''}`;
    return { id: `${seed}-${i}`, name, avatar: CHARS[Math.floor(r() * 5)], value, trophies: seed === 1 ? Math.round(1400 + value * 2.4) : value, d };
  });
}

const STAR = icon('star');
const TRO = icon('trophy');

export default {
  id: 'leaderboard',
  title: 'Ranks',
  tab: null,
  bar: 'back',
  mount(root, app) {
    const S = app.state;
    let tab = 'friends', io = null;

    const me = () => ({ id: 'me', name: S.player.name, avatar: S.player.avatar, trophies: S.trophies });
    const BOARDS = {
      friends: {
        label: 'Friends', unit: TRO, note: 'Your squad, ranked by trophies',
        rows: () => [...S.friends.map((f) => ({ ...f, value: f.trophies })), { ...me(), value: S.trophies }].map((f) => ({ ...f, d: MOVE[f.id] ?? 0 })),
      },
      season: {
        label: 'Season', unit: STAR, note: `${S.season.name} · stars this season · ${S.season.daysLeft} days left`,
        rows: () => crowd(30, 960, 21, 1), me: { rank: 212, value: S.season.step * S.season.starsPerStep + S.season.stars, d: 14 },
      },
      world: {
        label: 'World', unit: TRO, note: 'Every player on Earth, ranked by trophies',
        rows: () => crowd(30, 5480, 29, 2), me: { rank: 18402, value: S.trophies, d: 37 },
      },
    };

    root.innerHTML = `
      <div class="tabs lb-tabs" role="tablist">
        <span class="lb-pill" aria-hidden="true"></span>
        ${Object.entries(BOARDS).map(([k, b]) => `<button class="tab" role="tab" data-tab="${k}">${b.label}</button>`).join('')}
      </div>
      <p class="lb-note muted on-dark"></p>
      <div class="lb-podium"></div>
      <ol class="list lb-list"></ol>
      <button class="row is-me lb-pin" aria-label="Jump to your place"></button>`;
    const $ = (s) => root.querySelector(s);

    function move(d) {
      if (d === 'new') return '<span class="lb-d is-new">New</span>';
      if (!d) return '<span class="lb-d is-flat" aria-label="Same place"><i></i></span>';
      return `<span class="lb-d ${d > 0 ? 'is-up' : 'is-down'}" aria-label="${d > 0 ? 'Up' : 'Down'} ${Math.abs(d)}"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="${d > 0 ? 'M6 2l4.5 6h-9z' : 'M6 10l4.5-6h-9z'}"/></svg>${Math.abs(d)}</span>`;
    }
    function inner(f, rank, unit) {
      const lg = leagueOf(f.trophies);
      return `<span class="lb-rk"><span class="rank num${rank >= 1000 ? " is-long" : ""}">${fmt(rank)}</span>${move(f.d)}</span>
        ${pic(f, 46, null)}
        <span class="lb-who"><span class="name">${f.name}${f.id === 'me' ? '<span class="tag tag-blue lb-you">You</span>' : ''}</span>
          <span class="meta">${league(f.trophies)}<span>${lg.name}</span></span></span>
        <span class="lb-val">${unit}<b class="num">${fmt(f.value)}</b></span>`;
    }
    function podium(top, unit) {
      return [top[1], top[0], top[2]].map((f, i) => {
        const place = [2, 1, 3][i], c = charById(f.avatar);
        return `<button class="lb-pod lb-p${place} press" data-id="${f.id}" style="--accent:${c.accent};--k:${[1, 2, 0][i]}" aria-label="Number ${place}: ${f.name}">
          <span class="lb-fig">${place === 1 ? `<span class="lb-crown">${icon('crown', { size: 40 })}</span>` : ''}<img src="${art.full(c.id)}" alt="" draggable="false"></span>
          <span class="lb-block">
            <b class="lb-place stroke-s">${place}</b>
            <span class="lb-pname">${f.name}</span>
            <span class="lb-pval">${unit}<b class="num">${fmt(f.value)}</b></span>
          </span>
        </button>`;
      }).join('');
    }

    function show(next) {
      tab = next;
      const b = BOARDS[tab];
      const rows = b.rows().sort((x, y) => y.value - x.value);
      root.querySelectorAll('.lb-tabs .tab').forEach((t, i) => {
        const on = t.dataset.tab === tab;
        t.classList.toggle('is-on', on); t.setAttribute('aria-selected', on);
        if (on) root.style.setProperty('--tabi', i);
      });
      $('.lb-note').textContent = b.note;
      $('.lb-podium').innerHTML = podium(rows.slice(0, 3), b.unit);
      const items = rows.slice(3).map((f, i) => el(`<li class="row lb-row press${f.id === 'me' ? ' is-me' : ''}" data-id="${f.id}" tabindex="0" role="button" style="--i:${Math.min(i, 14)}">${inner(f, i + 4, b.unit)}</li>`));
      let mine = rows.find((r) => r.id === 'me');
      let rank = mine ? rows.indexOf(mine) + 1 : b.me.rank;
      if (!mine) {
        mine = { ...me(), value: b.me.value, d: b.me.d };
        items.push(el('<li class="lb-gap" aria-hidden="true"><i></i><i></i><i></i></li>'));
        items.push(el(`<li class="row lb-row press is-me" data-id="me" tabindex="0" role="button" style="--i:15">${inner(mine, rank, b.unit)}</li>`));
      }
      $('.lb-list').replaceChildren(...items);
      const pin = $('.lb-pin');
      pin.innerHTML = inner(mine, rank, b.unit);
      pin.classList.remove('is-on');

      io?.disconnect();
      const target = root.querySelector('.lb-row.is-me') || root.querySelector('.lb-pod[data-id="me"]');
      io = new IntersectionObserver(([e]) => pin.classList.toggle('is-on', !e.isIntersecting), { root, threshold: 0.5, rootMargin: '-120px 0px -40px 0px' });
      if (target) io.observe(target);

      root.classList.remove('is-entered'); void root.offsetWidth; root.classList.add('is-entered');
    }

    root.addEventListener('click', (e) => {
      const t = e.target.closest('.lb-tabs .tab');
      if (t) { if (t.dataset.tab !== tab) { root.scrollTo({ top: 0 }); show(t.dataset.tab); } return; }
      if (e.target.closest('.lb-pin')) {
        const r = root.querySelector('.lb-row.is-me') || root.querySelector('.lb-pod[data-id="me"]');
        r?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        if (r) setTimeout(() => app.fx.bump(r, 1.05), 450);
        return;
      }
      const r = e.target.closest('[data-id]');
      if (!r) return;
      const id = r.dataset.id;
      if (id === 'me') return app.go('profile', {});
      if (S.friends.some((f) => f.id === id)) return app.go('profile', { id });
      app.toast(`${r.querySelector('.name, .lb-pname').firstChild.textContent} is not in your squad yet`, { icon: 'user' });
    });
    root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('.lb-row')) e.target.click(); });

    return {
      enter(params = {}) { show(BOARDS[params.tab] ? params.tab : tab); },
      leave() { io?.disconnect(); },
    };
  },
};
