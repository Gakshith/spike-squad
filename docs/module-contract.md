# Module contract v2

Real volleyball, one finger. Frozen: if something is wrong or missing, tell the lead, don't change it.
Nobody edits another owner's files. Nobody commits or switches branch except the lead.

| Files | Owner |
| --- | --- |
| `src/arena.js`, `preview_arena.html`, `docs/arena-notes.md` | arena |
| `src/characters.js`, `preview_characters.html`, `docs/characters-notes.md` | characters |
| `models/*`, `tools/rig/*`, `docs/models-notes.md` | models |
| `src/match.js`, `src/bot.js`, `tools/sim.mjs`, `docs/match-notes.md` | rules |
| `index.html`, `src/main.js`, `src/input.js`, `src/hud.js`, `src/sound.js`, `src/ui.css`, `src/stubs/*`, `docs/game-notes.md` | play |

Plain ES modules, no build step, no other libraries, no network assets. Three.js r187 is always imported as
`import * as THREE from '../vendor/three.module.js'`. `match.js` and `bot.js` import neither three.js nor
the DOM: they must run in Node, so that a server can run them later for live matches.

## Rules of the game

- **Teams:** six characters each: ember, glace, mirage, boulder, wisp, milo. First to 7 (tunable), no win-by-two.
- **Touches:** at most three per side, then the ball must go over. One or two is allowed and is the player's
  live choice. The same character cannot touch twice in a row. A block is not a touch.
- **Receive:** ball coming from the rival: tap a character who can reach it. They run to it. Nobody picked = it lands.
  A pick that is too far is refused and locks picking for 0.25 s, so tapping everyone does not work.
- **Pass:** once a receiver or hitter is chosen, tapping any other teammate = pass to them at contact.
- **Attack:** swiping instead = send it over at contact, on touch one, two or three.
  Last input before contact wins. A swipe works from anywhere on the screen.
- **No input before contact:** touches 1 and 2 pass softly to the suggested teammate; touch 3 goes over softly.
- **Aim:** swipe direction only. The ball goes from the hitter along that direction and lands inside the
  far part of the court on that line. Poor timing adds scatter, which can send it into the net or out.
- **Power bar (serve and attack):** a marker moves over a bar with red, white and green parts.
  The moment of the swipe stops it. Green = very fast, white = medium, red = slow and short.
  Serve: marker goes back and forth until the swipe. Attack: one single pass ending at contact.
  The green part is small on touch 1, bigger on touch 2, biggest on touch 3, and a bit bigger when the rival is
  out of position. Passing ignores the bar. After a swipe the HUD says perfect, early or late.
- **Serve:** the server (position 1) walks out behind the back line, serves from there, then runs back in.
- **Rotation:** when a team wins the serve back it rotates one place clockwise, automatically.
- **Block:** between the rival's last pass and the rival's hit, tapping a front-row character makes them jump;
  a close front-row neighbour joins. Good timing sends the ball back or slows it. A wrong jump leaves a gap until landing.
- **Powers** fire only on an attack that crosses the net, never on passes or serves. Ember Fireball (fast, flat);
  Glace Ice Ball (slow, high, whoever receives it is frozen for 3 touches); Mirage Split (two balls, one fake that pops);
  Boulder Quake Slam (shoves rivals from the landing spot); Wisp Vanish (invisible for part of the flight);
  Milo Clean Spike (strong, straight, least scatter).
- **Combos:** the passer's and the attacker's powers merge, in either order: glace+ember = Steam Blast `steam`,
  boulder+ember = Meteor `meteor`, mirage+wisp = Phantom Twins `phantom`.
- **Epic save:** when a ball is about to land on the player's side and nobody will reach it, time slows for half a
  second and one swipe makes the nearest character dive and pop it up (that is touch 1). Rare: limited by a cooldown.
- **Movement:** nobody stands still. Everyone shifts with the ball (6-6 system, jobs come from the position):
  rival attacking → front row slides along the net toward the attacker, back row spreads; ball on our side →
  one front-row character goes to the setting spot, the other two step back for a run-up, spare back row covers;
  passing → attackers run in, back row moves up to cover; ball over → back to base.
- **Simple first:** every choice is made so that a new player can enjoy a match with taps alone.

## World

- Metres. `y` up, ground `y = 0`. Net along `z = 0`. Player half `z > 0` (bottom of a portrait phone), rival `z < 0`.
- Court `x` -4.5..4.5, `z` -9..9. Net top `y = 2.4`. Attack lines at `z = ±3`. The server stands near `z = ±10`.
- Ball radius 0.28. Characters stand about 2.0 tall; `main.js` applies no scale of its own (`createCharacter` does).
- Positions for the player side (x, z); the rival side is (-x, -z):
  4 (-3, 2) · 3 (0, 2) · 2 (3, 2) in front, 5 (-3, 6.8) · 6 (0, 7.2) · 1 (3, 6.8) behind.
  Clockwise rotation: 2→1, 1→6, 6→5, 5→4, 4→3, 3→2.
