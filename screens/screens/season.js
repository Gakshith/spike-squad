// Season hub: this month's theme as a place you stand in, then the pass, the events, the season's looks and the race.
import { ICON, h, ball, BALLS, fmt, kitCss, enter, ticker, endOfDay, seasonOf, makeTiers, prizeArt, prizeLabel, full, bust, CHARS, sheet } from './_season.js';

kitCss();

const DAY = 864e5;

// The sunset beach, drawn: banded sky, a striped sun, the sea, a pier with lanterns on a line. Flat colour, no washes.
function beach() {
  const lanterns = Array.from({ length: 9 }, (_, i) => {
    const x = 18 + i * 44, y = 92 + Math.sin((i / 8) * Math.PI) * 26;
    return `<g class="ln" style="--k:${i}" transform="translate(${x} ${y})"><path d="M0 -8v6" stroke="#14203d" stroke-width="1.6"/><rect x="-7" y="-2" width="14" height="17" rx="6" fill="${['#ffcf33', '#ff7a5a', '#ffe08a'][i % 3]}" stroke="#14203d" stroke-width="1.8"/><circle class="glow" cx="0" cy="6.5" r="15" fill="#ffd66b" opacity=".28"/></g>`;
  }).join('');
  return `<svg class="beach" viewBox="0 0 390 330" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <rect width="390" height="330" fill="#ffb067"/>
    <rect y="0" width="390" height="58" fill="#ff8f6b"/>
    <rect y="58" width="390" height="40" fill="#ff9d69"/>
    <rect y="98" width="390" height="42" fill="#ffad68"/>
    <rect y="140" width="390" height="40" fill="#ffc06d"/>
    <g class="sun"><circle cx="196" cy="182" r="74" fill="#ffe27a"/>
      <g fill="#ffc06d"><rect x="110" y="178" width="172" height="5"/><rect x="110" y="192" width="172" height="7"/><rect x="110" y="208" width="172" height="9"/></g></g>
    <g class="cloud c1"><rect x="40" y="62" width="86" height="16" rx="8" fill="#ffd0a0"/><rect x="62" y="52" width="44" height="16" rx="8" fill="#ffd0a0"/></g>
    <g class="cloud c2"><rect x="270" y="40" width="70" height="14" rx="7" fill="#ffc29a"/></g>
    <rect y="214" width="390" height="116" fill="#2c7fd6"/>
    <rect y="214" width="390" height="10" fill="#4aa3ec"/>
    <g class="waves" stroke="#8fd0ff" stroke-width="3" stroke-linecap="round" fill="none">
      <path class="w w1" d="M-40 236q12 -6 24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0"/>
      <path class="w w2" d="M-40 252q12 -6 24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0" opacity=".6"/>
    </g>
    <path d="M196 214 l-40 116 h80z" fill="#ffd979" opacity=".35"/>
    <path d="M0 290 C80 272 150 282 210 288 S330 300 390 282 V330 H0z" fill="#f4d29a"/>
    <path d="M0 300 C90 288 160 296 230 300 S340 306 390 296" fill="none" stroke="#e6b977" stroke-width="3"/>
    <g class="pier"><rect x="290" y="226" width="110" height="10" fill="#8a4f2a" stroke="#14203d" stroke-width="2"/>
      <rect x="300" y="236" width="7" height="44" fill="#6b3a1e"/><rect x="336" y="236" width="7" height="40" fill="#6b3a1e"/><rect x="372" y="236" width="7" height="36" fill="#6b3a1e"/></g>
    <g class="palm"><path d="M44 300 C40 250 52 210 70 176" stroke="#7a4a2a" stroke-width="9" fill="none" stroke-linecap="round"/>
      <g fill="#1d8f5a" stroke="#14203d" stroke-width="2" stroke-linejoin="round"><path class="lf l1" d="M70 176 C50 160 24 164 8 180 C30 174 48 176 70 176z"/><path class="lf l2" d="M70 176 C76 150 100 140 124 146 C104 154 88 162 70 176z"/><path class="lf l3" d="M70 176 C92 170 114 182 122 204 C104 190 88 182 70 176z"/><path class="lf l4" d="M70 176 C60 150 40 136 18 140 C38 150 54 162 70 176z"/></g></g>
    <path d="M0 88 Q195 136 390 88" fill="none" stroke="#14203d" stroke-width="1.6"/>
    ${lanterns}
  </svg>`;
}

