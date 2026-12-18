// Trophy road: a climb, not a list. The road winds up through five leagues; each league is a place
// with its own court, and every court is bigger with a bigger crowd than the one below.
// The next prize pulls you up the road. Reaching a league is a celebration.
import { icon } from '../icons.js';
import { ICON, h, fmt, kitCss, prizeArt, prizeLabel, bust, CHARS, confetti, LEAGUES, leagueOf } from './_season.js';

kitCss();

const GATE = 300;          // height of a league's court station
const SEG = 460;           // road between one court and the next
const CAP = 150;           // the top beyond the last prize
const ZONE = GATE + SEG;
const TOTAL = LEAGUES.length * ZONE + CAP;
const TOP_T = 4200;        // the road's last mark in Champion

// How each league looks: the sky behind it, its court and its crowd.
const LOOK = {
  sand:     { sky: '#69c2ee', sky2: '#8fd3f4', ground: '#f4d29a', groundD: '#d9ad66', court: '#f9e3b4', line: '#ffffff', stand: null, rows: 0, fans: 'A few friends watch', crowd: 6 },
  bronze:   { sky: '#f39a5e', sky2: '#f7b27a', ground: '#6fbf5a', groundD: '#3f8f3a', court: '#e0915a', line: '#fff6e8', stand: '#9c5526', rows: 1, fans: '40 fans in the stands', crowd: .55 },
  silver:   { sky: '#41558f', sky2: '#4d63a3', ground: '#c98d52', groundD: '#8f5a2c', court: '#eabf86', line: '#ffffff', stand: '#5a6b9c', rows: 2, fans: '300 fans in the gym', crowd: .75 },
  gold:     { sky: '#2a2468', sky2: '#332c7a', ground: '#3a4a8a', groundD: '#1c2756', court: '#2f6fe0', line: '#ffffff', stand: '#3a2f7a', rows: 3, fans: '2,000 fans in the arena', crowd: .9 },
  champion: { sky: '#120c35', sky2: '#1b1348', ground: '#3b2d7a', groundD: '#1d1548', court: '#a35cff', line: '#ffe9ff', stand: '#2a2060', rows: 4, fans: '10,000 fans under the lights', crowd: 1 },
};

// Prizes along the road. Leagues start with their own prize at the court.
const PRIZES = [
  { t: 100, p: { kind: 'coins', amount: 100 } }, { t: 200, p: { kind: 'bag', name: 'Prize drop', color: '#e0915a' } }, { t: 300, p: { kind: 'diamonds', amount: 10 } },
  { t: 400, gate: true, p: { kind: 'ball', id: 'beach' } },
  { t: 550, p: { kind: 'coins', amount: 300 } }, { t: 700, p: { kind: 'bag', name: 'Prize drop', color: '#2f6fe0' } }, { t: 850, p: { kind: 'diamonds', amount: 20 } },
  { t: 1000, gate: true, p: { kind: 'frame', name: 'Silver frame' } },
  { t: 1300, p: { kind: 'bag', name: 'Big drop', color: '#a35cff' } }, { t: 1500, p: { kind: 'char', id: 'tide', name: 'Tide' } }, { t: 1750, p: { kind: 'diamonds', amount: 30 } },
  { t: 2000, gate: true, p: { kind: 'ball', id: 'ice' } },
  { t: 2400, p: { kind: 'coins', amount: 800 } }, { t: 2700, p: { kind: 'diamonds', amount: 50 } }, { t: 3000, p: { kind: 'outfit', char: 'boulder', name: 'Gold Boulder' } }, { t: 3250, p: { kind: 'coins', amount: 1200 } },
  { t: 3500, gate: true, p: { kind: 'ball', id: 'gold' } },
  { t: 3800, p: { kind: 'diamonds', amount: 100 } }, { t: 4100, p: { kind: 'frame', name: 'Crown frame' } },
];

/* ---------- geometry: trophies -> a point on the road (y measured from the bottom) ---------- */
const centerY = (i) => i * ZONE + GATE / 2;
function yOf(t) {
  for (let i = LEAGUES.length - 1; i >= 0; i--) {
    if (t >= LEAGUES[i].min) {
      const hi = LEAGUES[i + 1]?.min ?? TOP_T;
      return centerY(i) + Math.min(1, (t - LEAGUES[i].min) / (hi - LEAGUES[i].min)) * ZONE;
    }
  }
  return centerY(0);
}
let W = 390;               // the phone's width, read at mount (360 to 430)
const xOf = (y) => W / 2 + (W * 0.277) * Math.sin((y - centerY(0)) / 150);
const top = (y) => TOTAL - y;

