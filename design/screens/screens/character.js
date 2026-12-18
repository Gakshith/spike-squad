// Character: one hero, big. Power with a live demo, speed and reach from the real numbers, combos, outfits,
// and the way into the team (or how to unlock). Works for every character: #/character?id=<id>.
import { CHARACTERS, RARITY, COMBOS, art, charById, statOf, SPEED, REACH } from '../data.js';
import * as fx from '../fx.js';
import { icon } from '../icons.js';
import { powerDemo, setSoundSource, sfx, SILHOUETTE } from './_collect.js';

// Power styles from T.power in src/match.js.
const STYLE = { ember: 'fire', glace: 'ice', mirage: 'twin', boulder: 'heavy', wisp: 'ghost' };
// Outfits: names and sources are placeholders (the season outfit is real data: Lantern Ember).
const OUTFITS = {
  ember:   [['Classic', 'own'], ['Lantern Ember', 'Season 3 pass', 'pass'], ['Lava Libero', 'Shop, 250 diamonds', 'shop'], ['Champion Ember', 'Champion league', 'trophyroad']],
  glace:   [['Classic', 'own'], ['Beach Glace', 'Starter Pack', 'shop'], ['Glacier King', 'Season 4 pass', 'pass'], ['Champion Glace', 'Champion league', 'trophyroad']],
  mirage:  [['Classic', 'own'], ['Night Jester', 'Shop, 250 diamonds', 'shop'], ['Mirror Mirage', 'Season 4 pass', 'pass'], ['Champion Mirage', 'Champion league', 'trophyroad']],
  boulder: [['Classic', 'own'], ['Mossback', 'Trophy road, 1,800', 'trophyroad'], ['Granite Guard', 'Shop, 250 diamonds', 'shop'], ['Champion Boulder', 'Champion league', 'trophyroad']],
  wisp:    [['Classic', 'own'], ['Sky Courier', 'Season 4 pass', 'pass'], ['Lantern Wisp', 'Shop, 250 diamonds', 'shop'], ['Champion Wisp', 'Champion league', 'trophyroad']],
};
const ORDER = ['fl', 'fr', 'mid', 'bl', 'br'];
const ROLE = { fl: 'Front', fr: 'Front', mid: 'Middle', bl: 'Back', br: 'Back' };
const routeOf = (how = '') => /pass/i.test(how) ? 'pass' : /trophy|league/i.test(how) ? 'trophyroad' : 'shop';

