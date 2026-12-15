// Everything on screen that is not 3D. Reads match.state, never changes it.
const $ = (id) => document.getElementById(id);
const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const LEARNED_AFTER = 3;                        // times the player must do a thing before its hint goes away
const KEY = 'spikesquad.learned';
const LABEL = { serve: 'SERVE', go: 'GO', far: 'FAR', onit: 'ON IT', next: 'PASS', frozen: 'ICED', block: 'BLOCK', best: 'BEST' };
const REASON = {                                // why the point ended: [you won it, rival won it]
  land: ['It landed on their side', 'It landed on your side'], out: ['They hit it out', 'You hit it out'],
  net: ['They hit the net', 'You hit the net'], touches: ['They used too many touches', 'Too many touches'],
};

export const zoneOf = (bar) => { const m = bar.marker, inside = (r) => m >= r[0] && m <= r[1]; return inside(bar.green) ? 'green' : inside(bar.white) ? 'white' : 'red'; };
export const timingOf = (bar) => (zoneOf(bar) === 'green' ? 'perfect' : bar.marker < bar.green[0] ? 'early' : 'late');

export function createHud({ kinds, portrait, hints = true }) {
  const kindOf = (id) => kinds.find((k) => k.id === id);
  const el = Object.fromEntries(['hud', 'topbar', 'sYou', 'sRiv', 'touches', 'toast', 'bar', 'words', 'hint', 'tray', 'saveFx', 'saveLeft', 'start', 'end', 'mute',
    'roster', 'endTitle', 'endYou', 'endRiv', 'facts', 'loading', 'again', 'endNote', 'leave', 'rivalName',
    'backup', 'how', 'roomHow', 'room', 'roomTitle', 'roomLead', 'roomCode', 'share', 'join', 'roomNote', 'codeForm', 'codeIn', 'count', 'pause', 'pauseTitle', 'pauseText', 'pauseBot'].map((id) => [id, $(id)]));
  const [barW, barG, barM] = el.bar.children, pips = [...el.touches.children];
  let learned = {};
  try { learned = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* storage blocked */ }

  // text and classes are only written when they change, so a frame costs almost nothing
  const last = new Map();
  const changed = (key, v) => (last.get(key) === v ? false : (last.set(key, v), true));
  const replay = (node, cls) => { node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); };

  const cards = new Map();
  function build(chars) {
    el.tray.textContent = ''; el.roster.textContent = '';
    for (const c of chars) {
      const k = kindOf(c.kind);
      const card = document.createElement('button');
      card.className = 'card'; card.dataset.char = c.id; card.style.setProperty('--accent', hex(k.accent));
      card.innerHTML = '<img alt=""><span class="name"></span><span class="state"></span>';
      card.children[0].src = portrait(k.id); card.children[1].textContent = k.name;
      card.setAttribute('aria-label', k.name);
      el.tray.append(card); cards.set(c.id, card);
      const li = document.createElement('li');
      li.style.setProperty('--accent', hex(k.accent));
      li.innerHTML = '<div class="pic"><img alt=""></div><b></b><span></span>';
      li.querySelector('img').src = portrait(k.id); li.children[1].textContent = k.name; li.children[2].textContent = k.power;
      el.roster.append(li);
    }
  }

  function toast(cls, text, { accent, imgs = [], small } = {}) {
    const t = el.toast; t.className = 'toast ' + cls; t.textContent = '';
    if (accent !== undefined) t.style.setProperty('--accent', hex(accent));
    if (imgs.length) for (const id of imgs) { const i = new Image(); i.alt = ''; i.src = portrait(id); t.append(i); }
    else if (cls.startsWith('power')) { const d = document.createElement('i'); d.className = 'dot'; t.append(d); }
    t.append(text);
    if (small) { const s = document.createElement('small'); s.textContent = small; t.append(s); }
    replay(t, 'show');
  }

  const words = Array.from({ length: 4 }, () => { const w = document.createElement('div'); w.className = 'word'; w.append(document.createElement('span')); el.words.append(w); return w; });
  let wi = 0;
  function word(text, x, y, tone = 'mid') {
    const w = words[wi++ % words.length];
    w.className = 'word ' + tone; w.firstChild.textContent = text;
    w.style.transform = `translate(${Math.max(56, Math.min(innerWidth - 56, x))}px, ${y}px)`;
    replay(w, 'show'); w.style.opacity = 1;
  }

  // ---- one line that says what to do now
  const known = (k) => (learned[k] || 0) >= LEARNED_AFTER;
  function hintFor(s) {
    if (!hints) return '';
    if (s.ask === 'serve' && !known('serve')) return '<b>Swipe up</b> to serve, best on green';
    if (s.ask === 'receive' && !known('receive')) return '<b>Tap</b> who should get the ball';
    if (s.ask === 'block' && !known('block')) return '<b>Tap</b> a front player to block';
    if (s.ask === 'play' && s.play && !s.play.queued) {
      if (s.play.touch < 3 && !known('pass')) return known('attack') ? '<b>Tap</b> a teammate to pass' : '<b>Tap</b> a teammate to pass, or <b>swipe</b> to attack';
      if (!known('attack')) return '<b>Swipe up</b> to attack, best on green';
    }
    return '';
  }

  // ---- every frame. place(charId) gives { x, y, h }: feet on screen and height in pixels
  let barSide = 1;
  function update(s, place) {
    for (const c of s.chars) {
      const card = cards.get(c.id);
      if (!card) continue;
      const best = s.ask === 'play' && s.play && !s.play.queued && s.play.touch < 3 && s.play.suggestId === c.id && c.status !== 'frozen';
      const st = best ? 'best' : s.ask === 'save' ? 'idle' : c.status;
      if (changed(c.id, st)) { card.className = 'card ' + st; card.lastChild.textContent = LABEL[st] || ''; }
    }
    if (changed('serving', s.serving)) for (const t of ['you', 'riv']) el.topbar.querySelector('.' + t).classList.toggle('serving', (s.serving === 'player') === (t === 'you'));

    const p = s.play;
    if (changed('touch', p ? p.team + p.touch : '')) {
      el.touches.classList.toggle('riv', !!p && p.team === 'rival');
      pips.forEach((li, i) => { li.className = !p || i + 1 > p.touch ? '' : i + 1 === p.touch ? 'now' : 'done'; });
    }

    const b = s.bar, mine = b && s.chars.some((c) => c.id === b.charId && c.team === 'player') && hints;
    if (mine) {
      const at = place(b.charId);
      if (changed('bar', b.charId + b.kind + b.green)) {
        barSide = at.x > innerWidth - 74 ? -1 : 1;
        for (const [n, r] of [[barW, b.white], [barG, b.green]]) { n.style.bottom = r[0] * 100 + '%'; n.style.height = (r[1] - r[0]) * 100 + '%'; n.classList.toggle('cap', r[1] > 0.97); }
      }
      const y = Math.max(128, Math.min(innerHeight - trayH - 62, at.y - at.h * 0.5));
      el.bar.style.transform = `translate(${(at.x + barSide * (at.h * 0.3 + 26)).toFixed(1)}px, ${y.toFixed(1)}px)`;
      barM.style.transform = `translateY(${(-104 * b.marker).toFixed(1)}px)`;
      const green = b.stopped && zoneOf(b) === 'green';
      const cls = 'bar on' + (p && p.queued === 'pass' ? ' pass' : '') + (green ? ' perfect' : '');
      if (changed('barCls', cls)) el.bar.className = cls;
    } else { if (changed('barCls', 'bar')) el.bar.className = 'bar'; last.delete('bar'); }

    const h = hintFor(s);
    if (changed('hint', h)) {
      if (h) { el.hint.innerHTML = h; el.hint.classList.toggle('left', s.ask === 'serve'); }
      el.hint.classList.toggle('on', !!h);
    }
    const save = !!s.save && hints;
    if (changed('save', save)) el.saveFx.classList.toggle('on', save);
    if (save) { saveMax = Math.max(saveMax, s.save.left); el.saveLeft.style.transform = `scaleX(${Math.max(0, s.save.left / saveMax)})`; } else saveMax = 0.01;
  }
  let trayH = 100, saveMax = 0.01, rival = 'Rival';

  return {
    el, build, update, word,
    get barSide() { return barSide; },            // 1 = the bar stands right of the hitter
    showHud() { el.hud.hidden = false; },
    // space the court must leave free, measured from the real layout
    pads() {
      const top = el.topbar.getBoundingClientRect().bottom;
      trayH = innerHeight - el.tray.getBoundingClientRect().top;
      document.documentElement.style.setProperty('--tray-h', trayH + 'px');
      return { top: Math.round(top), bottom: Math.round(trayH) };
    },
    score(s, team) {
      el.sYou.textContent = s.player; el.sRiv.textContent = s.rival;
      if (team) replay(team === 'player' ? el.sYou : el.sRiv, 'bump');
    },
    learn(what) {
      if (known(what)) return;
      learned[what] = (learned[what] || 0) + 1;
      try { localStorage.setItem(KEY, JSON.stringify(learned)); } catch { /* storage blocked */ }
    },
    card(id, cls) { const c = cards.get(id); if (c) { c.classList.remove('hit', 'nope'); replay(c, cls); } },
    power(kindId) { const k = kindOf(kindId); if (k) toast('power', k.power, { accent: k.accent }); },
    combo(name, ids) { toast('combo', name, { imgs: ids, accent: 0xffffff }); },
    point(team, reason) { const won = team === 'player'; toast('point' + (won ? '' : ' riv'), won ? 'Point!' : `${rival} scores`, { small: (REASON[reason] || ['', ''])[won ? 0 : 1] }); },
    clearToast() { el.toast.className = 'toast'; },
    portraitsChanged(kindId, chars) {
      const i = chars.findIndex((c) => c.kind === kindId);
      if (i < 0) return;
      for (const img of [cards.get(chars[i].id).querySelector('img'), el.roster.children[i].querySelector('img')]) img.src = portrait(kindId);
    },
    showStart(v) { el.start.hidden = !v; },
    setRival(name) { rival = name; el.rivalName.textContent = name; },
    note(text, tone = '') { for (const n of [el.roomNote, el.endNote]) { n.textContent = text; n.className = 'note ' + tone; } },
    // the screen where two people find each other. mode: 'host' | 'guest' | null
    showRoom(mode, code = '', { joining = false, stuck = false } = {}) {
      el.room.hidden = !mode;
      if (!mode) return;
      const host = mode === 'host';
      el.roomTitle.textContent = host ? 'Play a friend' : joining ? 'Joining' : 'You are invited';
      el.roomLead.textContent = host ? 'Send this link. The match starts when they join.' : joining ? 'Keep this page open.' : 'One match, live, each on your own phone.';
      el.roomCode.textContent = '';
      for (const ch of code) { const s = document.createElement('span'); s.textContent = ch; el.roomCode.append(s); }
      if (!host && !el.roomHow.firstChild) { const how = el.how.cloneNode(true); how.removeAttribute('id'); el.roomHow.append(how); }
      el.roomHow.hidden = host || joining;          // an invited friend skips the tutorial, so the three rules are here
      el.share.hidden = el.codeForm.hidden = !host;
      el.join.hidden = host || (joining && !stuck); el.join.textContent = stuck ? 'Try again' : 'Join match';
    },
    backup(v) { el.backup.classList.remove('show'); if (v) replay(el.backup, 'show'); },   // fades by itself
    count(n) { const t = n > 0 ? String(n) : ''; if (changed('count', t)) { el.count.textContent = t; if (t) replay(el.count, 'show'); } },
    pause(p) {                                    // null or { title, text, bot }
      if (!changed('pause', p ? p.title + p.text + p.bot : '')) return;
      el.pause.hidden = !p;
      if (p) { el.pauseTitle.textContent = p.title; el.pauseText.textContent = p.text; el.pauseBot.hidden = !p.bot; }
    },
    showEnd(v, data) {
      el.end.hidden = !v;
      if (!v) return;
      const won = data.score.player > data.score.rival;
      el.leave.hidden = !data.live; el.again.disabled = false; el.endNote.textContent = ''; el.endNote.className = 'note';
      el.end.classList.toggle('lost', !won); el.endTitle.textContent = won ? 'You win!' : data.score.rival - data.score.player <= 2 ? 'So close' : `${rival} wins`;
      el.endYou.textContent = data.score.player; el.endRiv.textContent = data.score.rival;
      el.facts.textContent = '';
      for (const [k, v2] of data.facts) { const d = document.createElement('div'); d.innerHTML = '<dt></dt><dd></dd>'; d.firstChild.textContent = k; d.lastChild.textContent = v2; el.facts.append(d); }
    },
  };
}