- Team colours: player `0x3b82f6`, rival `0xff5a5f`.

## `src/arena.js`

```js
export const COURT = { halfW: 4.5, halfL: 9, netTop: 2.4, attackZ: 3 };
export function createArena(renderer) -> { scene, camera, resize(w, h, { top, bottom }), update(dt, t), shake(amount) }
```
White lines: side and end lines, centre line, attack line each side at 3, five short dashes extending each attack line
past each side line (15 cm long, 20 cm apart), two short service marks behind each end line (15 cm long, 20 cm back,
in line with the side lines). Keep them thicker than real ones so they read on a phone. At least 3 of free ground behind
each end line. `resize` fits the court and both servers (`z = ±10.4`) between the pads, as large as possible.

## `src/characters.js`

```js
export const KINDS;   // six entries, adds { id:'milo', name:'Milo', power:'Clean Spike', accent:0xffc93c, speed:3.2, reach:0.7, scale:1.0, desc }
                      // speed and reach stay the numbers match.js uses (match.js keeps its own copy; keep both equal)
export const MODEL_OPTIONS;                       // { urls: { id: url } }, as today, plus milo
export function createCharacter(kindId, team) -> {
  kind, group, hitMesh,
  setMode(mode, dur),  // looping: 'idle' 'ready' 'run' 'frozen' 'cheer' 'sad' 'serveHold'
                       // one-shot, the contact or jump peak is at 40 % of dur: 'dig' 'set' 'spike' 'serve' 'block' 'dive'
  setDim(v), setBadge(v),  // setBadge(true): small sign floating above the head, "best pass"
  update(dt, t),
}
export function renderPortrait(renderer, kindId, team, size = 160) -> dataURL
export function createBall() -> { group, setStyle(style), setOpacity(a), squash(amount), update(dt, t, vel) }  // spins with vel
export function createFx(scene) -> { burst, trail, shockwave, dust(pos), createShadow(), createLanding(), update }
```
Ball styles: `plain fire ice twin heavy ghost clean steam meteor phantom`.
**No circles or rings on the ground under characters, ever.** `createLanding()` -> `{ group, set(progress, color), setVisible(v) }`
is a soft spot for the ball's landing place, not a ring. Contact heights at 2.0 tall, in front of the body:
dig 0.8, set 2.15, spike 2.9 (jump included), serve 2.5, block hands 2.9, dive 0.25. GLB clips use the same names as the modes;
if a clip is missing, fall back to `hit`, then to a procedural pose.

## `src/match.js`

```js
export const T;                                   // every tuning number
export const ROSTER;                              // six { id, speed, reach }
export function createMatch({ seed, firstTo, playerBot = null, rivalBot = 'normal' }) -> match
match.start(); match.step(dt) -> events[]         // dt real seconds; slow motion is applied inside
match.tap(charId) -> 'receive' | 'pass' | 'block' | 'far' | 'locked' | 'frozen' | 'idle'
match.swipe({ x, z }) -> 'serve' | 'attack' | 'save' | 'idle'    // unit direction in court space, -z = toward the rival
match.state = {                                   // read only for everyone else
  phase,                                          // 'menu' 'serve' 'rally' 'point' 'end'
  score: { player, rival }, serving, timeScale, time,
  chars: [{ id, kind, team, pos /* 1..6 */, x, y, z, yaw, mode, modeSeq, modeDur, frozen, status }],
                                                  // id 'p-ember', 'r-ember'...; modeSeq goes up each time a mode (re)starts
                                                  // y > 0 only for jumps; status 'idle' 'serve' 'go' 'far' 'onit' 'next' 'frozen' 'block'
  balls: [{ id, x, y, z, vx, vy, vz, style, visible, real, landing: { x, z, u } | null }],
  play: null | { team, charId, touch /* 1..3 */, contactIn, suggestId, queued: null | 'pass' | 'attack', targetId },
  bar: null | { kind: 'serve' | 'attack', charId, marker /* 0..1 */, white: [a, b], green: [a, b], stopped },
  save: null | { left },                          // seconds of real time left to swipe
  ask: null | 'serve' | 'receive' | 'play' | 'block' | 'save',   // what the player can do right now
}
```
Events, each `{ type, ... }`: `matchStart`, `serveReady {team, charId}`, `contact {team, charId, kind: 'serve'|'dig'|'set'|'attack'|'block'|'dive', x, y, z, power: 'green'|'white'|'red'|null, timing: 'perfect'|'early'|'late'|null, style, touch}`,
`power {kindId, team, style}`, `combo {id, name, team, charIds}`, `quake {x, z, radius, team}`, `freeze {charId}`, `pop {x, y, z}`, `net {x, y, z}`, `bounce {x, y, z}`, `land {x, z, team}`, `saveStart`, `rotate {team}`, `refused {charId, reason}`,
`point {team, reason: 'land'|'out'|'net'|'touches'}`, `matchEnd {winner}`.

