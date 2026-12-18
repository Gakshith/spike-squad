// Settings: calm and clear, still in the game's style. Sound, music, vibration; your name and language;
// save your progress; how to play and help; the version. Reads and writes app.state.settings and app.state.player.
import { icon } from '../icons.js';
import { el } from './friends.js';

const LANGS = ['English', 'Español', 'Français', 'Deutsch', 'Português', 'Italiano', 'Türkçe', 'Bahasa Indonesia', '日本語', '한국어'];
const HOW = [
  { t: 'Tap a player', d: 'Tap the player who should reach the ball. They run to it.', k: 'tap' },
  { t: 'Pass, set, spike', d: 'Three touches on your side. The third one goes over the net.', k: 'three' },
  { t: 'Swipe on green', d: 'When the marker is in the green, swipe up to serve or spike.', k: 'bar' },
  { t: 'First to 7', d: 'Land the ball on their side to win a point. First to 7 wins the match.', k: 'seven' },
];

export default {
  id: 'settings',
  title: 'Settings',
  tab: null,
  bar: 'back',
  mount(root, app) {
    const S = app.state;
    let saved = false, taps = 0, tapT = 0;

    const toggleRow = (k, ic, label, sub, tint) => `
      <li class="st-row">
        <span class="st-ic st-ic-${k}" style="--t:${tint}">${icon(ic, { size: 24 })}<i class="st-fx" aria-hidden="true"></i></span>
        <span class="st-txt"><b>${label}</b><small class="muted" data-sub="${k}">${sub}</small></span>
        <button class="toggle st-toggle" data-toggle="${k}" aria-pressed="${S.settings[k]}" aria-label="${label}"></button>
      </li>`;
    const linkRow = (act, ic, label, value, tint) => `
      <li><button class="st-row st-link press" data-act="${act}">
        <span class="st-ic" style="--t:${tint}">${icon(ic, { size: 24 })}</span>
        <span class="st-txt"><b>${label}</b>${value ? `<small class="muted" data-val="${act}">${value}</small>` : ''}</span>
        ${icon('chevron', { size: 20, cls: 'st-chev' })}
      </button></li>`;

    root.innerHTML = `
      <section class="st-group" style="--i:0">
        <h2 class="eyebrow on-dark st-gh">Sound</h2>
        <ul class="card st-card">
          ${toggleRow('sound', 'sound', 'Sound effects', 'Hits, cheers and coins', '#2f6fe0')}
          ${toggleRow('music', 'music', 'Music', 'Menu and match songs', '#a35cff')}
          ${toggleRow('vibration', 'vibrate', 'Vibration', 'A buzz on every hit', '#ff7a1a')}
        </ul>
      </section>

      <section class="st-group" style="--i:1">
        <h2 class="eyebrow on-dark st-gh">You</h2>
        <ul class="card st-card">
          ${linkRow('name', 'edit', 'Name', S.player.name, '#1fb455')}
          ${linkRow('lang', 'globe', 'Language', S.settings.language, '#2a9fd8')}
        </ul>
      </section>

      <section class="st-group" style="--i:2">
        <div class="card st-save" data-save>
          <span class="st-cloud" aria-hidden="true"><svg viewBox="0 0 64 48"><path d="M18 42h30a12 12 0 0 0 1-24A16 16 0 0 0 18 16a13 13 0 0 0 0 26z"/></svg><i class="st-cloud-ic">${icon('up', { size: 22 })}</i></span>
          <div class="st-save-txt">
            <p class="h3">Save your progress</p>
            <p class="muted" data-save-sub>Your squad lives only on this phone. Save it to play on any phone.</p>
          </div>
          <span class="tag tag-coral st-save-tag" data-save-tag>Not saved</span>
          <button class="btn btn-blue btn-block st-save-btn" data-act="save">${icon('share')}<span>Save progress</span></button>
        </div>
      </section>

      <section class="st-group" style="--i:3">
        <h2 class="eyebrow on-dark st-gh">Help</h2>
        <ul class="card st-card">
          ${linkRow('how', 'ball', 'How to play', 'Four things to know', '#ffb21a')}
          ${linkRow('help', 'help', 'Help and support', 'Questions, bugs, ideas', '#e5484d')}
          ${linkRow('privacy', 'info', 'Privacy and terms', '', '#5b6785')}
        </ul>
      </section>

      <footer class="st-foot" style="--i:4">
        <button class="st-logo press" data-act="egg" aria-label="Spike Squad, version ${S.settings.version}">
          <span class="st-ball" aria-hidden="true">${icon('ball', { size: 40 })}</span>
          <span class="st-word stroke-s">Spike Squad</span>
        </button>
        <p class="st-ver">Version <b class="num">${S.settings.version}</b></p>
        <button class="st-id press" data-act="id">Player ID <b class="num">${S.player.tag}</b>${icon('copy', { size: 15 })}</button>
      </footer>`;

    const $ = (s) => root.querySelector(s);

    // ---------- toggles that feel great ----------
    root.addEventListener('click', (e) => {
      const t = e.target.closest('[data-toggle]');
      if (t) return flip(t);
      const b = e.target.closest('[data-act]'); if (!b) return;
      ({ name: nameSheet, lang: langSheet, save: saveSheet, how: howSheet, help, privacy, egg, id: copyId })[b.dataset.act]?.(b);
    });

    function flip(t) {
      const k = t.dataset.toggle, on = !S.settings[k];
      app.set({ settings: { ...S.settings, [k]: on } });
      t.setAttribute('aria-pressed', on);
      t.classList.remove('is-flip'); void t.offsetWidth; t.classList.add('is-flip');
      const row = t.closest('.st-row'), ic = row.querySelector('.st-ic');
      row.classList.toggle('is-off', !on);
      ic.classList.remove('is-go'); void ic.offsetWidth; if (on) ic.classList.add('is-go');
      const sub = { sound: ['Hits, cheers and coins', 'Off: the court is quiet'], music: ['Menu and match songs', 'Off: no songs'], vibration: ['A buzz on every hit', 'Off: no buzz'] }[k];
      root.querySelector(`[data-sub="${k}"]`).textContent = on ? sub[0] : sub[1];
      if (k === 'vibration' && on) navigator.vibrate?.([18, 40, 18]);
      if (k === 'music' && on) notes(ic);
      if (k === 'sound') ic.querySelector('.ic').outerHTML = icon(on ? 'sound' : 'mute', { size: 24 });
    }
    function notes(ic) {
      for (let i = 0; i < 3; i++) {
        const n = el(`<span class="st-note" style="--d:${i * 140}ms;--x:${(i - 1) * 14}px">${icon('music', { size: 14 })}</span>`);
        ic.append(n); setTimeout(() => n.remove(), 1300);
      }
    }

    // ---------- name ----------
    function nameSheet() {
      const n = el(`<div class="st-sheet">
        <h2 class="h2">Your name</h2>
        <p class="muted">Everyone you play sees it. 3 to 14 letters or numbers.</p>
        <form data-form novalidate>
          <input class="st-input" maxlength="14" autocomplete="off" spellcheck="false" value="${S.player.name}" aria-label="Your name">
          <p class="st-msg" data-msg></p>
          <button class="btn btn-green btn-block" type="submit">${icon('check')}<span>Save name</span></button>
        </form>
      </div>`);
      const sh = app.sheet(n);
      const input = n.querySelector('input'), msg = n.querySelector('[data-msg]');
      setTimeout(() => { input.focus(); input.select(); }, 350);
      input.addEventListener('input', () => { msg.textContent = `${input.value.length}/14`; msg.className = 'st-msg'; });
      n.querySelector('[data-form]').addEventListener('submit', (e) => {
        e.preventDefault();
        const v = input.value.trim();
        if (!/^[A-Za-z0-9_]{3,14}$/.test(v)) { msg.textContent = 'Use 3 to 14 letters, numbers or _'; msg.className = 'st-msg is-bad'; app.fx.shake(input); return; }
        app.set({ player: { ...S.player, name: v } });
        $('[data-val="name"]').textContent = v;
        sh.close();
        app.toast(`Hi, ${v}!`, { icon: 'check' });
        app.fx.bump($('[data-act="name"]'), 1.04);
      });
    }

    // ---------- language ----------
    function langSheet() {
      const n = el(`<div class="st-sheet">
        <h2 class="h2">Language</h2>
        <ul class="st-langs">${LANGS.map((l) => `<li><button class="st-lang press ${l === S.settings.language ? 'is-on' : ''}" data-l="${l}"><span>${l}</span><i class="st-radio">${icon('check', { size: 14 })}</i></button></li>`).join('')}</ul>
      </div>`);
      const sh = app.sheet(n);
      n.addEventListener('click', (e) => {
        const b = e.target.closest('[data-l]'); if (!b) return;
        n.querySelectorAll('.st-lang').forEach((x) => x.classList.toggle('is-on', x === b));
        app.set({ settings: { ...S.settings, language: b.dataset.l } });
        $('[data-val="lang"]').textContent = b.dataset.l;
        setTimeout(() => { sh.close(); if (b.dataset.l !== 'English') app.toast('Saved. This prototype is in English only', { icon: 'globe' }); }, 280);
      });
    }

    // ---------- save progress ----------
    function saveSheet() {
      if (saved) return app.toast('Your progress is saved', { icon: 'check' });
      const code = `SQ-${Math.random().toString(36).slice(2, 5).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      const n = el(`<div class="st-sheet">
        <h2 class="h2">Save your progress</h2>
        <p class="muted">Pick one. Your squad, trophies and skins come with you.</p>
        <div class="st-ways">
          <button class="st-way press" data-w="email"><span class="st-ic" style="--t:#2f6fe0">${icon('chat', { size: 24 })}</span><span class="st-txt"><b>Save with email</b><small class="muted">We send a link. No password.</small></span>${icon('chevron', { size: 20, cls: 'st-chev' })}</button>
          <button class="st-way press" data-w="code"><span class="st-ic" style="--t:#1fb455">${icon('lock', { size: 24 })}</span><span class="st-txt"><b>Save with a code</b><small class="muted">Write it down. Type it on a new phone.</small></span>${icon('chevron', { size: 20, cls: 'st-chev' })}</button>
        </div>
        <div class="st-code" hidden><p class="eyebrow">Your save code</p><b class="num">${code}</b><p class="muted">Keep it somewhere safe. Anyone with it can load your squad.</p></div>
        <form class="st-mail" hidden novalidate><input class="st-input" type="email" placeholder="you@example.com" aria-label="Email"><p class="st-msg" data-msg></p><button class="btn btn-blue btn-block" type="submit">Send the link</button></form>
      </div>`);
      const sh = app.sheet(n);
      const done = (how) => {
        saved = true;
        const card = $('[data-save]');
        card.classList.add('is-saved');
        $('[data-save-tag]').className = 'tag tag-green st-save-tag';
        $('[data-save-tag]').textContent = 'Saved';
        $('[data-save-sub]').textContent = how;
        $('.st-save-btn').innerHTML = `${icon('check')}<span>Saved</span>`;
        $('.st-save-btn').classList.replace('btn-blue', 'btn-green');
        app.fx.burst(card.querySelector('.st-cloud'), { color: '#1fb455', n: 14 });
      };
      n.addEventListener('click', (e) => {
        const w = e.target.closest('[data-w]'); if (!w) return;
        n.querySelector('.st-ways').hidden = true;
        if (w.dataset.w === 'code') {
          n.querySelector('.st-code').hidden = false;
          app.fx.bump(n.querySelector('.st-code b'), 1.15);
          done('Saved with a code. Type it on a new phone to load your squad.');
        } else {
          const f = n.querySelector('.st-mail'); f.hidden = false; f.querySelector('input').focus();
        }
      });
      n.querySelector('.st-mail').addEventListener('submit', (e) => {
        e.preventDefault();
        const i = e.target.querySelector('input'), m = e.target.querySelector('[data-msg]');
        if (!/^\S+@\S+\.\S+$/.test(i.value)) { m.textContent = 'That email does not look right'; m.className = 'st-msg is-bad'; app.fx.shake(i); return; }
        sh.close(); done('Saved. We sent a link to your email.');
        app.toast('Check your email for the link', { icon: 'chat' });
      });
    }

    // ---------- how to play ----------
    function howSheet() {
      const n = el(`<div class="st-sheet st-how">
        <h2 class="h2">How to play</h2>
        <ol class="st-steps">${HOW.map((s, i) => `<li class="st-step" style="--i:${i}"><span class="st-demo st-demo-${s.k}" aria-hidden="true">
          ${s.k === 'tap' ? '<i class="st-finger"></i><i class="st-ripple"></i>' : ''}
          ${s.k === 'three' ? '<b class="num st-n">1</b><b class="num st-n">2</b><b class="num st-n">3</b>' : ''}
          ${s.k === 'bar' ? '<i class="st-bar"><i class="st-green"></i><i class="st-mark"></i></i>' : ''}
          ${s.k === 'seven' ? '<b class="num">7</b>' : ''}
        </span><span class="st-txt"><b>${s.t}</b><small class="muted">${s.d}</small></span></li>`).join('')}</ol>
        <button class="btn btn-green btn-block st-how-go" data-go="play">${icon('play')}<span>Try it</span></button>
      </div>`);
      const sh = app.sheet(n);
      n.querySelector('[data-go]').addEventListener('click', () => sh.close());
    }

    function help() { app.toast('Help opens in the full game. Prototype only', { icon: 'help' }); }
    function privacy() { app.toast('Privacy and terms open in the full game', { icon: 'info' }); }
    async function copyId() {
      try { await navigator.clipboard?.writeText(S.player.tag); } catch { /* prototype */ }
      app.toast(`Player ID ${S.player.tag} copied`, { icon: 'copy' });
    }

    // the smile: tap the logo five times and the ball gets away
    function egg(b) {
      clearTimeout(tapT); tapT = setTimeout(() => { taps = 0; }, 1400);
      taps++;
      const ball = b.querySelector('.st-ball');
      ball.classList.remove('is-hop'); void ball.offsetWidth; ball.classList.add('is-hop');
      if (taps < 5) { app.fx.word(ball, `${5 - taps}`, { color: '#ffcf33', size: 22, rise: 30 }); return; }
      taps = 0;
      ball.classList.remove('is-hop'); ball.classList.add('is-gone');
      app.fx.confetti({ n: 40 });
      app.toast('You found the runaway ball!', { icon: 'ball' });
      setTimeout(() => ball.classList.remove('is-gone'), 2200);
    }

    return {
      enter() {
        root.querySelectorAll('[data-toggle]').forEach((t) => {
          t.setAttribute('aria-pressed', S.settings[t.dataset.toggle]);
          t.closest('.st-row').classList.toggle('is-off', !S.settings[t.dataset.toggle]);
        });
        $('[data-val="name"]').textContent = S.player.name;
        root.classList.remove('is-entered'); void root.offsetWidth; root.classList.add('is-entered');
      },
      leave() {},
    };
  },
};
