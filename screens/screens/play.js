// Ways to play: Trophy match (a real player, trophies), Friend match (no trophies), Training (the bot).
import { leagueOf, charById, art, fmt } from '../data.js';

export default {
  id: 'play', title: 'Play', tab: null, bar: 'back',
  mount(el, app) {
    const ic = app.icon;
    const bust = (id, cls = '') => `<img class="pl-bust ${cls}" src="${art.bust(id)}" alt="" style="--accent:${charById(id).accent}">`;
    el.innerHTML = `
      <div class="pl-list">
        <article class="pl-card pl-trophy">
          <div class="pl-art">
                        ${bust('ember', 'b1')}${bust('boulder', 'b2')}
            <span class="pl-chip">${ic('trophy', { size: 18 })}<b class="num">+25 to +35</b></span>
          </div>
          <div class="pl-body">
            <span class="eyebrow">Ranked · 1 against 1</span>
            <h2 class="h2">Trophy match</h2>
            <p class="muted">A real player near your trophies. Win to climb, first to 7.</p>
            <div class="pl-foot">
              <span class="league pl-lg">${ic('shield')}<span class="pl-lgname"></span></span>
              <button class="btn btn-sun btn-lg pl-go" data-mode="trophy">Play</button>
            </div>
          </div>
        </article>

        <article class="pl-card pl-friend">
          <div class="pl-art">
                        ${bust('glace', 'b1')}${bust('mirage', 'b2')}
            <span class="pl-chip pl-chip-dark">No trophies</span>
          </div>
          <div class="pl-body">
            <span class="eyebrow">With a friend</span>
            <h2 class="h2">Friend match</h2>
            <p class="muted">Send a link or pick a friend. Just for bragging rights.</p>
            <div class="pl-foot">
              <span class="pl-faces"></span>
              <button class="btn btn-blue btn-sm" data-go="friends">Pick a friend</button>
              <button class="btn btn-sm btn-icon pl-link" aria-label="Copy a match link">${ic('link')}</button>
            </div>
          </div>
        </article>

        <article class="pl-card pl-train">
          <div class="pl-art">
                        ${bust('wisp', 'b1')}
            <span class="pl-bot">${ic('bot', { size: 64 })}</span>
          </div>
          <div class="pl-body">
            <span class="eyebrow">Practice</span>
            <h2 class="h2">Training</h2>
            <p class="muted">Play the bot. Try combos, no trophies at stake.</p>
            <div class="tabs pl-level" role="tablist" aria-label="Bot level">
              <button class="tab" role="tab" data-lv="easy">Easy</button><button class="tab is-on" role="tab" data-lv="normal">Normal</button><button class="tab" role="tab" data-lv="hard">Hard</button>
            </div>
            <button class="btn btn-green btn-block pl-go" data-mode="training">Start training</button>
          </div>
        </article>

        <button class="card-dark pl-event press" data-go="season">
          ${ic('crown', { size: 34 })}
          <span><b>Weekend Cup</b><small>8 wins before 3 losses · opens in 2d</small></span>
          ${ic('chevron', { size: 20 })}
        </button>
      </div>`;

    const $ = (s) => el.querySelector(s);
    let level = 'normal';
    el.querySelectorAll('.pl-level .tab').forEach((t) => t.addEventListener('click', () => {
      el.querySelectorAll('.pl-level .tab').forEach((x) => x.classList.toggle('is-on', x === t));
      level = t.dataset.lv;
    }));
    el.querySelectorAll('.pl-go').forEach((b) => b.addEventListener('click', () => {
      const card = b.closest('.pl-card');
      app.fx.bump(card.querySelector('.pl-art'), 1.04);
      app.go('matchfound', b.dataset.mode === 'training' ? { mode: 'training', level } : { mode: 'trophy' });
    }));
    $('.pl-link').addEventListener('click', () => app.toast('Match link copied. Send it to a friend.', { icon: 'check' }));

    function paint() {
      const s = app.state, lg = leagueOf(s.trophies);
      $('.pl-lg').className = `league pl-lg lg-${lg.id}`;
      $('.pl-lgname').textContent = `${lg.name} · ${fmt(s.trophies)}`;
      const on = s.friends.filter((f) => f.status === 'online');
      $('.pl-faces').innerHTML = on.slice(0, 3).map((f) => `<span class="portrait s round" style="--accent:${charById(f.avatar).accent}"><img src="${art.bust(f.avatar)}" alt=""></span>`).join('')
        + `<small>${on.length} online</small>`;
    }
    paint();

    return {
      enter() {
        paint();
        app.fx.stagger($('.pl-list'), { from: 'right', step: 70, dist: 24 });
        el.querySelectorAll('.pl-bust').forEach((b, i) => app.fx.enter(b, { from: 'pop', delay: 180 + i * 50 }));
      },
      leave() {},
    };
  },
};
