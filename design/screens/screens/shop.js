// Shop: few things, each one worth wanting. Money buys looks and time, never power.
// Buying is a moment: a confirm sheet, then the prize drops in and flies home to the top bar.
import { ICON, h, ball, BALLS, fmt, kitCss, reveal, spend, sheet, enter, ticker, endOfDay, full, CHARS } from './_season.js';

kitCss();

// The owner's Squad Club: daily diamonds, a monthly outfit, double coins, no ads. (data.js lists other perks; told the lead.)
const CLUB = {
  name: 'Squad Club', price: '$4.99', per: 'a month',
  perks: [
    { icon: 'gem', big: '20', text: 'diamonds every day' },
    { icon: 'shirt', big: '1', text: 'new outfit each month' },
    { icon: 'coin', big: '×2', text: 'coins from every win' },
    { icon: 'noads', big: 'No', text: 'ads, ever' },
  ],
};

// Diamond piles that grow: more gems and more sparkle per step.
const GEM_SPOTS = [
  [[42, 60, 1.15], [62, 64, .95]],
  [[30, 66, .95], [50, 54, 1.2], [70, 66, .95], [50, 74, .85]],
  [[24, 70, .85], [38, 58, 1], [56, 48, 1.2], [74, 62, .95], [36, 78, .8], [56, 72, .95], [76, 78, .8]],
  [[14, 74, .8], [28, 62, .95], [44, 48, 1.1], [60, 38, 1.3], [76, 52, 1.05], [88, 70, .85], [24, 82, .8], [42, 74, 1], [60, 66, 1.05], [78, 82, .85], [52, 86, .75]],
];
const gemsArt = (lvl) => {
  const tw = [[28, 22], [74, 18], [88, 38], [12, 34]].slice(0, lvl + 1);
  return `<span class="pile gems l${lvl}"><span class="mound"></span>${GEM_SPOTS[lvl].map(([x, y, s], i) => `<i style="left:${x}%;top:${y}%;--s:${s};--r:${(i % 3 - 1) * 12}deg;--k:${i}">${ICON.gem()}</i>`).join('')}
    ${tw.map(([x, y], i) => `<b class="tw" style="left:${x}%;top:${y}%;--d:${i * 0.7}s">${ICON.sparkle()}</b>`).join('')}</span>`;
};
const coinsArt = (lvl) => {
  const stacks = [[[50, 3]], [[34, 4], [64, 3]], [[24, 4], [50, 6], [76, 4]]][lvl];
  return `<span class="pile coins l${lvl}">${stacks.map(([x, n]) => Array.from({ length: n }, (_, i) =>
    `<i style="left:${x}%;top:${78 - i * 10}%">${ICON.coin()}</i>`).join('')).join('')}</span>`;
};
const noAds = () => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.4" y="6" width="17.2" height="12" rx="3" fill="#fffaf0" stroke="#14203d" stroke-width="1.7"/><path d="M8.2 15l1.9-5.4L12 15M8.8 13.4h2.6" fill="none" stroke="#14203d" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M13.8 9.6v5.4h1.2a2.7 2.7 0 0 0 0-5.4z" fill="none" stroke="#14203d" stroke-width="1.5" stroke-linejoin="round"/><path d="M4 20 20 4" stroke="#e5484d" stroke-width="2.6" stroke-linecap="round"/></svg>`;
const perkIcon = (p) => (p.icon === 'noads' ? noAds() : p.icon === 'shirt' ? ICON.shirt('#ff7a1a') : ICON[p.icon]());

