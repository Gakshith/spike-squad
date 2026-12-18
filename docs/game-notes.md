# Game shell notes

What the play lane's files do: `index.html`, `src/main.js`, `src/net.js`, `src/relay.js`, `src/input.js`, `src/hud.js`, `src/sound.js`,
`src/ui.css`. The shell holds no rules. It reads `match.state`, plays the events of `match.step`, and sends `match.release(v)`
and `match.tap(id | null)`. Controls v2 (`docs/controls-v2.md`): **drag, let go**: the players show the aim, the ball goes there; tap to block or save.
Five players (`docs/five-players.md`): five a side in a fixed 2-1-2 shape, no rotation, tap a teammate to pick who serves, the match 10% slower.
Rules and their numbers are in `src/match.js` (`docs/match-notes.md`).

## Run

`python3 -m http.server 5333`, then `http://localhost:5333/`.

| Flag | What it does |
| --- | --- |
| `?auto=1` | A bot plays your side too, match after match (2 s on the end screen). |
| `&speed=N` | Testing: N/60 s of match per drawn frame (1-120). No sound, no hit-stop. |
| `&matches=N` | Auto mode stops after N matches. |
| `&mute=1` | Never create audio. |
| `&stub=1` | Stubs for everything. `&stub=match` or `&stub=arena,characters` replaces only those. |
| `?room=CODE#k=SECRET` | Opens the invitation to a friend's room. Without `#k=` it works like a typed code. |
| `&lag=N` `&relay=1` | Testing live play: hold back everything this phone sends by N ms; make the direct route impossible, so the backup route is used. |
| `&seed=N` `&to=N` `&rival=` `&skill=` | Fixed seed, points to win, rival bot, your bot in auto mode (`casual`, `good`). |
| `&powers=0\|1` | Powers off or on. Without it, a phone's first match has none (`localStorage` `spikesquad.played`, set when a match ends). |

If a real module fails to load or is not contract v2, its stub is used, with a console warning and a `STUB name` line in
`<pre id="debuglog">`. Each match also writes one line there (passes, spikes, drops, cancels, perfect sets).
`window.__spike` has `state`, `match`, `stats`, `drag`, `place(charId)`, `charAt(x, y, ids)`, `toView(dx, dy)` and `metres()` for tests.

## Input (`src/input.js`)

- One finger. A press becomes a **drag** once it moves 8 px; `onStart`, then `onMove` with dx, dy from where it went down, then `onEnd`.
  A second finger is ignored until the first lifts. `pointercancel` (a call, an edge swipe) ends the drag with nothing sent.
- A **tap** is a press that never moved and lifted within 0.45 s. The place it went down counts.
- A **flick** is a fast short upward stroke (over 0.75 px/ms in its last 90 ms, under 230 ms and 110 px in all). It can be so quick that
  it never leaves the 8 px; it still counts.
- Page scroll, pinch, double-tap zoom and long-press menus are blocked by `touch-action: none` plus `preventDefault` on
  touch and gesture events (iOS Safari needs the second part). Elements inside `[data-ui]` are normal buttons.

## Aim (`src/main.js`)

- **Metres.** A drag is read in the viewer's own view: right is +x, up the screen is +z (toward the net). The whole court (18 m) is
  45 % of the screen height, so `AIM.dead` (0.6 m) is about 13 px on a 812 px screen. Host and guest feel the same.
- **Every move** calls `resolveAim(view.play, v, the teammate it locked before)`. **No line, beam, arrow or glow is ever drawn**
  (owner, 2026-12-17). The aim is told by the players: the hitter is lit (`setLit`) and turns and winds up along the aim
  (`setAim(yaw, pull)`, pull grows with the length up to 9 m); for a pass the chosen teammate is lit too and goes to `'call'`, the rest of
  the team dims (match.js sets `'call'` on the queued target after the release; main.js sets it only while the finger drags); for a spike one small white circle (`fx.createLanding()`) sits on the rival floor at the spot. A new lock clicks.
- **Let go** sends `release(v)`. What the aim showed stays until the ball has gone there: the chosen teammate stays lit until the pass
  arrives; the spike circle stays until the hit, then the landing circle takes over. A tap-pass or an earlier release shows the same way.