/* ---------- a court, drawn: it grows league by league ---------- */
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const FAN = ['#ff7a1a', '#2f6fe0', '#ffcf33', '#e5484d', '#1fb455', '#a35cff', '#fffaf0', '#3fc4ff'];
export function court(id, lv) {
  const L = LOOK[id];
  seed = 11 + lv * 97;
  const wB = 220 + lv * 18, wT = 148 + lv * 14, yT = 112, yB = 200;
  let s = '';
  // lights
  if (lv >= 3) {
    s += [24, 336].map((x) => `<g class="lamp"><rect x="${x - 3}" y="18" width="6" height="96" fill="#0b1430"/><rect x="${x - 15}" y="8" width="30" height="16" rx="3" fill="#fff6c9" stroke="#14203d" stroke-width="2.5"/>
      <path class="beam" d="M${x - 12} 22 L${x < 180 ? 150 : 140} 200 L${x < 180 ? 230 : 220} 200 L${x + 12} 22z" fill="#fff6c9" opacity=".13"/></g>`).join('');
  }
  if (lv === 4) s += `<g class="board"><rect x="130" y="4" width="100" height="30" rx="6" fill="#0b1430" stroke="#14203d" stroke-width="2.5"/><text x="180" y="25" text-anchor="middle" font-family="Lilita One, sans-serif" font-size="15" fill="#ffcf33">CHAMPION</text></g>`;
  // stands with fans
  for (let r = L.rows - 1; r >= 0; r--) {
    const y = 88 - r * 20, x0 = 44 - r * 12, x1 = 316 + r * 12;
    s += `<rect x="${x0}" y="${y}" width="${x1 - x0}" height="22" rx="5" fill="${L.stand}" stroke="#14203d" stroke-width="2.5"/>`;
    const n = Math.floor(((x1 - x0) / 13) * L.crowd);
    for (let k = 0; k < n; k++) {
      const x = x0 + 8 + rnd() * (x1 - x0 - 16);
      s += `<circle class="fan" style="--d:${(rnd() * 1.2).toFixed(2)}s" cx="${x.toFixed(1)}" cy="${y + 4}" r="5.4" fill="${FAN[Math.floor(rnd() * FAN.length)]}" stroke="#14203d" stroke-width="1.6"/>`;
    }
  }
  // flags on a string
  if (lv >= 1) {
    const yF = 88 - (L.rows - 1) * 20 - 18;
    s += `<path d="M30 ${yF} Q180 ${yF + 16} 330 ${yF}" fill="none" stroke="#14203d" stroke-width="1.5"/>`;
    for (let k = 0; k < 11; k++) {
      const x = 42 + k * 27, yy = yF + 16 * (1 - Math.pow((x - 180) / 150, 2)) * 0.5 + 2;
      s += `<path class="flag" style="--d:${k * .12}s" d="M${x - 6} ${yy} h12 l-6 10z" fill="${[LEAGUES[lv].color, '#fffaf0', '#2f6fe0'][k % 3]}" stroke="#14203d" stroke-width="1.4" stroke-linejoin="round"/>`;
    }
  }
  // ground
  const isle = (dy) => `M14 ${yT - 4 + dy} Q180 ${yT - 26 + dy} 346 ${yT - 4 + dy} Q358 ${yT + 46 + dy} 340 ${200 + dy} Q180 ${226 + dy} 20 ${200 + dy} Q2 ${yT + 46 + dy} 14 ${yT - 4 + dy}z`;
  s += `<path d="${isle(9)}" fill="${L.groundD}" stroke="#14203d" stroke-width="3" stroke-linejoin="round"/><path d="${isle(0)}" fill="${L.ground}" stroke="#14203d" stroke-width="3" stroke-linejoin="round"/>`;
  if (lv === 0) {
    // sand: palm and a couple of friends standing by
    s += `<path d="M30 150 C26 120 34 96 46 80" stroke="#7a4a2a" stroke-width="6" fill="none" stroke-linecap="round"/><g fill="#1d8f5a" stroke="#14203d" stroke-width="1.6" stroke-linejoin="round"><path d="M46 80 C34 70 18 72 8 82 C22 78 34 79 46 80z"/><path d="M46 80 C50 64 66 58 80 62 C68 67 58 72 46 80z"/><path d="M46 80 C60 77 74 85 78 98 C66 90 56 85 46 80z"/></g>`;
    [[300, 120, '#ff7a1a'], [318, 126, '#2f6fe0'], [62, 128, '#e5484d']].forEach(([x, y, c], k) => {
      s += `<g class="pal" style="--d:${k * .3}s"><rect x="${x - 6}" y="${y}" width="12" height="18" rx="5" fill="${c}" stroke="#14203d" stroke-width="1.6"/><circle cx="${x}" cy="${y - 5}" r="6" fill="#f2c08f" stroke="#14203d" stroke-width="1.6"/></g>`;
    });
  }
  // the court
  const cx = 180, l = (w) => cx - w / 2, r = (w) => cx + w / 2;
  s += `<path d="M${l(wT)} ${yT} H${r(wT)} L${r(wB)} ${yB} H${l(wB)}z" fill="${L.court}" stroke="#14203d" stroke-width="3" stroke-linejoin="round"/>`;
  const ins = (f) => { const w = wT + (wB - wT) * f; return [l(w) + 8, r(w) - 8]; };
  const [a1, b1] = ins(0.08), [a2, b2] = ins(0.92), [am, bm] = ins(0.42);
  s += `<path d="M${a1} ${yT + 8} H${b1} L${b2} ${yB - 8} H${a2}z" fill="none" stroke="${L.line}" stroke-width="2.2" opacity=".9"/>`;
  s += `<path d="M${am} ${yT + 41} H${bm}" stroke="${L.line}" stroke-width="2" opacity=".8"/>`;
  // net
  const [nl, nr] = ins(0.4);
  s += `<path d="M${nl - 6} ${yT + 38} V${yT + 14} M${nr + 6} ${yT + 38} V${yT + 14}" stroke="#14203d" stroke-width="3.5" stroke-linecap="round"/>
    <rect x="${nl - 6}" y="${yT + 16}" width="${nr - nl + 12}" height="13" fill="none" stroke="#fffaf0" stroke-width="1.2" opacity=".85"/>
    <path d="M${nl - 6} ${yT + 16} H${nr + 6}" stroke="#14203d" stroke-width="3"/>`;
  for (let x = nl; x < nr; x += 9) s += `<path d="M${x} ${yT + 16} V${yT + 29}" stroke="#fffaf0" stroke-width="1" opacity=".6"/>`;
  // a ball waiting on the court
  s += `<g class="cball" transform="translate(${cx + 34} ${yB - 30})"><circle r="9" fill="#fff" stroke="#14203d" stroke-width="2"/><path d="M0 0C0-4-2-7-5-8M0 0c4-2 7-1 9 1M0 0c-2 3-2 6 0 9" fill="none" stroke="#14203d" stroke-width="1.4"/></g>`;
  return `<svg class="court-svg" viewBox="0 0 360 220" aria-hidden="true">${s}</svg>`;
}

