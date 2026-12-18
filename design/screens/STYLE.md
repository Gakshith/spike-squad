# Spike Squad screens: style

Copy from here; do not invent. If a component you need is missing, build it in your screen's CSS from the tokens below, and tell the lead so the shell can lift it into `ui.css`.

Files: `ui.css` (tokens and components), `icons.js` (`icon(name)`), `fx.js` (motion, reached as `app.fx`), `data.js` (the mock world, reached as `app.state`; helpers can be imported: `import { CHARACTERS, BALLS, LEAGUES, leagueOf, charById, statOf, art, COMBOS, RARITY, fmt } from '../data.js'`).

## The look in one paragraph

A deep court-blue world at night (`--page`), with cream plates (`--paper`) sitting on it, outlined in ink, each with a lip under it so it looks pressable. Titles are Lilita One; white with an ink edge (`.stroke`) on the blue, ink on cream. Body text is Nunito 800. Colour means something: blue = you, coral = rival, green = good / go, sun = the one thing to press next. One sun button per page. Characters are the art: show them big. No emoji, no gradient washes, no glass, no thin grey web cards.

## Tokens (CSS variables)

| | |
|---|---|
| ink | `--ink` `#14203d`, `--ink-2` (secondary text on cream), `--ink-3` |
| cream | `--paper` `#fffaf0`, `--paper-2` (lip and wells), `--paper-lip`, `--line` |
| meaning | `--blue` `--blue-d` `--blue-l`, `--coral` `--coral-d` `--coral-l`, `--green` `--green-d` `--green-l`, `--sun` `--sun-d` `--sun-l`, `--gem` `--gem-d`, `--violet` `--violet-d` |
| world | `--night` (bars), `--deep`, `--page` (page floor), `--page-2` (lit plate on the floor), `--rim` (thin light edge) |
| leagues | `--lg-sand` `--lg-bronze` `--lg-silver` `--lg-gold` `--lg-champion`; classes `.lg-<id>` set `--lg` |
| rarity | `--rar-common` `--rar-rare` `--rar-epic` `--rar-legend`; classes `.rar-<id>` set `--rar` |
| type | `--display` (Lilita One), `--body` (Nunito) |
| shape | `--r-s` 10, `--r` 16, `--r-l` 22, `--r-xl` 28; `--edge` 2.5px ink outline; `--lip` 5px; `--drop` |
| motion | `--pop` (overshoot), `--out` (settle), `--in` (leave) |
| bars | `--top-h`, `--bot-h`, `--safe-t`, `--safe-b` (the page padding already uses them) |

Text sizes: `.h1` 34, `.h2` 24, `.h3` 19 (all display), `.eyebrow` 12 caps, body 15 to 17. Minimum 13px. Minimum touch target 44px.

## Page

Your `el` is `<section class="screen s-<id> bar-<bar>">`. It is the scroll container and already has the floor, the bar padding and 14px sides. Add `full-bleed` to drop the side padding. Put white text on the floor with `.stroke` / `.stroke-s` for titles and `.on-dark .muted` for quiet text.

```html
<div class="section-title"><h2 class="h2">Friends online</h2><button class="btn btn-dark btn-xs" data-go="friends">All</button></div>
```

## Buttons

```html
<button class="btn btn-sun btn-xl btn-block breathe">Play</button>   <!-- the one sun button of the page -->
<button class="btn btn-blue btn-lg">Challenge</button>
<button class="btn">Plain cream</button>
<button class="btn btn-green btn-sm">Claim</button>
<button class="btn btn-coral btn-sm">Remove</button>
<button class="btn btn-dark btn-sm btn-icon" aria-label="Back">${app.icon('back')}</button>
<button class="btn btn-sun btn-lg"><span class="stack">Buy <span class="sub">$4.99</span></span></button>
<button class="btn btn-blue btn-sm"><span class="price">${app.icon('gem')} 450</span></button>
<button class="btn" disabled>Locked</button>
```

Colours: `btn-sun` (only one per page), `btn-blue`, `btn-green`, `btn-coral`, `btn-dark` (secondary on the blue floor), none = cream. Sizes: `btn-xs` 34, `btn-sm` 44, default 50, `btn-lg` 62, `btn-xl` 78. `btn-block` fills the width. `btn-icon` makes it square; `btn-round` makes it a circle. `breathe` = a slow pulse for the next thing to press (only on the sun button).

