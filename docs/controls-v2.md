# Controls v2 contract (v5)

Frozen. Something wrong or missing: tell the lead, do not change it. Nobody edits another owner's files.
Nobody commits, pushes or switches branch except the lead. Branch: `controls-v2`. The public game on `main` stays as it is.
Design and reasons: https://claude.ai/artifact/1AyZpDajTVXn61xmRsPND4 . Where this file and `module-contract.md` differ, this file wins.

| Files | Owner |
| --- | --- |
| `src/match.js`, `src/bot.js`, `tools/sim.mjs`, `docs/match-notes.md` | rules |
| `index.html`, `src/main.js`, `src/input.js`, `src/hud.js`, `src/sound.js`, `src/ui.css`, `src/net.js`, `src/relay.js`, `docs/game-notes.md` | play |
| `src/characters.js`, `preview_characters.html`, `docs/characters-notes.md`, later `src/tutorial.js`, `src/tutorial.css`, `docs/tutorial-notes.md` | feel |
| `models/*`, `tools/rig/*`, `docs/models-notes.md` | models |

## The game in one paragraph

One against one, real people, each runs a team of six. The bot is only for testing, so nothing may exist only against the bot
(no slow motion in play). One move: **drag, see the line, let go.** The ball goes exactly where the line showed. Players run by
themselves; every pass and spike is the person's own. No touch = the ball drops and the rival scores. A small kid must understand
it within two matches. It must feel smooth and exciting: sound and motion answer the finger at once and grow with every touch.

## Rules that change

- **Receiving is automatic.** When a ball crosses the net, the rules give it to the free teammate who reaches it soonest
  (not the one who touched last). If nobody can reach it in time, nobody runs under it and it lands. The epic save stays.
- **Aim and release.** While your side has a play (from the moment the ball is on its way to your player until contact) you may
  release as often as you like; the last release before contact counts. Releasing while the ball is still flying is normal and
  wanted: the ball then leaves the hands without a stop.
- **No release by contact = drop.** The player reaches too late, the ball falls, `point` with reason `drop`. No suggested pass,
  no soft ball over, on any touch. This removes all automatic play.
- **One, two or three touches.** Spike on touch 1, 2 or 3. On touch 3 there are no pass choices.
- **Three pass choices.** On touches 1 and 2 the rules offer at most three teammates: `left`, `mid`, `right` as that team sees the
  court. One per slot, the best open teammate there (never the hitter, never a frozen one). Fewer than three is allowed.
- **Tap a teammate = pass** to them, if they are one of the choices.
- **Charge.** Power comes from touches, not from a bar: touch 1 = `1` weak, touch 2 = `2` strong, touch 3 = `3` smash.
  Higher charge = faster ball, so fewer rivals reach it.
- **Perfect set.** Three touches, and the releases for touches 2 and 3 each came at least `T.perfect.early` s before contact:
  charge `4`, extra fast. Speed only, never extra points.
- **No luck in play.** No scatter and no net noise on passes and spikes. A spike lands on its spot. A spot is always clamped inside
  the court, so a person cannot aim out. Points come from: a ball nobody reaches, a block, a drop, a power.
- **Serve keeps the bar** (the only bar left): marker back and forth, the release stops it and gives power and speed; the drag gives
  the direction. Red is slow and short, green is fast. No luck here either.
- **Block and save: tap anywhere.** `tapAs(team, null)`: epic save if one is offered, else block: the best front-row player jumps
  (a close neighbour joins), as today.
- **Keep a gap.** Teammates who are not on the ball never stand closer than `T.gap` (about 1.6 m) to each other.
- **Time to choose, same for both sides.** Passes fly a little higher and longer so that a choice takes no hurry:
  aim for 1.4 s or more on touches 2 and 3, and never less than `T.minReceive` (about 1.0 s) from a spike crossing to touch 1.
