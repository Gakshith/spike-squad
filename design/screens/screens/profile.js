// Profile: the player's show-off page. Picture, name with a title, league, trophies and best, stats,
// favourite character big, a shelf of badges, and the rival. #/profile = you; #/profile?id=f3 = a friend.
import { leagueOf, nextLeague, charById, art, fmt } from '../data.js';
import { icon } from '../icons.js';
import { el, pic } from './friends.js';

// Badges: things done in matches. Mock progress lives here until data.js carries it.
const BADGES = [
  { id: 'first-win', name: 'First Win', how: 'Win your first trophy match.', icon: 'trophy', color: '#2f6fe0', of: 1 },
  { id: 'streak-5', name: 'Hot Hands', how: 'Win 5 matches in a row.', icon: 'fire', color: '#ff7a1a', of: 5 },
  { id: 'combo-master', name: 'Combo Master', how: 'Score 10 points with a combo.', icon: 'bolt', color: '#a35cff', of: 10 },
  { id: 'silver', name: 'Silver League', how: 'Reach the Silver league.', icon: 'shield', color: '#7c8ba1', of: 1 },
  { id: 'shutout', name: 'Clean Sheet', how: 'Win a match 7 to 0.', icon: 'crown', color: '#1fb455', of: 1, at: 0, best: 'Best win: 7 to 1' },
  { id: 'perfect-50', name: 'Perfect 50', how: 'Make 50 perfect sets.', icon: 'star', color: '#ffb21a', of: 50, at: 38 },
  { id: 'firefighter', name: 'Firefighter', how: 'Beat a player who is on fire.', icon: 'skull', color: '#e5484d', of: 1, at: 0 },
  { id: 'marathon', name: 'Marathon Rally', how: 'Keep a rally going for 10 crossings.', icon: 'ball', color: '#2a9fd8', of: 10, at: 7, best: 'Your longest: 7' },
  { id: 'gold', name: 'Gold League', how: 'Reach the Gold league.', icon: 'medal', color: '#d99a00', of: 2000, atKey: 'trophies' },
  { id: 'squad', name: 'Full Squad', how: 'Have 10 friends.', icon: 'friends', color: '#12823b', of: 10, atKey: 'friends' },
];
const TITLES = [
  { t: 'Rookie', how: 'Starter' }, { t: 'Net Boss', how: '100 wins' }, { t: 'Sand Surfer', how: 'Play 300 matches' },
  { t: 'Combo Chef', how: 'Combo Master badge' }, { t: 'Spike Machine', how: 'Win 500 matches', locked: true }, { t: 'Untouchable', how: 'Clean Sheet badge', locked: true },
];
const EMBLEM = 'M32 3l24 9v18c0 15-10 26-24 31C18 56 8 45 8 30V12z';