Pressed state is built in (`:active` and `.is-down`): it sinks by the lip. The shell adds the spring on release to every `.btn`, `.press`, `.tab`, `.pill`, `.toggle`, `[data-go]`. For anything else you can press (a card, a portrait), add `class="press"`.

## Taps without code

```html
<button data-go="character" data-params='{"id":"ember"}'>...</button>   <!-- app.go('character', { id: 'ember' }) -->
<button data-back>...</button>                                            <!-- app.back() -->
<button data-toast="Coming soon">...</button>                              <!-- app.toast(...) -->
```

Every button must go somewhere or answer with a toast. No dead taps.

## Cards and plates

```html
<div class="card">
  <div class="band" style="--band: var(--violet)">Season pass</div>  <!-- optional coloured strip on top -->
  ...
</div>
<div class="card-dark">A quiet panel on the floor, white text.</div>
<span class="plate">${app.icon('trophy')} 1,240</span>              <!-- a small cream label -->
```

Layout helpers: `.stack-v` (column, 12 gap), `.row-h` (row, centred, 10 gap), `.grid-2`, `.grid-3`, `.card-head`, `.divider`.

## Pills (money on the page)

```html
<span class="pill">${app.icon('coin')}<span class="num">2,450</span></span>
<span class="pill pill-sm">${app.icon('gem')}<span class="num">85</span><span class="plus">${app.icon('plus')}</span></span>
<span class="pill on-light">${app.icon('trophy')}<span class="num">31</span></span>     <!-- on a cream card -->
```

The icon overlaps the left edge on purpose. The top bar already shows trophies, coins and diamonds on every `full` page; do not repeat them in the page header.

## Tabs inside a page

```html
<div class="tabs" role="tablist">
  <button class="tab is-on" role="tab">Friends</button><button class="tab" role="tab">Season</button><button class="tab" role="tab">World</button>
</div>
```

Switch `is-on` yourself and animate the content change with `app.fx.stagger(list, { from: 'left' })` (or `'right'`).

## Lists

```html
<div class="list">
  <div class="row">
    <span class="portrait s" style="--accent:#7fd8ff"><img src="assets/chars/glace_bust.png" alt=""></span>
    <div><div class="name">Nova_K</div><div class="meta"><i class="dot online"></i>Online · ${app.icon('trophy',{size:14})} 1,415</div></div>
    <button class="btn btn-blue btn-sm">Challenge</button>
  </div>
  <div class="row is-me">...</div>   <!-- your own row: sun ring -->
  <div class="row is-dim">...</div>  <!-- offline / not available -->
</div>
```

Row grid is `auto 1fr auto`; `.rank` for a number column. Status dots: `.dot.online` (green), `.dot.match` (sun), `.dot.offline` (grey).

## Progress

```html
<div class="prog" style="--p:.45"><i></i></div>
<div class="prog prog-lg prog-sun" style="--p:.7"><i></i><span>14 / 20</span></div>
```

`--p` is 0..1; the fill is a `scaleX`, so changing `--p` animates. Colours: default green, `prog-sun`, `prog-blue`, `prog-violet`, `prog-gem`. Sizes: `prog-sm`, default, `prog-lg`.

## Badges and tags

```html
<span class="badge">3</span>              <!-- coral count, ink edge -->
<span class="badge badge-new">NEW</span>
<span class="tag tag-sun">Best value</span>  <!-- tag, tag-sun, tag-coral, tag-green, tag-blue, tag-light -->
<span class="rarity rar-epic">Epic</span>
<span class="league lg-gold">${app.icon('shield')} Gold</span>
```

## Toggles

```html
<button class="toggle" aria-pressed="true" aria-label="Sound"></button>
```

Flip `aria-pressed` on click; the knob springs.

## Characters

```html
<span class="portrait" style="--accent:#ff7a1a"><img src="assets/chars/ember_bust.png" alt="Ember"><span class="lvl">7</span></span>
<span class="portrait s round" ...>   <!-- sizes: s 44, m 60, default 76, l 110; round; rim (+ .rar-<id>) for a rarity ring -->
<div class="figure"><img src="assets/chars/ember_full.png" alt="Ember"></div>  <!-- standing, no frame -->
```

`--accent` is the character's colour (`charById(id).accent`). Paths: `art.bust(id)` (400x400 transparent, head near the top, cut at the chest), `art.full(id)` (640x900 transparent, feet at the bottom: `object-fit: contain` anchored at the bottom, as `.figure` does). Ball skins: `assets/balls/<id>.svg`. Art notes from the collect lane: side-session notes `ds-collect-art.md`.

