# Game shell notes

What the play lane's files do: `index.html`, `src/main.js`, `src/net.js`, `src/input.js`, `src/hud.js`, `src/sound.js`,
`src/ui.css`, `src/stubs/*`. The shell holds no rules. It reads `match.state`, plays the events of `match.step`, and
sends `match.tap` and `match.swipe`. Rules and their numbers are in `src/match.js` (`docs/match-notes.md`).

## Run

`python3 -m http.server 5333`, then `http://localhost:5333/`.

| Flag | What it does |
| --- | --- |
| `?auto=1` | A bot plays your side too, match after match (2 s on the end screen). |
| `&speed=N` | Testing: N/60 s of match per drawn frame (1-120). No sound, no hit-stop. |
| `&matches=N` | Auto mode stops after N matches. |
| `&mute=1` | Never create audio. |
| `&stub=1` | Stubs for everything. `&stub=match` or `&stub=arena,characters` replaces only those. |
| `?room=CODE` | Opens the invitation to a friend's room. |
| `&lag=N` `&relay=1` | Testing live play: hold back everything this phone sends by N ms; allow TURN relays only. |
| `&seed=N` `&to=N` `&rival=` `&skill=` | Fixed seed, points to win, rival bot, your bot in auto mode. |

If a real module fails to load or is not contract v2, its stub is used, with a console warning and a `STUB name` line in
`<pre id="debuglog">`. Each match also writes one line there. `window.__spike` has `state`, `match`, `stats`,
`place(charId)`, `charAt(x, y)` and `courtDirection(dx, dy)` for tests.

## Input (`src/input.js`)

- **Swipe** = 24 px within the last 90 ms, or 48 px from the first touch at any speed. Looking only at the last 90 ms lets a
  thumb rest on the glass, wait for green and then flick.
- It fires while the finger is still moving, so the bar stops about 24 ms into a normal flick, not at the lift.
  On the lift an attack gets the direction of the whole stroke (`match.swipe` again: the rules keep the first timing).
- **Tap** = lifted within 0.7 s without becoming a swipe. The place of the first touch counts.
- A tap goes to the closest body on screen within 62 px. Characters who can act now win near ties.
- **Aim:** the swipe is laid on the court at the hitter's own place on screen, so the ball follows the line the finger drew.
- Fingers are read separately, so a resting second finger blocks nothing. Elements inside `[data-ui]` are normal buttons.
- Page scroll, pinch, double-tap zoom and long-press menus are blocked by `touch-action: none` plus `preventDefault` on
  touch and gesture events (iOS Safari needs the second part).

## Loop (`src/main.js`)

- `match.step` always gets 1/120 s. Positions are drawn between the last two steps. A jump of more than 0.8 m in one step
  is not blended.
- Hit-stop pauses match and drawing together: 0.06 s green, 0.04 block, 0.025 white. Off when `speed` > 1.
- Shake amounts, vibration patterns and tap reach are in `FEEL` at the top of the file. `prefers-reduced-motion` cuts
  shake and hit-stop to 30 %.
- Pixel ratio starts at min(device, 2). If more than half of 90 frames take over 21 ms it drops by 0.25, down to 1.
- Loading runs in small pieces so the bar moves. Portraits are drawn again when a character's GLB arrives.

## HUD (`src/hud.js`)

- Score, a ball dot at the serving side, touches 1-2-3 in the colour of the team that has the ball.
- Cards: SERVE, GO, FAR, ON IT, BEST (suggested pass, also `setBadge` above the head), PASS (chosen), BLOCK, ICED.
- Power bar: the same for serve and attack, beside the hitter, on the left when the hitter is near the right edge. Faded
  while a pass is queued. `Perfect`, `Early` or `Late` shows at the swipe: green, white or pink by the part that was hit.
- Hint line from `state.ask`. Each of serve, receive, pass, attack and block stops being explained after the player has done it 3 times
  (`localStorage` `spikesquad.learned`).
- Landing spot: yellow on your side, white on theirs (blue and red were hard to see on the turf).
- Epic save: dark edges, "Swipe!" and a bar with the time left. The slow motion itself comes from `state.timeScale`.

## Live: two phones (`src/net.js`, the live part of `src/main.js`)