export default {
  id: 'profile',
  title: 'Profile',
  tab: null,
  bar: 'back',
  mount(root, app) {
    const S = app.state;
    let who = null; // null = you

    function model(id) {
      const f = id && S.friends.find((x) => x.id === id);
      if (!f) {
        const p = S.player, tro = S.trophies;
        return {
          me: true, name: p.name, tag: p.tag, title: p.title, avatar: p.avatar, fav: p.favourite, level: p.level, trophies: tro, best: Math.max(tro, 1480),
          wins: p.wins, matches: p.matches, streak: p.bestStreak, perfect: 38, favMatches: 142, earned: new Set(p.badges),
          rival: { ...S.rival, f: S.friends.find((x) => x.id === S.rival.id) },
        };
      }
      const seed = f.trophies;
      const earned = new Set(BADGES.filter((b, i) => (seed >> i) & 1 || i < 2).map((b) => b.id));
      return {
        me: false, id: f.id, name: f.name, tag: `#${f.id.toUpperCase()}${String(seed).slice(-3)}`, title: ['Sand Surfer', 'Net Boss', 'Combo Chef'][seed % 3], avatar: f.avatar, fav: f.avatar,
        level: 6 + (seed % 9), trophies: f.trophies, best: f.trophies + 120 + (seed % 300), wins: Math.round(seed / 7), matches: Math.round(seed / 4), streak: 3 + (seed % 8),
        perfect: 10 + (seed % 40), favMatches: Math.round(seed / 12), earned, friend: f,
      };
    }

    function progress(b, m) {
      if (m.earned.has(b.id)) return { done: true, at: b.of };
      let at = b.at ?? 0;
      if (b.atKey === 'trophies') at = m.trophies;
      if (b.atKey === 'friends') at = S.friends.length;
      if (b.id === 'perfect-50') at = m.perfect;
      if (at >= b.of) return { done: true, at: b.of };
      return { done: false, at };
    }

    function badge(b, m, i) {
      const p = progress(b, m);
      return `<button class="pf-badge press ${p.done ? 'is-on' : 'is-off'}" data-badge="${b.id}" style="--c:${b.color};--i:${i}" aria-label="${b.name}${p.done ? '' : ', locked'}">
        <span class="pf-emb">
          <svg viewBox="0 0 64 64" aria-hidden="true"><path d="${EMBLEM}" class="pf-emb-bg"/><path d="M32 9l18 7v14c0 11-7 20-18 24-11-4-18-13-18-24V16z" class="pf-emb-in"/></svg>
          <span class="pf-emb-ic">${icon(b.icon, { size: 30 })}</span>
          ${p.done ? '<span class="pf-shine"></span>' : `<span class="pf-lock">${icon('lock', { size: 20 })}</span>`}
        </span>
        <span class="pf-bname">${b.name}</span>
        ${p.done ? '' : `<span class="prog prog-sm on-light pf-bprog" style="--p:${Math.min(1, p.at / b.of)};--fill:${b.color}"><i></i></span>`}
      </button>`;
    }

    function render() {
      const m = model(who);
      const fav = charById(m.fav), lg = leagueOf(m.trophies), nx = nextLeague(m.trophies);
      const got = BADGES.filter((b) => progress(b, m).done).length;
      const rate = Math.round((m.wins / Math.max(1, m.matches)) * 100);
      const rv = m.me ? m.rival : { name: m.name, record: m.friend.record, f: m.friend };
      const rw = rv.record.w, rl = rv.record.l;

      root.innerHTML = `
        <section class="pf-hero" style="--accent:${fav.accent}">
          <span class="pf-rays" aria-hidden="true"></span>
          <button class="pf-fig press" data-act="fav" aria-label="${fav.name}, favourite character">
            <img src="${art.full(fav.id)}" alt="" draggable="false">
          </button>
          <span class="pf-say" aria-hidden="true">${fav.line || ''}</span>
          <span class="tag pf-favtag">${icon('star', { size: 14 })}Favourite · ${fav.name}</span>
          ${m.me ? `<button class="btn btn-dark btn-sm btn-icon pf-gear" data-go="settings" aria-label="Settings">${icon('gear')}</button>` : ''}
          <div class="pf-id">
            <div class="pf-pic">${pic({ avatar: m.avatar }, 74, null)}<span class="lvl-badge pf-lvl">${icon('shield')}<b>${m.level}</b></span></div>
            <h1 class="h1 stroke pf-name">${m.name}</h1>
            <button class="pf-title ${m.me ? 'press' : ''}" ${m.me ? 'data-act="title"' : 'disabled'} aria-label="Title: ${m.title}${m.me ? '. Change' : ''}">
              <span data-title>${m.title}</span>${m.me ? icon('edit', { size: 15 }) : ''}
            </button>
            <p class="pf-tag num">${m.tag}</p>
          </div>
        </section>

        <section class="card pf-league lg-${lg.id}">
          <span class="pf-shield">${icon('shield', { size: 64 })}<b class="stroke-s">${lg.name[0]}</b></span>
          <div class="pf-lg-txt">
            <p class="eyebrow">${lg.name} league</p>
            <p class="pf-tro">${icon('trophy', { size: 30 })}<b class="num" data-count="${m.trophies}">${fmt(m.trophies)}</b></p>
            ${nx ? `<div class="prog prog-sun on-light pf-lgprog" style="--p:${(m.trophies - lg.min) / (nx.min - lg.min)}"><i></i><span>${fmt(nx.min - m.trophies)} to ${nx.name}</span></div>` : ''}
          </div>
          <div class="pf-best"><span class="eyebrow">Best</span><b class="num">${fmt(m.best)}</b></div>
        </section>

        <section class="pf-stats">
          <div class="card-dark pf-stat" style="--i:0">${icon('medal', { size: 30 })}<b class="num" data-count="${m.wins}">${fmt(m.wins)}</b><span>Wins · ${rate}%</span></div>
          <div class="card-dark pf-stat is-fire" style="--i:1">${icon('fire', { size: 30 })}<b class="num" data-count="${m.streak}">${fmt(m.streak)}</b><span>Best win streak</span></div>
          <div class="card-dark pf-stat" style="--i:2">${icon('ball', { size: 30 })}<b class="num" data-count="${m.matches}">${fmt(m.matches)}</b><span>Matches</span></div>
          <div class="card-dark pf-stat" style="--i:3">${icon('star', { size: 30 })}<b class="num" data-count="${m.perfect}">${fmt(m.perfect)}</b><span>Perfect sets</span></div>
        </section>

        <div class="section-title"><h2 class="h2">Badges</h2><span class="pf-count"><b>${got}</b>/${BADGES.length}</span></div>
        <section class="pf-shelf">
          ${BADGES.slice().sort((a, b) => progress(b, m).done - progress(a, m).done).map((b, i) => badge(b, m, i)).join('')}
        </section>

        <div class="section-title"><h2 class="h2">${m.me ? 'Your rival' : 'You vs them'}</h2>${m.me ? `<span class="muted on-dark pf-rsub">Played ${rw + rl} times</span>` : ''}</div>
        <section class="card pf-rival">
          <div class="pf-rv">
            <div class="pf-rv-side is-you">${pic({ avatar: S.player.avatar }, 64, null)}<span class="name">You</span></div>
            <div class="pf-rv-score"><b class="num t-blue">${rw}</b><i>–</i><b class="num t-coral">${rl}</b>
              <span class="tag ${rw > rl ? 'tag-blue' : rw < rl ? 'tag-coral' : ''}">${rw > rl ? 'You lead' : rw < rl ? 'They lead' : 'All square'}</span></div>
            <div class="pf-rv-side is-them">${pic({ avatar: rv.f?.avatar || 'wisp' }, 64, null)}<span class="name">${rv.name}</span></div>
          </div>
          <div class="pf-rv-bar"><i style="--p:${(rw / Math.max(1, rw + rl)) * 100}%"></i></div>
          <button class="btn btn-sun btn-block breathe pf-rematch" data-act="rematch">${icon('swords')}<span>${m.me ? 'Rematch' : 'Friend match'}</span></button>
        </section>`;
    }

    // ---------- taps ----------
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act], [data-badge]'); if (!b) return;
      if (b.dataset.badge) return badgeSheet(b.dataset.badge);
      const act = b.dataset.act;
      if (act === 'fav') {
        const fig = root.querySelector('.pf-fig'), say = root.querySelector('.pf-say');
        fig.classList.remove('is-jump'); say.classList.remove('is-on'); void fig.offsetWidth;
        fig.classList.add('is-jump'); say.classList.add('is-on');
        app.fx.burst(fig, { color: charById(model(who).fav).accent, n: 10, spread: 60 });
      }
      if (act === 'title') titleSheet();
      if (act === 'rematch') {
        const m = model(who);
        const r = m.me ? m.rival.f : m.friend;
        if (!r || r.status === 'offline') return app.toast(`${r?.name || 'They'} ${r ? 'is' : 'are'} offline. We will nudge them.`, { icon: 'bell' });
        if (r.status === 'match') return app.toast(`${r.name} is in a match. Try again in a minute`, { icon: 'clock' });
        app.go('matchfound', { mode: 'friend', friend: r.id });
      }
    });

    function badgeSheet(id) {
      const m = model(who), b = BADGES.find((x) => x.id === id), p = progress(b, m);
      const n = el(`<div class="pf-sheet ${p.done ? 'is-on' : 'is-off'}" style="--c:${b.color}">
        <div class="pf-big">
          <span class="pf-big-rays"></span>
          <span class="pf-emb pf-emb-big">
            <svg viewBox="0 0 64 64" aria-hidden="true"><path d="${EMBLEM}" class="pf-emb-bg"/><path d="M32 9l18 7v14c0 11-7 20-18 24-11-4-18-13-18-24V16z" class="pf-emb-in"/></svg>
            <span class="pf-emb-ic">${icon(b.icon, { size: 52 })}</span>
            ${p.done ? '<span class="pf-shine"></span>' : `<span class="pf-lock">${icon('lock', { size: 36 })}</span>`}
          </span>
        </div>
        <h2 class="h2">${b.name}</h2>
        <p class="pf-how">${b.how}</p>
        ${p.done ? `<p class="tag tag-green pf-state">${icon('check', { size: 14 })}Earned</p>`
          : `<div class="prog prog-lg on-light pf-sprog" style="--p:${Math.min(1, p.at / b.of)};--fill:${b.color}"><i></i><span>${fmt(p.at)} / ${fmt(b.of)}</span></div>${b.best ? `<p class="muted pf-best-line">${b.best}</p>` : ''}`}
      </div>`);
      app.sheet(n);
      if (p.done) setTimeout(() => app.fx.burst(n.querySelector('.pf-emb-big'), { color: b.color, n: 16 }), 380);
    }

    function titleSheet() {
      const cur = S.player.title;
      const n = el(`<div class="pf-titles">
        <h2 class="h2">Your title</h2>
        <p class="muted">Shown under your name to everyone you play.</p>
        <ul class="list">${TITLES.map((t) => `<li><button class="pf-topt press ${t.t === cur ? 'is-on' : ''}" data-t="${t.t}" ${t.locked ? 'disabled' : ''}>
          <span class="pf-topt-t">${t.t}</span><span class="muted">${t.locked ? `${icon('lock', { size: 16 })}${t.how}` : t.how}</span>
          <span class="pf-radio">${icon('check', { size: 16 })}</span></button></li>`).join('')}</ul>
      </div>`);
      const sh = app.sheet(n);
      n.addEventListener('click', (e) => {
        const b = e.target.closest('[data-t]'); if (!b) return;
        if (b.disabled) return;
        n.querySelectorAll('.pf-topt').forEach((x) => x.classList.toggle('is-on', x === b));
        app.set({ player: { ...S.player, title: b.dataset.t } });
        setTimeout(() => {
          sh.close();
          const t = root.querySelector('.pf-title');
          t.querySelector('[data-title]').textContent = b.dataset.t;
          t.classList.remove('is-flip'); void t.offsetWidth; t.classList.add('is-flip');
          app.fx.burst(t, { color: '#ffcf33', n: 10, spread: 50 });
        }, 320);
      });
      n.addEventListener('pointerdown', (e) => { const b = e.target.closest('.pf-topt[disabled]'); if (b) app.fx.shake(b, 5); });
    }

    return {
      enter(params = {}) {
        who = params.id && S.friends.some((f) => f.id === params.id) ? params.id : null;
        render();
        root.classList.remove('is-entered'); void root.offsetWidth; root.classList.add('is-entered');
        root.querySelectorAll('[data-count]').forEach((n, i) => app.fx.count(n, Number(n.dataset.count), { from: 0, dur: 900, delay: 250 + i * 70 }));
      },
      leave() {},
    };
  },
};
