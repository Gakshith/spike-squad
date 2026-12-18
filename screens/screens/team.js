// Team: your five on a small court (two front, one middle, two back) and every character as a card.
// Move players by dragging one onto another place, or tap one, then tap where it should go.
import { CHARACTERS, RARITY, COMBOS, BALLS, art, charById } from '../data.js';
import * as fx from '../fx.js';
import { icon } from '../icons.js';
import { ballHTML, sfx, setSoundSource, SILHOUETTE } from './_collect.js';

// Where each place stands on the court, in % of the court box; h = sprite height in % of the court height.
const SPOTS = {
  fl:  { x: 28, y: 40, h: 40, role: 'Front' },
  fr:  { x: 72, y: 40, h: 40, role: 'Front' },
  mid: { x: 50, y: 65, h: 45, role: 'Middle' },
  bl:  { x: 23, y: 93, h: 50, role: 'Back' },
  br:  { x: 77, y: 93, h: 50, role: 'Back' },
};
const ORDER = ['fl', 'fr', 'mid', 'bl', 'br'];
const roleOf = (team, id) => { const s = ORDER.find((k) => team[k] === id); return s ? SPOTS[s].role : null; };

export default {
  id: 'team',
  title: 'Team',
  tab: 'team',
  bar: 'full',
  mount(el, app) {
    setSoundSource(() => app.state.settings?.sound !== false);
    el.classList.add('full-bleed');
    el.innerHTML = `
      <div class="tm-scene">
        <div class="tm-lights" aria-hidden="true"><i class="l1"></i><i class="l2"></i></div>
        <header class="tm-head">
          <div class="tm-title"><h1 class="h1 stroke">Your Squad</h1><p class="tm-hint">Drag a player onto another place</p></div>
          <button class="tm-balls press" type="button" aria-label="Balls"></button>
        </header>
        <div class="tm-court" aria-label="Court">
          <svg class="tm-sand" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path d="M14 16 L86 16 L100 100 L0 100 Z" fill="#f3dfb2"/>
            <path d="M14 16 L86 16 L100 100 L0 100 Z" fill="none" stroke="#fffaf0" stroke-width="1.1" vector-effect="non-scaling-stroke" style="stroke-width:4px"/>
            <path d="M10.6 50 L89.4 50" stroke="#fffaf0" style="stroke-width:3px" vector-effect="non-scaling-stroke"/>
            <path d="M14 16 L86 16 L100 100 L0 100 Z" fill="none" stroke="#e2c487" vector-effect="non-scaling-stroke" style="stroke-width:2px" transform="translate(0 1.2)"/>
          </svg>
          <div class="tm-net" aria-hidden="true"><i class="post l"></i><i class="post r"></i><i class="mesh"></i><i class="tape"></i></div>
          <svg class="tm-link" aria-hidden="true"><path class="ink" d=""/><path class="sun" d=""/></svg>
          <div class="tm-players"></div>
        </div>
        <div class="tm-combos"><span class="tm-combos-h">Combos</span><div class="tm-combo-row"></div></div>
      </div>
      <section class="tm-sheet">
        <div class="section-title"><h2 class="h2 stroke-s">Characters</h2><span class="tm-count plate"></span></div>
        <div class="tm-grid"></div>
      </section>`;

    const court = el.querySelector('.tm-court'), layer = el.querySelector('.tm-players');
    const hint = el.querySelector('.tm-hint'), link = el.querySelector('.tm-link');
    const ballsBtn = el.querySelector('.tm-balls');
    const sprites = {};      // char id -> element
    let picked = null;       // char id
    let team = { ...app.state.team };

    // ───────── players on court
    function makeSprite(id) {
      const c = charById(id);
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'tm-p'; b.dataset.id = id; b.style.setProperty('--a', c.accent);
      b.setAttribute('aria-label', `${c.name}. Tap to move`);
      b.innerHTML = `<span class="tm-p-disc"></span><span class="tm-p-ring"></span>
        <span class="tm-p-body"><span class="tm-p-idle"><img src="${art.full(id)}" alt="" draggable="false"></span></span>
        <span class="tm-p-role"></span><span class="tm-p-tag">${c.name}</span>`;
      layer.append(b);
      return b;
    }
    function place(id, slot) {
      const s = SPOTS[slot], b = sprites[id];
      b.dataset.slot = slot;
      b.querySelector('.tm-p-role').textContent = s.role;
      b.style.left = s.x + '%'; b.style.top = s.y + '%'; b.style.setProperty('--h', s.h);
      b.style.zIndex = String(Math.round(s.y));
      b.querySelector('.tm-p-idle').style.animationDelay = `${-ORDER.indexOf(slot) * 0.37}s`;
    }
    for (const slot of ORDER) { sprites[team[slot]] = makeSprite(team[slot]); place(team[slot], slot); }

    // Read a sprite's foot point and height in local (unscaled) pixels, transform included.
    const k = () => court.offsetWidth / court.getBoundingClientRect().width || 1;
    const foot = (b) => { const r = b.querySelector('.tm-p-body').getBoundingClientRect(), c = court.getBoundingClientRect(), f = k(); return { x: (r.left + r.width / 2 - c.left) * f, y: (r.bottom - c.top) * f, h: r.height * f }; };
    const spotPx = (slot) => ({ x: SPOTS[slot].x / 100 * court.offsetWidth, y: SPOTS[slot].y / 100 * court.offsetHeight });

    // Move a sprite to its new slot from where it is drawn now: a hop in an arc, then a squash on landing.
    function hopTo(b, from, { hop = 70, dur = 560, delay = 0 } = {}) {
      b.style.transform = '';
      const to = foot(b);
      const dx = from.x - to.x, dy = from.y - to.y, s = from.h / to.h;
      const body = b.querySelector('.tm-p-body');
      if (fx.reduced()) return Promise.resolve();
      const a = b.animate([
        { transform: `translate(${dx}px, ${dy}px) scale(${s})` },
        { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - hop}px) scale(${(s + 1) / 2 * 1.06})`, offset: 0.5 },
        { transform: 'translate(0, 0) scale(1)' }],
      { duration: dur, delay, easing: 'cubic-bezier(.33, 0, .4, 1)', fill: 'backwards' });
      body.animate([{ transform: 'scale(1, 1)' }, { transform: 'scale(.92, 1.08)', offset: 0.3 }, { transform: 'scale(1, 1)', offset: 0.7 }, { transform: 'scale(1, 1)' }], { duration: dur, delay, easing: 'ease-out' });
      return a.finished.then(() => {
        body.animate([{ transform: 'scale(1.18, .8)' }, { transform: 'scale(.94, 1.07)', offset: 0.45 }, { transform: 'scale(1, 1)' }], { duration: 380, easing: 'ease-out' });
        dust(b); sfx.land();
      }).catch(() => {});
    }
    function dust(b) {
      if (fx.reduced()) return;
      const p = foot(b);
      for (let i = 0; i < 7; i++) {
        const d = document.createElement('i'); d.className = 'tm-dust'; layer.append(d);
        const side = i % 2 ? 1 : -1, dist = 18 + Math.random() * 26;
        d.animate([
          { transform: `translate(${p.x}px, ${p.y - 4}px) translate(-50%, -50%) scale(.4)`, opacity: 0.95 },
          { transform: `translate(${p.x + side * dist}px, ${p.y - 8 - Math.random() * 14}px) translate(-50%, -50%) scale(${1 + Math.random()})`, opacity: 0 }],
        { duration: 520 + Math.random() * 200, easing: fx.EASE.out }).finished.then(() => d.remove(), () => d.remove());
      }
    }
    function jump(b) {
      if (fx.reduced()) return;
      b.querySelector('.tm-p-body').animate([
        { transform: 'translateY(0) scale(1, 1)' }, { transform: 'translateY(0) scale(1.12, .86)', offset: 0.12 },
        { transform: 'translateY(-34px) scale(.92, 1.1)', offset: 0.42 }, { transform: 'translateY(0) scale(1.1, .9)', offset: 0.78 },
        { transform: 'translateY(0) scale(1, 1)' }], { duration: 560, easing: 'ease-out' });
    }

    function swap(aId, bSlot, { fromA } = {}) {
      const aSlot = ORDER.find((s) => team[s] === aId), bId = team[bSlot];
      if (!aSlot || aSlot === bSlot) return;
      const A = sprites[aId], B = sprites[bId];
      const fa = fromA || foot(A), fb = foot(B);
      team = { ...team, [aSlot]: bId, [bSlot]: aId };
      place(aId, bSlot); place(bId, aSlot);
      hopTo(A, fa, { hop: fromA ? 22 : 80, dur: fromA ? 320 : 560 });
      hopTo(B, fb, { hop: 64, dur: 600, delay: fromA ? 40 : 90 });
      sfx.swap();
      app.set({ team });
      hint.textContent = `${charById(aId).name} to ${SPOTS[bSlot].role.toLowerCase()}, ${charById(bId).name} to ${SPOTS[aSlot].role.toLowerCase()}`;
      refreshCards();
    }

    function setPicked(id) {
      picked = id;
      for (const [cid, b] of Object.entries(sprites)) { b.classList.toggle('is-picked', cid === id); b.classList.toggle('is-target', !!id && cid !== id); }
      court.classList.toggle('picking', !!id);
      hint.textContent = id ? `Now tap where ${charById(id).name} should stand` : 'Drag a player onto another place';
      if (id) { jump(sprites[id]); sfx.pick(); }
    }

    // ───────── drag and tap
    let drag = null;
    const nearest = (x, y, self) => {
      let best = null, bd = 64;
      for (const s of ORDER) { if (team[s] === self) continue; const p = spotPx(s), d = Math.hypot(p.x - x, (p.y - y) * 0.9 - SPOTS[s].h * 0.6); if (d < bd) { bd = d; best = s; } }
      return best;
    };
    layer.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('.tm-p'); if (!b) return;
      e.preventDefault();
      const c = court.getBoundingClientRect(), f = k();
      drag = { b, id: b.dataset.id, x0: e.clientX, y0: e.clientY, on: false, f, cx: c.left, cy: c.top, vx: 0, lx: e.clientX, target: null, pid: e.pointerId };
      b.setPointerCapture(e.pointerId);
    });
    layer.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.pid) return;
      const dx = (e.clientX - drag.x0) * drag.f, dy = (e.clientY - drag.y0) * drag.f;
      if (!drag.on && Math.hypot(dx, dy) > 7) {
        drag.on = true; setPicked(null); drag.b.classList.add('is-drag'); court.classList.add('dragging'); sfx.pick();
      }
      if (!drag.on) return;
      drag.vx = drag.vx * 0.7 + (e.clientX - drag.lx) * 0.3; drag.lx = e.clientX;
      const tilt = Math.max(-14, Math.min(14, drag.vx * 1.6));
      drag.b.style.transform = `translate(${dx}px, ${dy - 18}px) rotate(${tilt}deg) scale(1.12)`;
      const fp = foot(drag.b);
      const t = nearest(fp.x, fp.y - 10, drag.id);
      if (t !== drag.target) {
        if (drag.target) sprites[team[drag.target]].classList.remove('is-room');
        drag.target = t;
        if (t) {
          const o = sprites[team[t]]; o.classList.add('is-room');
          o.style.setProperty('--room', (SPOTS[t].x < 50 ? -1 : 1) * 16 + 'px');
        }
        for (const s of ORDER) court.querySelector(`.tm-p[data-slot="${s}"]`)?.classList.toggle('is-hot', s === t);
      }
    });
    const endDrag = (e) => {
      if (!drag || e.pointerId !== drag.pid) return;
      const d = drag; drag = null;
      court.classList.remove('dragging');
      if (!d.on) {                                          // a tap
        d.b.style.transform = '';
        if (picked && picked !== d.id) { const to = sprites[d.id].dataset.slot, who = picked; setPicked(null); swap(who, to); }
        else setPicked(picked === d.id ? null : d.id);
        return;
      }
      const from = foot(d.b);
      d.b.classList.remove('is-drag');
      for (const b of Object.values(sprites)) b.classList.remove('is-room', 'is-hot');
      if (d.target) swap(d.id, d.target, { fromA: from });
      else hopTo(d.b, from, { hop: 16, dur: 300 });
    };
    layer.addEventListener('pointerup', endDrag);
    layer.addEventListener('pointercancel', endDrag);
    court.addEventListener('click', (e) => { if (!e.target.closest('.tm-p') && picked) setPicked(null); });
    layer.addEventListener('keydown', (e) => {             // keyboard: Enter picks, Enter on another swaps
      const b = e.target.closest('.tm-p'); if (!b || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      if (picked && picked !== b.dataset.id) { const who = picked; setPicked(null); swap(who, b.dataset.slot); } else setPicked(picked === b.dataset.id ? null : b.dataset.id);
    });

    // ───────── combos: tap one and its pair jumps together, joined by a spark line
    const combosRow = el.querySelector('.tm-combo-row');
    combosRow.innerHTML = COMBOS.map((c) => {
      const [a, b] = c.kinds;
      return `<button class="tm-combo press" type="button" data-id="${c.id}">
        <span class="tm-combo-faces"><img src="${art.bust(a)}" alt="" style="--a:${charById(a).accent}"><img src="${art.bust(b)}" alt="" style="--a:${charById(b).accent}"></span>
        <span class="tm-combo-name">${c.name}</span></button>`;
    }).join('');
    let linkTimer = 0;
    combosRow.addEventListener('click', (e) => {
      const btn = e.target.closest('.tm-combo'); if (!btn) return;
      const c = COMBOS.find((x) => x.id === btn.dataset.id), [a, b] = c.kinds;
      setPicked(null);
      jump(sprites[a]); setTimeout(() => jump(sprites[b]), 90);
      // a bead chain bowed out sideways between their chests (pixels, so the dots stay round)
      const p = foot(sprites[a]), q = foot(sprites[b]);
      const P = { x: p.x, y: p.y - p.h * 0.5 }, Q = { x: q.x, y: q.y - q.h * 0.5 };
      const mx = (P.x + Q.x) / 2, my = (P.y + Q.y) / 2, dx = Q.x - P.x, dy = Q.y - P.y, L = Math.hypot(dx, dy) || 1;
      const side = mx < court.offsetWidth / 2 ? -1 : 1, bow = 0.32 * L;
      let nx = -dy / L, ny = dx / L; if (nx * side < 0) { nx = -nx; ny = -ny; }
      const d = `M${P.x} ${P.y} Q${mx + nx * bow} ${my + ny * bow} ${Q.x} ${Q.y}`;
      link.setAttribute('viewBox', `0 0 ${court.offsetWidth} ${court.offsetHeight}`);
      link.querySelectorAll('path').forEach((x) => x.setAttribute('d', d));
      link.classList.remove('on'); void link.offsetWidth; link.classList.add('on');
      for (const [cid, sp] of Object.entries(sprites)) sp.classList.toggle('is-combo', cid === a || cid === b);
      clearTimeout(linkTimer); linkTimer = setTimeout(() => { link.classList.remove('on'); for (const sp of Object.values(sprites)) sp.classList.remove('is-combo'); }, 2400);
      app.toast(`${c.name}: ${c.desc}`);
      sfx.equip();
    });

    // ───────── the collection
    const grid = el.querySelector('.tm-grid');
    grid.innerHTML = CHARACTERS.map((c) => {
      const r = RARITY[c.rarity];
      if (!c.owned) return `<button class="tm-card is-locked press" type="button" data-id="${c.id}" style="--a:${c.accent};--r:${r.color}">
          <span class="tm-card-plate"></span>${SILHOUETTE}
          <span class="tm-card-rar">${r.name}</span>
          <span class="tm-card-lock">${icon('lock', { size: 22 })}</span>
          <span class="tm-card-name">${c.name}</span>
          <span class="tm-card-how">${c.unlock}</span></button>`;
      const pct = Math.min(100, Math.round((c.cards / c.cardsNext) * 100));
      return `<button class="tm-card press" type="button" data-id="${c.id}" style="--a:${c.accent};--r:${r.color}">
          <span class="tm-card-plate"><i></i></span>
          <img class="tm-card-art" src="${art.bust(c.id)}" alt="" draggable="false">
          <span class="tm-card-rar">${r.name}</span>
          <span class="tm-card-role"></span>
          <span class="tm-card-name">${c.name}</span>
          <span class="tm-card-lv"><b>Lv ${c.level}</b><span class="tm-card-bar"><i style="width:${pct}%"></i></span><small>${c.cards}/${c.cardsNext}</small></span></button>`;
    }).join('');
    const owned = CHARACTERS.filter((c) => c.owned).length;
    el.querySelector('.tm-count').textContent = `${owned} of ${CHARACTERS.length}`;
    function refreshCards() {
      grid.querySelectorAll('.tm-card:not(.is-locked)').forEach((card) => {
        const r = roleOf(team, card.dataset.id); card.querySelector('.tm-card-role').textContent = r || '';
      });
    }
    refreshCards();
    grid.addEventListener('click', (e) => { const card = e.target.closest('.tm-card'); if (card) app.go('character', { id: card.dataset.id }); });

    // ───────── balls link
    function paintBalls() {
      const b = BALLS.find((x) => x.id === (app.state.ball || 'classic')) || BALLS[0];
      ballsBtn.innerHTML = `${ballHTML(b.id, { spin: 7 })}<span class="tm-balls-t"><b>Balls</b><small>${b.name}</small></span>${icon('chevron', { size: 16 })}`;
    }
    paintBalls();
    ballsBtn.addEventListener('click', () => app.go('balls'));
    app.on && app.on('change', () => {
      if (app.state.team && ORDER.some((s) => app.state.team[s] !== team[s])) {
        team = { ...app.state.team }; for (const s of ORDER) place(team[s], s); refreshCards();
      }
      paintBalls();
    });

    return {
      enter(params = {}) {
        setPicked(null);
        const cards = [...grid.children];
        fx.stagger(el.querySelectorAll('.tm-head > *'), { from: 'down', step: 60 });
        // players drop onto the court one after another
        if (!fx.reduced()) ORDER.forEach((s, i) => {
          const b = sprites[team[s]];
          b.animate([{ transform: 'translateY(-260px)', opacity: 0 }, { transform: 'translateY(0)', opacity: 1, offset: 0.7 }, { transform: 'translateY(0)', opacity: 1 }],
            { duration: 520, delay: 80 + i * 70, easing: 'cubic-bezier(.5, 0, .9, .6)', fill: 'backwards' })
            .finished.then(() => { b.querySelector('.tm-p-body').animate([{ transform: 'scale(1.16, .82)' }, { transform: 'scale(.96, 1.05)', offset: 0.5 }, { transform: 'scale(1)' }], { duration: 360, easing: 'ease-out' }); dust(b); }, () => {});
        });
        fx.stagger(combosRow.children, { from: 'up', delay: 420, step: 60 });
        fx.stagger(cards, { from: 'pop', delay: 300, step: 40 });
        if (params.pick && sprites[params.pick]) setTimeout(() => setPicked(params.pick), 700);
      },
      leave() { setPicked(null); clearTimeout(linkTimer); link.classList.remove('on'); for (const sp of Object.values(sprites)) sp.classList.remove('is-combo'); },
    };
  },
};