- **Powers and combos** work as before, on a spike that crosses the net. `createMatch({ powers: false })` turns them off
  (a person's first match). Combo partners are marked in the choices so the chosen teammate can show the combo before the pass.
- **Rallies must end.** Target: 3 to 5 crossings per rally and a match in 2 to 3 minutes between equal players. Tune reach and
  ball speed per charge for that, and prove it with `tools/sim.mjs`.

## `src/match.js`

```js
export const AIM = { dead: 0.6, over: 0.3, inset: 0.5, sticky: 0.8 };   // metres
// Pure, no state: the same call shows the aim on the phone and decides on the host.
// v = { x, z } metres in that team's own view: +x = right, +z = forward (toward the net). The line runs from the hitter to hitter + v.
export function resolveAim(play, v, prevTargetId = null)
  -> null                                             // shorter than AIM.dead: cancel, nothing changes
   | { kind: 'pass', targetId, slot }                 // end point on our side: the choice nearest to it; prevTargetId keeps its lock
                                                      // until another choice is nearer by AIM.sticky (the line is sticky)
   | { kind: 'spike', spot: { x, z } }                // end point at least AIM.over past the net: that spot in real court space,
                                                      // clamped AIM.inset inside the rival's lines
   | { kind: 'serve', dir: { x, z } }                 // while serving: direction only, real court space
// `play` is view.play (below). On touch 3, and whenever there is no choice, any v past AIM.dead resolves to a spike:
// a short one becomes a spike straight ahead to mid court.

createMatch({ seed, firstTo, playerBot, rivalBot, powers = true })
match.releaseAs(team, v, { at } = {}) -> 'serve' | 'pass' | 'spike' | 'idle'    // resolves with resolveAim; v as above
match.tapAs(team, charId | null, { at } = {}) -> 'pass' | 'block' | 'save' | 'idle'
match.release(v) / match.tap(id)                      // = the 'player' side
match.view(team) -> {
  ask,                                                // 'serve' | 'aim' | 'block' | 'save' | null
  bar,                                                // serve only: { kind: 'serve', charId, marker, white, green, stopped } | null
  save,
  play: null | {
    team, charId, touch, charge,                      // charge 1..3 that a spike from this touch would have
    x, z,                                             // where the hitter meets the ball, real court space
    contactIn, window,                                // seconds left, and how long this play lasts in all
    choices: [{ slot: 'left'|'mid'|'right', charId, x, z, combo: null | comboId }],   // x, z: where that teammate would take the ball
    queued: null | { kind: 'pass', targetId } | { kind: 'spike', spot },             // null for the other side
    perfect,                                          // true while a perfect set is still possible
    open: [{ x, z }],                                 // up to 2 spots on the rival floor that nobody there reaches at this charge
  },
  status,                                             // { [charId]: 'idle' | 'onit' | 'next' | 'serve' | 'frozen' | 'block' }
}
```
`match.state` keeps its shape; `state.play`, `ask`, `bar`, `save` are the player side's view. `swipe` and `swipeAs` are removed.
`balls[]` gains `charge` (0 for passes and serves, 1..4 for spikes), `pass: null | { toId, x, y, z }` while a pass flies, and
`landing: { x, z, u, out }` (`out` true when it will land outside).
Events: `contact.kind` is `'serve' | 'pass' | 'spike' | 'block' | 'dive'` and carries `touch` and `charge`; new `drop { team, charId, touch }`,
`perfectSet { team, charIds }`, `receive { team, charId }` (who was sent to the ball); `point.reason` adds `'drop'`.
`power` and `timing` leave `contact`, except `power` on a serve.
`match.tutor({ ... })` and bot level `'tutor'` stay; say in `docs/match-notes.md` what the three lessons can ask for.
Lag: `at` works as today, for the serve marker, the block jump and "was this release still in time".
Bots use only `view`, `resolveAim`, `releaseAs` and `tapAs`, like a person. Levels `easy`, `normal`, `hard`, and for the player side
`casual`, `good`. A bot waits a human-like time before it releases.

## `src/characters.js` (feel)

Everything in `module-contract.md` stays. Added:
```js
character.setLit(v)            // the player on the ball: rim light and brighter body. Never a ring or circle on the ground.
character.setAim(yaw | null, pull = 0)   // while the person drags: look along the line, lean back by pull 0..1 (wind-up)
// new modes. looping: 'call' (hands up, "give it to me"). one-shot: 'miss' (reaches too late, for a drop)
ball.setCharge(n)              // 0 plain, 1 faint, 2 glow, 3 on fire, 4 perfect set: bright trail. Reads on bright grass.
// NO LINES, BEAMS OR ARROWS ANYWHERE (owner, 2026-12-17: they look cheap). There is no aim line and no open-space glow.
fx.createLanding() -> { group, set(progress, { out } = {}), setVisible(v) }
                               // the only mark on the floor: one small, thin, white circle. Always white, never yellow or red.
                               // About 0.5 m across, shrinking a little as progress goes 0..1. Out = the same circle, dashed.
                               // Used twice: where a crossing ball will land, and where a spike is aimed while the person drags.
```
How the person sees the aim without a line: the hitter is lit, turns and winds up toward the aim (`setAim`); for a pass the chosen
teammate is lit and goes to `'call'` while everyone else dims; for a spike the small white circle sits on the rival floor at the spot.

## Play lane

- `input.js` reports the drag: start, move (dx, dy px), end, and taps. One finger. A drag may start anywhere on the screen.
- `main.js` turns px into court metres in the viewer's own view (suggested: the full court length is about 45 % of the screen
  height), calls `resolveAim(view.play, v, prev)` every move and shows: lit hitter that turns and winds up, the chosen teammate lit and
  in `'call'`, the others dimmed, and for a spike the small white circle on the rival floor. No line is ever drawn. On finger up it sends `release(v)`. A fast short upward flick counts as a spike straight ahead.
  If the finger is still down just before contact, it sends the current aim (so "I was still aiming" never drops the ball).
  Dragging back inside `AIM.dead` cancels and sends nothing.
- The landing circle shows for every ball that crosses the net. After a pass is released the chosen teammate stays lit until the ball arrives.
- **Screen:** remove the six cards, their labels, the attack bar and the early/late words. Keep the score, the serve bar and the
  touch count, shown as the ball's charge. Hints are at most eight words and never stop the game.
- **Sound and motion** as in the design doc's table: stretch that rises with the drag, click on lock, pop on pass one, higher pop
  on pass two, deep smack and short freeze and shake on a spike, three rising notes on a perfect set, thud on a block, dull
  bounce and a crowd sigh on a drop, crowd roar on a point. Vibrate where the browser can (light for a pass, strong for a spike).
  Every sound has a motion that says the same thing: the game must be clear with sound off.
- `net.js`: `release` and `tap` replace the old inputs. The guest's `v` is already in its own view; turn it on the host. The guest
  resolves its own line locally with `resolveAim`, so the aim never waits for the network.
- First match on a phone: `powers: false`. Live match: the host decides the same way.
- URL flags stay. `?auto=1` plays the player's side with a bot through the same inputs.

## Tutorial (after the core works)

Three lessons inside a real point, ghost hand, at most eight words each: "Drag to Milo", "Now drag over the net", "Tap to block!".
