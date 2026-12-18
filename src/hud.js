// Everything on screen that is not 3D: score, the serve bar, one short hint, words and toasts, and the menus.
// Reads match.state, never changes it. The game itself is told on the court (line, light, ball), not here.
const $ = (id) => document.getElementById(id);
const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const LEARNED_AFTER = 3;                        // times the player must do a thing before its hint goes away
const KEY = 'spikesquad.learned2';
const REASON = {                                // why the point ended: [you won it, rival won it]
  land: ['Nobody reached it', 'Nobody reached it'], out: ['Their ball went out', 'Your ball went out'],
  net: ['Their ball hit the net', 'Your ball hit the net'], touches: ['They used too many touches', 'Too many touches'],
  drop: ['They let it drop', 'Nobody played it'], block: ['Blocked!', 'They blocked it'],
};

export const zoneOf = (bar) => { const m = bar.marker, inside = (r) => m >= r[0] && m <= r[1]; return inside(bar.green) ? 'green' : inside(bar.white) ? 'white' : 'red'; };

export function createHud({ kinds, portrait, hints = true }) {
  const kindOf = (id) => kinds.find((k) => k.id === id);
  const el = Object.fromEntries(['hud', 'topbar', 'sYou', 'sRiv', 'toast', 'bar', 'words', 'hint', 'saveFx', 'start', 'end', 'mute',
    'roster', 'endTitle', 'endYou', 'endRiv', 'facts', 'loading', 'again', 'endNote', 'leave', 'rivalName',
    'backup', 'how', 'roomHow', 'room', 'roomTitle', 'roomLead', 'roomCode', 'share', 'join', 'roomNote', 'codeForm', 'codeIn', 'count', 'pause', 'pauseTitle', 'pauseText', 'pauseBot'].map((id) => [id, $(id)]));
  const [barW, barG, barM, barClock] = el.bar.children;
  let learned = {};
  try { learned = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* storage blocked */ }

  // text and classes are only written when they change, so a frame costs almost nothing
  const last = new Map();
  const changed = (key, v) => (last.get(key) === v ? false : (last.set(key, v), true));
  const replay = (node, cls) => { node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); };

  function build(chars) {                         // the start screen's line-up
    el.roster.textContent = '';
    for (const c of chars) {
      const k = kindOf(c.kind);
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

  // ---- one line, at most eight words, that says what to do now. It never stops the game.
  const known = (k) => (learned[k] || 0) >= LEARNED_AFTER;
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(learned)); } catch { /* storage blocked */ } };
  // The pick hint shows once, on the first serve that offers a pick after the serve itself is learned: never two lines.
  let pickHintOn = false;
  function hintFor(s, pick) {
    if (!hints) return '';
    if (s.ask === 'serve' && !known('serve')) return '<b>Drag</b>, then let go on green';
    if (pick && !learned.pickHint) { pickHintOn = true; return '<b>Tap</b> a teammate to change server'; }
    if (pickHintOn && !pick) { pickHintOn = false; learned.pickHint = 1; save(); }
    if (s.ask === 'aim' && s.play && !s.play.queued) {
      if (s.play.touch < 3 && !known('pass')) return '<b>Drag</b> to a teammate, or over the net';
      if (!known('spike')) return '<b>Drag</b> over the net!';
    }
    if (s.ask === 'block' && !known('block')) return '<b>Tap</b> to block!';
    return '';
  }

  // ---- every frame. place(charId) gives { x, y, h }: feet on screen and height in pixels
  let barSide = 1;
  function update(s, place, { dragging = false, serveLeft = null, pick = false } = {}) {
    if (changed('serving', s.serving)) for (const t of ['you', 'riv']) el.topbar.querySelector('.' + t).classList.toggle('serving', (s.serving === 'player') === (t === 'you'));
    const b = s.bar && s.bar.kind === 'serve' ? s.bar : null, mine = b && s.chars.some((c) => c.id === b.charId && c.team === 'player') && hints;
    if (mine) {
      const at = place(b.charId);
      if (changed('bar', b.charId + b.green)) {
        barSide = at.x > innerWidth - 74 ? -1 : 1;
        for (const [n, r] of [[barW, b.white], [barG, b.green]]) { n.style.bottom = r[0] * 100 + '%'; n.style.height = (r[1] - r[0]) * 100 + '%'; n.classList.toggle('cap', r[1] > 0.97); }
      }
      const y = Math.max(128, Math.min(innerHeight - bottomPad - 62, at.y - at.h * 0.5));
      el.bar.style.transform = `translate(${(at.x + barSide * (at.h * 0.3 + 26)).toFixed(1)}px, ${y.toFixed(1)}px)`;
      barM.style.transform = `translateY(${(-104 * b.marker).toFixed(1)}px)`;
      // the serve must come within 8 s: the thin strip beside the bar runs down, and the bar shakes in the last 3 s
      barClock.style.transform = `scaleY(${b.stopped || serveLeft == null ? 1 : Math.max(0, serveLeft.part).toFixed(3)})`;
      const cls = 'bar on' + (b.stopped && zoneOf(b) === 'green' ? ' perfect' : '') + (!b.stopped && serveLeft && serveLeft.secs < 3 ? ' hurry' : '');
      if (changed('barCls', cls)) el.bar.className = cls;
    } else { if (changed('barCls', 'bar')) el.bar.className = 'bar'; last.delete('bar'); }

    const h = dragging ? '' : hintFor(s, pick);
    if (changed('hint', h)) { if (h) el.hint.innerHTML = h; el.hint.classList.toggle('on', !!h); }
    const save = s.ask === 'save' && hints;
    if (changed('save', save)) el.saveFx.classList.toggle('on', save);
  }
  let bottomPad = 20, rival = 'Rival';

  return {
    el, build, update, word,
    get barSide() { return barSide; },            // 1 = the bar stands right of the hitter
    showHud() { el.hud.hidden = false; },
    // space the court must leave free, measured from the real layout
    pads() {
      const top = el.topbar.getBoundingClientRect().bottom;
      bottomPad = 20 + ($('safe')?.getBoundingClientRect().height || 0);   // the phone's own bottom edge
      return { top: Math.round(top), bottom: Math.round(bottomPad) };
    },
    score(s, team) {
      el.sYou.textContent = s.player; el.sRiv.textContent = s.rival;
      if (team) replay(team === 'player' ? el.sYou : el.sRiv, 'bump');
    },
    learn(what) {
      if (known(what)) return;
      learned[what] = (learned[what] || 0) + 1;
      if (what === 'pick') learned.pickHint = 1;
      save();
    },
    power(kindId) { const k = kindOf(kindId); if (k) toast('power', k.power, { accent: k.accent }); },
    combo(name, ids) { toast('combo', name, { imgs: ids, accent: 0xffffff }); },
    point(team, reason) { const won = team === 'player'; toast('point' + (won ? '' : ' riv'), won ? 'Point!' : `${rival} scores`, { small: (REASON[reason] || ['', ''])[won ? 0 : 1] }); },
    clearToast() { el.toast.className = 'toast'; },
    portraitsChanged(kindId, chars) {
      const i = chars.findIndex((c) => c.kind === kindId);
      if (i < 0) return;
      el.roster.children[i].querySelector('img').src = portrait(kindId);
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
      el.roomHow.hidden = host || joining;          // an invited friend sees the three rules before joining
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