- **Cancel**: back inside `AIM.dead`, then let go. Nothing is sent; what was queued before stays.
- **Flick**: a flick shorter than 4 m becomes `{ x: 0, z: 30 }`, a spike straight ahead (the rules clamp it into the court).
- **Finger still down** when the ball arrives: 0.1 s before contact the current aim is sent, and the drag is spent; its lift does
  nothing. The same when the play changes under the finger. The next touch needs a new drag.
- **Tap**: on a teammate who is one of the choices = pass (within 62 px of their body on screen). During `block` or `save`, a tap
  anywhere = `tap(null)`. Other taps do nothing.
- A drag can start before the ball is ours; it starts drawing the moment there is a play.

## Picking the server (`src/main.js`)

- Read from `view.serve` (`state.serve` when match.js puts it there, else `match.view('player').serve`; the guest gets it in the
  snapshot). Without it, nothing here happens.
- During our serve the server wears the white outline (`setLit`). While `canPick`, teammates already `used` are dimmed (`FEEL.dim`); the
  rest stand in `ready` as the rules set them. No marks, rings or words on the court.
- A tap on a free teammate (the same 62 px reach as a tap-pass) = `tap(id)`, which answers `'pick'`: a short bright double tick and a
  12 ms buzz; the new server walks to the line (rules). A tap on a used one, or a refused pick: the `nope` sound. A tap on the floor: nothing.
- The pick closes on this phone once a serve drag starts, even one that is cancelled, as the contract says. The rules close it at the release.
- The rival's own pick (event `serverPick`, not `auto`) plays the same tick.

## Loop (`src/main.js`)

- `match.step` always gets 1/120 s. Positions are drawn between the last two steps. A jump of more than 0.8 m in one step
  is not blended.
- Hit-stop pauses match and drawing together: a spike 0.035 / 0.05 / 0.07 / 0.085 s by charge 1 to 4, a block 0.045, a green serve 0.05.
  Off when `speed` > 1 and on the guest (the host's freeze arrives in its pictures).
- Shake amounts, vibration patterns and tap reach are in `FEEL` at the top of the file. `prefers-reduced-motion` cuts
  shake and hit-stop to 30 %.
- Pixel ratio starts at min(device, 2). If more than half of 90 frames take over 21 ms it drops by 0.25, down to 1.
- Loading runs in small pieces so the bar moves. Portraits are drawn again when a character's GLB arrives.

## HUD (`src/hud.js`)

- Score and a ball dot at the serving side. Nothing else at the edges: the court is the screen.
- The serve bar, beside the server (the only bar left). The touch count is on the ball itself (`ball.setCharge`: 1, 2, 3, and 4
  for a perfect set on touch 3); a spike in the air keeps its own charge.
- One hint line, at most eight words, gone while a finger is down and after the player has done that thing 3 times
  (`localStorage` `spikesquad.learned2`): "Drag, then let go on green", "Drag to a teammate, or over the net", "Drag over the net!",
  "Tap to block!". Hints never stop the game.
- "Tap a teammate to change server" shows on one serve only: the first serve that offers a pick once the serve hint is learned (so a
  new player never sees two hints at once). Picking once also retires it (`pickHint`).
- Serve clock: not serving within `T.serve.auto` (8 s) is a fault, so a thin white strip beside the serve bar runs down, and the bar
  shakes in the last 3 s. It uses `view.serve.left` (the rules give it, in real seconds); without it real seconds on this phone since our serve began,
  so `T.pace` never stretches it and a new pick (the bar hides while the server walks) never restarts it.
- Words over a player: "Perfect" (charge 4 spike), "Perfect set", "Block!", "Saved!", "Frozen".
- Landing circle (`fx.createLanding`, small and white, dashed when out) for every ball over the net. It stays 1.2 s where a ball fell.
  When a player stands within 0.8 m of a circle it gets `covered` and fades: never a circle under a character.
- No warm colour on the court: every burst is white and small, a power ball's own trail is drawn at 30 per second, the charge is
  only `ball.setCharge`. Hints, "Tap!", the countdown and point toasts are white on ink. Only the serve bar keeps green and red.
- Epic save (offered for the last 0.6 s, no slow motion): dark edges and a big "Tap!", shown at once with no fade-in.

## Live: two phones (`src/net.js`, the live part of `src/main.js`)

The host's phone runs the only `match.js`. The guest draws what it receives, turned half a turn, and sends releases and taps.
`net.js` and PeerJS load only when someone opens a room; a bot match makes no network requests for them.

- **Finding each other.** The room code is five consonants; the PeerJS id is `spike-squad-live-` + code. The host keeps code and
  token in `sessionStorage` for 20 minutes, so a page the phone threw away comes back to the same room. The guest keeps a token
  the same way: it is its seat. A second browser is told the room is full, unless the first guest has been gone for 8 s.
- **Lines.** One WebRTC connection with two channels: PeerJS's ordered one (events, inputs, hello, ping) and an unordered
  one without resending for snapshots (25 a second, about 475 bytes each, one more right after an event or input).
- **Guest drawing.** It draws 50 to 220 ms behind the newest snapshot, as much as the arrival times need (about 60 ms on a quiet line).
  It resolves its own aim with `resolveAim` on its own copy of `view.play`, so the aim never waits for the network. Its releases and
  taps show at once (the queued pass or spike, the stopped serve bar) and are kept until a snapshot says the host has read them.
- **Inputs.** `{ a: 'release', x, z, at }` and `{ a: 'tap', c: 0..4 | -1, at }` (a pick is an ordinary tap; the host's `tapAs` answers it). `v` stays in the guest's own view, which is the view
  `releaseAs('rival', v)` takes, so the host does not turn it. `c: -1` is a tap anywhere (block or save).
- **Snapshots** carry the guest's `view('rival')`: ask, the serve bar, and its `play` (charge, hands, contactIn, window, up to three
  choices with combo, queued, perfect, open spots) and `sp`, the serve pick (team, server, canPick, the five with `used`, `left`).
  Balls carry charge, the pass in flight and the landing with `out`. The guest shows its own pick at once and keeps it until the host has
  read it. `VERSION` 4: an older page is told to reload.
- **Pace.** The guest carries a picture forward at the rate the host's match time actually ran (match seconds between two pictures over
  real ms), so a slower match (`T.pace`) or a hit-stop is predicted right; without two pictures it falls back to `timeScale`.
  Inputs carry `at`, the match time the guest was looking at, so the bar is judged as the guest saw it.