function leagueBadge(l, size = 64) {
  return `<span class="lbadge lg-${l.id}" style="--lg:${l.color};--lgd:${l.deep};width:${size}px;height:${size}px">${icon('shield', { size })}<b>${l.name[0]}</b>${l.id === 'champion' ? `<i class="crown">${icon('crown')}</i>` : ''}</span>`;
}
const charPrize = (p) => `<span class="pz pz-m pz-mystery"><span class="q">?</span></span>`;
const artOf = (p, size) => (p.kind === 'char' ? charPrize(p) : prizeArt(p, size));
const labelOf = (p) => (p.kind === 'char' ? `${p.name} joins` : prizeLabel(p));

let celebrated = false;

export default {
  id: 'trophyroad', title: 'Trophy road', tab: null, bar: 'back',
  mount(el, app) {
    el.classList.add('full-bleed');
    W = el.clientWidth || document.getElementById('phone')?.clientWidth || 390;
    const T = app.state.trophies ?? 1240;
    const here = leagueOf(T);
    const next = PRIZES.find((x) => x.t > T);
    const prev = [...PRIZES].reverse().find((x) => x.t <= T)?.t ?? 0;
    const me = app.state.player?.avatar || 'ember';
    const yMe = yOf(T);

    const zones = LEAGUES.map((l, i) => {
      const L = LOOK[l.id], reached = T >= l.min;
      return `<section class="zone z-${l.id} ${reached ? 'reached' : ''}" style="top:${top((i + 1) * ZONE + (i === LEAGUES.length - 1 ? CAP : 0))}px;height:${ZONE + (i === LEAGUES.length - 1 ? CAP : 0)}px;--sky:${L.sky};--sky2:${L.sky2}">
        ${i === LEAGUES.length - 1 ? '<i class="stars">' + Array.from({ length: 26 }, (_, k) => `<b style="left:${(k * 37) % 100}%;top:${(k * 53) % 70}%;--d:${(k % 7) * .4}s"></b>`).join('') + '</i>' : ''}
      </section>`;
    }).join('');

    // the road as a sampled curve, from Sand's court to the top
    const pts = [];
    for (let y = centerY(0); y <= yOf(TOP_T) + 40; y += 12) pts.push(`${xOf(y).toFixed(1)},${top(y).toFixed(1)}`);
    const roadD = `M${pts.join(' L')}`;

    const gates = LEAGUES.map((l, i) => {
      const reached = T >= l.min, g = PRIZES.find((x) => x.gate && x.t === l.min);
      return `<div class="gate ${reached ? 'reached' : 'ahead'} ${l.id === here.id ? 'here' : ''}" data-league="${i}" style="top:${top(i * ZONE + GATE)}px;height:${GATE}px">
        ${court(l.id, i)}
        <div class="banner press" data-banner="${i}">
          ${leagueBadge(l, 56)}
          <span class="bn-t"><b class="h2 stroke-s">${l.name}</b><span class="bn-s">${reached ? `${ICON.check()} ${LOOK[l.id].fans}` : `${icon('trophy')} ${fmt(l.min)} trophies`}</span></span>
          ${g ? `<span class="bn-prize ${reached ? 'got' : ''}">${artOf(g.p, 's')}</span>` : ''}
        </div>
      </div>`;
    }).join('');

    const marks = PRIZES.filter((x) => !x.gate).map((x) => {
      const y = yOf(x.t), xx = xOf(y), side = xx >= 180 ? 'l' : 'r';
      const st = x.t <= T ? 'got' : x === next ? 'next' : 'ahead';
      return `<div class="mark ${st} side-${side}" style="left:${xx}px;top:${top(y)}px" data-t="${x.t}">
        <span class="dot"></span>
        <button class="prize press" data-prize="${x.t}">
          ${st === 'next' ? '<span class="pglow"><span class="ss-rays"></span></span>' : ''}
          <span class="pa">${artOf(x.p, 'm')}</span>
          <span class="pt"><b class="num">${icon('trophy')}${fmt(x.t)}</b><span>${labelOf(x.p)}</span></span>
          ${st === 'got' ? `<span class="ok">${ICON.check()}</span>` : st === 'next' ? '<span class="tag tag-sun nx">Next</span>' : ''}
        </button>
      </div>`;
    }).join('');

    el.innerHTML = `
      <div class="pull card" data-in>
        <span class="pl-l">${leagueBadge(here, 44)}</span>
        <div class="pl-m">
          <span class="pl-top"><b class="num">${icon('trophy')}${fmt(T)}</b><span class="muted">${here.name} league</span></span>
          <div class="prog prog-sun on-light" style="--p:${next ? (T - prev) / (next.t - prev) : 1}"><i></i><span>${next ? `${fmt(next.t - T)} to go` : 'Top of the road'}</span></div>
        </div>
        ${next ? `<button class="pl-next press" data-jump="${next.t}" aria-label="Show the next prize">${artOf(next.p, 's')}<span class="up">${ICON.up()}</span></button>` : ''}
      </div>
      <div class="journey" style="height:${TOTAL}px">
        ${zones}
        <svg class="road" viewBox="0 0 ${W} ${TOTAL}" width="${W}" height="${TOTAL}" aria-hidden="true">
          <path d="${roadD}" class="r-edge"/><path d="${roadD}" class="r-base"/>
          <path d="${roadD}" class="r-done" style="--done:${(yMe - centerY(0)) / (yOf(TOP_T) + 40 - centerY(0))}"/>
          <path d="${roadD}" class="r-dash"/>
        </svg>
        <div class="capline" style="top:${top(yOf(TOP_T)) - 70}px">${icon('crown', { size: 40 })}<b class="h3 stroke-s">More leagues to come</b></div>
        ${gates}
        ${marks}
        <div class="me" style="left:${xOf(yMe)}px;top:${top(yMe)}px"><span class="portrait round" style="--accent:${CHARS[me]?.color || '#2f6fe0'}"><img src="${bust(me)}" alt=""></span><b class="num">${fmt(T)}</b></div>
      </div>`;

    const pathEl = el.querySelector('.r-done');
    const total = pathEl.getTotalLength ? pathEl.getTotalLength() : 1;
    pathEl.style.strokeDasharray = `${total}`;
    const doneFrac = (yMe - centerY(0)) / (yOf(TOP_T) + 40 - centerY(0));
    const setDone = (f) => { pathEl.style.strokeDashoffset = `${total * (1 - f)}`; };
    setDone(0);

    const scrollToY = (y, smooth) => el.scrollTo({ top: Math.max(0, el.querySelector('.journey').offsetTop + top(y) - el.clientHeight * 0.55), behavior: smooth ? 'smooth' : 'auto' });

    /* ---------- the league celebration ---------- */
    function celebrate(i) {
      const l = LEAGUES[i], L = LOOK[l.id];
      const ov = h(`<div class="tr-cele" style="--lg:${l.color};--lgd:${l.deep}">
        <span class="tc-rays"></span>
        <p class="tc-eyebrow">New league</p>
        <div class="tc-badge">${leagueBadge(l, 132)}</div>
        <h2 class="h1 stroke tc-name">${l.name}!</h2>
        <div class="tc-court">${court(l.id, i)}</div>
        <p class="tc-line">Your court grew. ${L.fans}.</p>
        <button class="btn btn-sun btn-lg tc-go">Let's go</button>
      </div>`);
      const phone = document.getElementById('phone') || el;
      phone.appendChild(ov);
      requestAnimationFrame(() => ov.classList.add('on'));
      setTimeout(() => { confetti(ov, 90); app.fx?.burst?.(ov.querySelector('.tc-badge'), { color: l.color, n: 20, spread: 120 }); }, 450);
      ov.querySelector('.tc-go').addEventListener('click', () => { ov.classList.add('off'); setTimeout(() => ov.remove(), 400); });
    }

    el.addEventListener('click', (e) => {
      const j = e.target.closest('[data-jump]');
      if (j) {
        const y = yOf(+j.dataset.jump);
        scrollToY(y, true);
        const m = el.querySelector(`.mark[data-t="${j.dataset.jump}"] .prize`);
        setTimeout(() => app.fx?.shake?.(m), 650);
        return;
      }
      const b = e.target.closest('[data-banner]');
      if (b) {
        const i = +b.dataset.banner, l = LEAGUES[i];
        if (T >= l.min) return celebrate(i);
        app.fx?.shake?.(b);
        return app.toast(`${fmt(l.min - T)} more trophies to ${l.name}`, { icon: 'trophy' });
      }
      const p = e.target.closest('[data-prize]');
      if (p) {
        const x = PRIZES.find((q) => q.t === +p.dataset.prize);
        if (x.t <= T) return app.toast(`${labelOf(x.p)}: yours since ${fmt(x.t)}`, { icon: 'check' });
        app.fx?.shake?.(p);
        return app.toast(`${labelOf(x.p)} at ${fmt(x.t)}. ${fmt(x.t - T)} to go`, { icon: 'trophy' });
      }
    });

    return {
      // params.t: climb to that trophy count (a prize or a league); default: to you
      enter(params = {}) {
        const yTo = params.t != null ? yOf(Number(params.t)) : yMe;
        scrollToY(Math.max(centerY(0), yTo - 380), false);
        el.querySelector('.pull')?.classList.remove('in'); void el.offsetWidth; el.querySelector('.pull')?.classList.add('in');
        setTimeout(() => { scrollToY(yTo, true); setDone(doneFrac); }, 250);
        const meEl = el.querySelector('.me');
        meEl.classList.remove('drop'); void meEl.offsetWidth; meEl.classList.add('drop');
        if (!celebrated) { celebrated = true; setTimeout(() => celebrate(LEAGUES.indexOf(here)), 1300); }
      },
      leave() {},
    };
  },
};