## Play lane

Reads `match.state` every frame, plays events, sends `tap` and `swipe`. Never changes match state. A movement under
about 24 px or the size of a fingertip wobble counts as a tap. Character cards at the bottom show the status; tapping a card = tapping
the character. URL flags stay: `?auto=1`, `&speed=N`, `&matches=N`, `&mute=1`, `&stub=1`, `window.SPIKE_MODEL_URLS`.

# Two players (v3 addition)

Two people, two phones, one match. The host's phone runs the only `match.js`; the guest's phone sends taps and swipes and draws
what it receives. Connection: PeerJS (`vendor/peerjs.min.js`, MIT, the one allowed extra library) with its public
broker and its default STUN/TURN. No account, no server of ours. Playing against the bot must work with no connection at all.

| Files | Owner |
| --- | --- |
| `src/match.js`, `src/bot.js`, `tools/sim.mjs`, `docs/match-notes.md` | rules |
| `src/net.js` (new), `src/main.js`, `src/input.js`, `src/hud.js`, `src/sound.js`, `src/ui.css`, `index.html`, `src/stubs/*`, `docs/game-notes.md` | play |

## `src/match.js` additions (everything in v2 keeps working unchanged)

```js
createMatch({ playerBot: null, rivalBot: null, ... })      // two humans
match.view(team) -> { ask, bar, save, play, status: { [charId]: status } }   // what that side may see and do, same shapes as state.*
match.tapAs(team, charId, { at } = {})                     // same results as tap
match.swipeAs(team, { x, z }, { at } = {})                 // same results as swipe, direction in real court space
match.setBot(team, level | null)                           // a bot takes over a side, or hands it back, at any time
```
`state.ask`, `bar`, `save`, `play` and `chars[].status` stay the player side's view; `tap` and `swipe` equal `tapAs('player')` and `swipeAs('player')`.
`at` is the `state.time` the sender was looking at. The rules judge the bar marker and block timing as of `at`, at most
0.35 s back, so lag does not turn a green into a red. A rival who is human gets the epic save under the same limits.
`refused`, `saveStart` and timing events carry `team`.

## `src/net.js`

```js
export function hostRoom() -> room      // room.code (5 easy letters), room.link, room.on(event, fn), room.close()
export function joinRoom(code) -> room
export function createRemoteMatch(room) -> match   // guest side: same read interface as match.js (state, step, tap, swipe, start)
```
The guest always sees itself at the bottom as "You" in blue: the remote match turns the court half a turn (x and z negated, yaw + PI),
swaps `player` and `rival`, and swaps the `p-` and `r-` ids, in state, events and inputs. `main.js` should hardly know which kind of match it has.

# Tutorial (v4 addition)

| Files | Owner |
| --- | --- |
| `src/tutorial.js`, `src/tutorial.css`, `docs/tutorial-notes.md` | tutorial (the characters session) |
| `assets/coach/*.webp` | coach art (the models session) |
| the few lines in `src/main.js` and `index.html` that call it | play |
| bot level `'tutor'` in `src/bot.js` | rules |

A coach, an original character, teaches the game inside a real match: `createMatch({ seed, playerBot: null, rivalBot: 'tutor', firstTo: 99 })`.
The `tutor` bot serves and returns slowly and softly to easy places, uses no powers, never blocks, and spikes only after
`match.tutor({ spike: true })`.

```js
export function createTutorial({ match, place, courtDirection, onDone }) -> {
  step(dt) -> number,        // main.js multiplies the simulation time by this each frame: 0 = frozen, 0.3 = slow, 1 = normal
  event(e),                  // every match event
  allowTap(charId) -> bool,  // false = main.js ignores the tap, the coach reacts
  allowSwipe(dir) -> bool,
  acted(kind, result),       // after main.js sent a tap or swipe
  close(),
}
// place(charId) -> { x, y } on screen, as main.js already has it; onDone(reason: 'finished' | 'skipped')
```
`main.js` keeps the simulation and input; `tutorial.js` draws only its own DOM layer and loads its own css and art on demand.
It starts by itself the first time someone plays (remembered in `localStorage` `spikesquad.tutorial`), can be skipped at any moment, and
can be replayed from a "How to play" button on the start screen. A friend opening an invite link goes to the match, not the tutorial,
and sees the three-line help there.
Coach images, transparent background, waist up, same person and light in each, 640 px tall, under 60 KB each:
`hello.webp` `point.webp` (points to the left; CSS mirrors it) `cheer.webp` `oops.webp` `think.webp`.