The host's phone runs the only `match.js`. The guest draws what it receives, turned half a turn, and sends taps and swipes.
`net.js` and PeerJS load only when someone opens a room; a bot match makes no network requests for them.

- **Finding each other.** The room code is five consonants; the PeerJS id is `spike-squad-live-` + code. The host keeps code and
  token in `sessionStorage` for 20 minutes, so a page the phone threw away comes back to the same room. The guest keeps a token
  the same way: it is its seat. A second browser is told the room is full, unless the first guest has been gone for 8 s.
- **Lines.** One WebRTC connection with two channels: PeerJS's ordered one (events, inputs, hello, ping) and an unordered
  one without resending for snapshots (25 a second, about 475 bytes each, one more right after an event or input).
- **Guest drawing.** It draws 50 to 220 ms behind the newest snapshot, as much as the arrival times need (about 60 ms on a quiet line).
  Its own taps and swipes show at once and are kept until a snapshot says the host has read them.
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
- Guest swipes judged as shown: 9 of 9 with no added delay, 11 of 11 with +150 ms round trip, 14 of 14 with +300 ms.
- Phone asleep 12 s (whole browser stopped): the other side paused within 2.8 s at most; same score; both going again within 0.2 s of each other.
- Connection killed on either side: playing again about 4 s later, countdown included. Page reload: the same.
- Host in the background for 70 s with the link shared: connected 0.3 s after it came back, same code.
- Full room, unknown code, blocked broker: plain message, keeps trying, "Back" works.
- Broken messages (14,400 frames and 20,000 junk messages): nothing bad reached the match or the screen.

### Does not work

- **TURN.** PeerJS's default relays `eu-0.turn.peerjs.com` and `us-0.turn.peerjs.com` have no DNS address any more, so with relay only
  nothing connects. Phones that cannot reach each other directly (some mobile networks, strict Wi-Fi) will see "Your two networks
  do not let the phones connect". That needs a TURN service of our own.

## Tutorial call sites (`src/main.js`)

The lessons are in `src/tutorial.js` (`docs/tutorial-notes.md`). The shell only starts it, asks it before each tap and swipe, gives it
the events, and multiplies time by what `step` returns.

- "Play the bot" starts it when `localStorage` `spikesquad.tutorial` is empty; "How to play" starts it any time. Finishing
  or skipping starts a normal match. `?auto=1`, "Play a friend" and invite links never start it; the invitation shows the three rules instead.
- Every call goes through `coached()`. If the file is missing or broken, or throws at any moment, a normal match starts and
  the console has one warning. A speed that is not a number counts as 1.
- Checked on 2026-12-15 in the real game: all lessons by touch, following the coach's hand, in 60 s; skip; replay; a missing file, a
  syntax error, a throw at the start and one during a lesson.

## Sound and vibration (`src/sound.js`)

All made with WebAudio, no files. A green hit has a click, a body and a low thump; white has less, red is dull.
Vibration uses `navigator.vibrate` where it exists (Android Chrome). iPhone browsers do not have it, so shake carries the hit there.
Audio starts at the first touch. The mute button also stops vibration and is remembered (`spikesquad.muted`).

## Checked on 2026-12-15 (desktop Chrome, emulated phone, real touch events, 375 x 812)

- Serve, receive, pass, attacks on touch 1, 2 and 3, block, epic save, combos, freeze, end screen, rematch (under 0.1 s).
- Start and end screens also at 375 x 667.
- Six `?auto=1&speed=20` matches: 7-3, 7-5, 7-4, 7-6, 7-4, 7-2. Only console errors: missing `wisp.glb` and `milo.glb`.
- 60 fps at pixel ratio 2 on the Mac, about 50 draw calls and 300,000 triangles.
- In Node, a slow beginner who only taps (no swipes, 0.6 s to react) won 4 of 20 and had 22 contacts per point.

## Open

- Live play was not tried on real phones or over mobile data; both browsers were on one Mac, so the delay was added in software.
- The stub match has no second player, so `?stub=match` disables "Play a friend".
- Not tried on a real iPhone or Android phone, nor in iOS Safari. Sound was checked for errors, not listened to.
- Loading takes about 3 to 5 s on a Mac, mostly arena textures, character geometry and shaders. A phone will be slower.
- The fonts come from Google Fonts; offline the page falls back to system fonts. The contract says no network assets.