- **Pause.** The host stops the match when the other phone says it went to the background or is silent for 2.5 s. When both are
  back there is a 3-2-1. The countdown travels in the snapshots, so both phones show the same one.
- **Coming back.** After sleep the old line gets about a second to prove itself, then the guest dials again every 2 s. Coming back from the
  background also makes the broker line new, because phones cut sockets without telling.
- **Bot.** After 30 s (at once if the friend left) "Play on against the bot". On the host the room stays open and the friend gets
  their side back on return. The guest continues in a local match from the same score.
- **Rematch** when both tap "Play again"; the first serve alternates. **Wake Lock** keeps the screen on where the browser has it.
- **Trust.** Every field received is checked for type, range and known names; text is only ever our own. At most 40 inputs a second.

### Checked on 2026-12-15 (two Chrome processes on one Mac, real PeerJS broker, touch events, 375 x 812)

- Match to 7 (7-3) and rematch. Over these matches both sides served, attacked on touch 1, 2 and 3, blocked and made an epic save.
- Room open in about 1.5 s, join to connected in 1.7 to 4.8 s.
- (controls v1) Guest swipes judged as shown: 9 of 9 with no added delay, 11 of 11 with +150 ms round trip, 14 of 14 with +300 ms.
- Phone asleep 12 s (whole browser stopped): the other side paused within 2.8 s at most; same score; both going again within 0.2 s of each other.
- Connection killed on either side: playing again about 4 s later, countdown included. Page reload: the same.
- Host in the background for 70 s with the link shared: connected 0.3 s after it came back, same code.
- Full room, unknown code, blocked broker: plain message, keeps trying, "Back" works.
- Broken messages (14,400 frames and 20,000 junk messages): nothing bad reached the match or the screen.

### Backup route (`src/relay.js`)