// A mini court in the season's look, for the "court" tile.
const courtArt = () => `<svg class="ic" viewBox="0 0 100 70" aria-hidden="true">
  <rect width="100" height="70" rx="10" fill="#ff9d69"/><rect y="38" width="100" height="32" fill="#2c7fd6"/>
  <path d="M18 64 L30 34 H70 L82 64z" fill="#f4d29a" stroke="#14203d" stroke-width="2" stroke-linejoin="round"/>
  <path d="M24 49 H76" stroke="#fff" stroke-width="1.6"/><path d="M50 34 V64" stroke="#fff" stroke-width="1.2" opacity=".6"/>
  <path d="M22 46 H78" stroke="#14203d" stroke-width="2.4"/><path d="M22 46 V40 M78 46 V40" stroke="#14203d" stroke-width="2"/>
  <circle cx="50" cy="22" r="9" fill="#ffe27a"/><g fill="#ffcf33" stroke="#14203d" stroke-width="1.2"><rect x="14" y="12" width="6" height="8" rx="3"/><rect x="80" y="12" width="6" height="8" rx="3"/></g>
</svg>`;

export default {
  id: 'season', title: 'Season', tab: null, bar: 'back',
  mount(el, app) {
    el.classList.add('full-bleed');
    const S = seasonOf(app);
    const tiers = makeTiers(S.step);
    const next = tiers[Math.min(S.step, tiers.length - 1)];
    const events = app.state.season?.events || [];
    const court = events.find((e) => e.id === 'court') || { name: 'Court of the day', detail: 'Sunset Pier: double stars' };
    const cup = events.find((e) => e.id === 'cup') || { name: 'Weekend Cup', detail: '8 wins before you lose 3' };
    const endsAt = Date.now() + S.daysLeft * DAY - 5 * 36e5;
    const me = { name: app.state.player?.name || 'You', stars: S.step * S.per + S.stars, rank: 48 };
    const race = [
      { name: 'SandShark', stars: 486, who: 'wisp' }, { name: 'Nova_K', stars: 452, who: 'glace' }, { name: 'ace_of_sand', stars: 431, who: 'boulder' },
    ];
    const ready = tiers.filter((t) => t.n <= S.step && !t.gotFree).length;

    el.innerHTML = `
      <header class="hero">
        ${beach()}
        <img class="hero-char" src="${full('ember')}" alt="" draggable="false">
        <div class="hero-txt">
          <span class="tag tag-sun">Season ${S.n}</span>
          <h1 class="h1 stroke">${S.name}</h1>
          <span class="left">${ICON.clock()}<b class="num" data-until="${endsAt}"></b> left</span>
        </div>
      </header>

      <div class="body">
        <section class="passcard card" data-in>
          <div class="pc-top">
            <div class="step"><span class="eyebrow">Season pass</span><b class="num">${S.step}<small>/ ${S.steps}</small></b></div>
            <div class="nx">
              <span class="eyebrow">Next step</span>
              <span class="nx-art">${prizeArt(next.free, 's')}${prizeArt(next.paid, 's')}</span>
            </div>
          </div>
          <div class="prog prog-sun prog-lg on-light" style="--p:${S.stars / S.per}"><i></i><span>${S.stars} / ${S.per}</span></div>
          <p class="pc-how">${ICON.star()}Stars come from matches and daily tasks</p>
          <button class="btn btn-sun btn-lg btn-block breathe" data-go="pass">Open pass${ready ? `<span class="badge badge-green">${ready}</span>` : ''}</button>
        </section>

        <div class="section-title" data-in><h2 class="h2">Events</h2></div>
        <div class="events">
          <button class="ev card press court" data-ev="court" data-in>
            <span class="ev-art">${courtArt()}</span>
            <span class="eyebrow">${court.name}</span>
            <b class="h3">${(court.detail || '').split(':')[0] || 'Sunset Pier'}</b>
            <span class="rule">${ICON.star()}${(court.detail || '').split(':')[1]?.trim() || 'Double stars'}</span>
            <span class="tag tag-light">${ICON.clock()}<b class="num" data-until="${endOfDay()}"></b></span>
          </button>
          <button class="ev card press cup" data-ev="cup" data-in>
            <span class="ev-art cupart">${ICON.cup()}<i class="sp s1">${ICON.sparkle()}</i><i class="sp s2">${ICON.sparkle()}</i></span>
            <span class="eyebrow">${cup.name}</span>
            <b class="h3">Sat and Sun</b>
            <span class="rule">${cup.detail}</span>
            <span class="tag tag-light">${ICON.calendar()}Starts in 2 days</span>
          </button>
        </div>

        <div class="section-title" data-in><h2 class="h2">This season's looks</h2></div>
        <div class="looks">
          <button class="look card press" data-look="ball" data-in>
            <span class="lk-art ball-art"><span class="ss-rays"></span><span class="spin">${ball(S.ball, { spin: true })}</span></span>
            <b>${BALLS[S.ball]?.name || 'Season'} ball</b><span class="muted">Step 18</span>
          </button>
          <button class="look card press" data-look="outfit" data-in>
            <span class="lk-art out-art" style="--c:${CHARS.ember.color}"><img src="${bust('ember')}" alt="" draggable="false"></span>
            <b>${S.outfit.name}</b><span class="muted">Step 30</span>
          </button>
          <button class="look card press" data-look="court" data-in>
            <span class="lk-art court-art">${courtArt()}</span>
            <b>${S.court.name}</b><span class="muted">Court</span>
          </button>
        </div>

        <div class="section-title" data-in><h2 class="h2">Season race</h2><button class="eyebrow on-dark more" data-go="leaderboard" data-params='{"tab":"season"}'>See all ${ICON.arrow()}</button></div>
        <section class="race card" data-in>
          <ol>${race.map((r, i) => `
            <li class="rr r${i + 1}"><span class="medal">${i + 1}</span><span class="portrait s" style="--accent:${CHARS[r.who].color}"><img src="${bust(r.who)}" alt=""></span>
              <b class="nm">${r.name}</b><span class="st">${ICON.star()}<b class="num">${fmt(r.stars)}</b></span></li>`).join('')}
            <li class="rr gap"><i></i><i></i><i></i></li>
            <li class="rr me"><span class="medal">${me.rank}</span><span class="portrait s" style="--accent:${CHARS.ember.color}"><img src="${bust(app.state.player?.avatar || 'ember')}" alt=""></span>
              <b class="nm">${me.name}</b><span class="st">${ICON.star()}<b class="num">${fmt(me.stars)}</b></span></li>
          </ol>
          <p class="muted race-note">Top 100 at the end of the season get the Sunset frame.</p>
        </section>
      </div>`;

    const tick = ticker(el);

    el.addEventListener('click', (e) => {
      const ev = e.target.closest('[data-ev]');
      if (ev) {
        const isCourt = ev.dataset.ev === 'court';
        const node = h(`<div class="ss-sheet season-sheet">
          <div class="art">${isCourt ? `<span class="sh-court">${courtArt()}</span>` : `<span class="sh-cup">${ICON.cup()}</span>`}</div>
          <h3 class="h2">${isCourt ? (court.detail || '').split(':')[0] || 'Sunset Pier' : cup.name}</h3>
          <p class="lead">${isCourt
            ? 'Today every trophy match is played on the pier at sunset, and every win gives double stars toward the pass.'
            : 'Saturday and Sunday. Win 8 matches before you lose 3. Every win in the cup gives stars; finish it for the Cup frame.'}</p>
          <ul class="sl">${isCourt
            ? `<li>${ICON.star()} Double stars from wins</li><li>${ICON.clock()} Ends at midnight</li>`
            : `<li>${ICON.trophy()} Trophy matches, real players</li><li>${ICON.frame()} Cup frame for 8 wins</li>`}</ul>
          <div class="row2"><button class="btn" data-close>Later</button><button class="btn btn-sun btn-lg" data-play>${isCourt ? 'Play now' : 'Remind me'}</button></div>
        </div>`);
        const s = sheet(app, el, node);
        node.querySelector('[data-close]').addEventListener('click', () => s.close());
        node.querySelector('[data-play]').addEventListener('click', () => { s.close(); if (isCourt) app.go('play'); else app.toast('We will remind you on Saturday', { icon: 'bell' }); });
        return;
      }
      const lk = e.target.closest('[data-look]');
      if (lk) {
        const k = lk.dataset.look;
        if (k === 'ball') return app.go('balls', { id: S.ball });
        if (k === 'outfit') return app.go('character', { id: 'ember' });
        app.fx?.burst?.(lk.querySelector('.lk-art'), { n: 10 });
        return app.toast(`Every trophy match is on ${S.court.name} this month`, { icon: 'star' });
      }
    });

    return {
      enter() {
        enter(el); tick.start();
        el.querySelector('.hero')?.classList.remove('go'); void el.offsetWidth; el.querySelector('.hero')?.classList.add('go');
        const bar = el.querySelector('.passcard .prog');
        bar.style.setProperty('--p', 0); requestAnimationFrame(() => setTimeout(() => bar.style.setProperty('--p', S.stars / S.per), 350));
      },
      leave() { tick.stop(); },
    };
  },
};
