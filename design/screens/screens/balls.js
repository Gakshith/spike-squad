// Balls: a shelf of ball skins. Pick one: it drops onto the stage and rallies, trail and landing puff playing,
// with its own bounce sound. Looks only: every ball has the same size and flight. Equip, or see how to get it.
import { BALLS, RARITY } from '../data.js';
import * as fx from '../fx.js';
import { icon } from '../icons.js';
import { ballSkin, ballHTML, ballStage, img, sfx, setSoundSource, TRAIL_NAME } from './_collect.js';

const routeOf = (how = '') => /pass/i.test(how) ? 'pass' : /trophy|league/i.test(how) ? 'trophyroad' : /shop/i.test(how) ? 'shop' : null;
const ROUTE_NAME = { pass: 'Season pass', trophyroad: 'Trophy road', shop: 'Shop' };

export default {
  id: 'balls',
  title: 'Balls',
  tab: null,
  bar: 'back',
  mount(el, app) {
    setSoundSource(() => app.state.settings?.sound !== false);
    el.classList.add('full-bleed');
    el.innerHTML = `
      <div class="bl-stage">
        <div class="bl-rays" aria-hidden="true"></div>
        <div class="bl-sand" aria-hidden="true"></div>
        <canvas class="bl-canvas" aria-hidden="true"></canvas>
        <div class="bl-title"><span class="rarity"></span><h1 class="h1 stroke"></h1></div>
        <span class="bl-trail tag tag-light"></span>
        <button class="bl-sound btn btn-dark btn-icon btn-round btn-xs" type="button" aria-label="Sound"></button>
      </div>
      <div class="bl-body">
        <div class="card bl-info">
          <div class="bl-how"><span class="bl-how-ic"></span><span class="bl-how-t"><small>How to get it</small><b></b></span></div>
          <div class="bl-act"></div>
        </div>
        <p class="bl-rule">${icon('info', { size: 16 })}Looks only: every ball is the same size and flies the same way.</p>
        <div class="section-title"><h2 class="h2 stroke-s">Your balls</h2><span class="plate bl-count"></span></div>
        <div class="bl-shelves"></div>
      </div>`;

    const stageEl = el.querySelector('.bl-stage'), canvas = el.querySelector('.bl-canvas');
    const titleEl = el.querySelector('.bl-title'), trail = el.querySelector('.bl-trail');
    const how = el.querySelector('.bl-how'), act = el.querySelector('.bl-act'), shelves = el.querySelector('.bl-shelves');
    const soundBtn = el.querySelector('.bl-sound');
    let sel = app.state.ball || 'classic';
    // the bounce is heard on the drop and the next two landings, then the rally goes quiet
    let heard = 0;
    const stage = ballStage(canvas, { ball: sel, onBounce: (id, big) => { if (big) heard = 0; if (heard++ < 3) sfx.bounce(id); } });
    // owned can change while the prototype runs (a purchase elsewhere); keep it on the state if present
    const owned = (b) => (app.state.ballsOwned ? app.state.ballsOwned.includes(b.id) : b.owned);

    // ───────── shelf: four on top, three below, each on a plank
    const rows = [BALLS.slice(0, 4), BALLS.slice(4)];
    shelves.innerHTML = rows.map((r) => `<div class="bl-shelf"><div class="bl-row">${r.map((b) => `
      <button class="bl-item press" type="button" data-id="${b.id}" aria-label="${b.name}">
        <span class="bl-item-ball">${ballHTML(b.id)}</span>
        <span class="bl-item-badge"></span>
        <span class="bl-item-name">${b.name}</span>
      </button>`).join('')}</div><i class="bl-plank"></i></div>`).join('');
    const items = [...shelves.querySelectorAll('.bl-item')];

    function paintShelf() {
      const eq = app.state.ball || 'classic';
      for (const it of items) {
        const b = BALLS.find((x) => x.id === it.dataset.id), own = owned(b);
        it.classList.toggle('is-locked', !own); it.classList.toggle('is-eq', b.id === eq); it.classList.toggle('is-sel', b.id === sel);
        it.querySelector('.bl-item-badge').innerHTML = b.id === eq ? icon('check', { size: 14 }) : own ? '' : icon('lock', { size: 16 });
      }
      el.querySelector('.bl-count').textContent = `${BALLS.filter(owned).length} of ${BALLS.length}`;
    }
    function paintInfo(pop = true) {
      const b = BALLS.find((x) => x.id === sel), r = RARITY[b.rarity], own = owned(b), eq = (app.state.ball || 'classic') === b.id;
      stageEl.style.setProperty('--c1', b.colors[1]); stageEl.style.setProperty('--c0', b.colors[0]);
      stageEl.dataset.ball = b.id;
      const rar = titleEl.querySelector('.rarity'); rar.className = `rarity rar-${b.rarity}`; rar.textContent = r.name;
      titleEl.querySelector('h1').textContent = b.name;
      trail.innerHTML = `Trail: ${TRAIL_NAME[b.id] || b.trail}`;
      how.querySelector('.bl-how-ic').innerHTML = own ? icon('check', { size: 22 }) : icon(routeOf(b.how) === 'pass' ? 'pass' : routeOf(b.how) === 'trophyroad' ? 'trophy' : routeOf(b.how) === 'shop' ? 'bag' : 'crown', { size: 26 });
      how.classList.toggle('is-own', own);
      how.querySelector('small').textContent = own ? 'In your collection' : 'How to get it';
      how.querySelector('b').textContent = own ? (b.how === 'Starter' ? 'Starter ball' : `From ${b.how.replace(/,.*/, '')}`) : b.how;
      const go = routeOf(b.how);
      act.innerHTML = eq
        ? `<button class="btn btn-sm" type="button" disabled>${icon('check', { size: 18 })} Equipped</button>`
        : own ? `<button class="btn btn-sun btn-lg breathe" type="button" data-equip>Equip</button>`
          : go ? `<button class="btn btn-sun btn-lg" type="button" data-get="${go}"><span class="stack">Get it<span class="sub">${ROUTE_NAME[go]}</span></span></button>`
            : `<button class="btn btn-lg" type="button" data-toast="${b.how}: keep climbing">Locked</button>`;
      if (pop && !fx.reduced()) { fx.enter(titleEl, { from: 'pop', dur: 380 }); fx.enter(act.firstElementChild, { from: 'pop', delay: 80, dur: 380 }); }
    }
    function select(id, { drop = true } = {}) {
      if (id === sel && drop) { stage.drop(id); return; }
      sel = id; paintShelf(); paintInfo();
      if (drop) stage.drop(id); else stage.set(id);
      const it = items.find((x) => x.dataset.id === id);
      if (it && !fx.reduced()) it.querySelector('.bl-item-ball').animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-22px) scale(1.12)', offset: 0.4 }, { transform: 'translateY(-10px) scale(1.04)' }], { duration: 380, easing: fx.EASE.out });
    }

    shelves.addEventListener('click', (e) => { const it = e.target.closest('.bl-item'); if (it) { select(it.dataset.id); sfx.pick(); } });
    act.addEventListener('click', (e) => {
      if (e.target.closest('[data-equip]')) {
        const b = BALLS.find((x) => x.id === sel);
        app.set({ ball: b.id });
        stage.drop(b.id);
        sfx.equip();
        setTimeout(() => {
          fx.burst(canvas, { color: b.colors[1], n: 18, spread: 120 });
          fx.word(canvas, 'Equipped!', { color: '#ffcf33', size: 34, rise: 70 });
          const it = items.find((x) => x.dataset.id === b.id);
          paintShelf(); paintInfo(true);
          if (it) fx.burst(it, { color: '#1fb455', n: 10, spread: 50, ring: true });
        }, 520);
      } else if (e.target.closest('[data-get]')) app.go(e.target.closest('[data-get]').dataset.get);
    });
    // a small speaker toggle: the bounce sounds follow the game's sound setting
    const paintSound = () => { const on = app.state.settings?.sound !== false; soundBtn.innerHTML = icon(on ? 'sound' : 'mute', { size: 18 }); soundBtn.setAttribute('aria-pressed', String(on)); };
    soundBtn.addEventListener('click', () => { app.set({ settings: { ...app.state.settings, sound: app.state.settings?.sound === false } }); paintSound(); app.toast(app.state.settings.sound ? 'Sound on' : 'Sound off', { icon: app.state.settings.sound ? 'sound' : 'mute' }); });
    // tap the stage: the ball pops up again
    canvas.addEventListener('click', () => stage.drop(sel));
    canvas.style.cursor = 'pointer';

    return {
      enter(params = {}) {
        sel = params.id && BALLS.some((b) => b.id === params.id) ? params.id : (app.state.ball || 'classic');
        paintShelf(); paintInfo(false); paintSound();
        stage.set(sel); stage.start(); stage.drop(sel);
        fx.stagger([el.querySelector('.bl-info'), el.querySelector('.bl-rule'), el.querySelector('.bl-body .section-title')], { delay: 160, step: 60 });
        fx.stagger(items, { from: 'pop', delay: 260, step: 45 });
        // preload every skin so switching never flickers
        BALLS.forEach((b) => img(ballSkin(b.id)));
      },
      leave() { stage.stop(); },
    };
  },
};