PeerJS's default TURN servers (`eu-0.turn.peerjs.com`, `us-0.turn.peerjs.com`) have no DNS address any more. Phones that cannot reach
each other directly carry the same messages through a public MQTT broker instead, over secure WebSocket, with a small client of our own.

- **When.** The guest tries the direct route for 6 s, then knocks on both brokers (`broker.emqx.io`, `broker.hivemq.com`) and takes the one that
  answers fastest. The host listens on both while it waits or has lost the guest. After 8 s of good connection unused brokers are closed.
  A phone that needed the backup once goes straight to it when the line drops or the page is reloaded. A running match never changes route by itself.
- **Secret.** 26 random letters and digits after `#k=` in the link; browsers do not send that part to the web server. Key (AES-GCM 256) and topic
  names come from it through HKDF. With a typed code the guest makes a secret and sends it inside PeerJS's connection
  offer, which arrives even when the phones cannot connect; PeerJS's server could read that one.
- **Packets.** Numbered, at most 9 a second, because EMQX silently drops everything above 10 a second per client (measured). Each carries the newest
  snapshot (8 a second) and every message not yet confirmed, so events arrive once and in order. Old or replayed packets are ignored.
- **Drawing.** On this route the guest draws about 70 ms behind the newest picture and carries ball, runners and bar marker forward by their own speed.
  The ball stops at the time of the next touch until news arrives. When a new picture differs, the difference fades out.
- Needs https (Web Crypto). On plain http other than localhost only the direct route works.

Measured on 2026-12-15 (two Chrome processes on one Mac in California, `&relay=1` on both, real brokers):

| | |
| --- | --- |
| Tap on "Join match" to connected | 7.5 to 9 s, of which 6 s is the direct try |
| One way through EMQX, both phones on the same of its two machines | about 35 ms, 9 in 10 under 130 ms |
| One way through EMQX on different machines, or HiveMQ | about 165 to 180 ms, 9 in 10 under 250 ms |
| (controls v1) Guest swipes judged as shown | 14 of 14 (one match on each broker) |
| the same before the guest took the fastest broker | 20 of 23, the misses on slow connections |

Match to 7 (7-3) and rematch, phone asleep on either side, network gone for 3.5 s on either side, reload, bot and back, typed code, PeerJS blocked: all worked.
A lost line is noticed after 4 to 5 s here, 2.5 to 3 s on the direct route.

Limits: these brokers are free, for testing, and promise nothing. `test.mosquitto.org` and `mqtt.eclipseprojects.io` refused the connection from here.
The rules accept an input at most 0.35 s old. Slow connections come close to that, and a late release then counts as later than it looked.
A real TURN service is still the better answer if many people play.

## Tutorial

None for now (owner, 2026-12-17: settle the controls first). Play starts a match; `src/tutorial.js` is not imported and there is no
"How to play" button. The start screen shows three steps: Drag (toward a teammate, or over the net), Let go (the ball goes there),
Tap (to block or save). The line-up above them shows the five, three over two. The "Let go" picture has no net line (no lines anywhere).

## Sound and motion (`src/sound.js`, events in `src/main.js`)

All sound is made with WebAudio, no files. Every sound has a motion that says the same thing, so the game is clear with sound off.

| Moment | Sound | Motion | Vibration |
| --- | --- | --- | --- |
| Drag | soft stretch, pitch and brightness rise with the line's length | the hitter leans back and looks along the line | |
| Aim locks on a teammate | small click | the teammate lights up and raises their hands (`call`), others dim | 5 ms |
| Pass, touch 1 / 2 | light pop, a step higher on touch 2 | ball squashes a little, dust on touch 1, the ball's charge glows | 10 ms |
| Spike, charge 1 to 4 | deep smack, bigger with the charge | freeze 35 to 85 ms, shake, burst, fire trail from charge 3 | 28 ms |
| Perfect set | three rising notes, then the smack | "Perfect set", bright trail (charge 4) | |
| Serve green / white / red | smash / smack / dull tap | burst and shake by colour | 28 / 10 ms |
| Block | hard thud | burst, freeze, shake, "Block!" | 18 ms |
| Drop | dull bounce and a crowd sigh | the player reaches too late (`miss`, rules), the circle stays where it fell | 8-40-8 ms |
| Point won / lost | crowd roar / two falling notes | scorers cheer (rules), score bumps, small shake | |
| Server picked | short bright double tick | the new server walks to the line, the outline moves to them | 12 ms |