let appRef = null;
export default {
  id: 'character',
  get title() { return charById(appRef?.params?.id)?.name || 'Character'; },
  tab: null,
  bar: 'back',
  mount(el, app) {
    appRef = app;
    setSoundSource(() => app.state.settings?.sound !== false);
    el.classList.add('full-bleed');
    el.innerHTML = `
      <div class="ch-stage">
        <div class="ch-rays" aria-hidden="true"></div>
        <div class="ch-podium" aria-hidden="true"></div>
        <button class="ch-hero press" type="button" aria-label="Say hi"></button>
        <div class="ch-bubble" aria-hidden="true"></div>
        <button class="ch-nav prev btn btn-dark btn-icon btn-round btn-sm" type="button" aria-label="Previous character">${icon('back', { size: 20 })}</button>
        <button class="ch-nav next btn btn-dark btn-icon btn-round btn-sm" type="button" aria-label="Next character">${icon('chevron', { size: 20 })}</button>
        <div class="ch-dots" aria-hidden="true"></div>
      </div>
      <div class="ch-body">
        <div class="ch-name"></div>
        <div class="ch-cards"></div>
      </div>
      <div class="ch-action"></div>`;

    const stage = el.querySelector('.ch-stage'), hero = el.querySelector('.ch-hero'), bubble = el.querySelector('.ch-bubble');
    const nameEl = el.querySelector('.ch-name'), cards = el.querySelector('.ch-cards'), action = el.querySelector('.ch-action');
    const dots = el.querySelector('.ch-dots');
    const all = CHARACTERS;
    let cur = null, demo = null, bubbleT = 0;

    function inTeam(id) { const s = ORDER.find((k) => app.state.team[k] === id); return s ? ROLE[s] : null; }

    function render(id, dir = 0) {
      const c = charById(id) || all[0]; cur = c.id;
      const t = document.querySelector('#phone [data-k="title"]'); if (t) t.textContent = c.name;   // the top bar's title follows the hero
      const r = RARITY[c.rarity], st = statOf(c), locked = !c.owned;
      el.style.setProperty('--a', c.accent);
      stage.classList.toggle('is-locked', locked);
      hero.innerHTML = locked ? SILHOUETTE : `<span class="ch-hero-idle"><img src="${art.full(c.id)}" alt="${c.name}" draggable="false"></span>`;
      dots.innerHTML = all.map((x) => `<i class="${x.id === c.id ? 'on' : ''} ${x.owned ? '' : 'lk'}"></i>`).join('');
      const role = inTeam(c.id);
      nameEl.innerHTML = `
        <div class="ch-tags"><span class="rarity rar-${c.rarity}">${r.name}</span>${role ? `<span class="tag tag-blue">${role}</span>` : ''}${locked ? '<span class="tag tag-light">Locked</span>' : ''}</div>
        <h1 class="h1 stroke">${c.name}</h1>
        <p class="ch-line">${locked ? 'Coming soon' : c.line}</p>
        ${locked ? '' : `<div class="ch-level"><span class="ch-lv">Lv ${c.level}</span><div class="prog prog-lg" style="--p:${Math.min(1, c.cards / c.cardsNext)}"><i></i><span>${c.cards} / ${c.cardsNext} cards</span></div></div>`}`;

      const combos = COMBOS.filter((x) => x.kinds.includes(c.id));
      const outfits = OUTFITS[c.id] || [];
      cards.innerHTML = `
        <section class="card ch-power">
          <div class="band" style="--band: var(--a)">${icon('bolt', { size: 18 })} Power</div>
          <div class="ch-power-head"><h2 class="h2">${c.power}</h2></div>
          <p class="ch-desc">${c.desc}</p>
          ${locked ? '' : `<canvas class="ch-demo" aria-label="${c.power} demo"></canvas>`}
        </section>
        <section class="card ch-stats">
          <div class="ch-stat"><span class="ch-stat-k">${icon('bolt', { size: 20 })}Speed</span><div class="prog prog-blue" style="--p:${st.speed}"><i></i></div><b>${c.speed.toFixed(1)}<small> m/s</small></b></div>
          <div class="ch-stat"><span class="ch-stat-k">${icon('shield', { size: 20, cls: 'ch-ic-reach' })}Reach</span><div class="prog prog-violet" style="--p:${st.reach}"><i></i></div><b>${c.reach.toFixed(2)}<small> m</small></b></div>
          <p class="ch-stat-note">${statNote(c)}</p>
        </section>
        ${combos.length && !locked ? `<section class="ch-sec"><div class="section-title"><h2 class="h3 stroke-s">Combos</h2></div>
          ${combos.map((x) => { const p = charById(x.kinds.find((k) => k !== c.id)); return `
            <button class="card ch-combo press" type="button" data-partner="${p.id}">
              <span class="ch-pair"><span class="portrait m round" style="--accent:${c.accent}"><img src="${art.bust(c.id)}" alt=""></span><span class="ch-plus">${icon('plus', { size: 16 })}</span><span class="portrait m round" style="--accent:${p.accent}"><img src="${art.bust(p.id)}" alt="${p.name}"></span></span>
              <span class="ch-combo-t"><b>${x.name}</b><small>With ${p.name}: ${x.desc}</small></span>${icon('chevron', { size: 18 })}
            </button>`; }).join('')}</section>` : ''}
        ${!locked ? `<section class="ch-sec"><div class="section-title"><h2 class="h3 stroke-s">Outfits</h2><span class="plate">1 / ${outfits.length}</span></div>
          <div class="ch-outfits">${outfits.map(([name, how, go], i) => `
            <button class="ch-outfit press ${i ? 'is-locked' : 'is-on'}" type="button" data-i="${i}" data-go-to="${go || ''}" data-how="${how}">
              <span class="ch-outfit-art"><img src="${art.bust(c.id)}" alt=""></span>
              ${i ? `<span class="ch-outfit-lock">${icon('lock', { size: 18 })}</span>` : `<span class="ch-outfit-on">${icon('check', { size: 14 })}</span>`}
              <b>${name}</b><small>${i ? how : 'Wearing'}</small></button>`).join('')}</div></section>` : ''}`;

      const role2 = inTeam(c.id);
      action.innerHTML = locked
        ? `<button class="btn btn-sun btn-lg btn-block breathe" type="button" data-unlock><span class="stack">How to unlock<span class="sub">${c.unlock}</span></span></button>`
        : `<button class="btn btn-sun btn-lg btn-block" type="button" data-move><span class="stack">${role2 ? 'Move in team' : 'Put in team'}<span class="sub">${role2 ? 'Plays ' + role2.toLowerCase() : 'Choose a place'}</span></span></button>`;

      // motion
      demo && demo.stop(); demo = null;
      const cv = cards.querySelector('.ch-demo');
      if (cv) { demo = powerDemo(cv, STYLE[c.id], c.accent, art.bust(c.id)); demo.start(); }
      if (!fx.reduced()) {
        if (dir) {
          hero.animate([{ transform: `translateX(${dir * 120}px) rotate(${dir * 8}deg)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: fx.EASE.out });
        } else {
          hero.animate([{ transform: 'translateY(-420px)' }, { transform: 'translateY(0)', offset: 0.62 }, { transform: 'translateY(0) scale(1.14, .84)', offset: 0.76 }, { transform: 'translateY(0) scale(.96, 1.05)', offset: 0.9 }, { transform: 'none' }],
            { duration: 760, easing: 'cubic-bezier(.45, 0, .8, .5)' });
          el.querySelector('.ch-podium').animate([{ transform: 'translateX(-50%) scale(1)' }, { transform: 'translateX(-50%) scale(1)', offset: 0.6 }, { transform: 'translateX(-50%) scale(1.12, .9)', offset: 0.72 }, { transform: 'translateX(-50%) scale(1)' }], { duration: 760 });
          setTimeout(() => !locked && fx.burst(hero.querySelector('img') ? el.querySelector('.ch-podium') : hero, { color: c.accent, n: 12, spread: 90 }), 480);
        }
        fx.enter(nameEl.querySelector('h1'), { from: 'pop', delay: dir ? 60 : 300 });
        fx.stagger([nameEl.querySelector('.ch-tags'), nameEl.querySelector('.ch-line'), nameEl.querySelector('.ch-level')], { delay: dir ? 80 : 360, step: 50 });
        fx.stagger(cards.children, { delay: dir ? 100 : 420, step: 70 });
        fx.enter(action, { from: 'up', delay: dir ? 120 : 520 });
        // bars fill from empty
        cards.querySelectorAll('.ch-stats .prog').forEach((p, i) => {
          const v = p.style.getPropertyValue('--p'); p.style.setProperty('--p', 0);
          requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => p.style.setProperty('--p', v), 520 + i * 120)));
        });
      }
    }
    function statNote(c) {
      const five = all.filter((x) => x.owned), nth = ['', 'fastest', '2nd fastest', '3rd fastest', '4th fastest', 'slowest'];
      const rank = 1 + five.filter((x) => x.speed > c.speed).length, long = c.reach >= Math.max(...five.map((x) => x.reach));
      const sp = `The ${nth[Math.min(5, rank)]} of your five on the sand`;
      return long ? `${sp}, with the longest reach: blocks what others miss.` : `${sp}. Standard reach at the net.`;
    }

    function step(d) {
      const i = all.findIndex((x) => x.id === cur), n = all[(i + d + all.length) % all.length];
      app.params = { ...app.params, id: n.id };
      history.replaceState(null, '', `#/character?id=${n.id}`);
      el.scrollTo({ top: 0, behavior: fx.reduced() ? 'auto' : 'smooth' });
      render(n.id, d);
      sfx.pick();
    }
    el.querySelector('.ch-nav.prev').addEventListener('click', () => step(-1));
    el.querySelector('.ch-nav.next').addEventListener('click', () => step(1));
    // swipe on the stage
    let sx = null;
    stage.addEventListener('pointerdown', (e) => { sx = e.clientX; });
    stage.addEventListener('pointerup', (e) => { if (sx != null && Math.abs(e.clientX - sx) > 50) step(e.clientX < sx ? 1 : -1); sx = null; });

    hero.addEventListener('click', () => {
      const c = charById(cur);
      if (!c.owned) { fx.shake(hero); sfx.nope(); return; }
      if (!fx.reduced()) hero.animate([{ transform: 'none' }, { transform: 'scale(1.08, .9)', offset: 0.15 }, { transform: 'translateY(-46px) scale(.95, 1.06)', offset: 0.45 }, { transform: 'scale(1.06, .94)', offset: 0.8 }, { transform: 'none' }], { duration: 620, easing: 'ease-out' });
      sfx.pick();
      bubble.textContent = c.line;
      bubble.classList.remove('on'); void bubble.offsetWidth; bubble.classList.add('on');
      clearTimeout(bubbleT); bubbleT = setTimeout(() => bubble.classList.remove('on'), 2200);
    });

    cards.addEventListener('click', (e) => {
      const p = e.target.closest('[data-partner]');
      if (p) { const i = all.findIndex((x) => x.id === p.dataset.partner), j = all.findIndex((x) => x.id === cur); step(i - j); return; }
      const o = e.target.closest('.ch-outfit');
      if (o) {
        if (o.classList.contains('is-on')) { app.toast(`${charById(cur).name} is wearing this`, { icon: 'check' }); return; }
        const go = o.dataset.goTo;
        app.toast(`${o.querySelector('b').textContent}: ${o.dataset.how}`, { icon: 'lock' });
        if (go) setTimeout(() => app.go(go), 650);
      }
    });
    action.addEventListener('click', (e) => {
      const c = charById(cur);
      if (e.target.closest('[data-move]')) app.go('team', { pick: c.id });
      else if (e.target.closest('[data-unlock]')) app.go(routeOf(c.unlock));
    });

    return {
      enter(params = {}) { render(params.id && charById(params.id) ? params.id : 'ember', 0); },
      leave() { demo && demo.stop(); clearTimeout(bubbleT); bubble.classList.remove('on'); },
    };
  },
};