export default {
  id: 'shop', title: 'Shop', tab: 'shop', bar: 'full',
  mount(el, app) {
    const shop = app.state.shop || {};
    const starter = shop.starter || { name: 'Starter Pack', price: '$1.99', items: [{ kind: 'diamonds', amount: 120 }, { kind: 'coins', amount: 2000 }, { kind: 'outfit', name: 'Beach Glace' }] };
    const offers = (shop.offers || []).filter((o) => !o.owned).slice(0, 2);
    const packs = shop.diamonds || [];
    const coinPacks = shop.coins || [];
    const owned = { starter: false, club: false, offers: new Set() };
    const offerChar = (o) => o.char || 'glace';
    const itemIcon = (it) => (it.kind === 'diamonds' ? ICON.gem() : it.kind === 'coins' ? ICON.coin() : ICON.shirt(CHARS.glace.color));

    el.innerHTML = `
      <div class="section-title" data-in><h2 class="h2">Today</h2><span class="eyebrow on-dark">${ICON.clock()}New in <b class="num" data-until="${endOfDay()}"></b></span></div>
      <div class="offers">${offers.map((o, i) => {
        const outfit = o.kind === 'outfit';
        const c = outfit ? CHARS[offerChar(o)]?.color : (BALLS[o.ball]?.b || '#2f6fe0');
        return `<button class="offer card press ${o.kind}" data-offer="${i}" data-in style="--c:${c}">
          <span class="stage">${outfit
            ? `<span class="disc"></span><img src="${full(offerChar(o))}" alt="" draggable="false">`
            : `<span class="disc"></span><span class="orbit"><i></i><i></i><i></i></span><span class="spin">${ball(o.ball, { spin: true })}</span><span class="floor"></span>`}
            <span class="tag tag-light kind">${outfit ? `${CHARS[offerChar(o)].name} outfit` : 'Ball skin'}</span></span>
          <b class="h3 nm">${o.name}</b>
          <span class="btn btn-sm btn-dark price">${o.cost.kind === 'diamonds' ? ICON.gem() : ICON.coin()}${fmt(o.cost.amount)}</span>
        </button>`;
      }).join('')}</div>

      <section class="starter card" data-in data-sec="starter">
        <span class="ribbon">Once per player</span>
        <div class="st-art"><span class="halo"></span><img src="${full('glace')}" alt="" draggable="false"></div>
        <div class="st-body">
          <span class="eyebrow">For new players</span>
          <h3 class="h2">${starter.name}</h3>
          <ul>${starter.items.map((it) => `<li>${itemIcon(it)}<b>${it.kind === 'outfit' ? it.name : fmt(it.amount)}</b>${it.kind === 'outfit' ? '' : `<span>${it.kind}</span>`}</li>`).join('')}</ul>
          <button class="btn btn-sm btn-green buy" data-buy="starter">${starter.price}</button>
        </div>
      </section>

      <section class="club card-dark" data-in data-sec="club">
        <div class="club-top">
          <span class="crown">${ICON.crown()}</span>
          <div><h3 class="h2 t-sun">${CLUB.name}</h3><p class="muted on-dark">A monthly membership</p></div>
        </div>
        <ul class="perks">${CLUB.perks.map((p) => `<li><span class="pi">${perkIcon(p)}</span><b>${p.big}</b><span>${p.text}</span></li>`).join('')}</ul>
        <div class="club-foot">
          <span class="muted on-dark">Cancel any time</span>
          <button class="btn btn-green buy" data-buy="club"><span class="stack">${CLUB.price}<span class="sub">${CLUB.per}</span></span></button>
        </div>
      </section>

      <button class="passlink card press" data-go="pass" data-in>
        <span class="pi">${ICON.pass()}</span>
        <span class="t"><b class="h3">Season pass</b><span class="muted">${app.state.season?.name || 'This season'} · step ${app.state.season?.step ?? 9} of ${app.state.season?.steps || 30}</span></span>
        <span class="go">${ICON.arrow()}</span>
      </button>

      <div class="section-title" data-in data-sec="diamonds"><h2 class="h2">Diamonds</h2></div>
      <div class="packs">${packs.map((p, i) => `
        <button class="pack gem card press l${i}" data-gems="${i}" data-in>
          ${p.tag === 'Popular' ? '<span class="tag tag-coral ptag">Most popular</span>' : ''}
          <span class="art">${gemsArt(Math.min(i, 3))}</span>
          <b class="amt">${fmt(p.amount)}</b>
          <span class="btn btn-sm btn-green price">${p.price}</span>
        </button>`).join('')}
      </div>

      <div class="section-title" data-in data-sec="coins"><h2 class="h2">Coins</h2><span class="eyebrow on-dark">for diamonds</span></div>
      <div class="packs three">${coinPacks.map((p, i) => `
        <button class="pack coin card press l${i}" data-coins="${i}" data-in>
          <span class="art">${coinsArt(Math.min(i, 2))}</span>
          <b class="amt">${fmt(p.amount)}</b>
          <span class="btn btn-xs btn-dark price">${ICON.gem()}${fmt(p.cost)}</span>
        </button>`).join('')}
      </div>

      <p class="fine" data-in>Prices are placeholders. Everything here is a look or a shortcut. Nothing makes a player stronger.</p>`;

    const tick = ticker(el);

    /* ---------- the confirm sheet ---------- */
    function confirm({ art, title, lines, lead, priceLabel, real, onBuy }) {
      const node = h(`<div class="ss-sheet shop-sheet">
        <div class="art">${art}</div>
        <h3 class="h2">${title}</h3>
        ${lead ? `<p class="lead">${lead}</p>` : ''}
        ${lines ? `<ul class="sl">${lines}</ul>` : ''}
        <div class="row2"><button class="btn" data-no>Not now</button><button class="btn btn-sun btn-lg" data-yes>${priceLabel}</button></div>
        <p class="fine">${real ? 'Design prototype: nothing is charged.' : 'Paid from your balance.'}</p>
      </div>`);
      const s = sheet(app, el, node);
      node.querySelector('[data-no]').addEventListener('click', () => s.close());
      node.querySelector('[data-yes]').addEventListener('click', () => { s.close(); setTimeout(onBuy, 280); });
    }
    const notEnough = (kind, need, btn) => {
      app.fx?.shake?.(btn);
      const have = app.state[kind] ?? 0;
      app.toast(kind === 'diamonds' ? `You need ${fmt(need - have)} more diamonds` : `${fmt(need - have)} more coins: win a few matches`, { icon: kind === 'diamonds' ? 'gem' : 'coin' });
      if (kind === 'diamonds') el.scrollTo({ top: el.querySelector('.packs').offsetTop - 140, behavior: 'smooth' });
    };

    /* ---------- taps ---------- */
    el.addEventListener('click', (e) => {
      const t = e.target.closest('[data-offer],[data-buy],[data-gems],[data-coins]');
      if (!t) return;

      if (t.dataset.offer != null) {
        const o = offers[+t.dataset.offer];
        if (owned.offers.has(o.id)) return app.toast(`${o.name} is already yours`, { icon: 'check' });
        const outfit = o.kind === 'outfit', ch = offerChar(o);
        const prize = outfit ? { kind: 'outfit', char: ch, name: o.name } : { kind: 'ball', id: o.ball };
        const cost = o.cost;
        return confirm({
          art: outfit ? `<span class="sh-char" style="--c:${CHARS[ch].color}"><img src="${full(ch)}" alt=""></span>` : `<span class="sh-ball">${ball(o.ball)}</span>`,
          title: o.name, lead: outfit ? `A new look for ${CHARS[ch].name}. Looks only: it plays the same.` : 'A ball skin with its own trail. Looks only.',
          priceLabel: `<span class="price">${cost.kind === 'diamonds' ? ICON.gem() : ICON.coin()}${fmt(cost.amount)}</span>`,
          onBuy: () => {
            if (!spend(app, cost.kind, cost.amount)) return notEnough(cost.kind, cost.amount, t);
            owned.offers.add(o.id);
            t.classList.add('owned');
            t.querySelector('.price').outerHTML = `<span class="tag tag-green price">${ICON.check()}Yours</span>`;
            reveal(app, el, { prizes: [prize], title: outfit ? 'New outfit!' : 'New ball!' });
          },
        });
      }

      if (t.dataset.buy === 'starter') {
        if (owned.starter) return;
        return confirm({
          art: `<span class="sh-char" style="--c:${CHARS.glace.color}"><img src="${full('glace')}" alt=""></span>`,
          title: starter.name,
          lines: starter.items.map((it) => `<li>${itemIcon(it)} ${it.kind === 'outfit' ? it.name : `${fmt(it.amount)} ${it.kind}`}</li>`).join(''),
          priceLabel: `Buy ${starter.price}`, real: true,
          onBuy: () => {
            owned.starter = true;
            const sec = el.querySelector('.starter');
            sec.classList.add('owned');
            sec.querySelector('.buy').outerHTML = `<span class="tag tag-green done">${ICON.check()} Yours</span>`;
            reveal(app, el, { title: 'Starter Pack!', prizes: starter.items.map((it) => (it.kind === 'outfit' ? { kind: 'outfit', char: 'glace', name: it.name } : { kind: it.kind, amount: it.amount })) });
          },
        });
      }

      if (t.dataset.buy === 'club') {
        if (owned.club) return;
        return confirm({
          art: `<span class="sh-crown">${ICON.crown()}</span>`, title: CLUB.name,
          lines: CLUB.perks.map((p) => `<li>${perkIcon(p)} ${p.big} ${p.text}</li>`).join(''),
          priceLabel: `<span class="stack">Join ${CLUB.price}<span class="sub">${CLUB.per}</span></span>`, real: true,
          onBuy: () => {
            owned.club = true;
            const sec = el.querySelector('.club');
            sec.classList.add('member');
            sec.querySelector('.club-foot').innerHTML = `<span class="muted on-dark">Renews in 30 days</span><span class="tag tag-green done">${ICON.check()} Member</span>`;
            app.fx?.burst?.(sec.querySelector('.crown'), { n: 18 });
            reveal(app, el, { title: 'Welcome to the club', sub: 'Your first 20 diamonds. The rest arrive one day at a time.', prizes: [{ kind: 'diamonds', amount: 20 }] });
          },
        });
      }

      if (t.dataset.gems != null) {
        const i = +t.dataset.gems, p = packs[i];
        return confirm({
          art: `<span class="sh-pile">${gemsArt(Math.min(i, 3))}</span>`, title: `${fmt(p.amount)} diamonds`,
          priceLabel: `Buy ${p.price}`, real: true,
          onBuy: () => reveal(app, el, { title: `${fmt(p.amount)} diamonds`, prizes: [{ kind: 'diamonds', amount: p.amount }] }),
        });
      }

      if (t.dataset.coins != null) {
        const i = +t.dataset.coins, p = coinPacks[i];
        return confirm({
          art: `<span class="sh-pile">${coinsArt(Math.min(i, 2))}</span>`, title: `${fmt(p.amount)} coins`,
          priceLabel: `<span class="price">${ICON.gem()}${fmt(p.cost)}</span>`,
          onBuy: () => {
            if (!spend(app, 'diamonds', p.cost)) return notEnough('diamonds', p.cost, t);
            reveal(app, el, { title: `${fmt(p.amount)} coins`, prizes: [{ kind: 'coins', amount: p.amount }] });
          },
        });
      }
    });

    return {
      // params.section: 'starter' | 'club' | 'diamonds' | 'coins' opens the shop on that part
      enter(params = {}) {
        enter(el); tick.start();
        const sec = params.section && el.querySelector(`[data-sec="${params.section}"]`);
        requestAnimationFrame(() => el.scrollTo({ top: sec ? Math.max(0, sec.offsetTop - 90) : 0, behavior: 'auto' }));
      },
      leave() { tick.stop(); },
    };
  },
};