Vibration uses `navigator.vibrate` where it exists (Android Chrome). iPhone browsers do not have it, so freeze and shake carry the hit there.
Audio starts at the first touch. The mute button also stops vibration and is remembered (`spikesquad.muted`).

## Checked on 2026-12-17, controls v2 (desktop Chrome, emulated phone, 375 x 812)

The Mac was at load 25 to 60 from other work the whole time, so outside touch commands arrived hundreds of ms late.
- **Real touch events** (CDP touch, the way a finger reaches the page): serve with drag and bar, drag-pass to each slot,
  tap-pass, spike on touches 1, 2 and 3, block tap, save tap, a perfect set (charge 4), cancel, a finger held past contact (its line
  is sent 0.1 s before contact and the ball is played).
- **Full matches** with an in-page player that sends pointer events to the same listeners at a person's pace (reacts 0.25 to 0.5 s
  after a play starts, drags for 150 ms): two matches to 7 (2-7, 1-7). Between them: passes to left, mid and right on touches 1 and 2,
  spikes on touches 1, 2 and 3, 20 blocks, 8 saves, 17 perfect sets, one deliberate drop, one cancel, serves green, white and red.
- **Live**, two Chrome processes over the real broker, both sides played by the in-page player: one match to 2 on the direct route
  (132 s, host 0-2, guest 2-0) and one on the backup route (102 s). A match to 5 on the direct route reached 3-3 in 8 minutes.
  In Node, the guest's choices matched the host's in 785 of 785 checks.
- Frame time while dragging the line: 16.7 ms median, 33 ms at the 95th percentile (pixel ratio 2, 52 draw calls), on the loaded Mac.
- After the aim lines were removed (same day): rematch on the direct route (the first serve changes side), and a match to 3 by the in-page player (89 s, 58 touches) and live matches to 1 on
  both routes (direct 118 s, backup 27 s). The landing circle was still the old large yellow one in `src/characters.js` at the time.
- Console: only the missing `wisp.glb` and `milo.glb`.

## Checked on 2026-12-18, five players (headless Chrome over CDP, 375 x 812, pixel ratio 2)

An in-page player sends real pointer events into the same listeners at a person's pace, and picks a server on most of its serves.
- **Start screen**: five cards, three over two; the "Let go" picture has no net line.
- **Bot, two full matches to 7** (6-7 against `normal`, 7-4 against `easy`): 2-1-2 on both sides, the server outlined, used servers
  greyed while picking, the hint once ("Tap a teammate to change server"), picks sound and the new server walks while their own place stays
  empty, the 8 s count carries on through a pick (`serve.left`). Taps on a used server: refused (2 of 2). Serve green, white and red.
- **Live, two Chrome processes**: direct route to 3 plus rematch (2-3, 3-1), backup route to 3 (1-3), direct to 2 plus rematch (2-0, 2-0).
  Picks by the host and by the guest. Every match ended with the same score on both, the `serverPick` events were the same list on both,
  and sampled during serves the two phones showed the same server (0 mismatches in 163 samples).
  A guest pick shows at once on the guest and arrives on the host as `tapAs('rival', id)`.
- Taps during the 3-2-1 countdown are ignored, picks too (as every input).
- Console: only the missing `wisp.glb`, and `navigator.vibrate` blocked for synthetic input.

## Open

- Rallies between two good players are very long: 79 touches in one, 3-3 after 8 minutes. The contract asks for 3 to 5 crossings.
- `land` events have no `out`; the circle that stays where a ball fell decides it from the court lines itself.

- Live play, on either route, was not tried on real phones or over mobile data; both browsers were on one Mac, so the delay was added in software.
- Not tried on a real iPhone or Android phone, nor in iOS Safari. Sound was checked for errors, not listened to.
- Loading takes about 3 to 5 s on a Mac, mostly arena textures, character geometry and shaders. A phone will be slower.
- The fonts come from Google Fonts; offline the page falls back to system fonts. The contract says no network assets.
