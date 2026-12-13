# Module contract

Three modules, three owners. Nobody edits another owner's files. This file is frozen:
if something here is wrong or missing, tell the lead instead of changing it.

| File | Owner |
| --- | --- |
| `src/arena.js` (+ `preview_arena.html`) | arena lane |
| `src/characters.js` (+ `preview_characters.html`) | characters lane |
| `index.html`, `src/main.js`, `src/ui.css`, `src/stubs/*` | game lane |

Every module imports three.js r187 the same way, so all share one instance:

```js
import * as THREE from '../vendor/three.module.js';
```

No other libraries, no build step, no network assets. Plain ES modules served over http.

## World

- Units are metres-ish. `y` is up, the ground is `y = 0`.
- Court: `x` from -4.5 to 4.5, `z` from -8 to 8. The net runs along `z = 0`, top at `y = 2.0`.
- The player's half is `z > 0`, the rival's half is `z < 0`.
- The camera sits on the `+z` side, looks toward `-z`, about 62° above the horizon.
  On a phone in portrait the player's half is the bottom of the screen.
- Team colours: player blue `0x3b82f6`, rival coral `0xff5a5f`.

## `src/arena.js`

```js
export const COURT = { halfW: 4.5, halfL: 8, netTop: 2.0 };

// Builds scene, camera, lights, sky, court, net and all scenery.
// Also sets renderer shadow / colour settings.
export function createArena(renderer) -> {
  scene,            // THREE.Scene. main.js adds characters, ball and fx to it.
  camera,           // THREE.PerspectiveCamera
  resize(w, h, pads),   // pads = { top, bottom } in CSS px covered by HUD.
                        // Sets renderer size and fits the camera so the whole court plus kerb
                        // is visible between the pads, as large as possible. The scenery must
                        // cover the entire screen, including under the pads: no empty sky.
  update(dt, t),    // crowd bob, flags, water, anything alive. dt and t in seconds.
  shake(amount),    // camera shake, amount 0..1, decays by itself in about 0.4 s
}
```

Shadows: one directional light with a shadow map that covers the court. Characters and the
ball set `castShadow = true`; the court and ground set `receiveShadow = true`.

## `src/characters.js`

```js
export const KINDS = [
  { id: 'ember',   name: 'Ember',   power: 'Fireball',   accent: 0xff7a1a, speed: 3.4, reach: 0.65, cd: 1, scale: 1.0,
    desc: 'A fast, flat shot. Only someone close can stop it.' },
  { id: 'glace',   name: 'Glace',   power: 'Ice Ball',   accent: 0x7fd8ff, speed: 2.9, reach: 0.65, cd: 1, scale: 1.0,
    desc: 'A slow lob. Whoever returns it is frozen for 3 turns.' },
  { id: 'mirage',  name: 'Mirage',  power: 'Split',      accent: 0xb57bff, speed: 3.1, reach: 0.65, cd: 1, scale: 1.0,
    desc: 'Two balls fly over. Only one is real.' },
  { id: 'boulder', name: 'Boulder', power: 'Quake Slam', accent: 0x9aa3ad, speed: 2.3, reach: 1.15, cd: 2, scale: 1.28,
    desc: 'The shockwave shoves rivals away from the landing spot.' },
  { id: 'wisp',    name: 'Wisp',    power: 'Vanish',     accent: 0x5ff0c8, speed: 3.8, reach: 0.65, cd: 1, scale: 1.0,
    desc: 'The ball disappears in flight and shows up late.' },
];

// team is 'player' or 'rival'. Origin at the feet on the ground. Faces +z when rotation.y = 0.
// About 1.5 units tall at scale 1 (the function applies KINDS[].scale itself).
export function createCharacter(kindId, team) -> {
  kind,                 // the KINDS entry
  group,                // THREE.Group. main.js sets group.position.x/z and group.rotation.y only.
  hitMesh,              // invisible mesh, child of group, generous size, for tap raycasting
  setRing(state),       // 'none' | 'ready' (can reach) | 'blocked' (too far) | 'rest' (cooldown) | 'chosen'
  setMode(mode),        // 'idle' | 'run' | 'hit' | 'frozen' | 'cheer' | 'sad'
                        // 'hit' plays a jump-and-swing of about 0.4 s, then falls back to 'idle' by itself
  setDim(v),            // 0..1, 1 = greyed out (resting)
  update(dt, t),
}

// Head-and-shoulders portrait for a HUD card. Returns a PNG data URL with transparent background.
// Must leave the renderer's size, target and clear colour as it found them.
export function renderPortrait(renderer, kindId, team, size = 160) -> string

// The ball. Radius 0.28, origin at its centre. main.js sets group.position.
export function createBall() -> {
  group,
  setStyle(style),      // 'plain' | 'fire' | 'ice' | 'twin' | 'heavy' | 'ghost'
  setOpacity(a),        // 0..1
  update(dt, t),        // spin
}

// Effects. All objects are added to the scene passed in.
export function createFx(scene) -> {
  burst(pos, color, count = 12),   // puff of particles at a THREE.Vector3
  trail(pos, style),               // call every frame at the ball position; style as in setStyle
  shockwave(pos, color, radius),   // ground ring that expands to radius in about 0.4 s
  createMarker() -> {              // landing marker on the ground
    group,                         // main.js sets position.x/z
    set(progress, color),          // progress 0..1 = how much of the ball's flight has passed
    setVisible(v),
  },
  createShadow() -> { group, set(x, z, height) },   // soft blob shadow under a ball
  update(dt, t),
}
```