Locked:

```html
<div class="portrait is-locked"><img src="..." alt=""> ${app.icon('lock', { cls: 'lock' })}</div>            <!-- dark but visible -->
<div class="portrait is-locked silhouette"><img src="..." alt=""> ${app.icon('lock', { cls: 'lock' })}</div> <!-- black shape: a mystery character -->
```

Only the item's own picture (a direct child `img` or `.art`) goes dark; anything nested deeper keeps its colour.

Same page, new params: `app.go('character', { id: 'glace' })` while on Character (or a hash change to `#/character?id=glace`) calls your `enter(params)` again. Make `enter` repaint from params.

Every `.screen` is its own stacking context (`isolation: isolate`), so z-indexes inside a page never paint over the top or bottom bar.

## Icons

`app.icon(name, { size, cls, label })` returns an SVG string. Item icons (coloured, ink outline): `coin gem trophy star ball fire crown gift bag jersey friends lock bolt shield medal chest pass bot skull`. UI icons (currentColor): `back close plus check chevron down up gear play sound mute music vibrate globe help info link copy user clock chat eye swords edit calendar swap share person dots refresh bell`. `shield` takes its fill from `color` (use `.league .ic-shield` or set `color`).

## Sheets and toasts

```js
const { close } = app.sheet(`<h2 class="h2">Add a friend</h2> ...`);  // rises from the bottom, closes on scrim tap or the x
app.toast('Copied your code', { icon: 'check' });
```

## Motion rules

- Transform and opacity only. Nothing animates width, height, top, left, colour or shadows.
- Every tap answers: buttons sink and spring (built in).
- Pages move as one place; the shell does it, you do not animate the page itself.
- In `enter(params)`, run your entrance once: `app.fx.stagger(container)` (children rise 18px and fade, 45ms apart). Options: `{ from: 'up' | 'down' | 'left' | 'right' | 'pop', step, delay, dur, dist }`. One element: `app.fx.enter(el, { from: 'pop', delay: 200 })`.
- Keep entrances short: the whole page settled within about 700ms. Big moments (a reward, a win) may take longer.
- Prizes: `app.fx.fly(fromEl, 'coins' | 'diamonds' | 'trophies' | 'stars', amount)`. They scatter, arc into the top bar and the number counts up; the state changes for you. Pass `{ to: el }` to fly somewhere else. Resolves when the last one lands.
- `app.fx.burst(el, { color, n, kind: 'star' })` for collecting / unlocking; `app.fx.confetti()` for big wins; `app.fx.shake(el)` for "no"; `app.fx.bump(el)` for a number that changed; `app.fx.count(el, to)` to count a number; `app.fx.word(el, '+31')` floats a word up.
- Easing: `app.fx.EASE.out` (settle), `.pop` (overshoot), `.in` (leave). Durations: taps 90 to 400ms, entrances 400 to 600ms.
- `prefers-reduced-motion`: every fx helper already skips to the end state. If you write your own `el.animate`, check `app.fx.reduced()` first. CSS animations are cut by `ui.css`.

## State

```js
app.state.coins; app.state.team.fl; app.state.season.step;   // read
app.set({ coins: app.state.coins - 600 });                      // change: top bar and listeners update
const off = app.on('change', (s, prev) => { ... });            // listen (keep `off` and call it in leave() if you only need it while shown)
```

Data the world does not have: keep it in your screen file and tell the lead.

## The live 3D stage (shell)

Home and Result stand the real game characters on the real court, using copies of the game's code in `game/` (`characters.js`, `arena.js`; source of truth stays in `src/`), `vendor/` (three.js) and `models/` (GLBs). One WebGL canvas is shared by every page that uses it:

```js
import { getStage } from '../game/stage.js';
const stage = getStage();                 // stage.ok is false without WebGL: show a still picture instead
stage.attach(hostEl);                     // moves the canvas into your page (hostEl: position absolute, inset 0)
stage.cast([{ key: 'a', kind: 'ember', team: 'player', x: 0, z: 6, ry: 0, mode: 'idle' }]);
stage.shot({ pos: [0, 2.4, 16.6], look: [0, 1.15, 5.4], fov: 37 }, 1200);   // camera, with an optional glide in ms
stage.start();                            // in leave(): if (stage.host === hostEl) stage.stop();
stage.mode('a', 'cheer'); stage.hop('a', 0.7, 480);   // modes: idle ready cheer sad dig set spike block serve run
```

Ask the lead before using it on another page: one canvas means one page at a time.
